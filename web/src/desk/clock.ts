import type { Clock } from "@/config/situations";

export type Scheme = "day" | "dawn" | "dusk" | "night";

export function sunAltitude(date: Date, lat: number, lng: number) {
  const rad = Math.PI / 180;
  const days = date.getTime() / 864e5 - 10957.5;
  const g = (357.529 + 0.98560028 * days) * rad;
  const q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * days) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const gmst = (18.697374558 + 24.06570982441908 * days) % 24;
  const ha = ((((gmst * 15 + lng - ra) % 360) + 540) % 360) - 180;
  return (
    Math.asin(
      Math.sin(lat * rad) * Math.sin(dec) +
        Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha * rad),
    ) / rad
  );
}

export function scheme(date: Date, lat: number, lng: number): Scheme {
  const alt = sunAltitude(date, lat, lng);
  if (alt > 6) return "day";
  if (alt < -6) return "night";
  const before = sunAltitude(new Date(date.getTime() - 600_000), lat, lng);
  return alt > before ? "dawn" : "dusk";
}

const LABELS: Record<Scheme, string> = {
  day: "Day",
  dawn: "Dawn",
  dusk: "Dusk",
  night: "Night",
};

const STROKE =
  'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"';

const PATHS: Record<Scheme, string> = {
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M19.07 4.93l-1.41 1.41M6.34 17.66l-1.41 1.41"/>',
  dawn: '<path d="M2 17h20M3 17a9 9 0 0 1 18 0"/>',
  dusk: '<path d="M2 17h20"/><path d="M3 17a9 9 0 0 1 18 0z" fill="currentColor" stroke="none"/>',
  night:
    '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="currentColor" stroke="none"/>',
};

export function schemeGlyph(name: Scheme, size = 11) {
  const attrs = name === "night" ? "" : STROKE;
  return `<svg class="scheme-glyph" data-scheme-glyph="${name}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-label="${LABELS[name]}" ${attrs}>${PATHS[name]}</svg> `;
}

const escapeText = (text: string) =>
  text.replace(
    /[&<>]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c,
  );

export function clocksHtml(clocks: Clock[], now: Date) {
  return clocks
    .map(({ label, tz, lat, lng }) => {
      const time = now.toLocaleTimeString("en-US", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        timeZone: tz,
      });
      const glyph =
        lat !== undefined && lng !== undefined
          ? schemeGlyph(scheme(now, lat, lng))
          : "";
      return `<span class="zone-city">${glyph}${escapeText(label)}</span> <span class="zone-time">${time}</span>`;
    })
    .join(" · ");
}
