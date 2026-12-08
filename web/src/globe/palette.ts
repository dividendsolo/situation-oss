export const GLOBE_TOKENS = [
  "--color-raised",
  "--color-muted",
  "--color-amber",
  "--color-ring",
] as const;

export type GlobeToken = (typeof GLOBE_TOKENS)[number];

export type GlobePalette = Record<GlobeToken, string>;

export function globePalette(
  read: (token: GlobeToken) => string,
): GlobePalette {
  return {
    "--color-raised": read("--color-raised").trim(),
    "--color-muted": read("--color-muted").trim(),
    "--color-amber": read("--color-amber").trim(),
    "--color-ring": read("--color-ring").trim(),
  };
}
