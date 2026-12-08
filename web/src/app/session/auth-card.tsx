import "./auth.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { SitePage } from "@/app/site-page";

export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="site-flash is-alert">
      {children}
    </p>
  );
}

export function LastUsed() {
  return <span className="auth-last">Last used</span>;
}

export function AuthTicks() {
  return (
    <>
      <span className="site-tick tl" aria-hidden="true" />
      <span className="site-tick tr" aria-hidden="true" />
      <span className="site-tick bl" aria-hidden="true" />
      <span className="site-tick br" aria-hidden="true" />
    </>
  );
}

export function AuthCard({
  head,
  children,
}: {
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="auth2-main">
      <div className="auth2">
        <AuthTicks />
        <div className="site-cardhead site-mono">{head}</div>
        {children}
      </div>
    </main>
  );
}

export function PasswordCard({
  head,
  children,
}: {
  head: string;
  children: ReactNode;
}) {
  return (
    <SitePage
      bar="ACCESS CONTROL // PASSWORD RESET"
      nav={
        <Link
          href="/session/new"
          className="flex min-h-11 items-center hover:text-text"
        >
          Back to sign in
        </Link>
      }
    >
      <AuthCard head={<span>{head}</span>}>
        <div className="auth2-body">{children}</div>
      </AuthCard>
    </SitePage>
  );
}
