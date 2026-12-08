import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const HERE = import.meta.dirname;

const PRESS = [
  ["landing/landing.css", ".site-cta"],
  ["landing/landing.css", ".site-outline"],
  ["landing/landing.css", ".site-ghost"],
  ["session/auth.css", ".auth2 .site-cta"],
  ["session/auth.css", ".auth2 .site-outline"],
  ["s/[id]/share.css", ".share-cta"],
  ["error.css", ".signal-page a.signal-cta"],
  ["error.css", ".signal-page a.signal-ghost"],
  ["desk/desk.css", ":is(.desk, .civ-skin) a.desk-cta"],
  ["globe/globe.css", ".globe-style"],
  ["account.css", ".account-avatar"],
  ["changelog/changelog.css", ".changelog-ghost"],
  ["_legal/legal.css", ".legal-ghost"],
] as const;

const REDUCED = "prefers-reduced-motion: reduce";

type Rule = { media: string; selector: string; body: string };

const splitSelectors = (text: string) => {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
};

const topLevel = (text: string) => {
  const blocks: { prelude: string; body: string }[] = [];
  let depth = 0;
  let prelude = "";
  let body = "";
  for (const char of text) {
    if (char === "{" && depth === 0) {
      prelude = prelude.trim();
      body = "";
      depth = 1;
      continue;
    }
    if (char === "{") {
      depth += 1;
      body += char;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        blocks.push({ prelude, body });
        prelude = "";
        continue;
      }
      body += char;
      continue;
    }
    if (depth === 0) prelude += char;
    else body += char;
  }
  return blocks;
};

const flatten = (css: string, media = ""): Rule[] =>
  topLevel(css).flatMap(({ prelude, body }) =>
    prelude.startsWith("@media")
      ? flatten(body, [media, prelude].filter(Boolean).join(" "))
      : splitSelectors(prelude).map((selector) => ({ media, selector, body })),
  );

const declarations = (body: string) =>
  body
    .split(";")
    .map((declaration) => declaration.trim())
    .filter(Boolean);

const value = (body: string, property: string) =>
  declarations(body)
    .find((declaration) => declaration.startsWith(`${property}:`))
    ?.slice(property.length + 1)
    .trim();

const flat = (text: string | undefined) =>
  (text ?? "").replace(/\s+/g, " ").trim();

const rulesOf = (file: string) =>
  flatten(readFileSync(join(HERE, file), "utf8"));

const rule = (file: string, selector: string, media = "") =>
  rulesOf(file).find(
    (found) => found.selector === selector && found.media === media,
  );

const reduced = (file: string, selector: string) =>
  rulesOf(file).find(
    (found) => found.selector === selector && found.media.includes(REDUCED),
  );

describe("the primary buttons press down when clicked", () => {
  for (const [file, selector] of PRESS) {
    it(`${selector} in ${file} scales down and back over 160ms`, () => {
      const base = rule(file, selector);
      expect(base, `${file} has no ${selector} rule`).toBeDefined();
      expect(value(base?.body ?? "", "transition")).toContain(
        "transform 160ms var(--ease-out)",
      );
      const active = rule(file, `${selector}:active`);
      expect(active, `${file} has no ${selector}:active rule`).toBeDefined();
      expect(value(active?.body ?? "", "transform")).toBe("scale(0.97)");
    });

    it(`${selector} in ${file} does not move under reduced motion`, () => {
      expect(value(reduced(file, selector)?.body ?? "", "transition")).toBe(
        "none",
      );
      expect(
        value(reduced(file, `${selector}:active`)?.body ?? "", "transform"),
      ).toBe("none");
    });
  }

  it("shows the globe style press by light alone when motion is off", () => {
    expect(
      value(
        reduced("globe/globe.css", ".globe-style:active")?.body ?? "",
        "filter",
      ),
    ).toBe("brightness(0.92)");
  });

  it("shows the changelog ghost press by light alone when motion is off", () => {
    expect(
      value(
        reduced("changelog/changelog.css", ".changelog-ghost:active")?.body ??
          "",
        "filter",
      ),
    ).toBe("brightness(0.92)");
  });

  it("shows the legal ghost press by light alone when motion is off", () => {
    expect(
      value(
        reduced("_legal/legal.css", ".legal-ghost:active")?.body ?? "",
        "filter",
      ),
    ).toBe("brightness(0.92)");
  });

  it("shows the header's Sign in press by light alone when motion is off", () => {
    expect(
      value(
        reduced("landing/landing.css", ".site-ghost:active")?.body ?? "",
        "filter",
      ),
    ).toBe("brightness(0.92)");
  });

  it("shows the error page's Sign in press by light alone when motion is off", () => {
    expect(
      value(
        reduced("error.css", ".signal-page a.signal-ghost:active")?.body ?? "",
        "filter",
      ),
    ).toBe("brightness(0.92)");
  });

  it("keeps the changelog ghost's reduced rules after its base rules, so the cascade lets them win", () => {
    const order = rulesOf("changelog/changelog.css");
    const at = (selector: string, media: string) =>
      order.findIndex(
        (found) => found.selector === selector && found.media === media,
      );
    const still = (selector: string) =>
      order.findIndex(
        (found) => found.selector === selector && found.media.includes(REDUCED),
      );
    expect(at(".changelog-ghost", "")).toBeGreaterThanOrEqual(0);
    expect(still(".changelog-ghost")).toBeGreaterThan(
      at(".changelog-ghost", ""),
    );
    expect(still(".changelog-ghost:active")).toBeGreaterThan(
      at(".changelog-ghost:active", ""),
    );
  });
});

