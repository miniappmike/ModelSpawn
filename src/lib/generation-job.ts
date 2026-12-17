import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UserFacingError } from "@/lib/errors";
import type { InjectMeta } from "@/lib/inject-meta";
import { isOwnPath } from "@/lib/uploads";
import { referencesFor } from "@/lib/character-images";
import { currentPack, ensureSheetPack, selectCharacter, tattooedOf } from "@/lib/sheet-pack";
import { getUserTextClient, withDeclineFallback } from "@/lib/ai/text-client";
import { clampTags, fitCrops, condenseTask, framePrompt, sceneCondenseTask, sheetLines, lockRefs, modelFamily, outfitLock, type RefSet, type SheetPack } from "@/lib/ai/prompts/identity";
import { fence, OVERLAY_RULE } from "@/lib/ai/prompts/rules";
import { marksLine, noTattoos } from "@/lib/ai/prompts/lean";
import { directorEditPrompt } from "@/lib/ai/prompts/director-edit";
import { phoneWriterRule } from "@/lib/ai/prompts/phone";
import { loadPhone } from "@/lib/character-phone";
import { type FixRefs } from "@/lib/ai/prompts/likeness";
import { carouselSlidePrompt } from "@/lib/ai/prompts/variants";
import { leanSwap, swapPrompt, type LeanSwapOptions } from "@/lib/ai/prompts/swap";
import { sheetPrompts } from "@/lib/ai/prompts/sheets";
import { inkedImageTags } from "@/lib/sheet-ink-check";
import { buildDirectorPrompt, MAX_DIRECTION } from "@/lib/ai/prompts/director";
import { parseVersions } from "@/lib/ai/prompts/inject";
import { harness } from "@/lib/ai/prompts/harness";
import type { CharacterProfile } from "@/lib/characters";
import { MAX_BODY_PHOTOS } from "@/lib/sheet-options";
import { asksMakeup, makeupRule } from "@/lib/ai/prompts/rules";
import { artToRealPrompt } from "@/lib/ai/prompts/art-to-real";
import { groupPhotoPrompt, MAX_GROUP, MIN_GROUP, type GroupMember } from "@/lib/ai/prompts/group";
import { ugcPrompt } from "@/lib/ai/prompts/ugc";
import { identityBlock } from "@/lib/ai/prompts/lean";
import { MAX_PRODUCT_PHOTOS } from "@/lib/ugc-meta";

/** The image provider's prompt limit; longer prompts are condensed by the person's own text model. */
export const PROMPT_LIMIT = 5000;

/** A path in the generations bucket (a generated image used as an input), told apart from character media paths. */
export const GEN_PREFIX = "gen:";
/** Kinds whose prompt the server writes from meta; the browser's prompt text is only a label for them. */
export const SERVER_PROMPT_KINDS = ["likeness_fix", "face_fix", "direct_swap", "reference_sheet", "ugc"] as const;

export interface JobCharacter {
  id: string;
  face_sheet_path: string | null;
  body_sheet_path: string | null;
  reference_paths: string[];
  sheet_pack?: unknown;
}

export interface BuiltJob {
  prompt: string;
  /** Storage paths, in @image order. */
  paths: string[];
  photoEdit: boolean;
  /** How many of `paths` are her X Reference photos (each adds XREF_CREDITS on the platform key). */
  xrefs?: number;
}

export const FACE_SHEET_ROLE = "her face reference sheet, a grid of her face from many angles";
export const BODY_SHEET_ROLE = "her full-body reference sheet, front, side and back views";

/**
 * The image model's references for her: her two reference sheets, face sheet then body sheet (never the crops cut
 * from them), with her look in words from the sheet pack. Without a sheet, up to `photos` reference photos.
 */
export function sheetRefs(c: JobCharacter, pack: SheetPack | null, max: number, photos = 2): { paths: string[]; R: RefSet; isSheet: boolean } {
  const sheets = [
    c.face_sheet_path ? { path: c.face_sheet_path, role: FACE_SHEET_ROLE, kind: "faces" } : null,
    c.body_sheet_path ? { path: c.body_sheet_path, role: BODY_SHEET_ROLE, kind: "body" } : null,
  ]
    .filter((x): x is { path: string; role: string; kind: string } => !!x)
    .slice(0, Math.max(0, max));
  if (sheets.length) return { paths: sheets.map((x) => x.path), R: { roles: sheets.map((x) => x.role), kinds: sheets.map((x) => x.kind), anchors: pack?.anchors ?? null }, isSheet: true };
  const ph = c.reference_paths.slice(0, Math.max(0, Math.min(photos, max)));
  return { paths: ph, R: { roles: ph.map(() => "a reference photo of her"), kinds: [], anchors: null }, isSheet: false };
}

