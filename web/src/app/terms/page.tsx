import type { Metadata } from "next";
import { contactEmail, LegalDoc, Mail } from "@/app/_legal/legal-doc";
import { publicPageMetadata } from "@/seo/page-metadata";

const TERMS_TITLE =
  "Terms of use: the plans, the purchase, the rules · Situation";

export const metadata: Metadata = publicPageMetadata({
  path: "/terms",
  title: TERMS_TITLE,
  description:
    "The terms for SITUATION: the 7 days live, the plans, what lifetime access means, and acceptable use.",
});

export default function Terms() {
  const contact = contactEmail();
  return (
    <LegalDoc
      bar="TERMS // THE WEEK, THE PURCHASE, THE RULES"
      title="Terms"
      sections={[
        ["what", "What Situation is"],
        ["week", "7 days live"],
        ["purchase", "The purchase"],
        ["life", "Lifetime access"],
        ["use", "Acceptable use"],
        ["changes", "Changes"],
      ]}
    >
      <section id="what">
        <h2>What Situation is</h2>
        <p>
          Situation is a monitor of what its sources report: the wire, the map,
          and market prices on one desk. It is not analysis or advice of any
          kind, financial, legal, or safety. Sources get things wrong and
          stories change; check what matters to you at the source, which every
          line names. Prices are delayed.
        </p>
      </section>

      <section id="week">
        <h2>7 days live</h2>
        <p>
          Sign up, by magic link or with a password, and the browser you first
          sign in with watches the desk and the map live for 7 days, with no
          card. It is once per email address. Without it, the desk and the map
          run one hour behind.
        </p>
      </section>

      <section id="purchase">
        <h2>The purchase</h2>
        <p>
          Situation is sold in two plans, both through Polar, which takes the
          payment as merchant of record. Monthly is $5 a month and yearly is $50
          a year, and both renew until you cancel them in Polar. Polar's own
          terms cover the payment itself.
        </p>
      </section>

      <section id="life">
        <h2>Lifetime access</h2>
        <p>
          Lifetime access was one payment, and nothing renews. It is no longer
          on sale. "Lifetime" means for as long as Situation runs. If Situation
          ever shuts down for good, buyers get 30 days' notice by email first.
        </p>
      </section>

      <section id="use">
        <h2>Acceptable use</h2>
        <p>
          Read it, watch it, share links to it. Do not scrape the desk, the
          wire, or the map, and do not resell or republish the wire. We may end
          access used that way.
        </p>
      </section>

      <section id="changes">
        <h2>Changes</h2>
        <p>
          When these terms change, the date at the top changes with them.
          Questions go to <Mail to={contact} />.
        </p>
      </section>
    </LegalDoc>
  );
}
