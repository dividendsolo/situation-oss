import { GUEST_DELAY_MS } from "@/access/access";
import type { MarketItem, Video } from "@/config/situations";

const MINUTE_MS = 60 * 1000;

export function wireAge(time: Date, now: Date) {
  const minutes = Math.floor((now.getTime() - time.getTime()) / MINUTE_MS);
  if (minutes < 2) return "NOW";
  if (minutes < 60) return `${minutes} MIN`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}H ${minutes % 60}M`;
  return `${Math.floor(minutes / 1440)}D ${Math.floor((minutes % 1440) / 60)}H`;
}

const pad = (n: number) => String(n).padStart(2, "0");

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export const utcDay = (time: Date) => DAYS[time.getUTCDay()];

export const wireClock = (time: Date) =>
  `${pad(time.getUTCHours())}:${pad(time.getUTCMinutes())}Z`;

export const utcTime = (time: Date) =>
  `${wireClock(time).slice(0, 5)}:${pad(time.getUTCSeconds())}`;

export const stripStamp = (time: Date, now: Date) => {
  const clock = `${utcTime(time)}Z`;
  return utcDay(time) === utcDay(now) ? clock : `${utcDay(time)} ${clock}`;
};

export function lockLandsIn(time: Date, now: Date) {
  return Math.max(
    Math.ceil((time.getTime() + GUEST_DELAY_MS - now.getTime()) / MINUTE_MS),
    1,
  );
}

export const LOCKED_LINE = "Locked: sign in to read";

const usd = (value: number, digits: number) =>
  `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;

export function quotePrice(item: MarketItem, price: number | null) {
  if (price === null) return "--";
  switch (item.format) {
    case "usd":
      return usd(price, 2);
    case "usd0":
      return usd(price, 0);
    case "pct":
      return `${Number(price.toFixed(2))}%`;
    default:
      return price.toFixed(2);
  }
}

export function quoteChange(changePct: number | null) {
  if (changePct === null) return "";
  return `${changePct >= 0 ? "+" : ""}${Number(changePct.toFixed(2))}%`;
}

export function quoteDirection(changePct: number | null) {
  if (changePct === null) return "flat";
  return changePct >= 0 ? "up" : "down";
}

const EMBED_PARAMS =
  "autoplay=1&mute=1&cc_load_policy=1&playsinline=1&enablejsapi=1";

export function liveEmbedUrl(video: Video): string | null {
  if (video.embed_url) return video.embed_url;
  if (video.video_id) {
    return `https://www.youtube-nocookie.com/embed/${video.video_id}?${EMBED_PARAMS}`;
  }
  return null;
}

export const citesAxios = (title: string, source: string) =>
  /barak ?ravid|\bravid\b|axios/i.test(title) ||
  source === "Axios" ||
  source === "@BarakRavid";
