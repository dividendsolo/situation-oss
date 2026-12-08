import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { accessFor } from "@/access/access";
import { loadSituations } from "@/config/situations";
import type { Visitor } from "@/desk/visitor";
import type { Teaser, WireCount } from "@/landing/landing";
import type { Monitor } from "@/landing/monitor";
import { landingFaqJsonLd } from "@/landing/seo";
import { LIVE_PAGES, SEARCH_PAGES } from "@/search-pages/pages";
import { GODSVIEW_AI, VS_PAGES } from "@/vs/pages";
import { LandingView, type Query } from "./landing-view";

const publicFile = (name: string) =>
  statSync(fileURLToPath(new URL(`../../../public/${name}`, import.meta.url)))
    .size;

const now = new Date("2026-10-12T14:05:00Z");

const ORIGIN = "https://situation.test";
const HEADLINE =
  "Every situation that moves a market, on one live map, refreshed every minute.";
const LEDE =
  '<p class="site-lede"><strong>One click, no card</strong>, and the map is live in front of you in about 3 seconds.</p>';
const FOUNDER_SENTENCE =
  "I built Situation because following world events meant jumping between X, YouTube and three open screens. Now every situation is in one place, and the alerts come to you.";

const REVIEW_QUOTE =
  "its transparent source attribution and rapid refresh cycle render it a viable addition to the preliminary stages of an open-source intelligence collection architecture.";
const REVIEW_URL =
  "https://www.specialeurasia.com/2026/11/13/osint-tools-situation-platform/";

const STEPS = [
  "Open the live map - free, one hour behind.",
  "Put in your email - the desk goes live for 7 days.",
  "Point at a headline - the map slides to the event.",
];

const guest: Visitor = {
  person: null,
  access: accessFor(null, now),
  tester: false,
  viewAs: null,
};

const WIRE_TEASER: Teaser = {
  situation: "iran",
  title: "A line on the wire",
  source: "Reuters",
  ago: "3m",
};

const render = (
  query: Query = {},
  visitor = guest,
  flashEmail = "",
  flashAlert = "",
  monitor: Monitor | null = null,
  teasers: Teaser[] = [],
  wire: WireCount | null = null,
) =>
  renderToStaticMarkup(
    <LandingView
      query={query}
      now={now}
      visitor={visitor}
      situations={loadSituations()}
      tape={[]}
      teasers={teasers}
      monitor={monitor}
      wire={wire}
      flashEmail={flashEmail}
      flashAlert={flashAlert}
      site={ORIGIN}
    />,
  );

const paneOf = (html: string, name: string) => {
  const start = html.indexOf(`data-week-pane="${name}"`);
  const open = html.lastIndexOf("<div", start);
  return html.slice(open, html.indexOf("</form>", start));
};

const offerPaneOf = (html: string, name: string) => {
  const start = html.indexOf(`data-week-pane="${name}"`);
  const end =
    name === "link"
      ? html.indexOf('data-week-pane="password"', start)
      : html.indexOf('id="pricing"', start);
  return html.slice(start, end);
};

const offerOf = (html: string) =>
  html.slice(
    html.indexOf('<div class="brief-offer">'),
    html.indexOf('<div class="brief-offer" id="pricing">'),
  );

const headingsOf = (html: string) =>
  [...html.matchAll(/<h[1-3][^>]*>(.*?)<\/h[1-3]>/g)]
    .map((match) => match[1])
    .join(" ");

const h1Of = (html: string) => html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1] ?? "";

const linksNamed = (html: string, name: string) =>
  (html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? []).filter((anchor) =>
    anchor
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .includes(name.toLowerCase()),
  );

