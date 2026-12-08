export const CUT_FIX = 6.25;
export const CUT_RESULT = 12.25;
const EASE = 0.18;
const END_GAP = 0.05;

export function storyAt(progress: number, duration: number) {
  const cuts = [0, CUT_FIX, CUT_RESULT, duration];
  const p = Math.min(1, Math.max(0, progress)) * 3;
  const beat = Math.min(2, Math.floor(p));
  const local = Math.min(1, p - beat);
  const from = cuts[beat] ?? 0;
  const to = cuts[beat + 1] ?? duration;
  return { beat, local, time: from + local * (to - from - END_GAP) };
}

export function ease(shown: number, target: number) {
  const next = shown + (target - shown) * EASE;
  return Math.abs(target - next) < 0.01 ? target : next;
}

export const STORY_LABELS = [
  "IRAN / STRAIT OF HORMUZ · 3D",
  "THE DESK · EVERY SITUATION",
  "ONE LOOK · LIVE",
];
