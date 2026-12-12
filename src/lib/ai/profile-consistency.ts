/**
 * Makes an auto-filled character profile agree with itself before it is saved. Most people never read the whole
 * profile, and every field goes into every image prompt, so one stray phrase ("Signature accessories: forearm tattoo"
 * next to "Skin: no visible tattoos") puts a tattoo on a character who has none.
 *
 * Two rules, applied in order:
 *   1. Each thing lives in its own field. Accessories are things she wears; tattoos, freckles, moles, scars and
 *      birthmarks are marks on her skin. A mark found in accessories is taken out there and, unless the skin field
 *      already covers it or says she has none, added to the skin field.
 *   2. Fields can't contradict each other. When any field says she has no tattoos (or no piercings), every mention of
 *      a tattoo (or piercing) elsewhere is taken out. The denial wins because the profile's own rule is "if you are not
 *      sure something is there, leave it out", and a contradiction means the model wasn't sure.
 * Pure, so the tests can run it.
 */
import type { CharacterProfile, ProfileKey } from "@/lib/characters";

const TATTOO = /\btattoo(?:s|ed)?\b/i;
const PIERCING =
  /\bpiercings?\b|\bpierced\b|\bseptum\b|\b(?:nose|nostril|lip|eyebrow|brow|navel|belly(?: button)?|tongue) (?:ring|stud|hoop|bar)s?\b|\blabret\b|\bhelix\b|\bear(?:ring|stud)s?\b|\bear studs?\b/i;
/** Marks on the skin that never belong in accessories. */
const SKIN_MARK = /\btattoo(?:s|ed)?\b|\bfreckl(?:e|es|ed|ing)\b|\bmoles?\b|\bscars?\b|\bbirthmarks?\b|\bbeauty (?:mark|spot)s?\b|\bstretch marks?\b/i;

/** "no visible tattoos", "without tattoos", "free of tattoos", "tattoo-free", "untattooed"; not "no other tattoos". */
const NO_TATTOO =
  /\b(?:no|without|free of|zero|lacks?|lacking)\b(?![^,;.]*\b(?:other|additional|further|more)\b)[^,;.]{0,30}\btattoos?\b|\btattoo[- ]free\b|\bun-?tattooed\b|\btattoos?\s*:\s*none\b|\bnot tattooed\b/i;
const NO_PIERCING =
  /\b(?:no|without|free of|zero|lacks?|lacking)\b(?![^,;.]*\b(?:other|additional|further|more)\b)(?:\s+visible)?\s+piercings\b|\bpiercings?\s*:\s*none\b|\bnot pierced\b|\bunpierced\b(?!\s+(?:ears?|nose|lips?|brows?|navel))/i;

const KEYS: ProfileKey[] = ["identity_line", "face", "hair", "skin", "body", "distinctive_traits", "signature_accessories"];

export interface ProfileFix {
  field: ProfileKey;
  removed: string;
  movedTo?: ProfileKey;
}

/** Splits a list-like field ("a, b; c") into items, keeping sentences whole when there are no commas. */
function items(text: string): string[] {
  return text
    .split(/\s*[;,]\s*|(?<=[.!?])\s+|\s*\n+\s*/)
    .map((s) => s.trim().replace(/[.!?]+$/, "").trim())
    .filter(Boolean);
}