/**
 * A photo edit when the target may be sent: the lean swap recipe, her references first and the target photo last.
 * Otherwise her sheets alone with the identity framing around the written scene.
 */
export const BRIEF_ONLY_MESSAGE = "This prompt was written for Swap into photo. Press Write prompts again to recreate the photo instead.";

/** What the lean swap recipe says for an Inject version, from its meta. */
export const leanSwapOptions = (meta: InjectMeta): LeanSwapOptions => ({
  who: meta.chg?.who,
  scene: meta.scene,
  camera: meta.camera,
  pose: meta.brief ? meta.pose : undefined,
  change: meta.edit,
  poseChanges: !!meta.chg?.pose,
  outfitChanges: !!meta.chg?.outfit,
  hairChanges: !!meta.chg?.hair,
  clean: !!meta.clean,
});

export function injectJob(c: JobCharacter, pack: SheetPack | null, text: string, meta: InjectMeta, model: string, max: number): BuiltJob {
  if (meta.target) {
    const s = sheetRefs(c, pack, max - 1, 3);
    // Edited by hand: their text was the recipe with the same tags (sheets first, the target last), so it goes as written.
    if (s.paths.length) return { prompt: meta.edited && text.trim() ? text.trim() : leanSwap(s.R, leanSwapOptions(meta)), paths: [...s.paths, meta.target], photoEdit: true };
  }
  if (meta.brief) throw new UserFacingError(BRIEF_ONLY_MESSAGE);
  const s = sheetRefs(c, pack, max, 3);
  if (!s.paths.length) throw new UserFacingError("This character needs a reference sheet or photo first.");
  if (s.isSheet) return { prompt: framePrompt(modelFamily(model), text, s.R, meta.frame, { outfit: meta.outfit, clean: meta.clean, realism: meta.real !== false }), paths: s.paths, photoEdit: false };
  const n = s.paths.length;
  const ol = outfitLock(n > 1 ? "the reference images" : "@image1", meta.outfit, "", "prompt") + (meta.clean ? " " + OVERLAY_RULE : "");
  return { prompt: lockRefs(text, n, false, ol), paths: s.paths, photoEdit: false };
}

/** A likeness fix's references: her two sheets (her look in words from the pack), else 2 reference photos. */
export function fixRefs(c: JobCharacter, pack: SheetPack | null, max: number): { paths: string[]; R: FixRefs } {
  // Crops of the sheets (her face, front and side views) where she has them: less sheet clothing and layout to leak.
  if (pack?.crops.length && max > 0) {
    const crops = fitCrops(pack.crops, Math.min(max, 3)); // face, whole body and side are enough; fewer images, less to copy
    return { paths: crops.map((x) => x.path), R: { roles: crops.map((x) => x.role), kinds: crops.map((x) => x.kind), anchors: pack.anchors ?? null, usePack: !!pack.anchors } };
  }
  const s = sheetRefs(c, pack, max);
  return { paths: s.paths, R: { ...s.R, usePack: s.isSheet && !!s.R.anchors } };
}

/** A face fix's references: the face sheet, then the body sheet (its face only), else 2 photos of her face. */
export function faceRefs(c: JobCharacter, pack: SheetPack | null): { paths: string[]; roles: string[]; anchors: SheetPack["anchors"] | null } {
  const anchors = pack?.anchors ?? null;
  const out: { path: string; role: string }[] = [];
  if (c.face_sheet_path) out.push({ path: c.face_sheet_path, role: FACE_SHEET_ROLE });
  if (c.body_sheet_path) out.push({ path: c.body_sheet_path, role: out.length ? "her full-body reference sheet (for her face from other angles)" : "her character reference sheet (use only her face from it)" });
  if (out.length) return { paths: out.map((x) => x.path), roles: out.map((x) => x.role), anchors };
  const refs = c.reference_paths.slice(0, 2);
  return { paths: refs, roles: refs.map(() => "a reference photo of her face"), anchors: null };
}

