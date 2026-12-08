import {
  bodyText,
  button,
  headline,
  kicker,
  layout,
  note,
  rawLink,
  withUtm,
} from "./daily";

const MEDIUM = "signin";

const WORDS =
  "It works once, for 15 minutes. If you did not ask for it, ignore this email.";

const BAR = "ONCE // 15 MINUTES";

export function renderSignIn({
  url,
  baseURL,
}: {
  url: string;
  baseURL: string;
}) {
  const base = baseURL.replace(/\/$/, "");
  const link = withUtm(url, MEDIUM);
  const site = (path: string) => withUtm(`${base}${path}`, MEDIUM);
  const html = layout({
    base,
    bar: BAR,
    content: `${kicker("MAGIC LINK")}
${headline("Open the desk.")}
${bodyText("Your magic link is below.")}
${button("Open the desk", link)}
${rawLink(link)}
${note(WORDS)}
`,
    rootUrl: site("/"),
    privacyUrl: site("/privacy"),
    termsUrl: site("/terms"),
  });
  const text = `${BAR}

MAGIC LINK
Open the desk.

Your magic link is below.

Open the desk:
${link}

${WORDS}


Privacy: ${site("/privacy")}
Terms: ${site("/terms")}
`;
  return { subject: "Your SITUATION magic link", html, text };
}
