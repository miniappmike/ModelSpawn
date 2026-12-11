import { describe, expect, it } from "vitest";
import { clampView, cropRect, fitFrame, outputSize, zoomAround, MAX_ZOOM } from "@/lib/crop";

const F = { fw: 300, fh: 300 };

describe("photo crop maths", () => {
  it("at zoom 1, centred, a portrait photo gives its centre square", () => {
    const r = cropRect({ zoom: 1, x: 0, y: 0 }, 1000, 2000, F);
    expect(r.sw).toBeCloseTo(1000);
    expect(r.sh).toBeCloseTo(1000);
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
    expect(r.sx + r.sw).toBeLessThanOrEqual(800 + 1e-6);
    expect(r.sy).toBeGreaterThanOrEqual(0);
  });

  it("zooming at a point keeps that point still", () => {
    const w = 1200;
    const h = 900;
    const before = { zoom: 1, x: 0, y: 0 };
    const after = zoomAround(before, 2, 60, -40, w, h, F);
    const at = (v: typeof before) => {
      const k = Math.max(F.fw / w, F.fh / h) * v.zoom;
      return [w / 2 + (60 - v.x) / k, h / 2 + (-40 - v.y) / k];
    };
    expect(at(after)[0]).toBeCloseTo(at(before)[0]);
    expect(at(after)[1]).toBeCloseTo(at(before)[1]);
  });

  it("a 3:4 frame on a landscape photo crops a 3:4 slice", () => {
    const f = fitFrame(3 / 4, 360, 1000);
    expect(f.fw).toBeCloseTo(360);
    expect(f.fh).toBeCloseTo(480);
    const r = cropRect({ zoom: 1, x: 0, y: 0 }, 1600, 900, f);
    expect(r.sh).toBeCloseTo(900);
    expect(r.sw).toBeCloseTo(675);
    expect(r.sx).toBeCloseTo((1600 - 675) / 2);
  });

  it("the original shape at zoom 1 keeps the whole photo", () => {
    const f = fitFrame(1600 / 900, 360, 400);
    const r = cropRect({ zoom: 1, x: 0, y: 0 }, 1600, 900, f);
    expect(r.sx).toBeCloseTo(0);
    expect(r.sy).toBeCloseTo(0);
    expect(r.sw).toBeCloseTo(1600);
    expect(r.sh).toBeCloseTo(900);
  });

  it("caps the longest side and never enlarges a small crop", () => {
    expect(outputSize(3000, 3000)).toEqual({ width: 1024, height: 1024 });
    expect(outputSize(3000, 4000, 2048)).toEqual({ width: 1536, height: 2048 });
    expect(outputSize(412.4, 300)).toEqual({ width: 412, height: 300 });
  });
});
