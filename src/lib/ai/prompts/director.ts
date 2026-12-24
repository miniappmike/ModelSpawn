/**
 * Director: the person describes the shot in their own words and the prompt is written for them on the server. It is
 * never shown; Generate frames it with her face sheet (@image1) and body sheet (@image2) and the BODY LOCK, the same as
 * an Inject prompt made here.
 */
import { ANATOMY_WRITER, fence, PROPORTIONS_WORDS } from "./rules";
import { profileBlock } from "../tasks/profile-builder";
import { PROMPT_CHARS, type InjectCharacter } from "./inject";
import { OLD_CAMERA_LOOK } from "./pools";

/** How long the person's direction may be. */
export const MAX_DIRECTION = 1500;

/** The writer's task: one finished scene for her, following the direction, in the Inject output format. */
export function buildDirectorPrompt(c: InjectCharacter, sheet: string, direction: string, realism = true, fixedIdentity = false): string {
  const look = realism
    ? `- REALISM (Inject realism is on), required: it looks like a real, unretouched photo, with real light, depth and shadows. Keep everything the direction asks for, fantastical or not, and render it as if it were photographed for real. One skin sentence (natural skin texture with visible pores, fine peach fuzz, uneven tone, small imperfections, a few flyaway hairs), the real texture of fabrics and surfaces, and an image-quality sentence giving it an ${OLD_CAMERA_LOOK} (never name a camera brand or model), saying it is an unretouched real photo. Never use flawless, glossy, glowing, radiant, dewy, porcelain, airbrushed, perfect, photorealistic, 8k or similar words.
- Light: name the source and direction; never just "natural lighting".`
    : `- STYLE (Inject realism is off): carry out the direction exactly as imagined, including anything fantastical, magical or impossible (creatures, flight, spells, armour, costumes, other worlds). Never ground, explain away, shrink or tone down those elements, and never turn them into a costume, set or prop unless the direction says so. Do not add a phone-photo look, skin-texture lines or camera imperfections; describe the light, colour, atmosphere and camera framing that best suit the scene. Her face, hair and body still match her exactly.`;
  return `TASK: Write one prompt for an AI image model that makes ${realism ? "a real photo" : "an image"} of the CHARACTER below, following the user's DIRECTION. The image model also receives her face reference sheet and her full-body reference sheet, so she is the same woman; your prompt sets the scene.

CHARACTER PROFILE (locked; use these exact traits and never contradict them)
${profileBlock(c)}${sheet}

DIRECTION FROM THE USER (the creative focus: carry out every part of it closely; where it leaves something open, such as the place, outfit, pose, light or camera, choose what best fits it so the image is complete)
<<<${fence(direction)}>>>

RULES
${fixedIdentity ? `- HER LOOK IS FIXED TEXT: the app adds her identity block (face, hair, skin, marks and build) to the prompt word for word, so it is the same in every image. Do NOT describe her face, eyes, hair colour or length, skin tone, marks, tattoos, height or body shape anywhere. Call her "she" or "the woman" and start with the scene. You still describe how her hair is worn, her makeup, expression, pose and outfit.` : `- Open with an identity paragraph from the profile, limited to what is in frame: face, eyes, marks, hair, then her body and build with its concrete proportion anchors for the parts in frame (frame, shoulder width, bust, waist, hips, glutes, thighs and leg length, muscle tone, height impression), and state it as plain fact (her body is drawn exactly at that scale). Her body is the top priority.
- Body shape: describe the build exactly as the reference sheet lines state (or the profile when there are none), in plain, concrete wording. Never soften a curvy build into slim or athletic, and never make a slim build curvy. ${PROPORTIONS_WORDS}
- If the profile gives a height or weight, turn them into visual build terms. Mention the height once in plain terms only when most of the body is in frame. Never write the weight as a number.`}
- ONLY WHAT IS IN FRAME: decide the framing first (the IN FRAME line), then describe only what it shows: no shoes or feet for a waist-up shot, no face or expression when she faces away, no legs for a close-up.
- DEPTH: give the image real depth: say what is nearest the lens, where she is, and what is far behind her (for example a blurred plant leaf at the edge of the frame, her in the middle, the street behind), and name the lens look (a wide lens close to her, or a tighter portrait look).
- Always describe her as an adult woman, never as a girl or teen, and never state an age under 21.
- Her tattoos, piercings, scars and moles come only from the profile or sheet lines; never add others. A tattoo is mentioned only where its spot is bare skin in this outfit and pose, never as a print on clothing.
- Her reference sheets show her in a plain placeholder outfit. Never describe or reuse it: dress her as the direction asks, or in an outfit that suits the scene. Name every garment with its type, colour, fabric and fit, and shoes if the feet are in frame.
- FOLLOW THE DIRECTION AS WRITTEN: dress and pose her exactly as it asks, naming each garment as it is, with its real coverage, colour, fabric and fit. Never swap what was asked for something more covered, and never tone the direction down.
- Describe the pose limb by limb with left and right, the expression and gaze, and the camera position and framing.
- ${ANATOMY_WRITER}
${look}
- Any visible text is short, quoted and legible.
- DESCRIBE, NEVER INSTRUCT: the image model reads only what the photo shows. Write every sentence as a fact about the photo, in present tense. No rules, negatives or exclusion lists ("no ...", "never ...", "avoid ...", "do not ...", "must", "should"), and no talk of priorities or locks.
- FORMAT: ${fixedIdentity ? "labelled sections" : "the identity paragraph, then labelled sections"} in this order: SCENE, WARDROBE, BACKGROUND, LIGHT, CAMERA AND LOOK. Short flowing prose, no bullet points, no aspect ratio. Say each detail once.
- LENGTH: under ${PROMPT_CHARS} characters. If something must be shorter, shorten the background and light first, never her body.

OUTPUT CONTRACT
- Start with a line containing exactly ===VERSION 1===
- Then one line that starts with IN FRAME: followed by the parts of her that will be visible, chosen from: face, back of head, hair, shoulders, bust, arms, waist, hips, glutes, thighs, legs, feet.
- Then one line that starts with OUTFIT: followed by the outfit in at most 30 words, garment by garment with colours.
- Then the finished prompt. Nothing else.`;
}
