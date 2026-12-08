import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { copyBucket } from "@/guest-cache/guest";
import {
  createGuestCopies,
  encodingFor,
  type GuestCopy,
  MAX_COPY_BYTES,
  packCopy,
} from "./guest-bytes";

const PAGE = Buffer.from(
  `<html><body>${"the desk is one hour behind, and the wire is quiet. ".repeat(200)}</body></html>`,
);
const HOUR = new Date("2026-10-26T18:05:10Z");
const NOW = copyBucket(HOUR);

const html = {
  "content-type": "text/html; charset=utf-8",
  "content-length": String(PAGE.length),
  date: "Mon, 26 Oct 2026 18:05:00 GMT",
  "set-cookie": ["acquisition=%7B%7D", "who=the-builder"],
  vary: "rsc, next-router-state-tree, Accept-Encoding",
};

const json = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

const redirect = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate",
  location: "/map",
  "set-cookie": ["acquisition=%7B%7D"],
  vary: "rsc, next-router-state-tree, Accept-Encoding",
};

const built = (copy: GuestCopy | null) => {
  if (!copy) throw new Error("no copy");
  return copy;
};

describe("the encoding a guest is answered in", () => {
  it("is brotli when it is accepted, gzip when only that is", () => {
    expect(encodingFor("br, gzip, deflate")).toBe("br");
    expect(encodingFor("gzip, deflate")).toBe("gzip");
    expect(encodingFor("deflate")).toBe("identity");
    expect(encodingFor("")).toBe("identity");
    expect(encodingFor(undefined)).toBe("identity");
  });
});

describe("the bytes kept for a page", () => {
  it("holds the compressed page and the headers that may be shared", () => {
    const copy = built(packCopy(1, 200, html, PAGE));
    expect(copy.bucket).toBe(1);
    expect(copy.status).toBe(200);
    expect(copy.bodies.identity).toEqual(PAGE);
    expect(brotliDecompressSync(copy.bodies.br)).toEqual(PAGE);
    expect(gunzipSync(copy.bodies.gzip)).toEqual(PAGE);
    expect(copy.bodies.br.length).toBeLessThan(PAGE.length);
    const headers = new Map(copy.headers);
    expect(headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(headers.get("vary")).toContain("Accept-Encoding");
  });

  it("keeps no cookie, no length and no date of the visitor who built it", () => {
    const copy = built(packCopy(1, 200, html, PAGE));
    const names = copy.headers.map(([name]) => name);
    expect(names).not.toContain("set-cookie");
    expect(names).not.toContain("content-length");
    expect(names).not.toContain("date");
  });

  it("names Accept-Encoding once, however the page varied", () => {
    const once = built(
      packCopy(1, 200, { ...html, vary: "Accept-Encoding" }, PAGE),
    );
    expect(new Map(once.headers).get("vary")).toBe("Accept-Encoding");
    const none = built(packCopy(1, 200, json, PAGE));
    expect(new Map(none.headers).get("vary")).toBe("Accept-Encoding");
  });

  it("keeps a JSON payload as well as a page", () => {
    expect(built(packCopy(1, 200, json, PAGE)).status).toBe(200);
  });

  it("keeps the redirect the app answered with, location and all", () => {
    const copy = built(packCopy(1, 307, redirect, Buffer.alloc(0)));
    expect(copy.status).toBe(307);
    const headers = new Map(copy.headers);
    expect(headers.get("location")).toBe("/map");
    expect(headers.has("set-cookie")).toBe(false);
  });

  it("keeps no redirect a visitor's own query would ride in", () => {
    expect(
      packCopy(1, 307, redirect, Buffer.alloc(0), "?utm_source=hn"),
    ).toBeNull();
  });

  it("keeps no redirect with nowhere to send a visitor", () => {
    expect(
      packCopy(
        1,
        307,
        { "content-type": "text/html; charset=utf-8" },
        Buffer.alloc(0),
      ),
    ).toBeNull();
  });

  it("keeps nothing that is not a page the app drew", () => {
    expect(packCopy(1, 500, html, PAGE)).toBeNull();
    expect(packCopy(1, 404, html, PAGE)).toBeNull();
    expect(packCopy(1, 200, { "content-type": "text/plain" }, PAGE)).toBeNull();
    expect(
      packCopy(1, 200, html, Buffer.alloc(MAX_COPY_BYTES + 1, 0x61)),
    ).toBeNull();
  });
});

describe("the copies a page holds", () => {
  it("is one for the minute, built by one request while the others wait", async () => {
    const copies = createGuestCopies();
    const first = copies.turn("/desk", HOUR);
    expect("land" in first).toBe(true);
    const second = copies.turn("/desk", HOUR);
    expect("wait" in second).toBe(true);
    const copy = built(packCopy(NOW, 200, html, PAGE));
    if ("land" in first) first.land(copy);
    if ("wait" in second) expect(await second.wait).toBe(copy);
    expect(copies.turn("/desk", HOUR)).toEqual({ copy });
  });

  it("is built again in the next minute", () => {
    const copies = createGuestCopies();
    const first = copies.turn("/desk", HOUR);
    if ("land" in first) first.land(built(packCopy(NOW, 200, html, PAGE)));
    const later = new Date(HOUR.getTime() + 61_000);
    expect("land" in copies.turn("/desk", later)).toBe(true);
  });

  it("is another page's own copy", () => {
    const copies = createGuestCopies();
    const desk = copies.turn("/desk", HOUR);
    if ("land" in desk) desk.land(built(packCopy(NOW, 200, html, PAGE)));
    expect("land" in copies.turn("/", HOUR)).toBe(true);
  });

  it("frees the waiting requests when the build comes back with nothing", async () => {
    const copies = createGuestCopies();
    const first = copies.turn("/desk", HOUR);
    const second = copies.turn("/desk", HOUR);
    if ("land" in first) first.land(null);
    if ("wait" in second) expect(await second.wait).toBeNull();
    expect("land" in copies.turn("/desk", HOUR)).toBe(true);
  });
});