/** Words that make a likeness fix a body fix. */
const BODY_FIX = /\b(body|build|figure|frame|bust|chest|waist|hips?|glutes|thighs?|legs|slimmer|curv)/i;

/**
 * A likeness fix or face fix, in plain words (owner's rule). Likeness fix: only the image to fix is sent (@image1) and
 * the prompt is the fixes as short instructions, e.g. "Make her body slimmer." Face fix: the image (@image1) plus one
 * face reference (@image2), and the prompt is simply to make her face exactly like the reference.
 */
export function fixJob(kind: "likeness_fix" | "face_fix", c: JobCharacter, pack: SheetPack | null, source: string, meta: InjectMeta, _model: string, _max: number): BuiltJob {
  const note = meta.note ? ` ${fence(meta.note).slice(0, 160).trim()}` : "";
  if (kind === "face_fix") {
    const face = faceRefs(c, pack).paths[0];
    if (!face) throw new UserFacingError("This character has no sheet or reference photos to fix against.");
    const hair = meta.matchHair ? " Match her hair colour too." : "";
    return { prompt: `Make her face in @image1 exactly like the face in @image2. Change nothing else.${hair}${note}`, paths: [source, face], photoEdit: true };
  }
  const fixes = (meta.fixes ?? []).map((f) => f.replace(/\s+/g, " ").trim().replace(/[.;]+$/, "")).filter(Boolean);
  if (!fixes.length) throw new UserFacingError("There's nothing to fix in that report.");
  // Owner's tested recipe for a body fix: the body change first (relative to now), the same clothes refitted to her new
  // body, and the keep list last WITHOUT the outfit. "Keep the outfit exactly" holds the old figure in place, since the
  // clothes trace it.
  const isBody = (f: string) => BODY_FIX.test(f);
  const ordered = [...fixes.filter(isBody), ...fixes.filter((f) => !isBody(f))];
  const body = ordered.some(isBody);
  const lines = ordered.map((f) => `${f.charAt(0).toUpperCase()}${f.slice(1)}.`).join(" ");
  const parts = body
    ? [lines, "Her clothes stay the same garments, refitted to her new body.", marksLine(pack?.anchors), "Keep her pose, expression, the background, the light and the framing the same."]
    : [lines, marksLine(pack?.anchors), "Keep everything else in @image1 exactly the same."];
  return { prompt: parts.filter(Boolean).join(" "), paths: [source], photoEdit: true };
}

/**
 * A carousel slide (artifact carJob): her sheets for slides with her, then the cover, then any extra images; slides
 * without her send only the cover and the extras.
 */
export function carouselJob(c: JobCharacter | null, pack: SheetPack | null, slidePrompt: string, person: "full" | "partial" | "none", cover: string, extras: string[], max: number): BuiltJob {
  let paths: string[] = [];
  let roles: string[] = [];
  if (c && person !== "none") {
    const s = sheetRefs(c, pack, Math.max(1, max - 1 - extras.length), 1);
    paths = s.paths;
    roles = s.R.roles;
  }
  const prompt = carouselSlidePrompt({ person, prompt: slidePrompt }, { roles, anchors: pack?.anchors ?? null }, extras.length);
  return { prompt, paths: [...paths, cover, ...extras], photoEdit: false };
}

/** Direct swap and Art to Real references: her two sheets, else up to 2 reference photos. */
export function swapRefs(c: JobCharacter, pack: SheetPack | null, max: number): { paths: string[]; R: RefSet } {
  const s = sheetRefs(c, pack, max);
  return { paths: s.paths, R: s.R };
}

/** Direct swap: the target photo first, her references after it, and the artifact's fixed swap prompt. */
export function swapJob(c: JobCharacter, pack: SheetPack | null, target: string, meta: InjectMeta, max: number): BuiltJob {
  const { paths, R } = swapRefs(c, pack, max - 1);
  if (!paths.length) throw new UserFacingError("This character needs a reference sheet or photo first.");
  return { prompt: swapPrompt(R, { who: meta.who, extra: meta.extra, clean: meta.clean, plen: PROMPT_LIMIT }), paths: [target, ...paths], photoEdit: true };
}