const tidy = (s: string) =>
  s
    .replace(/\s+([,;.!?])/g, "$1")
    .replace(/([,;])\s*(?=[,;.!?]|$)/g, "")
    .replace(/^[\s,;]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();

/**
 * Takes the parts of `text` that `hit` out, the smallest part at a time: an "and / with" piece of a clause, then the
 * clause, then the sentence. "Chestnut hair, green eyes and a rose tattoo on her forearm." loses only "and a rose
 * tattoo on her forearm". Returns what is left and the parts it took out.
 */
export function removeMentions(text: string, hit: (part: string) => boolean): { text: string; removed: string[] } {
  const removed: string[] = [];
  const lines = text.split("\n").map((line) => {
    const sentences = line.split(/(?<=[.!?])\s+/).map((sentence) => {
      if (!hit(sentence)) return sentence;
      const end = /[.!?]+$/.exec(sentence)?.[0] ?? "";
      const body = sentence.slice(0, sentence.length - end.length);
      // Clauses with their separators kept: ["a", ", ", "b", "; ", "c"].
      const clauses = body.split(/(\s*[,;]\s*)/);
      for (let i = 0; i < clauses.length; i += 2) {
        if (!hit(clauses[i])) continue;
        const parts = clauses[i].split(/(\s+(?:and|with|plus)\s+)/i);
        const keep: string[] = [];
        for (let j = 0; j < parts.length; j += 2) {
          if (hit(parts[j])) {
            removed.push(parts[j].trim());
            continue;
          }
          keep.push(keep.length ? parts[j - 1] ?? " and " : "", parts[j]);
        }
        clauses[i] = keep.join("");
      }
      // Drop separators left next to an emptied clause.
      const out: string[] = [];
      for (let i = 0; i < clauses.length; i += 2) {
        if (!clauses[i].trim()) continue;
        if (out.length) out.push(clauses[i - 1]);
        out.push(clauses[i]);
      }
      const joined = tidy(out.join(""));
      if (!joined) return "";
      const fixed = /^[A-Z]/.test(sentence) ? joined[0].toUpperCase() + joined.slice(1) : joined;
      return fixed + end;
    });
    return sentences.filter(Boolean).join(" ");
  });
  return { text: lines.filter((l) => l.trim()).join("\n").trim(), removed };
}

/** Every phrase of the profile, field by field, for checking what the fields say. */
const phrases = (p: CharacterProfile, k: ProfileKey) => (p[k] ? items(p[k]!) : []);

/** True when any field of `p` says she has none of the thing. */
function denies(p: CharacterProfile, no: RegExp): boolean {
  return KEYS.some((k) => phrases(p, k).some((s) => no.test(s)));
}

/** The words that make two mark descriptions the same ("small rose tattoo on left forearm" ~ "forearm tattoo"). */
const sameMark = (skin: string, item: string) => {
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const a = words(skin);
  const b = [...words(item)].filter((w) => !["small", "tiny", "large", "visible", "left", "right", "inner", "outer", "upper", "lower"].includes(w));
  return b.length > 0 && b.every((w) => a.has(w));
};

/** Applies both rules. Returns the fixed profile and a list of what changed (for logs and tests). */
export function reconcileProfile(input: CharacterProfile): { profile: CharacterProfile; fixes: ProfileFix[] } {
  const p: CharacterProfile = { ...input };
  const fixes: ProfileFix[] = [];
  const set = (k: ProfileKey, v: string) => {
    if (v.trim()) p[k] = v.trim();
    else delete p[k];
  };

  // 1. Marks out of accessories, into skin.
  if (p.signature_accessories) {
    const acc = items(p.signature_accessories);
    const marks = acc.filter((s) => SKIN_MARK.test(s));
    if (marks.length) {
      set("signature_accessories", acc.filter((s) => !SKIN_MARK.test(s)).join(", "));
      for (const m of marks) {
        const deniedInSkin = (TATTOO.test(m) && NO_TATTOO.test(p.skin ?? "")) || NO_TATTOO.test(m);
        const covered = !!p.skin && sameMark(p.skin, m);
        if (deniedInSkin || covered) {
          fixes.push({ field: "signature_accessories", removed: m });
        } else {
          set("skin", p.skin ? `${p.skin.replace(/[.\s]+$/, "")}, ${m}` : m);
          fixes.push({ field: "signature_accessories", removed: m, movedTo: "skin" });
        }
      }
    }
  }

  // 2. No contradictions: a field that says "no tattoos" / "no piercings" wins over mentions elsewhere.
  for (const [word, no] of [
    [TATTOO, NO_TATTOO],
    [PIERCING, NO_PIERCING],
  ] as const) {
    if (!denies(p, no)) continue;
    for (const k of KEYS) {
      if (!p[k]) continue;
      const { text, removed } = removeMentions(p[k]!, (part) => word.test(part) && !no.test(part));
      if (!removed.length) continue;
      set(k, text);
      for (const r of removed) fixes.push({ field: k, removed: r });
    }
  }

  return { profile: p, fixes };
}
