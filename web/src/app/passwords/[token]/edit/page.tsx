import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Alert, PasswordCard } from "@/app/session/auth-card";
import { getAuth } from "@/auth/server";
import {
  PASSWORD_ERRORS,
  type PasswordError,
  resetTokenValid,
} from "@/session/passwords";

export const metadata: Metadata = { title: "New password · Situation" };

export const dynamic = "force-dynamic";

export default async function NewPassword({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  if (!(await resetTokenValid(getAuth(), token)))
    redirect("/passwords/new?error=invalid");
  const alert =
    error && error in PASSWORD_ERRORS
      ? PASSWORD_ERRORS[error as PasswordError]
      : null;
  return (
    <PasswordCard head="New password">
      <h1>Update your password.</h1>
      {alert ? <Alert>{alert}</Alert> : null}
      <form
        method="post"
        action={`/passwords/${encodeURIComponent(token)}`}
        className="auth2-form"
      >
        <label htmlFor="password" className="site-mono">
          New password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          maxLength={72}
          autoComplete="new-password"
          className="site-input"
        />
        <label htmlFor="password_confirmation" className="site-mono">
          Repeat it
        </label>
        <input
          id="password_confirmation"
          name="password_confirmation"
          type="password"
          required
          maxLength={72}
          autoComplete="new-password"
          className="site-input"
        />
        <button type="submit" className="site-cta">
          Save
        </button>
      </form>
    </PasswordCard>
  );
}
