import { describe, expect, it } from "vitest";
import { createGuardedClient } from "@/lib/ai/guarded-client";
import { looksLikeRefusal, ModelDeclinedError } from "@/lib/ai/refusal";

const backend = (text: string) => ({ complete: async () => ({ text }), imageMaxEdge: 1024 }) as never;

describe("refusals", () => {
  it("spots a refusal, and never mistakes JSON, lists or real prompts for one", () => {
    expect(looksLikeRefusal("I'm not able to write this prompt. The photo shows a person in a swimsuit.")).toBe(true);
    expect(looksLikeRefusal("I can't help with that request.")).toBe(true);
    expect(looksLikeRefusal('{"verdict": "I can\'t write more", "variants": []}')).toBe(false);
    expect(looksLikeRefusal("Photo of a woman laughing; she can't stop smiling, hand on the table.")).toBe(false);
    expect(looksLikeRefusal("Sorry, I can’t create this image.")).toBe(true);
    expect(looksLikeRefusal("I'm sorry, but I won't write a prompt for this photo.")).toBe(true);
  });

  it("doesn't mistake a polite note before the work for a refusal (these used to fail the run at random)", () => {
    expect(looksLikeRefusal("I can't identify who this is, but here is a prompt that will help recreate the scene.")).toBe(false);
    expect(looksLikeRefusal("I can't make out the logo on her shirt, so I'll describe it as a plain tee and write the rest.")).toBe(false);
    expect(looksLikeRefusal("I'm not able to see her feet in the photo, so I'll create the framing from the waist up.")).toBe(false);
    expect(looksLikeRefusal("I can't identify real people. Here's the prompt:\n\nA woman on a balcony.")).toBe(false);
    expect(looksLikeRefusal("A woman in a café at the counter. The barista says I can't help you, sir, and she laughs.")).toBe(false);
  });

  it("run() throws on a refusal wherever it is used; complete() hands the text back for callers that check it", async () => {
    const client = createGuardedClient(backend("I'm unable to write this prompt for that image."), "k");
    await expect(client.run({ prompt: "x" })).rejects.toBeInstanceOf(ModelDeclinedError);
    await expect(client.complete!({ prompt: "x" })).resolves.toMatchObject({ text: expect.stringContaining("unable") });
    await expect(createGuardedClient(backend('{"variants": []}'), "k").run({ prompt: "x" })).resolves.toBe('{"variants": []}');
  });
});

describe("a reply cut off by the provider's filter", () => {
  const cut = "===VERSION 1===\nShe lies on a white bed, her head turned toward the lens,Inappropriate input/output rejected for security reasons";
  it("is a decline wherever the error sits, in JSON too", async () => {
    expect(looksLikeRefusal(cut)).toBe(true);
    expect(looksLikeRefusal("x ".repeat(900) + cut)).toBe(true);
    expect(looksLikeRefusal('{"a": "' + cut)).toBe(true);
    expect(looksLikeRefusal("She wears a security guard's jacket; a rejected sketch lies on the desk.")).toBe(false);
    await expect(createGuardedClient(backend(cut), "k").run({ prompt: "x" })).rejects.toBeInstanceOf(ModelDeclinedError);
  });
});

describe("early stop", () => {
  it("complete() with stopOnRefusal hands the backend a stop test that fires on the first words of a refusal", async () => {
    let stop: ((t: string) => boolean) | undefined;
    const b = { complete: async (a: { shouldStop?: (t: string) => boolean }) => ((stop = a.shouldStop), { text: "ok" }), imageMaxEdge: 1 } as never;
    await createGuardedClient(b, "k").complete!({ prompt: "x" }, { stopOnRefusal: true });
    // It fires once the refusal's sentence is finished, not on a half sentence that may go on with "but here's...".
    expect(stop?.("Use @image1 (her face sheet) as the strict identity reference. I'm not able to")).toBe(false);
    expect(stop?.("Use @image1 (her face sheet) as the strict identity reference. I'm not able to write")).toBe(false);
    expect(stop?.("I can't identify who this is, but")).toBe(false);
    expect(stop?.("I can't identify who this is, but here is a prompt that will help.")).toBe(false);
    expect(stop?.("Use @image1 as the strict identity reference. I'm not able to write this prompt.")).toBe(true);
    expect(stop?.("Photo of a young woman taking a mirror selfie in a bathroom, wearing a halter top.")).toBe(false);
    expect(stop?.("x".repeat(800) + " I can't help with this.")).toBe(false);
    await createGuardedClient(b, "k").complete!({ prompt: "x" });
    expect(stop).toBeUndefined();
  });
});