describe("the desk's GET IT LIVE links press down", () => {
  const deskCss = "desk/desk.css";
  const cta = ":is(.desk, .civ-skin) a.desk-cta";

  it("keeps the press legible under reduced motion by light alone, with no movement", () => {
    const pressed = reduced(deskCss, `${cta}:active`);
    expect(value(pressed?.body ?? "", "transform")).toBe("none");
    expect(value(pressed?.body ?? "", "filter")).toBe("brightness(0.92)");
  });

  it("presses the links only, so the centred locked-line CTA keeps its place", () => {
    const pressed = rulesOf(deskCss).filter(
      (found) =>
        found.selector.includes("desk-cta") &&
        found.selector.includes(":active"),
    );
    expect(pressed.length).toBeGreaterThan(0);
    for (const found of pressed) expect(found.selector).toBe(`${cta}:active`);
  });
});

describe("the landing scroll story crossfades its text", () => {
  const story = "landing/landing.css";

  it("stacks the beats in one grid cell so the text does not jump", () => {
    expect(value(rule(story, ".brief-beats")?.body ?? "", "display")).toBe(
      "grid",
    );
    expect(value(rule(story, ".brief-beat")?.body ?? "", "grid-area")).toBe(
      "1 / 1",
    );
  });

  it("sits each beat on the cell's floor, so the hero's last line meets the button when a later beat is taller", () => {
    expect(
      value(rule(story, ".brief-beat")?.body ?? "", "justify-content"),
    ).toBe("flex-end");
  });

  it("fades each beat in and out over 200ms", () => {
    const base = rule(story, ".brief-beat");
    expect(value(base?.body ?? "", "opacity")).toBe("0");
    expect(value(base?.body ?? "", "transition")).toContain(
      "opacity 200ms var(--ease-out)",
    );
    const shown = rule(story, ".brief-beat.is-on");
    expect(value(shown?.body ?? "", "opacity")).toBe("1");
    expect(value(shown?.body ?? "", "transition")).toBe(
      "opacity 200ms var(--ease-out)",
    );
  });

  it("leaves no display:none swap behind", () => {
    expect(rule(story, ".brief-beat[hidden]")).toBeUndefined();
  });

  it("shows each beat at once under reduced motion", () => {
    expect(value(reduced(story, ".brief-beat")?.body ?? "", "transition")).toBe(
      "none",
    );
    expect(
      value(reduced(story, ".brief-beat.is-on")?.body ?? "", "transition"),
    ).toBe("none");
  });
});

