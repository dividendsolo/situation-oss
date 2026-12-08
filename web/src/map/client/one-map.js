export const ALL = "";

export function keeps(situation, key) {
  return situation === ALL || !key || key === situation;
}

export function itemsFor(items, situation) {
  return items.filter((item) => keeps(situation, item?.situation));
}

export function heatFor(rows, situation) {
  return rows.filter((row) => keeps(situation, row[3]));
}

export function nextSituation(keys, current) {
  if (keys.length === 0) return ALL;
  const at = keys.indexOf(current);
  return at < 0 ? keys[0] : keys[(at + 1) % keys.length];
}

export function wireCountFor(counts, situation) {
  return counts?.[situation] ?? 0;
}

export function frameFor(frames, situation, bounds, column) {
  const frame = frames.find((one) => one.key === situation);
  if (frame?.bounds) return { bounds: frame.bounds };
  if (frame?.center) return { center: frame.center, zoom: frame.zoom };
  if (column?.center) return { center: column.center, zoom: column.zoom };
  return { bounds };
}
