export const SCHEME_INDICATORS = {
  day: { label: "Day" },
  dawn: { label: "Dawn" },
  dusk: { label: "Dusk" },
  night: { label: "Night" },
};

export function applySchemeIndicator(root, name) {
  if (!SCHEME_INDICATORS[name]) return;
  root.querySelectorAll("[data-scheme-glyph]").forEach((g) => {
    g.toggleAttribute("hidden", g.dataset.schemeGlyph !== name);
  });
  const label = SCHEME_INDICATORS[name].label;
  root.setAttribute("aria-label", label);
  root.setAttribute("title", label);
}