/** A reference Edit mode can send: her sheets and her photos. */
export interface RefOption {
  id: string;
  label: string;
  role: string;
  path: string;
  kind?: string;
  /** Picked by default. */
  on: boolean;
}

/** Edit's references: her two sheets (on by default), and her photos (on only when she has no sheet). */
export function refOptions(c: JobCharacter, _pack: SheetPack | null): RefOption[] {
  const out: RefOption[] = [];
  if (c.face_sheet_path) out.push({ id: "face_sheet", label: "Face sheet", role: FACE_SHEET_ROLE, path: c.face_sheet_path, kind: "faces", on: true });
  if (c.body_sheet_path) out.push({ id: "body_sheet", label: "Body sheet", role: BODY_SHEET_ROLE, path: c.body_sheet_path, kind: "body", on: true });
  const photosOn = !c.face_sheet_path && !c.body_sheet_path;
  c.reference_paths.forEach((path, i) => out.push({ id: `photo${i + 1}`, label: `Photo ${i + 1}`, role: "a reference photo of her", path, on: photosOn }));
  return out;
}

/**
 * Edit: the person's own prompt. The target (if any) is @image1, then the references they picked, then their extra
 * images. The makeup rule is added when there is a target and the prompt doesn't ask for a makeup change.
 */
export function editJob(c: JobCharacter | null, pack: SheetPack | null, text: string, meta: InjectMeta, extras: string[], max: number): BuiltJob {
  // No picks sent (the Likeness page's revised prompt): the references that are on by default.
  const refs = c ? refOptions(c, pack).filter((o) => (meta.refs ? meta.refs.includes(o.id) : o.on)) : [];
  const refPaths = refs.map((r) => r.path);
  const paths = [...(meta.target ? [meta.target] : []), ...(meta.extrasFirst ? [...extras, ...refPaths] : [...refPaths, ...extras])];
  if (!paths.length) throw new UserFacingError("Add a target photo or pick at least one reference.");
  if (paths.length > max) throw new UserFacingError(`That's too many images (${max} at most).`);
  // Director edit with Keep likeness (both sheets picked): the sheet tags always go in, whatever the text says.
  const sheetsOn = !!meta.extrasFirst && refs.some((r) => r.id === "face_sheet") && refs.some((r) => r.id === "body_sheet");
  if (meta.extrasFirst && meta.refs?.length && !sheetsOn) throw new UserFacingError("Keep likeness needs both her face sheet and body sheet.");
  const t = sheetsOn ? directorEditPrompt(text, true, (meta.target ? 1 : 0) + extras.length) : text.trim();
  const prompt = meta.target && !asksMakeup(t) ? `${t.replace(/\s*$/, "")}${/[.!?]$/.test(t) ? " " : ". "}${makeupRule("@image1")}` : t;
  return { prompt, paths, photoEdit: !!meta.target };
}

/** A group photo member's references: only her reference sheets (face sheet, then body sheet), never her photos. */
export function groupRefs(c: JobCharacter): { paths: string[]; roles: string[] } {
  const out: { path: string; role: string }[] = [];
  if (c.face_sheet_path) out.push({ path: c.face_sheet_path, role: "her face reference sheet, a grid of her face from many angles" });
  if (c.body_sheet_path) out.push({ path: c.body_sheet_path, role: "her character reference sheet, her full body from several angles" });
  return { paths: out.map((x) => x.path), roles: out.map((x) => x.role) };
}

/**
 * Group photo: each character's reference sheets in turn (at most 2 each, so at most 8 images for 4 people), her look
 * in words from her read sheet pack, and the person's creative direction.
 */
export function groupJob(members: { c: JobCharacter & { name: string }; pack: SheetPack | null }[], direction: string, max: number, o: { real?: boolean; camera?: string } = {}): BuiltJob {
  if (members.length < MIN_GROUP || members.length > MAX_GROUP) throw new UserFacingError(`Pick ${MIN_GROUP} to ${MAX_GROUP} characters.`);
  const paths: string[] = [];
  const people: GroupMember[] = members.map(({ c, pack }) => {
    const r = groupRefs(c);
    if (!r.paths.length) throw new UserFacingError(`${c.name} needs a reference sheet first. Group photos use only reference sheets.`);
    paths.push(...r.paths);
    return { name: c.name, roles: r.roles, anchors: pack?.anchors ?? null };
  });
  if (paths.length > max) throw new UserFacingError(`That's too many images (${max} at most).`);
  return { prompt: groupPhotoPrompt(people, direction, o), paths, photoEdit: false };
}

