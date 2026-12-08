import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { AccountMenu } from "@/app/desk/account-menu";
import { SitePage } from "@/app/site-page";
import { currentVisitor } from "@/desk/visitor";
import "@/app/landing/landing.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Your access" };

const press =
  "transition-transform duration-[160ms] ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 motion-reduce:active:brightness-[0.92]";

const cta = `flex h-12 items-center justify-center rounded-sm bg-amber font-display text-xl font-bold uppercase tracking-wider text-ground sm:self-start sm:px-8 ${press}`;

const heading = "site-display site-big text-text";

const aside =
  "flex flex-col gap-1.5 border border-rule bg-raised px-5 py-4 font-mono text-base text-muted";

const pill =
  "inline-flex min-h-11 items-center rounded-sm border border-amber px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-amber";

const ghost = `inline-flex min-h-11 items-center gap-2 rounded-sm border border-rule px-3.5 py-2 font-mono text-[11px] tracking-[0.14em] text-muted hover:border-muted hover:text-text ${press}`;

type EntranceStyle = CSSProperties & Partial<Record<`--${string}`, string>>;

const statusIn: EntranceStyle = { "--rise": "0px", "--dur": "400ms" };

const noteIn: EntranceStyle = {
  "--delay": "80ms",
  "--rise": "8px",
  "--dur": "500ms",
};

const ctaIn: EntranceStyle = {
  "--delay": "140ms",
  "--rise": "6px",
  "--dur": "500ms",
};

const easternDay = (at: Date) =>
  at.toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "America/New_York",
  });

export default async function Bought({
  searchParams,
}: {
  searchParams: Promise<{ check?: string }>;
}) {
  const visitor = await currentVisitor(new Date());
  const { person } = visitor;
  const lifetime = person?.access === "lifetime";
  const subscriber = person?.access === "subscription";
  const buyer = lifetime || subscriber ? person : null;
  const checkEmail = !buyer && (await searchParams).check === "email";
  const confirmed = Boolean(buyer) || checkEmail;
  const bar = buyer
    ? `ACCESS GRANTED // ${lifetime ? "LIFETIME ACCESS" : "LIVE ACCESS"}`
    : checkEmail
      ? "ACCESS GRANTED // CHECK YOUR EMAIL"
      : "PAYMENT RECEIVED // CONFIRMING WITH POLAR";
  const term = buyer ? (lifetime ? "LIFETIME" : "SUBSCRIPTION") : "PENDING";
  return (
    <SitePage
      bar={bar}
      nav={
        <>
          {buyer ? (
            <span className={pill}>
              {lifetime ? "LIFETIME ACCESS" : "LIVE ACCESS"}
            </span>
          ) : null}
          {visitor.person ? null : (
            <Link href="/session/new" className={ghost}>
              Sign in
            </Link>
          )}
          {visitor.person ? (
            <AccountMenu
              person={visitor.person}
              access={visitor.access}
              tester={visitor.tester}
              viewAs={visitor.viewAs}
            />
          ) : null}
        </>
      }
    >
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-7 px-4 py-16">
        <div
          className="grid w-full grid-cols-1 gap-x-6 gap-y-2 border-y border-rule py-3 font-mono text-base text-blue sm:grid-cols-3 thanks-in"
          style={statusIn}
        >
          <span>
            STATUS{" "}
            {confirmed ? (
              <b className="font-normal text-green">CONFIRMED</b>
            ) : (
              <b className="font-normal text-amber">CONFIRMING</b>
            )}
          </span>
          <span>
            VIA <b className="font-normal text-text">POLAR</b>
          </span>
          <span>
            TERM <b className="font-normal text-text">{term}</b>
          </span>
        </div>
        {buyer ? (
          <>
            <h1 className={`${heading} thanks-in`}>
              Thank you.
              <br />
              {lifetime ? "You have lifetime access." : "You're live."}
            </h1>
            <p className="text-lg text-body thanks-in" style={noteIn}>
              This browser is live now. On another device, sign in with{" "}
              <strong className="whitespace-nowrap font-mono font-medium text-text">
                {buyer.email}
              </strong>{" "}
              and we email you a link.
            </p>
            <div
              className="flex flex-col gap-5 sm:flex-row sm:items-center thanks-in"
              style={ctaIn}
            >
              <Link href="/desk" className={cta}>
                Open the desk →
              </Link>
              <span className="font-mono text-base text-muted">
                {lifetime
                  ? "Lifetime means for as long as Situation runs."
                  : buyer.subscriptionEndsAt
                    ? `Live until ${easternDay(buyer.subscriptionEndsAt)}.`
                    : "Your plan renews until you cancel."}
              </span>
            </div>
          </>
        ) : checkEmail ? (
          <>
            <h1 className={`${heading} thanks-in`}>
              Thank you.
              <br />
              Your access is ready.
            </h1>
            <p className="text-lg text-body thanks-in" style={noteIn}>
              Check your email to sign in. We sent a magic link to the email you
              paid with.
            </p>
            <div className={`${aside} thanks-in`} style={ctaIn}>
              <span>If the link does not arrive</span>
              <span>
                Sign in with the email you paid with and we send you another.
              </span>
            </div>
            <Link
              href="/session/new"
              className={`${cta} thanks-in`}
              style={ctaIn}
            >
              Sign in →
            </Link>
          </>
        ) : (
          <>
            <h1 className={`${heading} thanks-in`}>Thank you.</h1>
            <p className="text-lg text-body thanks-in" style={noteIn}>
              We're confirming your payment with Polar.
            </p>
            <div className={`${aside} thanks-in`} style={ctaIn}>
              <span>If the payment is still confirming</span>
              <span>
                It takes a minute with Polar. Sign in with the email you paid
                with and we send you a link.
              </span>
            </div>
            <Link
              href="/session/new"
              className={`${cta} thanks-in`}
              style={ctaIn}
            >
              Sign in →
            </Link>
          </>
        )}
      </main>
    </SitePage>
  );
}
