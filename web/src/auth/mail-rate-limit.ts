import type { BetterAuthPlugin } from "better-auth";
import { allow, clientOf, LIMITS, type Limit } from "@/session/guard";

const MAIL_LIMITS: Record<string, Limit> = {
  "/sign-in/magic-link": LIMITS.magicLink,
  "/sign-up/email": LIMITS.signUp,
  "/sign-in/email": LIMITS.signIn,
  "/send-verification-email": LIMITS.signUp,
};

export const mailLimitFor = (pathname: string, basePath: string) => {
  const base = basePath.replace(/\/+$/, "");
  if (!pathname.startsWith(`${base}/`)) return null;
  return MAIL_LIMITS[pathname.slice(base.length)] ?? null;
};

const tooMany = (limit: Limit) =>
  new Response(
    JSON.stringify({ message: "Too many requests. Please try again later." }),
    {
      status: 429,
      statusText: "Too Many Requests",
      headers: {
        "Content-Type": "application/json",
        "X-Retry-After": String(limit.withinMs / 1000),
      },
    },
  );

export const mailRateLimit = () =>
  ({
    id: "mail-rate-limit",
    onRequest: async (request, ctx) => {
      const limit = mailLimitFor(
        new URL(request.url).pathname,
        new URL(ctx.baseURL).pathname,
      );
      if (!limit) return;
      if (allow(limit, clientOf(request))) return;
      return { response: tooMany(limit) };
    },
  }) satisfies BetterAuthPlugin;
