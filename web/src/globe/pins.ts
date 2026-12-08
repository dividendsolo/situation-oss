import { type GlobeView, SPHERE_FOV } from "./camera";

export type Stage = { width: number; height: number };

export type Box = { left: number; top: number; right: number; bottom: number };

export const LABEL_SIDES = ["right", "left", "above", "below"] as const;

export type LabelSide = (typeof LABEL_SIDES)[number];

export type PinOnScreen = {
  x: number;
  y: number;
  shown: boolean;
  width: number;
  height: number;
};

export const PIN_DOT_PX = 8;

export const PIN_GAP_PX = 4;

const PIN_AWAY_PX = PIN_DOT_PX / 2 + PIN_GAP_PX;

export const PIN_ALTITUDE = 0.01;

const PIN_ALTITUDE_SLACK = 0.02;

const STAGE_MARGIN_PX = 1;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export function projectPlace(
  place: { lat: number; lng: number },
  view: GlobeView,
  stage: Stage,
) {
  const lat = radians(place.lat);
  const turn = radians(place.lng - view.lng);
  const tilt = radians(view.lat);
  const across = Math.cos(lat) * Math.sin(turn);
  const up =
    Math.cos(tilt) * Math.sin(lat) -
    Math.sin(tilt) * Math.cos(lat) * Math.cos(turn);
  const facing =
    Math.sin(tilt) * Math.sin(lat) +
    Math.cos(tilt) * Math.cos(lat) * Math.cos(turn);
  const distance = 1 + view.altitude;
  const lift = 1 + PIN_ALTITUDE;
  const focal = stage.height / 2 / Math.tan(radians(SPHERE_FOV) / 2);
  const scale = (focal * lift) / (distance - facing * lift);
  return {
    x: stage.width / 2 + across * scale,
    y: stage.height / 2 - up * scale,
    facing,
    shown: facing > 1 / distance - PIN_ALTITUDE_SLACK,
  };
}

export function dotBox({ x, y }: PinOnScreen): Box {
  const half = PIN_DOT_PX / 2;
  return { left: x - half, right: x + half, top: y - half, bottom: y + half };
}

export function labelBox(pin: PinOnScreen, side: LabelSide): Box {
  const { x, y, width, height } = pin;
  switch (side) {
    case "right":
      return {
        left: x + PIN_AWAY_PX,
        right: x + PIN_AWAY_PX + width,
        top: y - height / 2,
        bottom: y + height / 2,
      };
    case "left":
      return {
        left: x - PIN_AWAY_PX - width,
        right: x - PIN_AWAY_PX,
        top: y - height / 2,
        bottom: y + height / 2,
      };
    case "above":
      return {
        left: x - width / 2,
        right: x + width / 2,
        top: y - PIN_AWAY_PX - height,
        bottom: y - PIN_AWAY_PX,
      };
    case "below":
      return {
        left: x - width / 2,
        right: x + width / 2,
        top: y + PIN_AWAY_PX,
        bottom: y + PIN_AWAY_PX + height,
      };
  }
}

export const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const inside = (box: Box, stage: Stage) =>
  box.left >= STAGE_MARGIN_PX &&
  box.top >= STAGE_MARGIN_PX &&
  box.right <= stage.width - STAGE_MARGIN_PX &&
  box.bottom <= stage.height - STAGE_MARGIN_PX;

export function layoutLabels(
  pins: PinOnScreen[],
  stage: Stage,
  previous: (LabelSide | null)[] = [],
): (LabelSide | null)[] {
  const dots = pins.map((pin) => (pin.shown ? dotBox(pin) : null));
  const labels: Box[] = [];
  return pins.map((pin, index) => {
    if (!pin.shown) return null;
    const before = previous[index];
    const order = before
      ? [before, ...LABEL_SIDES.filter((side) => side !== before)]
      : LABEL_SIDES;
    const side = order.find((candidate) => {
      const box = labelBox(pin, candidate);
      const clearOfDots = dots.every(
        (dot, other) => other === index || !dot || !overlaps(box, dot),
      );
      return (
        inside(box, stage) &&
        clearOfDots &&
        labels.every((label) => !overlaps(box, label))
      );
    });
    if (!side) return null;
    labels.push(labelBox(pin, side));
    return side;
  });
}
