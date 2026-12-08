import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountMenu } from "@/app/desk/account-menu";
import { SitePage } from "@/app/site-page";
import { unsubscribe } from "@/daily/unsubscribe";
import { getDb } from "@/db/server";
import { currentVisitor } from "@/desk/visitor";
import "@/app/landing/landing.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Unsubscribed" };

const press =
  "transition-transform duration-[var(--press-duration)] ease-[var(--ease-out)] active:scale-[var(--press-scale)] motion-reduce:transition-none motion-reduce:active:scale-100 motion-reduce:active:brightness-[var(--press-brightness)]";

const cta = `flex h-12 items-center justify-center rounded-sm bg-amber font-display text-xl font-bold uppercase tracking-wider text-ground sm:self-start sm:px-8 ${press}`;

const ghost = `inline-flex min-h-11 items-center gap-2 rounded-sm border border-rule px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-muted hover:border-muted hover:text-text ${press}`;

export default async function Unsubscribed({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!(await unsubscribe(getDb(), token, new Date()))) notFound();
  const { person, access, tester, viewAs } = await currentVisitor(new Date());
  return (
    <SitePage
      bar="UNSUBSCRIBED // NO MORE MORNING EMAIL"
      nav={
        <>
          {person ? null : (
            <Link href="/session/new" className={ghost}>
              Sign in
            </Link>
          )}
          {person ? (
            <AccountMenu
              person={person}
              access={access}
              tester={tester}
              viewAs={viewAs}
            />
          ) : null}
        </>
      }
    >
      <main className="flex flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 py-16">
          <h1 className="site-display site-big text-text">
            You have been unsubscribed.
          </h1>
          <p className="text-lg text-body">
            You will no longer receive the daily email.
          </p>
          <Link href="/desk" className={cta}>
            Back to the desk →
          </Link>
        </div>
      </main>
    </SitePage>
  );
}
