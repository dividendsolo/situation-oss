import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { SignupPageGoal } from "@/analytics/signup-page-goal";
import { trackedSite } from "@/analytics/tracker";
import { Alert, AuthCard, LastUsed } from "@/app/session/auth-card";
import { SitePage } from "@/app/site-page";
import { FLASH_EMAIL, readFlashEmail } from "@/session/flash";
import { LAST_SIGN_IN_COOKIE, lastSignInMethod } from "@/session/last-sign-in";
import { SIGN_IN_ERRORS, type SignInError } from "@/session/sign-in";
import { FocusOnLoad } from "./focus-on-load";

export const metadata: Metadata = {
  title: "Sign in or sign up · Situation",
  robots: { index: false, follow: true },
};

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { sent, error } = await searchParams;
  const jar = await cookies();
  const email = readFlashEmail(jar.get(FLASH_EMAIL)?.value);
  const lastUsed = lastSignInMethod(jar.get(LAST_SIGN_IN_COOKIE)?.value);
  const alert =
    error && error in SIGN_IN_ERRORS
      ? SIGN_IN_ERRORS[error as SignInError]
      : null;
  return (
    <SitePage
      bar="ACCESS CONTROL // MAGIC LINK, ONCE, 15 MINUTES"
      nav={
        <Link
          href="/desk"
          className="flex min-h-11 items-center hover:text-text"
        >
          Back to the desk
        </Link>
      }
    >
      <SignupPageGoal site={trackedSite()} />
      <AuthCard
        head={
          <>
            <span>Sign in or sign up</span>
            <span>Step {sent ? 2 : 1} / 2</span>
          </>
        }
      >
        <div className="auth2-body">
          {alert ? <Alert>{alert}</Alert> : null}
          {sent ? (
            <div className="auth2-sent">
              <h1>Check your inbox.</h1>
              <p>
                {sent === "confirm"
                  ? "Your account is made. One link to confirm is on its way. It works once, for 24 hours."
                  : "The magic link is on its way. It works once, for 15 minutes."}
              </p>
            </div>
          ) : (
            <>
              <h1>Email, then the link.</h1>
              <form method="post" action="/sign-in" className="auth2-form">
                <label htmlFor="link_email" className="site-mono">
                  Email
                  {lastUsed === "link" ? <LastUsed /> : null}
                </label>
                <input
                  id="link_email"
                  name="email_address"
                  type="email"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="you@email.com"
                  className="site-input lowercase"
                />
                <button type="submit" className="site-cta">
                  Send magic link
                </button>
                <FocusOnLoad id="link_email" />
              </form>
            </>
          )}
        </div>
        {sent ? null : (
          <details open>
            <summary className="site-mono">
              <span>
                Or use a password
                {lastUsed === "password" ? <LastUsed /> : null}
              </span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </summary>
            <form method="post" action="/session" className="auth2-form">
              <label htmlFor="password_email" className="site-mono">
                Email
              </label>
              <input
                id="password_email"
                name="email_address"
                type="email"
                required
                defaultValue={email}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="you@email.com"
                className="site-input lowercase"
              />
              <label htmlFor="password" className="site-mono">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                maxLength={72}
                autoComplete="current-password"
                placeholder="••••••••"
                className="site-input"
              />
              <button type="submit" className="site-outline is-gray">
                Sign in or sign up
              </button>
              <Link href="/passwords/new" className="site-textlink site-mono">
                Forgot password
              </Link>
            </form>
          </details>
        )}
      </AuthCard>
    </SitePage>
  );
}
