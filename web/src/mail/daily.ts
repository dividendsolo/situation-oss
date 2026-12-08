import type { Situation } from "@/config/situations";
import { DEFAULT_PLAN } from "@/polar/plans";

export type DailyEntry = {
  id: number;
  source: string;
  postedAt: Date;
  displayText: string;
};

export type DailySection = { situation: Situation; entries: DailyEntry[] };

export type DailyReader = { unsubscribeToken: string; paid: boolean };

export type DailyMail = {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
};

export const GROUND = "#0b0c0e";
const RULE = "#23262b";
export const TEXT = "#e8eaed";
export const BODY = "#b7bcc4";
export const MUTED = "#8b919a";
export const AMBER = "#f5b842";
export const BLUE = "#7aa7cf";

export const DISPLAY =
  "'Barlow Condensed','Arial Narrow','Helvetica Neue',Arial,sans-serif";
export const SANS = "'Barlow','Helvetica Neue',Arial,sans-serif";
const MONO = "'JetBrains Mono',Menlo,Consolas,'Courier New',monospace";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const h = (value: string | number) =>
  String(value).replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

export const mono = (color: string, extra = "") =>
  `font-family:${MONO};font-size:11px;line-height:1.6;color:${color};${extra}`;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const pad = (n: number) => String(n).padStart(2, "0");

const longDate = (now: Date) =>
  `${MONTHS[now.getUTCMonth()]} ${pad(now.getUTCDate())}, ${now.getUTCFullYear()}`;

const shortDate = (now: Date) =>
  `${MONTHS[now.getUTCMonth()]?.slice(0, 3)} ${pad(now.getUTCDate())}`.toUpperCase();

const isoDate = (now: Date) => now.toISOString().slice(0, 10);

const zulu = (at: Date) =>
  `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}Z`;

export function clockText(situation: Situation, now: Date) {
  const clock = situation.clocks[0];
  if (!clock) return null;
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: clock.tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  return `${clock.label} ${time}`;
}

