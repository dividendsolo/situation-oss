import type { Metadata } from "next";
import { contactEmail, LegalDoc, Mail } from "@/app/_legal/legal-doc";
import { publicPageMetadata } from "@/seo/page-metadata";

const PRIVACY_TITLE =
  "Privacy policy: what Situation keeps, and why · Situation";

export const metadata: Metadata = publicPageMetadata({
  path: "/privacy",
  title: PRIVACY_TITLE,
  description:
    "What SITUATION collects, why, who receives it, how long it is kept, and how to have it deleted.",
});

export default function Privacy() {
  const contact = contactEmail();
  return (
    <LegalDoc
      bar="PRIVACY // WHAT WE KEEP AND WHY"
      title="Privacy"
      sections={[
        ["collect", "What we collect"],
        ["why", "Why"],
        ["who", "Who receives it"],
        ["keep", "How long we keep it"],
        ["unsubscribe", "Unsubscribe"],
        ["delete", "Deletion"],
      ]}
    >
      <section id="collect">
        <h2>What we collect</h2>
        <ul>
          <li>
            <span>
              <b>Your email address</b>, when you sign up (by magic link or with
              a password), sign in, or buy.
            </span>
          </li>
          <li>
            <span>
              <b>A password</b>, only if you sign up with one, kept as a one-way
              hash we cannot read back.
            </span>
          </li>
          <li>
            <span>
              <b>Your tickers.</b> The symbols you add to MY TICKERS, kept on
              your account so the list follows you to another browser.
            </span>
          </li>
          <li>
            <span>
              <b>An agent key</b>, only if you make one in the account menu,
              kept as a one-way hash we cannot read back, with the day it was
              made and the day it was last used.
            </span>
          </li>
          <li>
            <span>
              <b>Sign-in cookies.</b> A signed cookie keeps your browser signed
              in or live, and a second one remembers how you signed in last, so
              the sign-in page can mark it. When you start a checkout, a third
              signed cookie holds its id, so the browser that paid can sign in
              when it comes back from Polar. When you sign up with a password, a
              fourth signed cookie marks the browser that set it, so the confirm
              link keeps the password only when it is opened there. No
              advertising cookies.
            </span>
          </li>
          <li>
            <span>
              <b>The attribution cookie.</b> The page you first arrived on, the
              site that sent you and the campaign in the link, kept in one
              cookie so a sign-up can be traced to the episode or the post that
              brought you in. The same fields are stamped on your account at
              your first sign-in.
            </span>
          </li>
          <li>
            <span>
              <b>The Polar order id</b> when you buy, so the purchase stays tied
              to your email, and the day a monthly or yearly plan's paid period
              ends, so the desk knows when it is over. Your card goes to Polar,
              never to us.
            </span>
          </li>
          <li>
            <span>
              <b>Password accounts only:</b> the IP address and browser of each
              signed-in session, until you sign out.
            </span>
          </li>
        </ul>
        <p>
          <b>Session replays.</b> We also record session replays on the pages
          where we ask people to sign up or subscribe, so we can see where a
          visit gets stuck. A replay holds the pages you loaded, the elements
          you clicked, how far you scrolled, which form fields you touched, the
          errors the page showed and how many times the page itself changed. It
          never holds text you typed: a form field is recorded as touched or
          not, and a password or card field is named and marked filled and
          nothing else. A replay is tied to the same daily one-way identifier
          our visitor count uses, never to your address, your browser or a name.
          Replays are kept for 30 days and then deleted.
        </p>
        <p>
          The desk also saves a few choices (the order of the columns, the wire
          you last opened) in your own browser's storage. They stay on your
          device and are not sent to us.
        </p>
      </section>

      <section id="why">
        <h2>Why</h2>
        <ul>
          <li>
            <span>
              <b>The 7 days live:</b> your first sign-in turns your browser live
              for 7 days, once per email.
            </span>
          </li>
          <li>
            <span>
              <b>Sign up and sign in:</b> the magic link or the confirm link
              goes to your email, and the cookie keeps you signed in.
            </span>
          </li>
          <li>
            <span>
              <b>Situation Daily:</b> the daily email of each situation's top
              lines, sent to confirmed emails.
            </span>
          </li>
          <li>
            <span>
              <b>The purchase:</b> the order id ties your purchase to your
              email.
            </span>
          </li>
          <li>
            <span>
              <b>Attribution:</b> which episode, post or link a sign-up came
              from, so the writing that brings readers in can be measured.
            </span>
          </li>
        </ul>
        <p>We do not sell your email or share it for marketing.</p>
      </section>

      <section id="who">
        <h2>Who receives it</h2>
        <ul>
          <li>
            <span>
              <b>Resend</b> sends every email (the magic link, the confirm link,
              Situation Daily), so it sees your address.
            </span>
          </li>
          <li>
            <span>
              <b>Polar</b> takes the payment as merchant of record. Checkout
              runs on Polar's site under Polar's own terms and privacy policy.
            </span>
          </li>
          <li>
            <span>
              <b>analytics.dividendsolo.com</b>, our own counter: it counts each
              page a visitor opens, the actions on it (a shared link opened, the
              sign-up page reached, how far down each section of the front page
              a visitor scrolled), the site that sent them and the campaign in
              the link, and it records each payment for a plan as the amount,
              the currency and Polar's order number, joined to the visit that
              made it. A visit is a number that changes every day, and your
              browser holds today's number in one cookie so a payment can be
              joined to the visit that made it. It sets no advertising cookie,
              and beyond that one it keeps neither your IP address nor your
              browser.
            </span>
          </li>
          <li>
            <span>
              <b>Cloudflare R2</b> stores the nightly off-server copy of the
              database, which includes your email address. It is encrypted at
              rest, kept 30 days, and used only for disaster recovery.
            </span>
          </li>
        </ul>
        <p>
          Some parts of a page load straight from another service, so that
          service sees your IP address and browser, the same as any site you
          visit. None of them gets your email address.
        </p>
        <ul>
          <li>
            <span>
              <b>YouTube</b> plays the live video, through its privacy-enhanced
              embed (youtube-nocookie.com).
            </span>
          </li>
          <li>
            <span>
              <b>OpenFreeMap</b> serves the map tiles and map fonts.
            </span>
          </li>
          <li>
            <span>
              <b>Amazon Web Services</b> hosts the public Terrain Tiles
              elevation data behind the 3D map.
            </span>
          </li>
          <li>
            <span>
              <b>X</b> serves the photos and video on X posts in the wire.
            </span>
          </li>
          <li>
            <span>
              <b>VesselFinder</b> serves the ship-tracking map.
            </span>
          </li>
          <li>
            <span>
              <b>ADS-B Exchange</b> serves the air traffic map.
            </span>
          </li>
          <li>
            <span>
              <b>GPSJam</b> serves the GPS jamming map.
            </span>
          </li>
        </ul>
        <p>
          Other than the backup copy named above, your email address and account
          stay on our own server.
        </p>
      </section>

      <section id="keep">
        <h2>How long we keep it</h2>
        <ul>
          <li>
            <span>
              <b>Your email address:</b> for as long as Situation runs,
              unsubscribed or not, so the 7 days live stay once per email. Ask
              and we delete it.
            </span>
          </li>
          <li>
            <span>
              <b>Your tickers:</b> with your account, until you ask us to delete
              it.
            </span>
          </li>
          <li>
            <span>
              <b>An agent key:</b> until you revoke it in the account menu, or
              until you ask us to delete your account.
            </span>
          </li>
          <li>
            <span>
              <b>The nightly backup:</b> 14 days on our own server, then 30 days
              in the encrypted copy at Cloudflare R2, then rotated out. A backup
              is used only for disaster recovery, so an address you asked us to
              delete can survive in one until it rotates out.
            </span>
          </li>
          <li>
            <span>
              <b>The Polar order id:</b> for as long as Situation runs, because
              lifetime access has no end date.
            </span>
          </li>
          <li>
            <span>
              <b>Sign-in cookies:</b> until you sign out or clear them in your
              browser. The cookie that remembers how you signed in last stays
              after you sign out, until you clear it. The checkout cookie lasts
              an hour, or until you come back from paying and sign in. The
              sign-up cookie lasts a day, as long as the confirm link.
            </span>
          </li>
          <li>
            <span>
              <b>The attribution cookie:</b> 90 days, or until you clear it in
              your browser. The campaign stamped on your account at your first
              sign-in stays with your email address.
            </span>
          </li>
          <li>
            <span>
              <b>The visitor cookie:</b> a day, or until you clear it in your
              browser. It holds the number our own counter filed today's visits
              under, so a payment made today can be joined to the visit that
              made it.
            </span>
          </li>
          <li>
            <span>
              <b>The step cookie:</b> five minutes after a sign-up, or an hour
              after you click a price. It holds the step the page cannot report
              until the next page loads (a first sign-in, or a checkout
              started), and that page clears it at once.
            </span>
          </li>
        </ul>
      </section>

      <section id="unsubscribe">
        <h2>Unsubscribe</h2>
        <p>
          Every Situation Daily email and the confirmation email carry a
          one-click unsubscribe link at the bottom. One click stops the email.
          No sign-in needed.
        </p>
      </section>

      <section id="delete">
        <h2>Deletion</h2>
        <p>
          To have your email address and everything tied to it deleted, write to{" "}
          <Mail to={contact} /> from that address. Deleting it ends any access
          tied to it, a purchase included.
        </p>
      </section>
    </LegalDoc>
  );
}
