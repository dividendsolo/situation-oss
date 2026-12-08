export type GlobeStyleId = "dotted" | "outlined" | "solid";

export type GlobeStyle = {
  id: GlobeStyleId;
  label: string;
  land: "dots" | "coastline" | "solid";
};

export const GLOBE_STYLES: GlobeStyle[] = [
  { id: "dotted", label: "Dotted", land: "dots" },
  { id: "outlined", label: "Outlined", land: "coastline" },
  { id: "solid", label: "Solid", land: "solid" },
];

export const DEFAULT_GLOBE_STYLE: GlobeStyleId = "dotted";

export function globeStyle(id: GlobeStyleId): GlobeStyle {
  const style = GLOBE_STYLES.find((candidate) => candidate.id === id);
  if (!style) throw new Error(`no globe style is named ${id}`);
  return style;
}