/**
 * Art to Real: the artwork is @image1. With a character, her references follow (pack crops, else her sheet, else up to
 * 2 photos) and she becomes the woman in it. `direction` is the person's optional extra note.
 */
export function artToRealJob(c: JobCharacter | null, pack: SheetPack | null, artwork: string, direction: string | undefined, max: number): BuiltJob {
  if (!c) return { prompt: artToRealPrompt(null, direction), paths: [artwork], photoEdit: true };
  const { paths, R } = swapRefs(c, pack, max - 1);
  if (!paths.length) throw new UserFacingError("This character needs a reference sheet or photo first, or choose no character.");
  return { prompt: artToRealPrompt(R, direction), paths: [artwork, ...paths], photoEdit: true };
}

/**
 * UGC: her references first (her two sheets, else up to 2 reference photos), then the product photos, with the short
 * prompt for the planned shot. Nothing is written here: the plan came from the UGC page's one vision call.
 */
export function ugcJob(c: JobCharacter, pack: SheetPack | null, products: string[], ugc: NonNullable<InjectMeta["ugc"]>, max: number): BuiltJob {
  if (!products.length) throw new UserFacingError("Add a photo of the product first.");
  if (products.length > MAX_PRODUCT_PHOTOS) throw new UserFacingError(`Use at most ${MAX_PRODUCT_PHOTOS} product photos.`);
  const s = sheetRefs(c, pack, max - products.length);
  if (!s.paths.length) throw new UserFacingError("This character needs a reference sheet or photo first.");
  const prompt = ugcPrompt(
    s.R,
    products.length,
    { product: ugc.product, label: ugc.label ?? "", aesthetic: "", worn: !!ugc.worn },
    { title: "", action: ugc.action, scene: ugc.scene, outfit: ugc.outfit ?? "", frame: ugc.frame ?? "", camera: ugc.camera },
  );
  return { prompt, paths: [...s.paths, ...products], photoEdit: false };
}

export interface JobRequest {
  kind: string;
  characterId?: string | null;
  extraPaths: string[];
  prompt: string;
  meta?: InjectMeta;
}

/**
 * The prompt and images a generation sends. Inject with meta goes through the identity engine; everything else sends
 * the character's references (see referencesFor) and then the extra pictures, with the prompt as written.
 */
export async function buildJob(
  supabase: SupabaseClient,
  userId: string,
  request: JobRequest,
  opts: { model: string; max: number; forQuote?: boolean },
): Promise<BuiltJob> {
  const job = await withoutTattooWords(supabase, request, await buildJobBase(supabase, userId, request, opts));
  // "X references" on any other generation: her X Reference photos go last. Inject prompts and Direct swap add them
  // themselves (before any shortening), and a sheet or group photo isn't made from one character's references.
  const own = (request.kind === "inject" && !request.meta?.direct) || request.kind === "direct_swap";
  if (!request.meta?.xref || own || !request.characterId || request.kind === "reference_sheet" || request.kind === "group_photo") return job;
  return withXRefs(supabase, { id: request.characterId } as JobCharacter, job, request.meta, opts.max);
}

/**
 * The owner's rule: unless her tattoo setting is on, her prompt never says "tattoo" (naming them, even "no tattoos",
 * made the image model add some). A group photo keeps the word only if one of them is set as tattooed. A reference
 * sheet follows its own "Keep her tattoos" box instead.
 */
