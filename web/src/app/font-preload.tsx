export type FontFace =
  | "barlow-400"
  | "barlow-500"
  | "barlow-condensed-600"
  | "barlow-condensed-700"
  | "jetbrains-mono";

export function FontPreload({ faces }: { faces: FontFace[] }) {
  return faces.map((face) => (
    <link
      key={face}
      rel="preload"
      href={`/fonts/${face}.woff2`}
      as="font"
      type="font/woff2"
      crossOrigin="anonymous"
    />
  ));
}