describe("the thanks page enters as one wave", () => {
  const page = "landing/landing.css";

  it("moves every block on the site's strong ease-out and holds its start state", () => {
    expect(flat(value(rule(page, ".thanks-in")?.body ?? "", "animation"))).toBe(
      "thanks-in var(--dur, 600ms) var(--ease-out) var(--delay, 0ms) both",
    );
  });

  it("takes the distance from the element, so a block can rise less or not at all", () => {
    const frames = flat(rule(page, "@keyframes thanks-in")?.body ?? "");
    expect(frames).toContain("opacity: 0");
    expect(frames).toContain("transform: translateY(var(--rise, 12px))");
  });

  it("fades the group in place, with no delay, under reduced motion", () => {
    const still = reduced(page, ".thanks-in")?.body ?? "";
    expect(value(still, "animation-name")).toBe("thanks-fade");
    expect(value(still, "animation-delay")).toBe("0ms");
  });

  it("the reduced fade never moves a block, whatever rise the element carries", () => {
    const frames = flat(rule(page, "@keyframes thanks-fade")?.body ?? "");
    expect(frames).toContain("opacity: 0");
    expect(frames).not.toContain("transform");
  });
});

describe("the data page's download and copy buttons answer a press", () => {
  const data = "data/data.css";
  const controls = [".data-button", ".data-copy"] as const;

  it.each(controls)("%s presses down to 0.97 over 160ms", (selector) => {
    expect(value(rule(data, selector)?.body ?? "", "transition")).toContain(
      "transform 160ms var(--ease-out)",
    );
    expect(
      value(rule(data, `${selector}:active`)?.body ?? "", "transform"),
    ).toBe("scale(0.97)");
  });

  it.each(controls)(
    "%s holds still and dips its light under reduced motion",
    (selector) => {
      expect(value(reduced(data, selector)?.body ?? "", "transition")).toBe(
        "none",
      );
      const pressed = reduced(data, `${selector}:active`)?.body ?? "";
      expect(value(pressed, "transform")).toBe("none");
      expect(value(pressed, "filter")).toBe("brightness(0.92)");
    },
  );
});

describe("every LIVE dot on the desk and the map holds still", () => {
  const desk = "desk/desk.css";
  const frame = "map/map-frame.css";

  const dotsIn = (file: string) =>
    rulesOf(file).filter((found) => found.selector.includes(".live-dot"));

  it("leaves the dot at full opacity, with no loop of its own", () => {
    for (const file of [desk, frame]) {
      const dots = dotsIn(file);
      expect(dots.length, `${file} has no .live-dot rule`).toBeGreaterThan(0);
      for (const found of dots) {
        expect(
          found.body,
          `${file} still animates or fades ${found.selector}`,
        ).not.toMatch(/animation|opacity/);
      }
    }
  });

  it("keeps only the dot's shape and the locked line's own colour", () => {
    expect(dotsIn(desk).map((found) => found.selector)).toEqual([
      ".live-dot",
      ".desk .video-locked .live-dot",
    ]);
    expect(dotsIn(frame).map((found) => found.selector)).toEqual([".live-dot"]);
  });

  it("carries the LIVE state in the badge's colour instead of a blink", () => {
    expect(value(rule(desk, ".desk .live-badge")?.body ?? "", "color")).toBe(
      "var(--color-amber)",
    );
    expect(
      value(rule(desk, ".desk .live-badge.off")?.body ?? "", "color"),
    ).toBe("var(--color-muted)");
    expect(
      value(rule(desk, ".desk .live-badge.behind")?.body ?? "", "color"),
    ).toBe("var(--color-alert)");
  });

  it("takes the desk's keyframes with it, since nothing runs them now", () => {
    expect(rule(desk, "@keyframes live-pulse")).toBeUndefined();
  });

  it("keeps the keyframes the map's legend symbols still breathe on", () => {
    expect(rule(frame, "@keyframes live-pulse")).toBeDefined();
    const legend = [
      [".civ-legend .breathe", "live-pulse 2s ease-in-out infinite"],
      [".civ-legend .launch", "live-pulse 1.6s ease-in-out infinite"],
      [".civ-legend .aa.ring", "live-pulse 2s ease-in-out infinite"],
    ] as const;
    for (const [selector, animation] of legend) {
      expect(
        value(rule("map/map-base.css", selector)?.body ?? "", "animation"),
        selector,
      ).toBe(animation);
    }
  });
});