async function withoutTattooWords(supabase: SupabaseClient, request: JobRequest, job: BuiltJob): Promise<BuiltJob> {
  if (request.kind === "reference_sheet" || !/tattoo/i.test(job.prompt)) return job;
  // The person's own words (an Edit or a Director direction) that ask about a tattoo are theirs to keep.
  if ((request.kind === "edit" || request.meta?.direct) && /tattoo/i.test(request.prompt)) return job;
  const ids = request.kind === "group_photo" ? [...new Set(request.meta?.group ?? [])] : request.characterId ? [request.characterId] : [];
  if (!ids.length) return job;
  const packs = await Promise.all(ids.map((id) => selectCharacter<{ sheet_pack?: unknown }>(supabase, id, "id, sheet_pack")));
  if (packs.some((p) => tattooedOf(p?.sheet_pack))) return job;
  return { ...job, prompt: noTattoos(job.prompt) };
}

async function buildJobBase(
  supabase: SupabaseClient,
  userId: string,
  request: JobRequest,
  opts: { model: string; max: number; forQuote?: boolean },
): Promise<BuiltJob> {
  for (const p of [...request.extraPaths, request.meta?.target].filter((x): x is string => !!x)) {
    if (!isOwnPath(userId, p)) throw new UserFacingError("One of the images couldn't be used. Upload it again.");
  }
  let c: JobCharacter | null = null;
  if (request.characterId) {
    c = await selectCharacter<JobCharacter>(supabase, request.characterId, "id, face_sheet_path, body_sheet_path, reference_paths, sheet_pack");
    if (!c) throw new UserFacingError("Character not found.");
  }

  // A price check never pays to read the sheet; it uses the pack only if one is already saved.
  const packOf = (ch: JobCharacter) => (opts.forQuote ? currentPack(ch) : ensureSheetPack(supabase, userId, ch));

  if (request.kind === "group_photo") {
    const ids = [...new Set(request.meta?.group ?? [])];
    if (ids.length < MIN_GROUP) throw new UserFacingError(`Pick at least ${MIN_GROUP} characters for a group photo.`);
    const members = await Promise.all(
      ids.map(async (id) => {
        const ch = await selectCharacter<JobCharacter & { name: string }>(supabase, id, "id, name, face_sheet_path, body_sheet_path, reference_paths, sheet_pack");
        if (!ch) throw new UserFacingError("One of those characters couldn't be found.");
        return { c: ch, pack: await packOf(ch) };
      }),
    );
    return groupJob(members, request.prompt, opts.max, { real: request.meta?.real });
  }

  if (request.kind === "ugc") {
    if (!c) throw new UserFacingError("Pick the character who shows the product.");
    if (!request.meta?.ugc) throw new UserFacingError("Plan the photo first.");
    return ugcJob(c, await packOf(c), request.extraPaths, request.meta.ugc, opts.max);
  }

  if (request.kind === "art_to_real") {
    const artwork = request.extraPaths[0];
    if (!artwork) throw new UserFacingError("Add the artwork first.");
    return artToRealJob(c, c ? await packOf(c) : null, artwork, request.meta?.extra, opts.max);
  }

  if (request.kind === "inject" && request.meta?.direct && c) return directorJob(supabase, userId, c, await packOf(c), request.prompt, request.meta.real !== false, opts);

  if (request.kind === "inject" && request.meta && c) {
    const pack = await packOf(c);
    const job = await withXRefs(supabase, c, injectJob(c, pack, request.prompt, request.meta, opts.model, opts.max), request.meta, opts.max);
    if (job.photoEdit || job.prompt.length <= PROMPT_LIMIT || opts.forQuote) return job;
    // Too long for the image model: shorten only the written scene, so her identity framing, both sheet tags and the
    // BODY LOCK go through whole instead of being condensed with everything else or cut off at the end.
    const scene = await shortenScene(supabase, userId, request.prompt, request.prompt.length - (job.prompt.length - PROMPT_LIMIT) - 120);
    return scene ? withXRefs(supabase, c, injectJob(c, pack, scene, request.meta, opts.model, opts.max), request.meta, opts.max) : job;
  }

  if ((request.kind === "likeness_fix" || request.kind === "face_fix") && request.meta) {
    if (!c) throw new UserFacingError("Pick the character to fix the likeness against.");
    const source = request.meta.sourceGeneration ? await generationSource(supabase, request.meta.sourceGeneration) : request.extraPaths[0];
    if (!source) throw new UserFacingError("Add the image to fix.");
    return fixJob(request.kind, c, await packOf(c), source, request.meta, opts.model, opts.max);
  }
  if (request.kind === "likeness_fix") throw new UserFacingError("A likeness fix needs the image and the character to fix it against.");

  if (request.kind === "reference_sheet" && request.meta?.sheet) {
    // @image1 is the face photo or face sheet (a sheet just made in step 1 can be used straight from Generated images).
    const sh = request.meta.sheet;
    const face = request.meta.sourceGeneration ? await generationSource(supabase, request.meta.sourceGeneration) : request.extraPaths[0];
    if (!face) throw new UserFacingError(sh.kind === "face" ? "Step 1 needs a face photo." : "Step 2 needs a face sheet or a face photo.");
    if (sh.kind === "face") return { prompt: sheetPrompts(false, false, { direction: sh.direction }).face, paths: [face], photoEdit: false };
    const bodies = request.meta.sourceGeneration ? request.extraPaths : request.extraPaths.slice(1);
    if (!bodies.length) throw new UserFacingError("Step 2 needs at least one body photo.");
    if (bodies.length > MAX_BODY_PHOTOS) throw new UserFacingError(`Use at most ${MAX_BODY_PHOTOS} body photos.`);
    const paths = [face, ...bodies];
    // "Keep her tattoos" unticked: a quick look for ink in the images, so the prompt names tattoos only when one shows
    // (a price check or an exact rerun skips it).
    const inked = sh.tattoos === false && !opts.forQuote ? await inkedImageTags(supabase, userId, paths) : [];
    return { prompt: sheetPrompts(!!sh.hasSheet, bodies.length, { ...sh, inked }).body, paths, photoEdit: false };
  }

  if (request.kind === "direct_swap" && request.meta?.target) {
    if (!c) throw new UserFacingError("Pick a character.");
    return withXRefs(supabase, c, swapJob(c, await packOf(c), request.meta.target, request.meta, opts.max), request.meta, opts.max);
  }

  if (request.kind === "edit" && request.meta) return editJob(c, c ? await packOf(c) : null, request.prompt, request.meta, request.extraPaths, opts.max);

  if (request.kind === "carousel" && request.meta?.person) {
    const [cover, ...extras] = request.extraPaths;
    if (!cover) throw new UserFacingError("Add the cover image.");
    const pack = c && request.meta.person !== "none" ? await packOf(c) : null;
    return carouselJob(c, pack, request.prompt, request.meta.person, cover, extras, opts.max);
  }

  const paths: string[] = [];
  // A reference sheet is made only from the pictures you give it, not from the character's existing references.
  if (c && request.kind !== "reference_sheet") paths.push(...referencesFor(request.kind, c).map((r) => r.path));
  paths.push(...request.extraPaths);
  return { prompt: request.prompt, paths, photoEdit: false };
}

