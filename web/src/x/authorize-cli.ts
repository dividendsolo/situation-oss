import { spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import OAuth from "oauth-1.0a";

const ENV_FILE = join(import.meta.dirname, "../../../.env.local");
const REQUEST_URL = "https://api.x.com/oauth/request_token";
const AUTHORIZE_URL = "https://api.x.com/oauth/authorize";
const ACCESS_URL = "https://api.x.com/oauth/access_token";
const TIMEOUT_MS = 15_000;

const env = readFileSync(ENV_FILE, "utf8");
const read = (name: string) =>
  new RegExp(`^${name}=(.*)$`, "m").exec(env)?.[1]?.trim() ?? "";

const consumerKey = read("X_CONSUMER_KEY");
const consumerSecret = read("X_CONSUMER_SECRET");
if (!consumerKey || !consumerSecret) {
  console.error(
    `Put X_CONSUMER_KEY and X_CONSUMER_SECRET in ${ENV_FILE} first.`,
  );
  process.exit(1);
}

const oauth = new OAuth({
  consumer: { key: consumerKey, secret: consumerSecret },
  signature_method: "HMAC-SHA1",
  hash_function: (base, key) =>
    createHmac("sha1", key).update(base).digest("base64"),
});

async function signedPost(
  url: string,
  data: Record<string, string>,
  token?: { key: string; secret: string },
) {
  const header = oauth.toHeader(
    oauth.authorize({ url, method: "POST", data }, token),
  );
  const response = await fetch(`${url}?${new URLSearchParams(data)}`, {
    method: "POST",
    headers: { ...header },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await response.text();
  if (!response.ok) {
    console.error(`X refused: HTTP ${response.status} ${body.slice(0, 300)}`);
    process.exit(1);
  }
  return new URLSearchParams(body);
}

const request = await signedPost(REQUEST_URL, { oauth_callback: "oob" });
const requestToken = request.get("oauth_token") ?? "";
const requestSecret = request.get("oauth_token_secret") ?? "";

const link = `${AUTHORIZE_URL}?oauth_token=${requestToken}`;
spawnSync("open", ["-a", "Google Chrome", link]);
console.log("Chrome is open on the X authorize page.");
console.log("1. Sign in there as @SituationMap.");
console.log("2. Press Authorize app.");
console.log(`If Chrome did not open, use this link:\n\n${link}\n`);
const prompt = createInterface({
  input: process.stdin,
  output: process.stdout,
});
const pin = (await prompt.question("3. Type the PIN that X shows: ")).trim();
prompt.close();

const access = await signedPost(
  ACCESS_URL,
  { oauth_verifier: pin },
  { key: requestToken, secret: requestSecret },
);
const screenName = access.get("screen_name");
const values: Record<string, string> = {
  X_ACCESS_TOKEN: access.get("oauth_token") ?? "",
  X_ACCESS_SECRET: access.get("oauth_token_secret") ?? "",
};

let next = env.endsWith("\n") ? env : `${env}\n`;
for (const [name, value] of Object.entries(values)) {
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "m");
  next = pattern.test(next) ? next.replace(pattern, line) : `${next}${line}\n`;
}
writeFileSync(ENV_FILE, next);
console.log(
  `Done. X_ACCESS_TOKEN and X_ACCESS_SECRET for @${screenName} are in ${ENV_FILE}.`,
);
if (screenName?.toLowerCase() !== "situationmap") {
  console.log(
    "Warning: this is not @SituationMap. Sign in as @SituationMap and run this again.",
  );
}
