import { UserFacingError } from "@/lib/errors";

// A sentence that opens by saying no ("I can't…", "Sorry, I'm not able to…"). Only the opening counts, so a prompt that
// quotes someone ("the barista says I can't help you") is never taken for one.
const SAYS_NO =
  /^(?:(?:sorry|unfortunately|apologies)[,!.]?\s+)?(?:I(?:['’]m| am) (?:not able|unable|not going)|I can(?:['’]|no)t|I (?:won['’]t|will not|must decline|have to decline)|I['’]m sorry,? but|I apologi[sz]e,? but)\b/i;
// ...about the job itself (writing, helping, making), not about a detail it can't see.
const THE_JOB = /\b(?:write|help|create|produce|recreate|recreating|generate|assist|provide|fulfil|comply|do that|this (?:prompt|request|task))/i;
// "...can't make out the logo, so I'll describe a plain tee": the model notes a gap and then does the work anyway.
const GOES_ON = /\b(?:but|so|instead|however)\b[^.!?]{0,100}?\b(?:I['’]ll|I will|I['’]m going to|the prompt)\b/i;
// "Here's the prompt" anywhere in the opening means the work follows.
const HERE_IT_IS = /\b(?:here(?:['’]s| is| are)|below (?:is|are))\b[^.!?\n]{0,40}\bprompts?\b/i;

/**
 * A provider's filter that stops a reply partway writes its error into the text ("...turns toward the lens,Inappropriate
 * input/output rejected for security reasons"). What came before it is half a prompt, so the whole reply is a decline.
 */
const FILTER_CUT = /\binappropriate (?:input|output|content)(?:\s*\/\s*(?:input|output))? rejected\b|\brejected for security reasons\b/i;
export const cutByFilter = (text: string) => FILTER_CUT.test(text);

/**
 * Whether the text model declined instead of doing the task ("I'm not able to write this prompt..."). A refusal must
 * never be used as a result: the app would wrap it in her identity and realism lines and the image model would invent an
 * unrelated picture. Looks only at the opening, where a refusal always sits; a JSON or list answer is never one.
 *
 * Polite notes before the work ("I can't identify who this is, but here is a prompt that will help...") are not
 * refusals: treating them as one stopped good replies and showed the "declined" error at random (December 2026).
 * `partial` is for text still arriving: only finished sentences are judged, so "I can't identify her," isn't cut off
 * before its "but here's the prompt" arrives.
 */
export function looksLikeRefusal(text: string, opts: { partial?: boolean } = {}): boolean {
  const t = String(text).trim();
  if (cutByFilter(t)) return true;
  if (/^[{[]/.test(t)) return false;
  const head = t.slice(0, 600);
  if (HERE_IT_IS.test(head)) return false;
  const sentences = head.split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/\s+/g, " ").trim());
  // While streaming, the last piece may be a sentence that isn't finished yet.
  if (opts.partial && !/[.!?]\s*$/.test(head)) sentences.pop();
  return sentences.some((s) => {
    const m = SAYS_NO.exec(s);
    if (!m) return false;
    const rest = s.slice(m[0].length);
    return THE_JOB.test(rest.slice(0, 140)) && !GOES_ON.test(rest);
  });
}

export const DECLINED_MESSAGE =
  "The text model declined to write a prompt for this photo, so nothing was made and nothing was charged. Try a different target photo, or a different text model on the API keys page.";

/** The model answered with a refusal. Caught where a second model can take over; otherwise shown as is. */
export class ModelDeclinedError extends UserFacingError {
  constructor() {
    super(DECLINED_MESSAGE);
    this.name = "ModelDeclinedError";
  }
}
