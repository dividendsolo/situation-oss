export type IncomingRow = { key: string; fresh: boolean };

export type Arrival = {
  glow: string[];
  refill: boolean;
  atOnce: string[];
  cascade: string[];
};

export function arrivalOf({
  known,
  incoming,
  first,
  reduceMotion,
}: {
  known: ReadonlySet<string>;
  incoming: IncomingRow[];
  first: boolean;
  reduceMotion: boolean;
}): Arrival {
  const glow = first
    ? []
    : incoming
        .filter((row) => row.fresh && !known.has(row.key))
        .map((row) => row.key);
  const refill = known.size === 0 && glow.length > 1;
  const quiet = { glow, refill, atOnce: [], cascade: [] };
  if (glow.length === 0 || refill) return quiet;
  const newest = [...glow].reverse();
  if (reduceMotion) return { ...quiet, atOnce: newest };
  return { ...quiet, cascade: newest };
}
