import type { Outcome } from "./sign-in";

export const baseUrl = (request: Request) =>
  process.env.BETTER_AUTH_URL || request.url;

export function seeOther(request: Request, { to, cookies }: Outcome) {
  const headers = new Headers({
    Location: new URL(to, baseUrl(request)).toString(),
  });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export function backTo(request: Request, referer: string | null) {
  if (!referer) return "/desk";
  try {
    return new URL(referer).origin === new URL(baseUrl(request)).origin
      ? referer
      : "/desk";
  } catch {
    return "/desk";
  }
}