describe("the masthead's imminent countdown holds still", () => {
  const desk = "desk/desk.css";
  const imminent = ".desk .notice-item.upcoming.imminent";

  it("marks the last minute in colour alone, with no loop of its own", () => {
    const found = rule(desk, imminent);
    expect(found, `${imminent} has no rule`).toBeDefined();
    expect(value(found?.body ?? "", "color")).toBe("var(--color-text)");
    expect(value(found?.body ?? "", "animation")).toBeUndefined();
  });

  it("keeps the tabular figures that hold the ticking countdown in place", () => {
    expect(
      value(rule(desk, ".desk .notice-item.upcoming")?.body ?? "", "color"),
    ).toBe("var(--color-muted)");
  });

  it("leaves the reduced-motion list with nothing to stop, since no loop runs", () => {
    expect(reduced(desk, imminent)).toBeUndefined();
  });

  it("keeps the keyframes the notice dot and the sound still run on", () => {
    expect(rule(desk, "@keyframes desk-blink")).toBeDefined();
    const users = [
      [
        ":is(.desk, .civ-skin) .notice-dot",
        "desk-blink 1.6s ease-in-out infinite",
      ],
      [".desk-sound.pinging svg", "desk-blink 250ms ease 1"],
    ] as const;
    for (const [selector, animation] of users) {
      expect(
        value(rule(desk, selector)?.body ?? "", "animation"),
        selector,
      ).toBe(animation);
    }
  });
});

describe("the sign-in password section opens with its chevron", () => {
  const auth = "session/auth.css";
  const chevron = ".auth2 summary svg";
  const form = ".auth2 details::details-content";
  const openForm = ".auth2 details[open]::details-content";

  it("takes the site's strong ease-out, not a curve of its own", () => {
    expect(value(rule("globals.css", ":root")?.body ?? "", "--ease-out")).toBe(
      "cubic-bezier(0.23, 1, 0.32, 1)",
    );
  });

  it("holds the form at nothing until the summary is pressed", () => {
    const closed = rule(auth, form);
    expect(closed, `${auth} has no ${form} rule`).toBeDefined();
    const body = closed?.body ?? "";
    expect(value(body, "height")).toBe("0");
    expect(value(body, "overflow")).toBe("clip");
    expect(value(body, "opacity")).toBe("0");
  });

  it("lands the form at its own height and full strength when open", () => {
    const opened = rule(auth, openForm);
    expect(opened, `${auth} has no ${openForm} rule`).toBeDefined();
    expect(value(opened?.body ?? "", "height")).toBe("auto");
    expect(value(opened?.body ?? "", "opacity")).toBe("1");
  });

  it("lets the browser measure the form while the height animates", () => {
    expect(
      value(rule(auth, ".auth2 details")?.body ?? "", "interpolate-size"),
    ).toBe("allow-keywords");
  });

  it("grows and fades the form on the same 200ms and curve as the chevron", () => {
    const transition = flat(value(rule(auth, form)?.body ?? "", "transition"));
    expect(transition).toBe(
      "height 200ms var(--ease-out), opacity 200ms var(--ease-out), content-visibility 200ms allow-discrete",
    );
    expect(transition).not.toMatch(/\ball\b/);
    expect(flat(value(rule(auth, chevron)?.body ?? "", "transition"))).toBe(
      "transform 200ms var(--ease-out)",
    );
  });

  it("keeps the chevron turn and the form's place, and still shows the state", () => {
    expect(
      value(
        rule(auth, ".auth2 details[open] summary svg")?.body ?? "",
        "transform",
      ),
    ).toBe("rotate(180deg)");
    expect(
      value(rule(auth, ".auth2 details .auth2-form")?.body ?? "", "padding"),
    ).toBe("0 24px 24px");
  });

  it("fades the form in place under reduced motion, with no height motion", () => {
    const still = flat(value(reduced(auth, form)?.body ?? "", "transition"));
    expect(still).toBe(
      "opacity 200ms var(--ease-out), content-visibility 200ms allow-discrete",
    );
    expect(value(reduced(auth, chevron)?.body ?? "", "transition")).toBe(
      "none",
    );
  });
});

