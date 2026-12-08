import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Alert, PasswordCard } from "@/app/session/auth-card";
import { FocusOnLoad } from "@/app/session/new/focus-on-load";
import { FLASH_EMAIL, readFlashEmail } from "@/session/flash";
import { PASSWORD_ERRORS, type PasswordError } from "@/session/passwords";

export const metadata: Metadata = { title: "Forgot password · Situation" };

export default async function ForgotPassword({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const email = readFlashEmail((await cookies()).get(FLASH_EMAIL)?.value);
  const alert =
    error && error in PASSWORD_ERRORS
      ? PASSWORD_ERRORS[error as PasswordError]
      : null;
  return (
    <PasswordCard head="Forgot password">
      <h1>Reset your password.</h1>
      {alert ? <Alert>{alert}</Alert> : null}
      <form method="post" action="/passwords" className="auth2-form">
        <label htmlFor="email_address" className="site-mono">
          Email
        </label>
        <input
          id="email_address"
          name="email_address"
          type="email"
          required
          defaultValue={email}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="you@email.com"
          className="site-input"
        />
        <button type="submit" className="site-cta">
          Email reset instructions
        </button>
        <FocusOnLoad id="email_address" />
      </form>
    </PasswordCard>
  );
}
