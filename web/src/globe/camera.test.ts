import { describe, expect, it } from "vitest";
import {
  CAMERA_DISTANCE,
  fitAltitude,
  GLOBE_RADIUS,
  globeTurn,
  OPENING_VIEW,
  SPHERE_FOV,
} from "./camera";

const projectedRadius = (altitude: number, height: number) => {
  const distance = GLOBE_RADIUS * (1 + altitude);
  const seen = Math.asin(GLOBE_RADIUS / distance);
  const focal = height / 2 / Math.tan((SPHERE_FOV * Math.PI) / 360);
  return Math.tan(seen) * focal;
};

describe("the globe's turn", () => {
  it("turns slowly by itself, the way Globe Album does", () => {
    const turn = globeTurn(false);
    expect(turn.autoRotate).toBe(true);
    expect(turn.autoRotateSpeed).toBe(0.38);
    expect(turn.transitionMs).toBe(650);
  });

  it("stops turning and stops easing under reduced motion", () => {
    const turn = globeTurn(true);
    expect(turn.autoRotate).toBe(false);
    expect(turn.autoRotateSpeed).toBe(0);
    expect(turn.transitionMs).toBe(0);
  });
});

describe("the globe's camera", () => {
  it("opens on the situations, out where the whole world shows", () => {
    expect(OPENING_VIEW.altitude).toBeGreaterThan(1);
    expect(OPENING_VIEW.altitude).toBeLessThan(CAMERA_DISTANCE.max / 100);
    expect(Math.abs(OPENING_VIEW.lat)).toBeLessThan(60);
  });

  it("keeps the globe in the frame and lets the wheel reach it", () => {
    expect(CAMERA_DISTANCE.min).toBeGreaterThan(100);
    expect(CAMERA_DISTANCE.max).toBeGreaterThan(CAMERA_DISTANCE.min);
    expect(CAMERA_DISTANCE.max).toBeLessThan(1000);
  });
});

describe("the globe's frame", () => {
  it("keeps the opening view on a wide desktop stage", () => {
    expect(fitAltitude(1440, 700)).toBe(OPENING_VIEW.altitude);
  });

  it("pulls back on a phone so the whole sphere fits the narrow stage", () => {
    const width = 425;
    const height = 680;
    const altitude = fitAltitude(width, height);
    expect(altitude).toBeGreaterThan(OPENING_VIEW.altitude);
    expect(2 * projectedRadius(altitude, height)).toBeLessThan(width);
  });

  it("pulls back on a short stage so the sphere fits its height", () => {
    const height = 380;
    const altitude = fitAltitude(1440, height);
    expect(2 * projectedRadius(altitude, height)).toBeLessThan(height);
  });

  it("keeps the fitted view inside the wheel's reach", () => {
    const altitude = fitAltitude(320, 900);
    expect(GLOBE_RADIUS * (1 + altitude)).toBeLessThanOrEqual(
      CAMERA_DISTANCE.max,
    );
  });

  it("holds the opening view while the stage has no size yet", () => {
    expect(fitAltitude(0, 0)).toBe(OPENING_VIEW.altitude);
  });
});