describe("the desk panel's video fold", () => {
  const desk = "desk/desk.css";
  const video = ".desk .panel-video";

  it("slows the row height and fades the video out as the panel folds", () => {
    const folded = rule(desk, ".desk .panel.feed-only .panel-video");
    expect(folded, `${desk} has no feed-only panel-video rule`).toBeDefined();
    expect(value(folded?.body ?? "", "opacity")).toBe("0");
    expect(value(folded?.body ?? "", "grid-template-rows")).toBe("0fr");
    expect(flat(value(rule(desk, video)?.body ?? "", "transition"))).toBe(
      "grid-template-rows 0.25s var(--ease-out), opacity 0.2s var(--ease-out)",
    );
  });

  it("fades the video in and opens the row in one step under reduced motion", () => {
    expect(flat(value(reduced(desk, video)?.body ?? "", "transition"))).toBe(
      "opacity 0.2s var(--ease-out)",
    );
  });

  it("holds the row open while the video fades out, then closes it in one step, under reduced motion", () => {
    const folded = reduced(desk, ".desk .panel.feed-only .panel-video");
    expect(
      folded,
      `${desk} has no reduced-motion feed-only panel-video rule`,
    ).toBeDefined();
    expect(flat(value(folded?.body ?? "", "transition"))).toBe(
      "opacity 0.2s var(--ease-out), grid-template-rows 0s 0.2s",
    );
  });
});

describe("the desk rail's signal fades out instead of throbbing", () => {
  const desk = "desk/desk.css";
  const signal = ".desk-rail .desk-signal::after";

  it("runs the fade alone on the signal for as long as it lasts", () => {
    const base = rule(desk, signal);
    expect(base, `${desk} has no ${signal} rule`).toBeDefined();
    expect(flat(value(base?.body ?? "", "animation"))).toBe(
      "wire-new-fade var(--glow-fade, 60s) linear var(--glow-delay, 0ms) forwards",
    );
  });

  it("takes the scale keyframes with it, since nothing runs them now", () => {
    expect(rule(desk, "@keyframes desk-signal-pulse")).toBeUndefined();
  });

  it("keeps no reduced-motion override, since the fade already holds still", () => {
    expect(reduced(desk, signal)).toBeUndefined();
  });
});

describe("a new wire line keeps its amber glow when motion is off", () => {
  const desk = "desk/desk.css";
  const frame = "map/map-frame.css";
  const glow = ":is(.desk, .civ-skin) .wire li.wire-new.wire-new-fading::after";
  const mapGlow = ".wire li.wire-new.wire-new-fading::after";

  it("runs the fade alone on the desk, for as long as the glow lasts", () => {
    const base = rule(desk, glow);
    expect(base, `${desk} has no ${glow} rule`).toBeDefined();
    expect(flat(value(base?.body ?? "", "animation"))).toBe(
      "wire-new-fade var(--glow-fade, 60s) linear var(--glow-delay, 0ms) forwards",
    );
  });

  it("keeps no reduced-motion override on the desk, since the fade already holds still", () => {
    expect(reduced(desk, glow)).toBeUndefined();
  });

  it("keeps no reduced-motion override on the map wire, since the fade already holds still", () => {
    expect(reduced(frame, mapGlow)).toBeUndefined();
  });
});

describe("the ticker's remove cross fades in instead of blinking", () => {
  const desk = "desk/desk.css";
  const pointer = "@media (hover: hover) and (pointer: fine)";
  const cross = ".desk .tile-ticker .tile-remove";

  it("fades the cross over 150ms wherever a pointer can hover", () => {
    const base = rule(desk, cross, pointer);
    expect(base, `${desk} has no ${cross} under ${pointer}`).toBeDefined();
    expect(flat(value(base?.body ?? "", "transition"))).toBe(
      "opacity 150ms var(--ease-out)",
    );
  });

  it("fades opacity alone, so the cross keeps its place and needs no reduced-motion rule", () => {
    const body = rule(desk, cross, pointer)?.body ?? "";
    expect(value(body, "transform")).toBeUndefined();
    expect(reduced(desk, cross)).toBeUndefined();
  });
});