export function renderDaily({
  reader,
  sections,
  now,
  baseURL,
}: {
  reader: DailyReader;
  sections: DailySection[];
  now: Date;
  baseURL: string;
}): DailyMail {
  const base = baseURL.replace(/\/$/, "");
  const utm = {
    utm_campaign: `daily-${isoDate(now)}`,
    utm_medium: "daily",
    utm_source: "email",
  };
  const url = (path: string, params: Record<string, string | number> = {}) => {
    const query = Object.entries({ ...params, ...utm })
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");
    return `${base}${path}?${query}`;
  };
  const date = longDate(now);
  const unsubscribeUrl = url(`/join/unsubscribe/${reader.unsubscribeToken}`);
  const paymentUrl = reader.paid ? null : url("/buy", { plan: DEFAULT_PLAN });
  const mapUrl = (situation: Situation, entry: DailyEntry) =>
    url(`/map/${situation.key}`, { h: entry.id });
  const eventCount = sections.reduce((n, s) => n + s.entries.length, 0);
  const rule = `border-top:1px solid ${RULE};`;

  const stats = [
    ["DATE", shortDate(now)],
    ["SITUATIONS", sections.length],
    ["EVENTS", eventCount],
  ]
    .map(
      ([label, value]) =>
        `      <td width="33%" valign="top" style="${h(`padding:12px 12px 12px 0;white-space:nowrap;${rule}border-bottom:1px solid ${RULE};${mono(BLUE, "letter-spacing:0.14em;")}`)}">${h(label as string)} <span style="color:${TEXT};">${h(value as string)}</span></td>\n`,
    )
    .join("");

  const sectionHtml = sections
    .map(({ situation, entries }) => {
      const rows = entries
        .map(
          (entry, i) => `      <tr>
        <td colspan="2" style="${h(`padding:12px 0;${rule}`)}">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
            <tr>
              <td width="30" valign="top" style="${h(`width:30px;padding-top:3px;${mono(BLUE, "letter-spacing:0.12em;")}`)}">${pad(i + 1)}</td>
              <td valign="top">
                <a href="${h(mapUrl(situation, entry))}" style="${h(`display:block;font-family:${SANS};font-size:15px;line-height:1.4;color:${TEXT};text-decoration:none;`)}">${h(entry.displayText)}</a>
                <p style="${h(`margin:4px 0 0;${mono(MUTED, "letter-spacing:0.06em;")}`)}">${h(entry.source)} · ${zulu(entry.postedAt)}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
`,
        )
        .join("");
      return `  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;border-collapse:collapse;">
    <tr>
      <td class="s-stack s-title" valign="bottom" style="padding:0 0 10px;">
        <h2 style="${h(`margin:0;font-family:${DISPLAY};font-weight:600;font-size:24px;line-height:1;text-transform:uppercase;color:${AMBER};`)}">${h(situation.name)}</h2>
      </td>
      <td class="s-stack s-clock" align="right" valign="bottom" style="${h(`padding:0 0 10px 12px;white-space:nowrap;${mono(BLUE, "letter-spacing:0.14em;")}`)}">${h(clockText(situation, now) ?? "")}</td>
    </tr>
${rows}  </table>
`;
    })
    .join("");

  const tick = "width:12px;height:12px;font-size:0;line-height:0;";
  const amber = `2px solid ${AMBER}`;
  const corner = (sides: [string, string]) =>
    `      <td width="12" height="12" style="${tick}border-${sides[0]}:${amber};border-${sides[1]}:${amber};">&nbsp;</td>\n`;
  const offer = paymentUrl
    ? `  <table role="presentation" class="s-ground" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${GROUND}" style="margin:0 0 28px;background-color:${GROUND};border:1px solid ${RULE};border-collapse:separate;">
    <tr>
${corner(["top", "left"])}      <td height="12" style="font-size:0;line-height:0;">&nbsp;</td>
${corner(["top", "right"])}    </tr>
    <tr>
      <td colspan="3" class="s-pad" style="padding:12px 24px;">
        <p style="${h(`margin:0 0 12px;${mono(BLUE, "letter-spacing:0.18em;")}`)}">LIVE ACCESS</p>
        <h2 style="${h(`margin:0 0 12px;font-family:${DISPLAY};font-weight:600;font-size:32px;line-height:1;text-transform:uppercase;color:${TEXT};`)}"><span style="color:${AMBER};">$5</span> a&nbsp;month.</h2>
        <p style="${h(`margin:0 0 12px;font-family:${SANS};font-size:15px;line-height:1.5;color:${BODY};`)}">Or $50 a year. Watch it all live, not an hour behind.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0;border-collapse:collapse;"><tr><td align="center" height="48" bgcolor="${AMBER}" style="height:48px;background-color:${AMBER};border-radius:3px;"><a style="${h(`display:block;height:48px;line-height:48px;font-family:${DISPLAY};font-weight:700;font-size:20px;letter-spacing:0.08em;text-transform:uppercase;color:${GROUND};text-decoration:none;text-align:center;border-radius:3px;`)}" href="${h(paymentUrl)}">Get it live</a></td></tr></table>
      </td>
    </tr>
    <tr>
${corner(["bottom", "left"])}      <td height="12" style="font-size:0;line-height:0;">&nbsp;</td>
${corner(["bottom", "right"])}    </tr>
  </table>
`
    : "";

  const content = `<p style="${h(`margin:0 0 18px;${mono(BLUE, "letter-spacing:0.18em;")}`)}">THE LAST 24 HOURS</p>
<h1 class="s-h1" style="${h(`margin:0 0 18px;font-family:${DISPLAY};font-weight:700;font-size:40px;line-height:0.95;text-transform:uppercase;color:${TEXT};`)}">Situation Daily.</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;border-collapse:collapse;">
  <tr>
${stats}  </tr>
</table>

${sectionHtml}
${offer}
<p style="${h(`margin:0;${mono(MUTED, "letter-spacing:0.04em;")}`)}">Every morning at 7 AM Eastern. Each line opens its row on the map. Unsubscribe in one click below.</p>
`;

  const html = layout({
    base,
    bar: `7 AM EASTERN // ${date.toUpperCase()}`,
    content,
    rootUrl: url("/"),
    privacyUrl: url("/privacy"),
    termsUrl: url("/terms"),
    unsubscribeUrl,
  });

  const textSections = sections
    .map(({ situation, entries }) => {
      const head = [situation.name, clockText(situation, now)]
        .filter(Boolean)
        .join(" · ");
      const rows = entries
        .map(
          (entry, i) =>
            `${pad(i + 1)} ${entry.displayText}\n   ${entry.source} · ${zulu(entry.postedAt)}\n   ${mapUrl(situation, entry)}\n\n`,
        )
        .join("");
      return `${head}\n\n${rows}`;
    })
    .join("");
  const textOffer = paymentUrl
    ? `LIVE ACCESS\n$5 a month.\nOr $50 a year. Watch it all live, not an hour behind.\nGet it live: ${paymentUrl}\n\n`
    : "";
  const text = `7 AM EASTERN // ${date.toUpperCase()}

THE LAST 24 HOURS
Situation Daily.
DATE ${shortDate(now)} · SITUATIONS ${sections.length} · EVENTS ${eventCount}

${textSections}${textOffer}Every morning at 7 AM Eastern. Each line opens its row on the map. Unsubscribe in one click below.

Unsubscribe: ${unsubscribeUrl}


Privacy: ${url("/privacy")}
Terms: ${url("/terms")}
`;

  return {
    subject: `Situation Daily — ${date}`,
    html,
    text,
    headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
  };
}

