const BOT = /bot|crawler|spider|slurp|facebookexternalhit|preview/i;

const MODERN_VERSIONS: Record<string, string> = {
  Chrome: "120",
  Firefox: "121",
  Opera: "106",
  Safari: "17.2",
};

export type ParsedUserAgent = {
  name: string;
  version: string | null;
  bot: boolean;
};

function matched(ua: string, pattern: RegExp) {
  return ua.match(pattern)?.[1] ?? null;
}

export function parseUserAgent(userAgent: string | null): ParsedUserAgent {
  if (!userAgent) return { name: "", version: null, bot: false };
  if (BOT.test(userAgent)) {
    return { name: "", version: matched(userAgent, /(\d+)/), bot: true };
  }
  if (/MSIE |Trident\/.*rv:/.test(userAgent)) {
    return {
      name: "Internet Explorer",
      version:
        matched(userAgent, /MSIE (\d+(?:\.\d+)*)/) ??
        matched(userAgent, /rv:(\d+(?:\.\d+)*)/),
      bot: false,
    };
  }
  const opera = matched(userAgent, /OPR\/(\d+(?:\.\d+)*)/);
  if (opera) return { name: "Opera", version: opera, bot: false };
  const edge = matched(userAgent, /Edg(?:e|A|iOS)?\/(\d+(?:\.\d+)*)/);
  if (edge) return { name: "Edge", version: edge, bot: false };
  const chrome = matched(userAgent, /(?:Chrome|CriOS)\/(\d+(?:\.\d+)*)/);
  if (chrome) return { name: "Chrome", version: chrome, bot: false };
  const firefox = matched(userAgent, /Firefox\/(\d+(?:\.\d+)*)/);
  if (firefox) return { name: "Firefox", version: firefox, bot: false };
  const safari = matched(userAgent, /Version\/(\d+(?:\.\d+)*).*Safari\//);
  if (safari) return { name: "Safari", version: safari, bot: false };
  return { name: "", version: null, bot: false };
}

function digits(version: string) {
  return version.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

export function versionBelow(version: string, minimum: string) {
  const have = digits(version);
  const need = digits(minimum);
  for (let i = 0; i < Math.max(have.length, need.length); i += 1) {
    const a = have[i] ?? 0;
    const b = need[i] ?? 0;
    if (a < b) return true;
    if (a > b) return false;
  }
  return false;
}

export function unsupportedBrowser(userAgent: string | null) {
  const browser = parseUserAgent(userAgent);
  if (browser.bot || !browser.version) return false;
  if (browser.name === "Internet Explorer") return true;
  const minimum = MODERN_VERSIONS[browser.name];
  if (!minimum) return false;
  return versionBelow(browser.version, minimum);
}
