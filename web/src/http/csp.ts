export const CSP_NONCE_HEADER = "x-nonce";

const NONCE = /^[A-Za-z0-9+/_-]+={0,2}$/;

const SCRIPT_HOSTS = ["https://www.youtube.com"];

const STYLE_AND_ASSETS = [
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://elevation-tiles-prod.s3.amazonaws.com",
  "font-src 'self'",
  "connect-src 'self' https://tiles.openfreemap.org https://elevation-tiles-prod.s3.amazonaws.com",
  "worker-src 'self' blob:",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://www.vesselfinder.com https://globe.adsbexchange.com https://gpsjam.org",
  "media-src 'self' blob:",
];

export function newNonce() {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

export function nonceOf(header: string | null | undefined) {
  return header && NONCE.test(header) ? header : null;
}

export function contentSecurityPolicy(nonce: string) {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' ${SCRIPT_HOSTS.join(" ")}`,
    ...STYLE_AND_ASSETS,
  ].join("; ");
}
