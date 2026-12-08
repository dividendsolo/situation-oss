import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LAST_SIGN_IN_COOKIE } from "@/session/last-sign-in";
import SignIn from "./page";

const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name) } : undefined,
  }),
}));

vi.mock("@/analytics/signup-page-goal", () => ({
  SignupPageGoal: ({ site }: { site: string | null }) => (
    <i data-goal="signup_page" data-site={site ?? "none"} />
  ),
}));

const render = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await SignIn({ searchParams: Promise.resolve(query) }));

const linkLabel = (html: string) =>
  html.match(/<label[^>]*for="link_email"[^>]*>[\s\S]*?<\/label>/)?.[0] ?? "";

const passwordSummary = (html: string) =>
  html.match(/<summary[\s\S]*?<\/summary>/)?.[0] ?? "";

describe("/session/new", () => {
  beforeEach(() => jar.clear());

  it("marks nothing for a browser that has not signed in", async () => {
    const html = await render();
    expect(html).not.toContain("Last used");
  });

  it("marks the magic link when that is how the browser signed in last", async () => {
    jar.set(LAST_SIGN_IN_COOKIE, "link");
    const html = await render();
    expect(html).toContain("Last used");
    expect(html.match(/Last used/g)).toHaveLength(1);
    expect(linkLabel(html)).toContain("Last used");
    expect(passwordSummary(html)).not.toContain("Last used");
  });

  it("marks the password form when that is how the browser signed in last", async () => {
    jar.set(LAST_SIGN_IN_COOKIE, "password");
    const html = await render();
    expect(html).toContain("Last used");
    expect(html.match(/Last used/g)).toHaveLength(1);
    expect(passwordSummary(html)).toContain("Last used");
    expect(linkLabel(html)).not.toContain("Last used");
  });

  it("ignores a value the site never writes", async () => {
    jar.set(LAST_SIGN_IN_COOKIE, "carrier-pigeon");
    expect(await render()).not.toContain("Last used");
  });

  it("marks nothing on the check-your-inbox step", async () => {
    jar.set(LAST_SIGN_IN_COOKIE, "link");
    expect(await render({ sent: "1" })).not.toContain("Last used");
  });

  it("reveals the check-your-inbox heading and note as one group", async () => {
    const html = await render({ sent: "1" });
    const group =
      html.match(/<div class="auth2-sent">[\s\S]*?<\/div>/)?.[0] ?? "";
    expect(group).toContain("<h1>Check your inbox.</h1>");
    expect(group).toContain("The magic link is on its way.");
  });

  it("leaves the form step without the reveal", async () => {
    expect(await render()).not.toContain("auth2-sent");
  });

  it("counts the signup_page goal on both steps", async () => {
    const queries: Record<string, string>[] = [
      {},
      { sent: "1" },
      { error: "invalid" },
    ];
    for (const query of queries) {
      const html = await render(query);
      expect(html.match(/data-goal="signup_page"/g)).toHaveLength(1);
    }
  });

  it("sends the goal to our counter only on the production deploy", async () => {
    expect(await render()).toContain('data-site="none"');
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", "https://situation.dividendsolo.com");
    try {
      expect(await render()).toContain(
        'data-site="situation.dividendsolo.com"',
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