/**
 * "Send X references" (Inject and Direct swap): her X Reference photos go after everything else, so no existing
 * @image tag moves, with one line naming them. Read in its own query so a database without the column still works.
 */
export async function withXRefs(supabase: SupabaseClient, c: JobCharacter, job: BuiltJob, meta: InjectMeta, max: number): Promise<BuiltJob> {
  if (!meta.xref) return job;
  const { data } = await supabase.from("characters").select("x_reference_paths").eq("id", c.id).maybeSingle();
  const x = ((data as { x_reference_paths?: string[] | null } | null)?.x_reference_paths ?? []).slice(0, Math.max(0, max - job.paths.length));
  if (!x.length) throw new UserFacingError("She has no X Reference photos (or there's no room for them). Add some on her page or untick Send X references.");
  return { ...job, paths: [...job.paths, ...x], xrefs: x.length, prompt: `${job.prompt}\n\n${xRefLine(job.paths.length + 1, x.length)}` };
}

export function xRefLine(first: number, n: number): string {
  const tags = Array.from({ length: n }, (_, i) => `@image${first + i}`).join(", ");
  return `${tags} ${n > 1 ? "are extra reference photos" : "is an extra reference photo"} of her: match her face and body likeness to ${n > 1 ? "them" : "it"} as well; her outfit, setting and pose come from the rest of this prompt.`;
}

