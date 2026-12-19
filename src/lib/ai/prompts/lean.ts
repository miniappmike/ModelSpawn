/**
 * The lean building blocks every image prompt is made from. Seedream follows a short prompt more closely than a long
 * one, so each prompt says five things once, in this order:
 *   1. what each image is and what to take from it (one role per image, named by its @image tag);
 *   2. her fixed identity block, word for word the same in every prompt for the same character, in its own paragraph;
 *   3. that her identity outranks the scene;
 *   4. the scene, outfit or change, in a separate paragraph from her identity;
 *   5. one outfit guard and one realism line.
 * Pure, so the server and the tests share it.
 */
import { joinTags, MODS_RULE as MODS_SHORT, SKIN_ART_RULE as SKIN_ART_SHORT_RULE, SKIN_ART_SHORT } from "./rules";
import { MODS_RULE, SKIN_ART_RULE } from "./rules-full";
import type { Anchors } from "./identity";

export const BODY_PARTS = "body proportions (bust, waist, hips, glutes, thighs, shoulders)";

const FACE_KINDS = new Set(["faces", "front"]);
const BODY_KINDS = new Set(["body", "side"]);

/** True when a reference is one of her sheets (or a crop of one), not a loose photo. */
export const isSheetKind = (k: string | undefined) => !!k && (FACE_KINDS.has(k) || BODY_KINDS.has(k));

/**
 * Whether she has tattoos or piercings. null without a reading (nothing is known). Tattoos come only from the owner's
 * setting (`tattooed`: "No tattoos" unchecked when she was built, or the box on her page), never from the reading's words.
 * Piercings come from the reading: with none there she has none.
 */
const PIERCED = /piercing|pierced|septum|nose (?:ring|stud|hoop)|nostril (?:ring|stud|hoop)|(?:ring|stud|hoop) in (?:the |her )?(?:left |right )?(?:nostril|nose|lip|eyebrow|brow|navel|belly button)|navel (?:ring|bar)|belly (?:button )?ring|lip ring|eyebrow ring|labret|earrings?|ear studs?|helix/i;
const NEGATED = /\b(?:no|not|none|never|nor|without|free|lacks?|lacking|zero|clear of|unpierced|un-?tattooed)\b|tattoo-free|piercing-free/i;

/**
 * The parts of a description that say she HAS something: a clause that says she has none ("no tattoos", "free of
 * tattoos", "unpierced") is dropped, because a bare word match read "no freckles, no moles, no tattoos" as tattooed and
 * put tattoo lines in the prompt of a model with none.
 */
export function affirmed(text: string): string {
  return String(text || "")
    .split(/[,.;!?\n]+|\s+(?:but|and|while|whereas)\s+/i)
    .filter((c) => !NEGATED.test(c))
    .join(", ");
}

export function marksOf(a: Anchors | null | undefined): { tattoo: boolean; pierced: boolean } | null {
  if (!a) return null;
  const text = affirmed([a.face, a.skin, a.upper, a.mid, a.legs].filter(Boolean).join(". "));
  return { tattoo: a.tattooed === true, pierced: PIERCED.test(text) };
}

/**
 * "@image2 is her face sheet: take her exact face and hair. @image3 is ...": one role per reference. Tattoos and
 * piercings are named only when her sheet reading says she has them: naming them anyway made the image model add some.
 */
export function refRoles(R: { roles: string[]; kinds: string[]; anchors?: Anchors | null }, tags: string[]): string {
  const hasFace = R.kinds.some((k) => FACE_KINDS.has(k));
  const hasBody = R.kinds.some((k) => BODY_KINDS.has(k));
  const m = marksOf(R.anchors);
  const list = (parts: (string | false)[]) => {
    const p = parts.filter(Boolean) as string[];
    return p.length > 1 ? `${p.slice(0, -1).join(", ")} and ${p[p.length - 1]}` : p[0];
  };
  return tags
    .map((t, i) => {
      const k = R.kinds[i];
      const take = FACE_KINDS.has(k)
        ? list(["face", "hair", !hasBody && "skin tone", !!m?.pierced && "piercings"])
        : BODY_KINDS.has(k) && hasFace
          ? list([BODY_PARTS, !!m?.tattoo && "tattoos"])
          : list(["face", "hair", BODY_PARTS, !!m?.tattoo && "tattoos", !!m?.pierced && "piercings"]);
      return `${t} is ${R.roles[i] || "a reference photo of her"}: take her exact ${take}.`;
    })
    .join(" ");
}

/**
 * For a new image of her: when her sheets show no piercings or no tattoos, say so plainly (positive wording, the
 * owner's rule for prompts). Empty without a sheet reading.
 */
