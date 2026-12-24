/**
 * Group photo: two to four of the person's characters together in one new image. Each character's references come in
 * a block of @image tags; the person's own creative direction sets the scene and is followed closely. Pure, so the
 * server and the tests share it.
 */
import { fence, joinTags, REALISM_FIX, TEXT_SHORT } from "./rules";
import type { Anchors } from "./identity";
import { describeOnly, onlyWhatSheHas } from "./facts";

export const MIN_GROUP = 2;
export const MAX_GROUP = 4;
/** Room the identity blocks and rules need; the direction gets the rest of the provider's prompt limit. */
export const MAX_DIRECTION = 1500;

export interface GroupMember {
  name: string;
  /** What each of her images is ("a close-up of her face from the front"), in @image order. */
  roles: string[];
  anchors: Anchors | null;
}

const short = (s: string | undefined, n: number) => onlyWhatSheHas(s).replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, n);

/** The prompt. Members' images are sent in order, so member 1 is @image1.., member 2 follows, and so on. */
export function groupPhotoPrompt(members: GroupMember[], direction: string, o: { real?: boolean } = {}): string {
  const n = members.length;
  let at = 1;
  const blocks = members.map((m, i) => {
    const tags = m.roles.map(() => "@image" + at++);
    const name = fence(m.name).replace(/\s+/g, " ").trim().slice(0, 40) || `Person ${i + 1}`;
    const roles = tags.map((t, k) => `${t} is ${m.roles[k]}`).join(", ");
    const a = m.anchors;
    const look = a
      ? [a.hair && `hair: ${short(a.hair, 100)}`, a.face && `face: ${short(a.face, 140)}`, (a.mid || a.upper) && `build: ${short([a.upper, a.mid].filter(Boolean).join("; "), 140)}`].filter(Boolean).join("; ")
      : "";
    return `PERSON ${i + 1}, ${name}: ${joinTags(tags)} (${roles}). ${name}'s exact face, hair, skin and body proportions come from ${tags.length > 1 ? "these" : "this"}.${look ? ` ${name}'s look: ${look}.` : ""}`;
  });

  const d = describeOnly(fence(direction)).replace(/\s+/g, " ").trim().slice(0, MAX_DIRECTION);
  const scene = d
    ? `The scene: ${d.replace(/\.?$/, ".")}`
    : "The scene: a natural, candid photo of them together, like friends posing for a phone photo on a night out, each in a stylish outfit that suits the setting.";

  const head = `A single new photograph of exactly ${n} women together in one scene: ${joinTags(members.map((m, i) => fence(m.name).trim().slice(0, 40) || `Person ${i + 1}`))}. Each woman's reference images show only her, and each woman looks exactly like her own references. Every person is clearly visible with her face shown, and they are the only people in the photo.`;

  const rules = [
    "They are all adult women.",
    "Each woman has her own identical face, hair, skin and body at its real scale, distinct from the others.",
    "The references give only the people: each woman wears what the scene describes, or an outfit that suits it.",
    "Light, colour and perspective are consistent across everyone, at true relative scale.",
    o.real === false ? "The look, light and style are as the scene describes." : REALISM_FIX.quality,
    TEXT_SHORT,
    "Each woman's tattoos and piercings are only those in her own references.",
  ];
  return [head, blocks.join("\n"), scene, rules.join(" ")].join("\n\n");
}