/** A finished generated image the person owns, as an input path in the generations bucket. */
async function generationSource(supabase: SupabaseClient, generationId: string): Promise<string> {
  const { data } = await supabase.from("generations").select("output_path, status, expires_at, params").eq("id", generationId).maybeSingle();
  if (data?.status === "complete" && !data.output_path && (data.params as { output_url?: string } | null)?.output_url)
    throw new UserFacingError("That image is still being saved. Try again in a few seconds.");
  if (!data?.output_path || data.status !== "complete") throw new UserFacingError("That image isn't ready, or has expired.");
  if (data.expires_at && Date.parse(data.expires_at) <= Date.now()) throw new UserFacingError("That image has expired.");
  return GEN_PREFIX + data.output_path;
}

/** Points tags at images that are sent and keeps the prompt within the provider's limit (artifact wsGenerate). */
/**
 * Director: her face sheet and body sheet are always sent (@image1 and @image2), and the scene is written here from the
 * person's direction, then framed with her identity and BODY LOCK. A price check skips the writing (only the images count).
 */
async function directorJob(
  supabase: SupabaseClient,
  userId: string,
  c: JobCharacter,
  pack: SheetPack | null,
  direction: string,
  realism: boolean,
  opts: { model: string; max: number; forQuote?: boolean },
): Promise<BuiltJob> {
  if (!c.face_sheet_path || !c.body_sheet_path) throw new UserFacingError("Director needs her face sheet and body sheet. Make them on her character page first.");
  const dir = direction.trim().slice(0, MAX_DIRECTION);
  if (!dir) throw new UserFacingError("Describe what you want to see first.");
  if (opts.forQuote) return injectJob(c, pack, dir, { real: realism }, opts.model, opts.max);
  const row = await selectCharacter<{ profile: CharacterProfile | null; always_keep: string | null; height: string | null; weight: string | null }>(
    supabase,
    c.id,
    "profile, always_keep, height, weight",
  );
  const { client, model, handlesDecline } = await getUserTextClient(supabase, userId, "llm", "prompt");
  const phone = phoneWriterRule({ description: (await loadPhone(supabase, c.id)).description });
  const directorTask = { prompt: [buildDirectorPrompt({ ...row, profile: row?.profile ?? {} }, sheetLines(pack), dir, realism, !!identityBlock(pack?.anchors)), phone].filter(Boolean).join("\n\n") };
  const reply = String(await withDeclineFallback(supabase, userId, "prompt", { client, model, handlesDecline }, "vision", (cl) => cl.run(directorTask)));
  const v = parseVersions(reply)[0];
  if (!v?.text) throw new UserFacingError("Couldn't plan that shot. Try again, or describe it a little differently.");
  const meta = { frame: v.frame, outfit: v.outfit, real: realism };
  // Realism off adds no skin, texture or camera lines; the scene keeps its own look.
  const scene = harness(v.text, { stripAR: true, realism }).text;
  const job = injectJob(c, pack, scene, meta, opts.model, opts.max);
  if (job.prompt.length <= PROMPT_LIMIT) return job;
  const shorter = await shortenScene(supabase, userId, scene, scene.length - (job.prompt.length - PROMPT_LIMIT) - 120);
  return shorter ? injectJob(c, pack, shorter, meta, opts.model, opts.max) : job;
}

/** The scene text shortened to `max` characters by the person's text model, or null when it can't be. */
async function shortenScene(supabase: SupabaseClient, userId: string, text: string, max: number): Promise<string | null> {
  if (max < 800) return null;
  try {
    const { client } = await getUserTextClient(supabase, userId, "llm", "condense");
    const out = String(await client.run({ prompt: sceneCondenseTask(text, max) })).trim();
    return out && out.length < text.length ? out : null;
  } catch {
    return null;
  }
}

export async function fitPrompt(supabase: SupabaseClient, userId: string, prompt: string, imageCount: number, { forQuote = false } = {}): Promise<string> {
  const t = clampTags(prompt, imageCount);
  if (t.length <= PROMPT_LIMIT || forQuote) return t.slice(0, PROMPT_LIMIT);
  try {
    const { client } = await getUserTextClient(supabase, userId, "llm", "condense");
    const out = String(await client.run({ prompt: condenseTask(t, PROMPT_LIMIT) })).trim();
    if (out && out.length <= PROMPT_LIMIT) return clampTags(out, imageCount);
  } catch {
    // No text model, or it failed: cut it to length instead.
  }
  return t.slice(0, PROMPT_LIMIT);
}