export function withUtm(url: string, medium: string) {
  const tags = `utm_campaign=${medium}&utm_medium=${medium}&utm_source=email`;
  return `${url}${url.includes("?") ? "&" : "?"}${tags}`;
}

export const kicker = (text: string) =>
  `<p style="${h(`margin:0 0 18px;${mono(BLUE, "letter-spacing:0.18em;")}`)}">${h(text)}</p>`;

export const headline = (text: string) =>
  `<h1 class="s-h1" style="${h(`margin:0 0 18px;font-family:${DISPLAY};font-weight:700;font-size:40px;line-height:0.95;text-transform:uppercase;color:${TEXT};`)}">${h(text)}</h1>`;

export const bodyText = (text: string) =>
  `<p style="${h(`margin:0 0 18px;font-family:${SANS};font-size:16px;line-height:1.5;color:${BODY};`)}">${h(text)}</p>`;

export const note = (text: string) =>
  `<p style="${h(`margin:0;${mono(MUTED, "letter-spacing:0.04em;")}`)}">${h(text)}</p>`;

export const button = (label: string, url: string, margin = "0 0 18px") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:${margin};border-collapse:collapse;"><tr><td align="center" height="48" bgcolor="${AMBER}" style="height:48px;background-color:${AMBER};border-radius:3px;"><a style="${h(`display:block;height:48px;line-height:48px;font-family:${DISPLAY};font-weight:700;font-size:20px;letter-spacing:0.08em;text-transform:uppercase;color:${GROUND};text-decoration:none;text-align:center;border-radius:3px;`)}" href="${h(url)}">${h(label)}</a></td></tr></table>`;

export const rawLink = (url: string) =>
  `<p style="${h(`margin:0 0 18px;${mono(BLUE, "word-break:break-all;overflow-wrap:anywhere;")}`)}"><a style="color:${BLUE};text-decoration:none;" href="${h(url)}">${h(url)}</a></p>`;

