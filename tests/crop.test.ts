import { describe, expect, it } from "vitest";
import { clampView, cropRect, outputSize, zoomAround, MAX_ZOOM } from "@/lib/crop";

const F = 300;

describe("photo crop maths", () => {
  it("at zoom 1, centred, a portrait photo gives its centre square", () => {
    const r = cropRect({ zoom: 1, x: 0, y: 0 }, 1000, 2000, F);
    expect(r.size).toBeCloseTo(1000);
    expect(r.sx).toBeCloseTo(0);
    expect(r.sy).toBeCloseTo(500);
  });

  it("dragging the image down shows its top", () => {
    const v = clampView({ zoom: 1, x: 0, y: 9999 }, 1000, 2000, F);
    expect(v.y).toBeCloseTo(150); // image is 600 tall in a 300 frame: 150 over at each edge
    expect(cropRect(v, 1000, 2000, F).sy).toBeCloseTo(0);
  });

  it("never lets an edge into the frame and caps zoom", () => {
    const v = clampView({ zoom: 10, x: -1e6, y: 1e6 }, 800, 600, F);
    expect(v.zoom).toBe(MAX_ZOOM);
    const r = cropRect(v, 800, 600, F);
    expect(r.sx + r.size).toBeLessThanOrEqual(800 + 1e-6);
    expect(r.sy).toBeGreaterThanOrEqual(0);
  });

  it("zooming at a point keeps that point still", () => {
    const w = 1200;
    const h = 900;
    const before = { zoom: 1, x: 0, y: 0 };
    const after = zoomAround(before, 2, 60, -40, w, h, F);
    // The source pixel under (60,-40) before and after.
    const at = (v: typeof before) => {
      const k = Math.max(F / w, F / h) * v.zoom;
      return [w / 2 + (60 - v.x) / k, h / 2 + (-40 - v.y) / k];
    };
    expect(at(after)[0]).toBeCloseTo(at(before)[0]);
    expect(at(after)[1]).toBeCloseTo(at(before)[1]);
  });

  it("saves at most 1024 px and never enlarges a small crop", () => {
    expect(outputSize(3000)).toBe(1024);
    expect(outputSize(412.4)).toBe(412);
  });
});
