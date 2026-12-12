import { describe, expect, it } from "vitest";
import { reconcileProfile, removeMentions } from "@/lib/ai/profile-consistency";
import { parseProfileResponse } from "@/lib/ai/tasks/profile-builder";

describe("reconcileProfile", () => {
  it("the beta tester's case: skin says no tattoos, accessories says forearm tattoo", () => {
    const { profile, fixes } = reconcileProfile({
      skin: "Light olive with warm undertone, small mole above the right corner of the upper lip, no visible tattoos",
      signature_accessories: "Thin gold chain necklace, forearm tattoo",
    });
    expect(profile.skin).toBe("Light olive with warm undertone, small mole above the right corner of the upper lip, no visible tattoos");
    expect(profile.signature_accessories).toBe("Thin gold chain necklace");
    expect(fixes).toEqual([{ field: "signature_accessories", removed: "forearm tattoo" }]);
  });

  it("empties accessories when the tattoo was all it had", () => {
    const { profile } = reconcileProfile({ skin: "Fair, no tattoos.", signature_accessories: "forearm tattoo" });
    expect(profile.signature_accessories).toBeUndefined();
  });

  it("moves a real mark from accessories into skin", () => {
    const { profile, fixes } = reconcileProfile({
      skin: "Light olive with warm undertone",
      signature_accessories: "Small gold hoop earrings; rose tattoo on left forearm",
    });
    expect(profile.signature_accessories).toBe("Small gold hoop earrings");
    expect(profile.skin).toBe("Light olive with warm undertone, rose tattoo on left forearm");
    expect(fixes).toEqual([{ field: "signature_accessories", removed: "rose tattoo on left forearm", movedTo: "skin" }]);
  });

  it("does not repeat a mark skin already describes", () => {
    const { profile } = reconcileProfile({
      skin: "Light olive, small rose tattoo on the inner left forearm",
      signature_accessories: "rose tattoo on forearm, silver septum ring",
    });
    expect(profile.skin).toBe("Light olive, small rose tattoo on the inner left forearm");
    expect(profile.signature_accessories).toBe("silver septum ring");
  });

  it("moves freckles and moles out of accessories too", () => {
    const { profile } = reconcileProfile({ skin: "Fair with cool undertone", signature_accessories: "freckles across the nose, black choker" });
    expect(profile.signature_accessories).toBe("black choker");
    expect(profile.skin).toBe("Fair with cool undertone, freckles across the nose");
  });

  it("takes a contradicted tattoo out of prose fields, keeping the rest of the sentence", () => {
    const { profile } = reconcileProfile({
      identity_line: "A young woman with chestnut hair, green eyes and a rose tattoo on her forearm. She has a slim build.",
      skin: "Light olive, no visible tattoos",
      distinctive_traits: "green eyes, forearm tattoo, dimples",
    });
    expect(profile.identity_line).toBe("A young woman with chestnut hair, green eyes. She has a slim build.");
    expect(profile.distinctive_traits).toBe("green eyes, dimples");
    expect(profile.skin).toBe("Light olive, no visible tattoos");
  });

  it("piercings: a field that says none wins over a stray septum ring", () => {
    const { profile } = reconcileProfile({ face: "Oval face, no piercings", signature_accessories: "septum ring, gold chain" });
    expect(profile.signature_accessories).toBe("gold chain");
    expect(profile.face).toBe("Oval face, no piercings");
  });

  it("leaves a consistent profile alone", () => {
    const p = {
      skin: "Light olive, rose tattoo on left forearm, no other tattoos",
      distinctive_traits: "rose tattoo on left forearm, green eyes",
      signature_accessories: "small gold hoop earrings",
    };
    expect(reconcileProfile(p)).toEqual({ profile: p, fixes: [] });
  });

  it("is applied when the model's reply is read", () => {
    const reply = '{"skin":"Fair, no visible tattoos","accessories":"forearm tattoo, silver rings","face":"oval"}';
    expect(parseProfileResponse(reply)).toEqual({ skin: "Fair, no visible tattoos", signature_accessories: "silver rings", face: "oval" });
  });
});

describe("removeMentions", () => {
  const tattoo = (s: string) => /tattoo/i.test(s);
  it("drops the smallest part: and-piece, then clause, then sentence", () => {
    expect(removeMentions("Rose tattoo and green eyes.", tattoo).text).toBe("Green eyes.");
    expect(removeMentions("Slim. A tattoo on her arm. Tall.", tattoo).text).toBe("Slim. Tall.");
    expect(removeMentions("Tall, tattooed arms, long legs", tattoo).text).toBe("Tall, long legs");
  });
});