export function layout({
  base,
  bar,
  content,
  rootUrl,
  privacyUrl,
  termsUrl,
  unsubscribeUrl,
}: {
  base: string;
  bar: string;
  content: string;
  rootUrl: string;
  privacyUrl: string;
  termsUrl: string;
  unsubscribeUrl?: string;
}) {
  const fonts = `${base}/fonts`;
  const footer = `font-family:${MONO};font-size:11px;letter-spacing:0.12em;line-height:1.6;color:${MUTED};`;
  const link = `display:inline-block;padding:6px 0;color:${MUTED};text-decoration:none;`;
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark">
    <meta name="supported-color-schemes" content="dark">
    <title>SITUATION</title>
    <style>
      @font-face { font-family: "Barlow"; src: url("${h(fonts)}/barlow-400.woff2") format("woff2"); font-weight: 400; }
      @font-face { font-family: "Barlow"; src: url("${h(fonts)}/barlow-500.woff2") format("woff2"); font-weight: 500; }
      @font-face { font-family: "Barlow Condensed"; src: url("${h(fonts)}/barlow-condensed-600.woff2") format("woff2"); font-weight: 600; }
      @font-face { font-family: "Barlow Condensed"; src: url("${h(fonts)}/barlow-condensed-700.woff2") format("woff2"); font-weight: 700; }
      @font-face { font-family: "JetBrains Mono"; src: url("${h(fonts)}/jetbrains-mono.woff2") format("woff2"); font-weight: 400 700; }
      :root { color-scheme: dark; supported-color-schemes: dark; }
      body { margin: 0; padding: 0; background-color: #0b0c0e; }
      @media (prefers-color-scheme: dark) {
        .s-ground { background-color: #0b0c0e !important; }
        .s-raised { background-color: #121417 !important; }
        .s-amber { background-color: #f5b842 !important; }
      }
      [data-ogsb] .s-ground { background-color: #0b0c0e !important; }
      [data-ogsb] .s-raised { background-color: #121417 !important; }
      [data-ogsb] .s-amber { background-color: #f5b842 !important; }
      @media only screen and (max-width: 480px) {
        .s-container { width: 100% !important; }
        .s-pad { padding-left: 20px !important; padding-right: 20px !important; }
        .s-h1 { font-size: 32px !important; }
        .s-stack { display: block !important; width: 100% !important; text-align: left !important; }
        .s-stack-gap { padding-top: 2px !important; }
        .s-title { padding-bottom: 4px !important; }
        .s-clock { padding: 0 0 10px !important; }
      }
    </style>
  </head>

  <body class="s-ground" bgcolor="#0b0c0e" style="margin:0;padding:0;background-color:#0b0c0e;">
    <table role="presentation" class="s-ground" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b0c0e" style="background-color:#0b0c0e;border-collapse:collapse;">
      <tr>
        <td class="s-ground" align="center" bgcolor="#0b0c0e" style="padding:24px 20px;background-color:#0b0c0e;">
          <table role="presentation" class="s-container s-raised" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#121417" style="width:100%;max-width:600px;background-color:#121417;border:1px solid #23262b;border-collapse:separate;">
              <tr>
                <td class="s-amber" align="center" height="26" bgcolor="#f5b842" style="height:26px;padding:4px 12px;background-color:#f5b842;font-family:${h(MONO)};font-size:11px;font-weight:600;letter-spacing:0.24em;line-height:18px;color:#0b0c0e;text-align:center;">${h(bar)}</td>
              </tr>
            <tr>
              <td class="s-pad" style="padding:16px 28px;border-bottom:1px solid #23262b;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                  <tr>
                    <td valign="middle" style="padding-right:10px;"><img src="${h(`${base}/icon.png`)}" alt="" width="24" height="24" style="display:block;width:24px;height:24px;border:0;"></td>
                    <td valign="middle"><a href="${h(rootUrl)}" style="font-family:${h(MONO)};font-size:14px;font-weight:600;letter-spacing:0.22em;color:#e8eaed;text-decoration:none;">SITUATION</a></td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="s-pad" style="padding:32px 28px;font-family:${h(SANS)};font-size:16px;line-height:1.5;color:#e8eaed;">
                ${content}
              </td>
            </tr>
            <tr>
              <td class="s-pad" style="padding:16px 28px;border-top:1px solid #23262b;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                  <tr>
                    <td class="s-stack" align="left" valign="top" style="${h(footer)}padding:6px 0;">SITUATION · DIVIDEND SOLO</td>
                    <td class="s-stack s-stack-gap" align="right" valign="top" style="${h(footer)}text-align:right;">
                      <a href="${h(privacyUrl)}" style="${link}">PRIVACY</a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="${h(termsUrl)}" style="${link}">TERMS</a>${unsubscribeUrl ? `&nbsp;&nbsp;&nbsp;&nbsp;<a href="${h(unsubscribeUrl)}" style="${link}">UNSUBSCRIBE</a>` : ""}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}