export function bareLine(a: Anchors | null | undefined): string {
  const m = marksOf(a);
  if (!m || (m.tattoo && m.pierced)) return "";
  // A tattoo-free model's prompt never says "tattoo", even "no tattoos": naming them made the image model add some.
  return m.pierced ? "" : "Her ears, nose, lips, brows and navel are unpierced.";
}

const MARK_WORDS = /\b(?:tattoo|tattooed|tattoos|piercings?|pierced|septum|nose (?:ring|stud)|navel (?:ring|bar)|belly (?:ring|button ring)|lip ring|eyebrow ring|labret|ear cuffs?|earrings? up the ear|helix)\b/i;

/**
 * Takes tattoo and piercing words out of a written scene when her sheets show she has none, a clause at a time (the
 * scene comes from the target photo, so they would be the target's, or the writer's guess). Kept when she has them.
 */
export function marksScrub(t: string, a: Anchors | null | undefined): string {
  const m = marksOf(a);
  if (!m || (m.tattoo && m.pierced)) return t;
  const hits = (c: string) => {
    if (!MARK_WORDS.test(c)) return false;
    const tattooWord = /tattoo/i.test(c);
    const pierceWord = /pierc|ring|stud|septum|labret|helix|cuff/i.test(c);
    return (tattooWord && !m.tattoo) || (pierceWord && !m.pierced);
  };
  return t
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => {
          if (!hits(sentence)) return sentence;
          const end = /[.!?]$/.test(sentence) ? sentence.slice(-1) : "";
          const kept = sentence.replace(/[.!?]$/, "").split(/,\s+|;\s+/).filter((c) => !hits(c));
          return kept.length ? kept.join(", ") + end : "";
        })
        .filter(Boolean)
        .join(" "),
    )
    .join("\n");
}

/**
 * Cuts text to at most `n` characters at a clause or word break, never mid-word (a cut like "wider than her shoulde."
 * or "; avera." reads as noise to the image model): the last ", " or "; " when it keeps most of the text, else the last
 * space.
 */
export function cutAt(text: string, n: number): string {
  const t = text.trim();
  if (t.length <= n) return t;
  const head = t.slice(0, n + 1);
  const clause = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "));
  const space = head.lastIndexOf(" ");
  const at = clause >= n * 0.6 ? clause : space > 0 ? space : n;
  return t.slice(0, at).replace(/[.;,:\s]+$/, "");
}

