import type { BetterAuthPlugin } from "better-auth";

const RESET_PATH = /^\/(request-password-reset|reset-password)(\/|$)/i;

export const isResetPath = (pathname: string, basePath: string) => {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname).replace(/\/{2,}/g, "/");
  } catch {
    return true;
  }
  const base = basePath.replace(/\/$/, "");
  if (!path.toLowerCase().startsWith(base.toLowerCase())) return false;
  return RESET_PATH.test(path.slice(base.length));
};

export const serverOnlyReset = () =>
  ({
    id: "server-only-reset",
    onRequest: async (request, ctx) => {
      const basePath = new URL(ctx.baseURL).pathname;
      if (isResetPath(new URL(request.url).pathname, basePath))
        return {
          response: new Response("Not Found", { status: 404 }),
        };
    },
  }) satisfies BetterAuthPlugin;
