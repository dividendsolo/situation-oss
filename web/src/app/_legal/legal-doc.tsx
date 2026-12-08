import Link from "next/link";
import type { ReactNode } from "react";
import { AuthorByline } from "@/about/byline";
import { SitePage } from "@/app/site-page";
import { loadContactEmail } from "@/config/situations";
import "./legal.css";

export const LEGAL_UPDATED = "2026-11-25";

export function contactEmail() {
  return loadContactEmail();
}

export function Mail({ to }: { to: string }) {
  return <a href={`mailto:${to}`}>{to}</a>;
}

export function LegalDoc({
  bar,
  title,
  sections,
  children,
}: {
  bar: string;
  title: string;
  sections: [id: string, label: string][];
  children: ReactNode;
}) {
  return (
    <SitePage
      bar={bar}
      nav={
        <Link href="/desk" className="legal-ghost">
          Back to the desk
        </Link>
      }
    >
      <main className="legal">
        <aside className="legal-side">
          <h1>{title}</h1>
          <p className="legal-updated">Last updated {LEGAL_UPDATED}</p>
          <AuthorByline />
          <nav className="legal-rail" aria-label={`${title} sections`}>
            {sections.map(([id, label]) => (
              <a key={id} href={`#${id}`}>
                {label}
              </a>
            ))}
          </nav>
        </aside>
        <div className="legal-body">{children}</div>
      </main>
    </SitePage>
  );
}