const clip = (s: string | undefined, n: number) =>
  cutAt(
    String(s || "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.;,\s]+$/, ""),
    n,
  );

/** Which parts of her are in frame, from an IN FRAME line. An empty frame means all of her. */
function inFrame(frame?: string) {
  const f = String(frame || "").toLowerCase();
  const all = !f.trim();
  const has = (re: RegExp) => all || re.test(f);
  return { face: has(/face/), hair: has(/hair|face|head/), upper: has(/shoulder|bust|chest|arm|upper|torso/), mid: has(/waist|hip|glute|torso/), legs: has(/thigh|leg|feet|foot|knee|full/) };
}

/**
 * Her identity block: face, hair, skin and build from her sheet pack, word for word. The same character gets the same
 * words in every prompt (only parts out of frame are left out), because a description that varies between generations
 * reads to the model as permission to drift. Empty when she has no sheet pack.
 */
export function identityBlock(a: Anchors | null | undefined, frame?: string): string {
  if (!a) return "";
  const v = inFrame(frame);
  const build = [v.upper && clip(a.upper, 110), v.mid && clip(a.mid, 110), v.legs && clip(a.legs, 90)].filter(Boolean).join("; ");
  // Without the tattoo setting, any tattoo the reading names is left out of her skin, so the block can't ask for one.
  const skin = a.tattooed ? a.skin : marksScrub(a.skin || "", a).replace(/^[\s,.;]+/, "");
  const parts = [v.face && a.face && `Face: ${clip(a.face, 200)}.`, v.hair && a.hair && `Hair: ${clip(a.hair, 140)}.`, skin && `Skin: ${clip(skin, 170)}.`, build && `Build: ${build}.`].filter(Boolean);
  return parts.length ? `HER LOOK (fixed, the same in every image): ${parts.join(" ")}` : "";
}

/** Her identity outranks everything else in the prompt. `rest` names what comes second ("the scene", "the artwork"). */
export const priority = (rest = "the scene") =>
  `Her identity from the references is the highest priority: the same face and the same body at its real scale, never slimmed, enlarged, idealised or averaged. ${rest[0].toUpperCase() + rest.slice(1)} is secondary and never changes her.`;

/**
 * Tattoos and piercings that aren't hers come off (a swap or fix otherwise keeps the original person's). Read from her
 * sheet's words: with none there, she has none, so every one is removed. Empty without a sheet reading (the model
 * couldn't tell which are hers).
 */
export function marksLine(a: Anchors | null | undefined): string {
  const m = marksOf(a);
  if (!m) return "";
  const { tattoo, pierced } = m;
  // Without her tattoo setting the word is never written (see noTattoos); her skin is described as clear instead.
  if (!tattoo && !pierced) return "She has no piercings: remove them all.";
  if (!tattoo) return "Remove any piercing that isn't hers.";
  if (!pierced) return "She has no piercings: remove every one, and any tattoo that isn't hers.";
  return "Remove any tattoo or piercing that isn't hers.";
}

/** Her tattoos, only when the owner set her as tattooed: copied exactly from her sheets, and only on bare skin. */
export const tattooLine = (a: Anchors | null | undefined) =>
  marksOf(a)?.tattoo ? "Copy her tattoos exactly as they appear on her reference sheets, with the same design, size and placement; they show only on bare skin, never on clothing." : "";

/** Only the person comes from her references, never the sheet itself or what she wears in it. */
export function personOnly(refs: string[], sheet: boolean, sheetOutfit?: string): string {
  const many = refs.length > 1;
  const so = clip(sheetOutfit, 120);
  return sheet
    ? `Take only the person from ${joinTags(refs)}, never ${many ? "their" : "its"} grid, plain background, studio light or plain outfit${so ? ` (${so})` : ""}.`
    : `Take only the person from ${joinTags(refs)}, never ${many ? "their" : "its"} background, outfit, pose or lighting.`;
}

/** An edit keeps the photo's own look. */
export const realKeep = (photo: string) =>
  `Match ${photo}'s own light, shadows, grain and image quality, never cleaner or sharper. Realistic skin texture with pores and small imperfections; no glossy, waxy or airbrushed skin.`;

/** A new image: the look of a photo from a 2000s digital camera, which reads as real where a clean render does not. */
export const REAL_NEW =
  "Shot on an early-to-mid 2000s digital camera: CCD colour, slight softness, real image grain, natural depth, lighting and shadows. Realistic skin texture with pores and small imperfections; no glossy, waxy or airbrushed skin. No overlays, captions or watermarks.";

/** Joins paragraphs, dropping empty ones. */
export const paragraphs = (...p: (string | false | null | undefined)[]) => p.filter((x): x is string => !!x && !!x.trim()).join("\n\n");
/** Joins sentences, dropping empty ones. */
export const sentences = (...p: (string | false | null | undefined)[]) => p.filter((x): x is string => !!x && !!x.trim()).join(" ");

/**
 * The owner's rule: when she isn't set as tattooed, the image prompt never contains the word "tattoo" (even "no
 * tattoos" made the image model add some). Run on every finished prompt for such a model: the fixed tattoo rules come
 * out whole, "tattoos" is taken out of lists ("tattoos, piercings or marks" -> "piercings or marks"), and any other
 * clause that still names one is dropped.
 */
export function noTattoos(text: string): string {
  if (!/tattoo/i.test(text)) return text;
  let t = text;
  const bodyMods = (rule: string, skinArt: string) => rule.slice(0, rule.length - skinArt.length).trim();
  for (const [whole, keep] of [
    [MODS_RULE, bodyMods(MODS_RULE, SKIN_ART_RULE)],
    [MODS_SHORT, bodyMods(MODS_SHORT, SKIN_ART_SHORT_RULE)],
  ] as const)
    t = t.split(whole).join(keep);
  for (const r of [SKIN_ART_RULE, SKIN_ART_SHORT_RULE, SKIN_ART_SHORT]) t = t.split(r).join("");
  t = t
    .replace(/\b(?:no|any)\s+(?:visible\s+|other\s+)?tattoos?\s*,\s*(?=(?:no|any)\b)/gi, "")
    .replace(/\b(?:tattoos?|tattooed)\s*(?:,\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+|\/\s*)(?=[a-z])/gi, "")
    .replace(/(?:,\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+|\s*\/\s*)(?:any\s+|her\s+)?(?:tattoos?|tattooed)\b/gi, "");
  t = t
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => {
          if (!/tattoo/i.test(sentence)) return sentence;
          const end = /[.!?]$/.test(sentence) ? sentence.slice(-1) : "";
          const kept = sentence.replace(/[.!?]$/, "").split(/,\s+|;\s+/).filter((c) => !/tattoo/i.test(c));
          return kept.length ? kept.join(", ") + end : "";
        })
        .filter(Boolean)
        .join(" "),
    )
    .join("\n");
  return t.replace(/[ \t]{2,}/g, " ").replace(/ +([.,;:])/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
}
