import { describe, expect, test } from "bun:test";
import { capZoomForViewport, MIN_ZOOM_LAYOUT_WIDTH, zoomLevelsForViewport } from ".";

describe("zoom cap for small windows", () => {
  test("uses 100% up to the minimum layout width", () => {
    expect(MIN_ZOOM_LAYOUT_WIDTH).toBe(640);
    expect(capZoomForViewport(390)).toBe(1);
    expect(capZoomForViewport(639)).toBe(1);
    expect(capZoomForViewport(640)).toBe(1);
  });

  test("steps down one level at each width the layout needs", () => {
    expect(capZoomForViewport(800)).toBe(1.25);
    expect(capZoomForViewport(959)).toBe(1.25);
    expect(capZoomForViewport(960)).toBe(1.5);
    expect(capZoomForViewport(1119)).toBe(1.5);
    expect(capZoomForViewport(1120)).toBe(1.75);
    expect(capZoomForViewport(1920)).toBe(1.75);
  });

  test("missing width never clamps", () => {
    expect(capZoomForViewport(0)).toBe(1.75);
    expect(capZoomForViewport(Number.NaN)).toBe(1.75);
  });

  test("the settings slider only offers levels the current window fits", () => {
    expect(zoomLevelsForViewport(390, 1)).toEqual([1]);
    expect(zoomLevelsForViewport(477.5, 1.25)).toEqual([1]);
    expect(zoomLevelsForViewport(640, 1.25)).toEqual([1, 1.25]);
    expect(zoomLevelsForViewport(640, 1.5)).toEqual([1, 1.25, 1.5]);
    expect(zoomLevelsForViewport(822.86, 1.75)).toEqual([1, 1.25, 1.5, 1.75]);
    // A viewport that scaled itself with a now-too-large zoom still reports the
    // available cap from the unzoomed layout width.
    expect(zoomLevelsForViewport(460, 1.75)).toEqual([1, 1.25]);
  });
});
