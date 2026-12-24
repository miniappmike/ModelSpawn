/**
 * The owner's rule for every prompt the image model reads: it only describes the shot. The writers are told so, and
 * these two functions make sure of it: `describeOnly` for a written (or older saved) prompt, `onlyWhatSheHas` for the
 * words read from her sheets. Pure, so the server and the tests share them.
 */

/** A labelled list of things to leave out, up to the next blank line, the next LABEL: line, or the end. */
const LIST_SECTION =
  /(^|\n|[.!?][ \t]+)[ \t]*(?:EXCLUSIONS?|EXCLUDED?|NEGATIVES?(?: PROMPTS?)?|AVOID|(?:DO NOT|DON['’]T) INCLUDE|LEAVE OUT)[ \t]*:[\s\S]*?(?=\n[ \t]*\n|\n[ \t]*[A-Z][A-Z ,&]{2,40}:|(?<=[.!?])[ \t]+[A-Z][A-Z ,&]{2,40}:|$)/g;
/** The same labels in ordinary case, only where they start a line ("Exclusions: ..."). */
const LIST_LINE = /(^|\n)[ \t]*(?:exclusions?|negatives?(?: prompts?)?|avoid|do not include|leave out)[ \t]*:[^\n]*/gi;

/** Things only ever named to keep them out of the picture. */
const JUNK =
  /\b(?:watermarks?|captions?|stickers?|overlays?|app buttons?|logos?|brand names?|text|lettering|garbled|gibberish|made-up|smoothing|airbrush\w*|retouch\w*|glossy|waxy|plastic|filters?|CGI|render(?:ed|ing)?|tattoos?|piercings?|freckles?|moles?)\b/i;
/** Her own traits: "no curly hair", "no brown eyes", "no heavily made-up face". Her sheets already show them. */
const TRAIT = /\b(?:hair|eyes|make-?up|face|figure|body|skin)\b/i;
const NEGATIVE = /^(?:(?:and|or|but|with)\s+)*(?:no|never|avoid|do not|don['’]t)\s/i;

/**
 * Takes the "no watermarks, no glossy, waxy or plastic skin" clauses out of a sentence, and the whole sentence when
 * nothing else is in it. Plain facts stay ("She wears no shoes.", "No one else is on the beach.").
 */
function withoutNegatives(sentence: string): string {
  const end = /[.!?]\s*$/.exec(sentence)?.[0].trim() ?? "";
  const parts = sentence.replace(/[.!?]\s*$/, "").split(/([,;]\s+)/);
  let out = "";
  let dropping = false;
  let changed = false;
  for (let i = 0; i < parts.length; i += 2) {
    const clause = parts[i];
    const negative = NEGATIVE.test(clause.trim()) && (JUNK.test(clause) || TRAIT.test(clause));
    // The tail of a dropped list: "no glossy, waxy or plastic skin", "no watermarks, captions or stickers".
    const tail: boolean = dropping && JUNK.test(clause) && clause.trim().split(/\s+/).length <= 5;
    dropping = negative || tail;
    if (dropping) changed = true;
    else out += (out ? parts[i - 1] : "") + clause;
  }
  if (!changed) return sentence;
  out = out.trim();
  return out && out.charAt(0).toUpperCase() + out.slice(1) + end;
}

/** A written prompt with its exclusion lists and "no ..." lines taken out; everything that describes the shot stays. */
export function describeOnly(text: string): string {
  const t = String(text ?? "")
    .replace(LIST_SECTION, (_m, before: string) => before.trimEnd())
    .replace(LIST_LINE, "$1")
    // The heading her look had in prompts saved before December 24.
    .replace(/\bHER LOOK \(fixed, the same in every image\):/g, "Her look:");
  return t
    .split("\n")
    .map((line) =>
      line
        // Quoted words are what a sign or shirt in the shot says ("NO SMOKING."), so a line keeps its quotes whole.
        .split(/(?<=[.!?])\s+(?=(?:[^"“”]*["“][^"“”]*["”])*[^"“”]*$)/)
        .map(withoutNegatives)
        .filter((s, i, all) => s || all.length === 1)
        .join(" "),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const MARK = "(?:freckles?|freckling|moles?|marks?|scars?|birthmarks?|beauty (?:marks?|spots?)|blemish(?:es)?|tattoos?|piercings?|spots?)";
/** The rest of a list that began with "no": "no freckles, moles or marks" reads as three clauses. */
const LIST_REST = new RegExp(`^(?:(?:and|or|nor)\\s+)?(?:(?:visible|other|obvious|notable|distinct)\\s+)*${MARK}(?:\\s+(?:and|or|nor)\\s+(?:visible\\s+|other\\s+)?${MARK})*$`, "i");
const LACKS = /^(?:(?:and|or|but|with)\s+)*(?:no|not|without|free (?:of|from)|lacking|lacks|zero)\b/i;
const LACKS_LATER = /\s+(?:(?:and|but|with)\s+)?(?:has\s+)?(?:no|without|free (?:of|from)|lacking)\s+(?=\S).*$/i;

/**
 * What a sheet reading says she has. "Clear complexion, no visible freckles, moles or marks" becomes "clear
 * complexion": naming what she lacks makes the image model add some.
 */
export function onlyWhatSheHas(text: string | undefined): string {
  let lacking = false;
  let out = "";
  for (const m of String(text ?? "").matchAll(/([^,;.]+)([,;.]*\s*)/g)) {
    const clause = m[1].trim();
    if (!clause) continue;
    if (LACKS.test(clause) || (lacking && LIST_REST.test(clause))) {
      lacking = true;
      continue;
    }
    const kept = clause.replace(LACKS_LATER, "").trim();
    lacking = kept !== clause;
    if (kept) out += kept + (m[2] || "");
  }
  return out.replace(/[\s,;.]+$/, "").trim();
}