describe("the landing page", () => {
  it("one main action to the desk, the week and the plans under it", () => {
    const html = render();
    expect(html).toContain(
      '<a href="/desk" class="site-cta">Open the live map, free',
    );
    const link = paneOf(html, "link");
    expect(link).toContain('action="/sign-in"');
    expect(link).toContain('name="from" value="landing"');
    expect(link).toMatch(/<input type="email"[^>]*name="email_address"/);
    expect(html).toContain(
      '<a href="/buy?plan=monthly" class="site-cta is-md">Go live for $5 a month',
    );
    expect(html).toContain(
      "Live for a week, then <em>$5</em> a month. Cancel any time.",
    );
    expect(html).toContain('Or <a href="/buy?plan=yearly">$50 a year</a>.');
    expect(html).not.toContain('href="/buy?plan=lifetime"');
    expect(html).not.toContain("$99");
    expect(html).not.toContain("first 50 only");
    expect(html).not.toContain("No subscription");
    expect(html).not.toContain("$49");
    expect(html).toContain('href="mailto:hello@dividendsolo.com"');
    expect(html).toContain('href="/changelog"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain(
      '<a href="/session/new" class="site-ghost">Sign in</a>',
    );
  });

  it("offers the two plans on sale and no lifetime plan at all", () => {
    const html = render();
    expect(html).not.toContain('href="/buy?plan=lifetime"');
    expect(html).not.toContain("$99");
    expect(html).not.toContain("lifetime");
    expect(html).not.toContain("launch price");
  });

  it("the #week box opens on the magic link, with the password pane behind it", () => {
    const html = render();
    expect(html).toContain('id="week"');
    expect(paneOf(html, "link")).not.toContain('hidden=""');
    expect(offerOf(html)).toContain("Your email, and the desk goes live.");
    expect(offerOf(html)).not.toContain("Create your account");
    expect(paneOf(html, "password")).toContain('hidden=""');
    expect(paneOf(html, "password")).toContain('action="/session"');
    expect(html.match(/Put it live for 7 days, no card/g)).toHaveLength(2);
    expect(html).toContain("Or sign up with a password instead");
    expect(html).toContain("Or sign up with a magic link instead");
    expect(html).toContain("Stay up to the minute");
  });

  it("an error from the box shows in its own pane with the email kept", () => {
    const html = render(
      { error: "short", mode: "password", email: "evil@example.com" },
      guest,
      "box@example.com",
    );
    expect(html).not.toContain("evil@example.com");
    const password = paneOf(html, "password");
    expect(password).not.toContain('hidden=""');
    expect(password).toContain(
      '<p class="site-flash is-alert" role="alert">A password is 8 characters or more.</p>',
    );
    expect(password).toMatch(/id="week_pw_email"[^>]*value="box@example.com"/);
    expect(paneOf(html, "link")).toContain('hidden=""');
  });

  it("a checkout that could not open shows its message in the week box", () => {
    const html = render({}, guest, "", "Checkout is not open yet.");
    const link = paneOf(html, "link");
    expect(link).toContain(
      '<p class="site-flash is-alert" role="alert">Checkout is not open yet.</p>',
    );
    expect(paneOf(html, "password")).not.toContain("site-flash");
    expect(link).toMatch(/id="week_email"/);
  });

  it("a flash that is not one of the checkout messages shows nothing", () => {
    const html = render({}, guest, "", "<script>alert(1)</script>");
    expect(html).not.toContain("site-flash");
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  it("a query error outranks a checkout message", () => {
    const html = render(
      { error: "short", mode: "password" },
      guest,
      "",
      "Checkout is down for a moment. Try again shortly.",
    );
    expect(paneOf(html, "password")).toContain(
      "A password is 8 characters or more.",
    );
    expect(html).not.toContain("Checkout is down for a moment.");
  });

  it("both bars read OSINT and the wordmark is not a link here", () => {
    const html = render();
    expect(html).toContain(
      "OSINT // DECLASSIFIED // GUEST DESK RUNS ONE HOUR BEHIND",
    );
    expect(html).toContain('<div class="site-bar">OSINT // DECLASSIFIED</div>');
    expect(html).not.toContain("OPEN SOURCE");
    expect(html).not.toContain("UNCLASSIFIED");
    expect(html).toMatch(/<span class="site-brand"><svg/);
  });

  it("the fold says what Situation is, the one click onto the map under it, and the price under the button", () => {
    const html = render();
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(h1Of(html)).toBe(HEADLINE);
    expect(html).toContain(LEDE);
    expect(html).not.toContain("The map shows each event as it happens.");
    expect(html).toContain(
      '<span class="site-note">Because the news moves before the feed does. Free, one hour behind. Live for 7 days with your email. Then $5 a month. No card for the 7 days.</span>',
    );
    const cta = html.indexOf('<a href="/desk" class="site-cta">');
    const note = html.indexOf("Because the news moves before the feed does.");
    const readout = html.indexOf('<div class="site-readout site-mono">');
    expect(cta).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(cta);
    expect(readout).toBeGreaterThan(note);
  });

  it("the pain leads the hero, above the one-liner, with the effort and the outcome under it", () => {
    const html = render();
    const pain = html.indexOf(
      '<p class="site-pain">Bouncing between tabs. Sifting through hot takes. Hearing it late.</p>',
    );
    const h1 = html.indexOf("<h1");
    const lede = html.indexOf(LEDE);
    expect(pain).toBeGreaterThan(-1);
    expect(pain).toBeLessThan(h1);
    expect(h1).toBeLessThan(lede);
    expect(html).not.toContain('site-kicker">01 · The problem');
  });

  it("the hero says refreshed every minute once, and the roster line sits in the four-things block", () => {
    const html = render();
    const hero = html.slice(
      html.indexOf('aria-label="What Situation is"'),
      html.indexOf("X, live news, oil prices and the Treasury, side by side"),
    );
    expect(hero.match(/refreshed every minute/g)).toHaveLength(1);
    expect(hero).toContain("<h1");
    expect(hero).not.toContain("the X roster");
    const situations = loadSituations().length;
    const block = html.slice(
      html.indexOf('<ul class="brief-points">'),
      html.indexOf('class="brief-go"'),
    );
    expect(block).toContain(
      `<li><span>THE DESK</span>${situations} situations side by side: the X roster, live news, oil prices and the Treasury.</li>`,
    );
    expect(block).not.toContain('class="site-note"');
  });

  it("the H1 alone names the category and carries the freshness, with no line under it needed", () => {
    const html = render();
    const h1 = h1Of(html);
    expect(h1).toBe(HEADLINE);
    const words = h1.toLowerCase();
    expect(words).toContain("every situation that moves a market");
    expect(words).toContain("one live map");
    expect(words).toContain("refreshed every minute");
    expect(h1.split(/\s+/).filter(Boolean)).toHaveLength(13);
  });

  it("a three-step block follows the hero, the last step the outcome", () => {
    const html = render();
    expect(html).toContain(
      '<h2 class="site-h2" id="how">Live in 3 steps, no card</h2>',
    );
    const start = html.indexOf('id="how"');
    const steps = html.slice(start, html.indexOf('id="holds"'));
    expect(start).toBeGreaterThan(html.indexOf('id="proof"'));
    expect(steps.match(/class="brief-step"/g)).toHaveLength(3);
    const order = STEPS.map((step) => steps.indexOf(step));
    for (const [index, at] of order.entries()) {
      expect(at, STEPS[index]).toBeGreaterThan(-1);
      if (index > 0) expect(at).toBeGreaterThan(order[index - 1]);
    }
    const hero = html.indexOf('aria-label="What Situation is"');
    expect(start).toBeGreaterThan(hero);
  });

  it("three cards under the claim the holds section proves: the map, the wire and the sound", () => {
    const html = render();
    expect(html).toContain(
      '<h2 class="site-h2" id="holds">Where it happened, who reported it, and how it sounded</h2>',
    );
    expect(html).not.toContain("What the desk holds");
    expect(html).not.toContain("Everything the desk holds");
    const holds = html.slice(
      html.indexOf('id="holds"'),
      html.indexOf('id="faq"'),
    );
    expect(holds.match(/class="brief-cell"/g)).toHaveLength(3);
    expect(html).toContain(
      '<span class="site-kicker is-blue">A · The map</span>',
    );
    expect(html).toContain(
      '<span class="site-kicker is-blue">B · The wire</span>',
    );
    expect(html).toContain(
      '<span class="site-kicker is-blue">C · The sound</span>',
    );
    expect(html).not.toContain("The streams");
    expect(html).not.toContain("The numbers");
    expect(html).not.toContain("The morning");
    expect(holds).toContain(
      "<h3>Each headline lands on its own situation&#x27;s wire</h3>",
    );
    expect(html).not.toContain("Routed, not scrolled");
  });

  it("the proof wall carries the wire's own count and its counted day in the heading, and the still", () => {
    const html = render({}, guest, "", "", null, [], {
      lines: 1204,
      sources: 38,
    });
    expect(html).toContain(
      '<h2 class="site-h2" id="proof">1,204 lines in 7 days to 12 OCT, from 38 sources</h2>',
    );
    expect(html).not.toContain("brief-proof-number");
    expect(html).not.toContain("lines routed in the last 7 days");
    expect(html).toContain(
      '<img class="brief-proof-still" src="/desk-still.jpg"',
    );
    expect(html).toContain(
      'alt="The desk, three situations side by side: the Strait of Hormuz, Ukraine and Russia, and US debt, every line with its source, its filing time and its age."',
    );
    expect(html).toContain(
      "The desk, taken 9 Nov 2026 01:28 UTC · three situations side by side, each line with its source and its age · guest view, one hour behind",
    );
    expect(html).not.toContain("situations on one screen");
    expect(html.match(/class="brief-proof-cell[^"]*"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<blockquote|<cite/);
  });

  it("the proof wall sits right under the hero, the count over the review and the still side by side", () => {
    const html = render({}, guest, "", "", null, [WIRE_TEASER], {
      lines: 10,
      sources: 3,
    });
    const hero = html.indexOf('aria-label="What Situation is"');
    const proof = html.indexOf('id="proof"');
    const how = html.indexOf('id="how"');
    expect(proof).toBeGreaterThan(hero);
    expect(how).toBeGreaterThan(proof);
    const wall = html.slice(
      html.indexOf('<div class="brief-proof-wall">'),
      how,
    );
    const review = wall.indexOf('class="brief-proof-cell is-review"');
    const still = wall.indexOf('class="brief-proof-cell is-still"');
    expect(review).toBeGreaterThan(-1);
    expect(still).toBeGreaterThan(review);
    expect(wall).toContain(`“… ${REVIEW_QUOTE}”`);
  });

  it("quotes the review word for word, credits its author and links the review in a new tab", () => {
    const html = render();
    const block = html.slice(
      html.indexOf('data-scroll-goal="scroll-review"'),
      html.indexOf('id="how"'),
    );
    expect(block).toContain(`“… ${REVIEW_QUOTE}”`);
    expect(block).toContain("Giuliano Bifolchi,");
    expect(block).toContain(
      `<a href="${REVIEW_URL}" target="_blank" rel="noreferrer">SpecialEurasia</a>`,
    );
    expect(block).toContain(
      '<span class="site-kicker">Reviewed by an intelligence publication</span>',
    );
    expect(html).not.toContain("nofollow");
  });

  it("the review is one quote with no rating, logo or picture, above the price box", () => {
    const html = render({}, guest, "", "", null, [], { lines: 10, sources: 3 });
    const start = html.indexOf('class="brief-proof-cell is-review"');
    const block = html.slice(start, html.indexOf("</figure>", start));
    expect(html.indexOf('id="week"')).toBeGreaterThan(start);
    expect(block).not.toContain("<img");
    expect(block).not.toContain("★");
    expect(html.match(/class="brief-review-say"/g)).toHaveLength(1);
  });

  it("a wire that has counted nothing keeps the plain heading, and the still stands alone", () => {
    const html = render({}, guest, "", "", null, [], { lines: 0, sources: 0 });
    expect(html).toContain(
      '<h2 class="site-h2" id="proof">The desk, on a real day</h2>',
    );
    expect(html).not.toContain("lines in 7 days");
    expect(html).toContain('class="brief-proof-cell is-still"');
    expect(html.match(/class="brief-proof-cell[^"]*"/g)).toHaveLength(2);
  });

  it("no wire reading at all leaves the still as the whole wall", () => {
    const html = render();
    expect(html).toContain(
      '<h2 class="site-h2" id="proof">The desk, on a real day</h2>',
    );
    expect(html).not.toContain("lines in 7 days");
    expect(html).toContain('src="/desk-still.jpg"');
  });

  it("an FAQ answers who runs the desk, what a third party checks, how it stops, what the wire is and why the free map waits", () => {
    const html = render();
    expect(html).toContain(
      '<h2 class="site-h2" id="faq">One person runs it. Every line names its source. Cancel any time.</h2>',
    );
    const faq = html.slice(html.indexOf('id="faq"'), html.indexOf('id="week"'));
    expect(faq.match(/class="brief-cell"/g)).toHaveLength(5);
    expect(faq).toContain("<h3>Is this just a feed of X posts?</h3>");
    expect(faq).toContain(
      "No. Situation pulls RSS news and a hand-picked X roster, puts each line on its situation&#x27;s wire with its source and age, and shows it on the map.",
    );
    expect(faq).toContain("<h3>Why is the free map an hour behind?</h3>");
    expect(faq).toContain(
      "The free map runs one hour behind; your email puts it live for 7 days.",
    );
    expect(faq).toContain("<h3>Who runs Situation?</h3>");
    expect(faq).toContain("<h3>What is checked by a third party?</h3>");
    expect(faq).toContain("<h3>What if I want it to stop?</h3>");
    expect(faq).toContain(
      "James builds and runs it alone, from one desk, and answers the mail himself.",
    );
    expect(faq).toContain(
      "Every line names the feed or the account that filed it",
    );
    expect(faq).toContain(
      "the monthly and yearly plans renew in Polar until you cancel them there,",
    );
    expect(html).not.toContain("he answers the mail himself. The changelog");
    expect(faq).not.toContain("in one click, and the 7 free days");
    expect(html.indexOf('id="faq"')).toBeGreaterThan(
      html.indexOf('id="holds"'),
    );
    expect(html.indexOf('id="week"')).toBeGreaterThan(html.indexOf('id="faq"'));
  });

  it("answers the FAQ's own questions in FAQPage markup, word for word", () => {
    const text = render()
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ");
    const faq = landingFaqJsonLd(now);
    expect(faq.mainEntity).toHaveLength(5);
    for (const entry of faq.mainEntity) {
      expect(text).toContain(entry.name);
      expect(text).toContain(
        entry.acceptedAnswer.text.replaceAll("'", "&#x27;"),
      );
    }
  });

  it("shows the date the page was read, the same date the markup carries", () => {
    const faq = landingFaqJsonLd(now);
    expect(faq.dateModified).toBe("2026-10-12T14:05:00.000Z");
    expect(render()).toContain("As of 2026-10-12 14:05 UTC");
    expect(faq.url).toBe("https://situation.dividendsolo.com/");
  });

  it("every way to buy carries its risk reversal under the button", () => {
    const html = render();
    const pricing = html.slice(html.indexOf('id="pricing"'));
    const paid = pricing.indexOf(
      '<a href="/buy?plan=monthly" class="site-cta is-md">',
    );
    expect(paid).toBeGreaterThan(-1);
    expect(
      pricing.indexOf(
        "Cancel any time in Polar, and no card is needed for the 7 free days.",
      ),
    ).toBeGreaterThan(paid);
    for (const pane of ["link", "password"]) {
      const box = offerPaneOf(html, pane);
      const button = box.indexOf('<button type="submit"');
      expect(button, pane).toBeGreaterThan(-1);
      expect(
        box.indexOf("No card. Unsubscribe in one click."),
        pane,
      ).toBeGreaterThan(button);
    }
  });

  it("the desk still ships inside its budget", () => {
    expect(publicFile("desk-still.jpg")).toBeLessThanOrEqual(300 * 1024);
  });

  it("the footer shares the page: the card's map, the one line, the link and the desk", () => {
    const html = render();
    expect(html).toContain(
      '<img class="site-share-card" src="/og.png" alt="Every situation on one live map: the world map with the situations pinned."',
    );
    expect(html).toContain(
      '<p class="site-share-line">Every situation on one live map.</p>',
    );
    expect(html).toContain("data-share-copy");
    expect(html).toContain(
      "https://x.com/intent/post?text=Every%20situation%20on%20one%20live%20map.",
    );
    expect(html).toContain(
      `url=${encodeURIComponent(`${ORIGIN}/?utm_source=x&utm_medium=share&utm_campaign=landing-footer`)}`,
    );
    const share = html.indexOf('class="site-share"');
    const legal = html.indexOf('<nav aria-label="Footer">');
    const desk = html.indexOf(
      '<a href="/desk" class="site-cta is-md">Open the live map',
    );
    expect(html).not.toContain("Go to the desk");
    expect(share).toBeGreaterThan(-1);
    expect(legal).toBeGreaterThan(share);
    expect(desk).toBeGreaterThan(share);
    expect(desk).toBeLessThan(legal);
  });

  it("the body lists each live page by its name, one link a row, under the map card", () => {
    const html = render();
    const holds = html.slice(
      html.indexOf('id="holds"'),
      html.indexOf('id="faq"'),
    );
    expect(holds).toContain(
      '<p class="site-note">Or follow one situation on its own free page:</p>',
    );
    const list = holds.slice(holds.indexOf('<ul class="brief-pages">'));
    expect(list.match(/<li>/g)).toHaveLength(LIVE_PAGES.length);
    for (const page of LIVE_PAGES) {
      expect(list).toContain(
        `<li><a href="${page.path}">${page.name}</a></li>`,
      );
    }
  });

  it("the footer links the search pages", () => {
    const footer = render().split('<nav aria-label="Footer">')[1] ?? "";
    for (const page of SEARCH_PAGES) {
      expect(footer).toContain(`<a href="${page.path}">${page.link}</a>`);
    }
  });

  it("the footer links the MCP server page", () => {
    const footer = render().split('<nav aria-label="Footer">')[1] ?? "";
    expect(footer).toContain('<a href="/mcp-server">MCP SERVER</a>');
  });

  it("links the comparison page from the footer and from the price block", () => {
    const html = render();
    const footer = html.split('<nav aria-label="Footer">')[1] ?? "";
    for (const page of VS_PAGES) {
      expect(footer).toContain(`<a href="${page.path}">${page.link}</a>`);
    }
    const offer = html.split('id="pricing"')[1] ?? "";
    expect(offer).toContain(
      `<a href="${GODSVIEW_AI.path}">Situation vs GodsView AI</a>`,
    );
  });

  it("holds the one link the landing Proof clicks: Open the live map, free, in the hero", () => {
    const html = render();
    const named = linksNamed(html, "Open the live map, free");
    expect(named).toHaveLength(1);
    expect(html.indexOf(named[0] ?? "")).toBeLessThan(
      html.indexOf('class="site-share"'),
    );
  });

  it("the top bar carries the map link, after Sign in, under its own short label", () => {
    const html = render();
    const nav = html.slice(
      html.indexOf('aria-label="Site"'),
      html.indexOf("</nav>"),
    );
    const signIn = nav.indexOf(">Sign in</a>");
    const map = nav.indexOf(
      '<a href="/desk" class="site-hide-sm site-cta is-sm">Open the live map</a>',
    );
    expect(signIn).toBeGreaterThan(-1);
    expect(map).toBeGreaterThan(signIn);
  });

  it("PRICING is in the nav and lands on the paid offer", () => {
    const html = render();
    expect(html).toContain(
      '<a href="#pricing" class="site-hide-sm site-navlink">PRICING</a>',
    );
    expect(html).toContain('<div class="brief-offer" id="pricing">');
    expect(html.indexOf('href="#pricing"')).toBeLessThan(
      html.indexOf('<a href="/changelog"'),
    );
  });

  it("the problem beat keeps James's lines and the story has three beats and bars", () => {
    const html = render();
    expect(h1Of(html)).toBe(HEADLINE);
    expect(html.match(/data-story-beat/g)).toHaveLength(3);
    expect(html.match(/data-story-bar/g)).toHaveLength(3);
    expect(html).toContain('<div class="brief-beats">');
    expect(html).toContain('class="brief-beat is-on"');
    expect(html).not.toContain("data-story-beat hidden");
    expect(html.match(/brief-beat is-on/g)).toHaveLength(1);
    expect(html).toContain('src="/scroll-story-web.mp4"');
    expect(html).not.toContain('src="/scroll-story.mp4"');
    expect(html).toContain('poster="/scroll-story-poster.jpg"');
    expect(html).toContain('preload="none"');
  });

  it("the four things come under the heading that makes the claim, with no label line", () => {
    const html = render();
    expect(html).toContain(
      "<li><span>THE SOUND</span>Hear it the moment something new lands.</li>",
    );
    expect(html).not.toContain("PING");
    const heading = html.indexOf(
      "X, live news, oil prices and the Treasury, side by side",
    );
    const points = html.indexOf('<ul class="brief-points">');
    expect(heading).toBeGreaterThan(-1);
    expect(points).toBeGreaterThan(heading);
    expect(html).not.toContain("brief-claim");
  });

  it("the category's phrases are in the headings, and the fold leads with the claim", () => {
    const html = render();
    const headings = headingsOf(html).toLowerCase();
    expect(headings).toContain("live map");
    expect(headings).toContain("conflict map");
    expect(headings).not.toContain("bouncing between tabs");
    expect(h1Of(html)).toBe(HEADLINE);
  });

  it("says monitor, not analysis", () => {
    const html = render();
    expect(html).toContain("A monitor, not analysis.");
    expect(headingsOf(html)).not.toMatch(/analysis/i);
  });

  it("every section after the hero reports its own scroll goal to DataFast", () => {
    const html = render({}, guest, "", "", null, [WIRE_TEASER]);
    expect(html).toContain(
      '<section class="brief-founder" aria-label="Who makes Situation" data-scroll-goal="scroll-founder">',
    );
    expect(html).toContain(
      `<section class="brief-wire" aria-label="Latest wire headlines" data-scroll-goal="scroll-wire">`,
    );
    expect(html).toContain(
      '<section class="brief-wrap brief-holds" aria-labelledby="holds" data-scroll-goal="scroll-holds">',
    );
    expect(html).toContain(
      '<section class="brief-access" id="week" aria-label="Live access" data-scroll-goal="scroll-pricing">',
    );
    expect(html).toContain(
      '<section class="brief-wrap brief-proof" aria-labelledby="proof" data-scroll-goal="scroll-review">',
    );
    expect(html).toContain(
      '<footer class="site-foot site-mono" data-scroll-goal="scroll-footer">',
    );
  });

  it("the scroll goals are the page's six, in page order, and nothing before the hero has one", () => {
    const html = render({}, guest, "", "", null, [WIRE_TEASER]);
    const goals = [...html.matchAll(/data-scroll-goal="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(goals).toEqual([
      "scroll-review",
      "scroll-wire",
      "scroll-founder",
      "scroll-holds",
      "scroll-pricing",
      "scroll-footer",
    ]);
    expect(new Set(goals).size).toBe(goals.length);
    for (const goal of goals) {
      expect(goal).toMatch(/^scroll-[a-z]+(-[a-z]+)*$/);
      expect(goal.length).toBeLessThanOrEqual(64);
    }
    const hero = html.indexOf('aria-label="What Situation is"');
    expect(hero).toBeGreaterThan(-1);
    expect(html.slice(0, hero)).not.toContain("data-scroll-goal");
  });

  it("the founder sentence, signed, sits under the hero and before the holds heading", () => {
    const html = render();
    expect(html).toContain(FOUNDER_SENTENCE);
    const hero = html.indexOf('aria-label="What Situation is"');
    const founder = html.indexOf('aria-label="Who makes Situation"');
    const holds = html.indexOf('id="holds"');
    expect(hero).toBeGreaterThan(-1);
    expect(founder).toBeGreaterThan(hero);
    expect(holds).toBeGreaterThan(founder);
    const block = html.slice(founder, holds);
    expect(block).toContain(FOUNDER_SENTENCE);
    expect(block).toContain(
      'class="brief-founder-name"><a href="/about">James</a>',
    );
    expect(html.match(/James/g)).toHaveLength(2);
  });

  it("the founder paragraph waits until after ON THE WIRE NOW, and the wire is above it", () => {
    const html = render({}, guest, "", "", null, [WIRE_TEASER]);
    const wire = html.indexOf('aria-label="Latest wire headlines"');
    const founder = html.indexOf('aria-label="Who makes Situation"');
    const holds = html.indexOf('id="holds"');
    expect(wire).toBeGreaterThan(-1);
    expect(founder).toBeGreaterThan(wire);
    expect(holds).toBeGreaterThan(founder);
  });

  it("the wire block says every line names its source and its age, and each row shows both", () => {
    const html = render({}, guest, "", "", null, [WIRE_TEASER]);
    const wire = html.slice(
      html.indexOf('aria-label="Latest wire headlines"'),
      html.indexOf('aria-label="Who makes Situation"'),
    );
    expect(wire).toContain("Each line names its source and its age.");
    expect(wire).toContain('<span class="what">A line on the wire</span>');
    expect(wire).toContain("Reuters · 3m");
  });

  it("ships every story file within its budget", () => {
    expect(publicFile("scroll-story-web.mp4")).toBeLessThanOrEqual(1050 * 1024);
    expect(publicFile("scroll-story-poster.jpg")).toBeLessThanOrEqual(
      105 * 1024,
    );
  });

  it("the readout names what it counts: the situations on the desk and where the lines come from", () => {
    const html = render();
    const situations = String(loadSituations().length).padStart(2, "0");
    expect(html).toContain(`Situations on the desk <b>${situations}</b>`);
    expect(html).toContain("Sources <b>RSS + X roster</b>");
    expect(html).not.toContain("SITUATIONS <b>");
    const readout = html.slice(
      html.indexOf('<div class="site-readout site-mono">'),
      html.indexOf('<div class="brief-screen">'),
    );
    expect(readout.match(/<span>/g)).toHaveLength(2);
    expect(readout).not.toContain("REF");
    expect(readout).not.toContain("DTG");
    expect(html).not.toContain("SITUATIONS ON THE DESK");
  });

  it("the monitor readout counts aircraft, hits in 7 days and closed airspace", () => {
    const html = render({}, guest, "", "", {
      aircraft: 2,
      hits: 7,
      closed: 3,
    });
    expect(html).toContain("AIRCRAFT ALOFT <b>2</b>");
    expect(html).toContain("Hits · 7d <b>7</b>");
    expect(html).not.toContain("Places hit in the last 7 days");
    expect(html).toContain('<b class="is-alert">CLOSED: 3</b>');
  });

  it("a monitor stat that reads zero draws no cell in its place", () => {
    const html = render({}, guest, "", "", {
      aircraft: 1,
      hits: 7,
      closed: 0,
    });
    expect(html).toContain("AIRCRAFT ALOFT <b>1</b>");
    expect(html).toContain("Hits · 7d <b>7</b>");
    expect(html).not.toContain("CLOSED");
    expect(html).not.toContain("brief-stat-empty");
    expect(html).toContain(
      '<div class="brief-stats site-mono"><span>AIRCRAFT ALOFT <b>1</b></span><span>Hits · 7d <b>7</b></span></div>',
    );
  });

  it("a monitor of nothing but zeros keeps the row and draws no cell", () => {
    const html = render({}, guest, "", "", {
      aircraft: 0,
      hits: 0,
      closed: 0,
    });
    expect(html).toContain('<div class="brief-stats site-mono"></div>');
    expect(html).not.toContain("brief-stat-empty");
    expect(html).not.toContain("AIRCRAFT ALOFT");
    expect(html).not.toContain("Places hit in the last 7 days");
    expect(html).not.toContain("CLOSED");
    expect(html).not.toContain("is-alert");
  });

  it("no monitor reading at all draws no stats row", () => {
    expect(render()).not.toContain("brief-stats");
  });

  it("closed airspace turns the count amber", () => {
    const html = render({}, guest, "", "", {
      aircraft: 0,
      hits: 0,
      closed: 2,
    });
    expect(html).toContain(
      '<div class="brief-stats site-mono"><span>AIRSPACE <b class="is-alert">CLOSED: 2</b></span></div>',
    );
    expect(html).not.toContain("brief-stat-empty");
    expect(html).not.toContain("AIRCRAFT ALOFT");
    expect(html).not.toContain("Places hit in the last 7 days");
  });

  it("the clocks are the desk's clocks, label for label", () => {
    const html = render();
    const desk = loadSituations().flatMap((s) => s.clocks.slice(0, 1));
    for (const clock of desk) {
      expect(html).toContain(
        `<span>${clock.label} <b data-zone="${clock.tz}">`,
      );
    }
  });

  it("a signed-in browser that is not live gets the account menu, not Sign in", () => {
    const person = {
      id: "person-over",
      email: "over@example.com",
      access: "free_week" as const,
      freeWeekEndsAt: new Date("2026-10-01T00:00:00Z"),
      subscriptionEndsAt: null,
      confirmedAt: now,
      dailySubscribed: true,
      unsubscribeToken: "token",
      hasPassword: true,
    };
    const html = render(
      {},
      {
        person,
        access: accessFor(person, now),
        tester: false,
        viewAs: null,
      },
    );
    expect(html).toContain('class="account"');
    expect(html).not.toContain(">Sign in</a>");
  });
});
