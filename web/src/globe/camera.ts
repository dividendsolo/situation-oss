export type GlobeTurn = {
  autoRotate: boolean;
  autoRotateSpeed: number;
  transitionMs: number;
};

export type GlobeView = { lat: number; lng: number; altitude: number };

const AUTO_ROTATE_SPEED = 0.38;

const CAMERA_EASE_MS = 650;

export const OPENING_VIEW: GlobeView = { lat: 27, lng: 30, altitude: 2.1 };

export const CAMERA_DISTANCE = { min: 160, max: 720 };

export const GLOBE_RADIUS = 100;

export const SPHERE_FOV = 50;

export const ATMOSPHERE_ALTITUDE = 0.11;

const PIN_MARGIN_PX = 40;

const FRAME_RADIUS = GLOBE_RADIUS * (1 + ATMOSPHERE_ALTITUDE);

export function fitAltitude(width: number, height: number): number {
  const room = Math.min(width, height) / 2 - PIN_MARGIN_PX;
  if (room <= 0) return OPENING_VIEW.altitude;
  const focal = height / 2 / Math.tan((SPHERE_FOV * Math.PI) / 360);
  const seen = Math.atan(room / focal);
  const fitted = FRAME_RADIUS / Math.sin(seen) / GLOBE_RADIUS - 1;
  const farthest = CAMERA_DISTANCE.max / GLOBE_RADIUS - 1;
  return Math.min(Math.max(fitted, OPENING_VIEW.altitude), farthest);
}

export function globeTurn(reducedMotion: boolean): GlobeTurn {
  return reducedMotion
    ? { autoRotate: false, autoRotateSpeed: 0, transitionMs: 0 }
    : {
        autoRotate: true,
        autoRotateSpeed: AUTO_ROTATE_SPEED,
        transitionMs: CAMERA_EASE_MS,
      };
}
