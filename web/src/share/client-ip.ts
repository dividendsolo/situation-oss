const TRUSTED_PROXY = [
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^::1$/,
  /^f[cd][0-9a-f]{2}:/i,
  /^fe[89ab][0-9a-f]:/i,
];

const trusted = (ip: string) => TRUSTED_PROXY.some((range) => range.test(ip));

export function clientIp(headers: Headers) {
  const hops = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((hop) => hop.trim())
    .filter(Boolean);
  const cloudflare = headers.get("cf-connecting-ip")?.trim();
  const peer = hops.at(-1);
  if (cloudflare && peer && trusted(peer)) return cloudflare;
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = hops[i];
    if (hop && !trusted(hop)) return hop;
  }
  return hops[0] ?? null;
}
