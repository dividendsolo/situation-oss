import {
  bodyText,
  button,
  headline,
  kicker,
  layout,
  note,
  withUtm,
} from "./daily";

const MEDIUM = "confirm";

const WORDS =
  "Your 7 days run live in the browser you click this in. If you did not sign up, ignore this email.";

const BAR = "7 DAYS LIVE // NO CARD";

export function renderConfirm({
  url,
  baseURL,
  unsubscribeToken,
}: {
  url: string;
  baseURL: string;
  unsubscribeToken?: string;
}) {
  const base = baseURL.replace(/\/$/, "");
  const link = withUtm(url, MEDIUM);
  const site = (path: string) => withUtm(`${base}${path}`, MEDIUM);
  const unsubscribeUrl = unsubscribeToken
    ? site(`/join/unsubscribe/${encodeURIComponent(unsubscribeToken)}`)
    : undefined;
  const html = layout({
    base,
    bar: BAR,
    content: `${kicker("CONFIRM YOUR EMAIL")}
${headline("Your week on the desk starts here.")}
${bodyText("Confirm your email and every situation goes live for 7 days: the map, the wire and the streams, as they are reported. No card.")}
${button("Start my 7 days", link)}
${note(WORDS)}
`,
    rootUrl: site("/"),
    privacyUrl: site("/privacy"),
    termsUrl: site("/terms"),
    unsubscribeUrl,
  });
  const text = `${BAR}

CONFIRM YOUR EMAIL
Your week on the desk starts here.

Confirm your email and every situation goes live for 7 days: the map, the wire and the streams, as they are reported. No card.

Start my 7 days:
${link}

${WORDS}
${unsubscribeUrl ? `\nUnsubscribe in one click:\n${unsubscribeUrl}\n` : ""}

Privacy: ${site("/privacy")}
Terms: ${site("/terms")}
`;
  const headers: Record<string, string> = unsubscribeUrl
    ? { "List-Unsubscribe": `<${unsubscribeUrl}>` }
    : {};
  return {
    subject: "Confirm your email: 7 days live on SITUATION",
    html,
    text,
    headers,
  };
}
