import {
  bodyText,
  button,
  headline,
  kicker,
  layout,
  note,
  withUtm,
} from "./daily";

export const RESET_EXPIRES_IN_SECONDS = 15 * 60;

const EXPIRY = "15 minutes";

const MEDIUM = "password";

const NOTE =
  "If you did not ask for this, ignore this email. The magic link on the sign-in page is the easier way in: no password at all.";

export function resetPasswordUrl(baseURL: string, token: string) {
  return withUtm(
    `${baseURL.replace(/\/$/, "")}/passwords/${encodeURIComponent(token)}/edit`,
    MEDIUM,
  );
}

export function renderReset({
  url,
  baseURL,
}: {
  url: string;
  baseURL: string;
}) {
  const base = baseURL.replace(/\/$/, "");
  const site = (path: string) => withUtm(`${base}${path}`, MEDIUM);
  const html = layout({
    base,
    bar: `EXPIRES // ${EXPIRY.toUpperCase()}`,
    content: `${kicker("PASSWORD RESET")}
${headline("Set a new password.")}
${bodyText(`This link expires in ${EXPIRY}.`)}
${button("Reset my password", url)}
${note(NOTE)}
`,
    rootUrl: site("/"),
    privacyUrl: site("/privacy"),
    termsUrl: site("/terms"),
  });
  const text = `EXPIRES // ${EXPIRY.toUpperCase()}

PASSWORD RESET
Set a new password.

This link expires in ${EXPIRY}.

Reset my password:
${url}

${NOTE}


Privacy: ${site("/privacy")}
Terms: ${site("/terms")}
`;
  return { subject: "Reset your password", html, text };
}
