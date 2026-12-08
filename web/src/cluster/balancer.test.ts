import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type Server,
} from "node:http";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { ACQUISITION_COOKIE, readFirstTouch } from "@/analytics/acquisition";
import { startBalancer } from "./balancer";
import type { Door } from "./door";

type Seen = {
  method?: string;
  url?: string;
  host?: string;
  cookie?: string;
  acceptEncoding?: string;
  body: string;
};

const upstream = (name: string, seen: Seen[]) => {
  const server = createServer((client, answer) => {
    const chunks: Buffer[] = [];
    client.on("data", (chunk) => chunks.push(chunk));
    client.on("end", () => {
      seen.push({
        method: client.method,
        url: client.url,
        host: client.headers.host,
        cookie: client.headers.cookie,
        acceptEncoding: client.headers["accept-encoding"],
        body: Buffer.concat(chunks).toString(),
      });
      answer.writeHead(200, {
        "content-type": "text/plain",
        "x-web": name,
        "set-cookie": [`who=${name}`],
      });
      answer.end(`${name} ${client.url}`);
    });
  });
  return server;
};

const listening = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : 0);
    });
  });

const neverListening = () =>
  new Promise<number>((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });

const call = (
  port: number,
  path: string,
  headers: Record<string, string> = {},
  body?: string,
) =>
  new Promise<{
    status: number;
    body: string;
    headers: Record<string, unknown>;
  }>((resolve, reject) => {
    const request = httpRequest(
      {
        host: "127.0.0.1",
        port,
        path,
        method: body ? "POST" : "GET",
        headers,
        agent: false,
      },
      (reply) => {
        let text = "";
        reply.on("data", (chunk) => {
          text += chunk;
        });
        reply.on("end", () =>
          resolve({
            status: reply.statusCode ?? 0,
            body: text,
            headers: reply.headers,
          }),
        );
      },
    );
    request.on("error", reject);
    request.end(body);
  });

const started: Server[] = [];
const closings: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const close of closings.splice(0)) await close();
  for (const server of started.splice(0)) server.close();
});

const webProcess = (name: string) => {
  const seen: Seen[] = [];
  const server = upstream(name, seen);
  started.push(server);
  return listening(server).then((port) => ({ port, seen }));
};

const OPEN_DOOR: Door = {
  slots: 100,
  patienceMs: 10_000,
  busyPage: "<p>busy</p>",
};

const balancerOver = async (
  ports: number[],
  door: Door = OPEN_DOOR,
  now?: () => Date,
) => {
  const balancer = startBalancer({
    port: 0,
    host: "127.0.0.1",
    upstreamHost: "127.0.0.1",
    upstreams: ports,
    door,
    now,
  });
  const port = await balancer.listening;
  closings.push(async () => {
    await balancer.close();
  });
  return { balancer, port };
};

const answeredBy = (body: string) => body.split(" ")[0];

describe("the balancer in front of the web processes", () => {
  it("hands each request to the next web process", async () => {
    const a = await webProcess("a");
    const b = await webProcess("b");
    const { port } = await balancerOver([a.port, b.port]);
    const bodies = [
      (await call(port, "/desk")).body,
      (await call(port, "/desk")).body,
      (await call(port, "/desk")).body,
      (await call(port, "/desk")).body,
    ];
    expect(bodies.map(answeredBy)).toEqual(["a", "b", "a", "b"]);
  });

  it("passes the request through as it came", async () => {
    const a = await webProcess("a");
    const { port } = await balancerOver([a.port]);
    const answer = await call(
      port,
      "/desk/refresh?full=1",
      { host: "situation.dividendsolo.com", cookie: "session=abc" },
      "the body",
    );
    expect(a.seen).toEqual([
      {
        method: "POST",
        url: "/desk/refresh?full=1",
        host: "situation.dividendsolo.com",
        cookie: "session=abc",
        body: "the body",
      },
    ]);
    expect(answer.status).toBe(200);
    expect(answer.body).toBe("a /desk/refresh?full=1");
    expect(answer.headers["content-type"]).toBe("text/plain");
    expect(answer.headers["x-web"]).toBe("a");
    expect(answer.headers["set-cookie"]).toEqual(["who=a"]);
  });

  it("skips a web process that was stopped, and takes it back when it is up", async () => {
    const a = await webProcess("a");
    const b = await webProcess("b");
    const { balancer, port } = await balancerOver([a.port, b.port]);
    balancer.down(b.port);
    const bodies = [
      (await call(port, "/desk")).body,
      (await call(port, "/desk")).body,
      (await call(port, "/desk")).body,
    ];
    expect(bodies.map(answeredBy)).toEqual(["a", "a", "a"]);
    balancer.up(b.port);
    expect(answeredBy((await call(port, "/desk")).body)).toBe("b");
  });

  it("sends a request that finds a stopped web process to the next one", async () => {
    const dead = await neverListening();
    const a = await webProcess("a");
    const { port } = await balancerOver([dead, a.port]);
    const answer = await call(port, "/desk");
    expect(answer.status).toBe(200);
    expect(answeredBy(answer.body)).toBe("a");
    expect(answeredBy((await call(port, "/desk")).body)).toBe("a");
  });

  it("answers 502 for a request with a body when the only web process is gone", async () => {
    const dead = await neverListening();
    const { port } = await balancerOver([dead]);
    const answer = await call(port, "/desk/refresh", {}, "a body");
    expect(answer.status).toBe(502);
    expect(answer.body).toContain("did not answer");
  });

  it("answers 503 when no web process is left", async () => {
    const a = await webProcess("a");
    const b = await webProcess("b");
    const { balancer, port } = await balancerOver([a.port, b.port]);
    balancer.down(a.port);
    balancer.down(b.port);
    const answer = await call(port, "/desk");
    expect(answer.status).toBe(503);
    expect(answer.body).toContain("no web process");
  });
});

const heldWebProcess = async (name: string) => {
  const seen: string[] = [];
  const holding: (() => void)[] = [];
  const server = createServer((client, answer) => {
    client.resume();
    client.on("end", () => {
      seen.push(client.url ?? "");
      const finish = () => answer.end(`${name} ${client.url}`);
      if (client.url?.includes("hold")) holding.push(finish);
      else finish();
    });
  });
  started.push(server);
  const port = await listening(server);
  const releaseAll = () => {
    for (const finish of holding.splice(0)) finish();
  };
  closings.push(async () => releaseAll());
  return { port, seen, holding, releaseAll };
};

const leaving = (port: number, path: string) => {
  const request = httpRequest({
    host: "127.0.0.1",
    port,
    path,
    agent: false,
  });
  request.on("error", () => {});
  request.end();
  return () => request.destroy();
};

const until = async (ready: () => boolean) => {
  for (let tries = 0; tries < 200 && !ready(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  expect(ready()).toBe(true);
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const ONE_SLOT: Door = { slots: 1, patienceMs: 5_000, busyPage: "<p>busy</p>" };

describe("the door: pages in flight at each web process", () => {
  it("sends a request to the web process with the fewest pages in flight", async () => {
    const a = await heldWebProcess("a");
    const b = await heldWebProcess("b");
    const { port } = await balancerOver([a.port, b.port]);
    void call(port, "/hold/1");
    await until(() => a.seen.length === 1);
    expect(answeredBy((await call(port, "/desk")).body)).toBe("b");
    expect(answeredBy((await call(port, "/desk")).body)).toBe("b");
  });

  it("holds a request at the door while every slot has a page in flight", async () => {
    const a = await heldWebProcess("a");
    const { port } = await balancerOver([a.port], ONE_SLOT);
    const first = call(port, "/hold/1");
    await until(() => a.seen.length === 1);
    const second = call(port, "/desk");
    await wait(50);
    expect(a.seen).toEqual(["/hold/1"]);
    a.releaseAll();
    expect((await first).body).toBe("a /hold/1");
    expect((await second).body).toBe("a /desk");
    expect(a.seen).toEqual(["/hold/1", "/desk"]);
  });

  it("keeps the slot until the page is done, even after its visitor left", async () => {
    const a = await heldWebProcess("a");
    const { port } = await balancerOver([a.port], ONE_SLOT);
    const leave = leaving(port, "/hold/1");
    await until(() => a.seen.length === 1);
    leave();
    await wait(50);
    const next = call(port, "/desk");
    await wait(50);
    expect(a.seen).toEqual(["/hold/1"]);
    a.releaseAll();
    expect((await next).body).toBe("a /desk");
  });

  it("never sends on a request whose visitor left while it waited", async () => {
    const a = await heldWebProcess("a");
    const { port } = await balancerOver([a.port], ONE_SLOT);
    const first = call(port, "/hold/1");
    await until(() => a.seen.length === 1);
    const leave = leaving(port, "/desk?left=1");
    await wait(50);
    leave();
    await wait(50);
    a.releaseAll();
    await first;
    expect((await call(port, "/desk?stayed=1")).body).toBe("a /desk?stayed=1");
    expect(a.seen).toEqual(["/hold/1", "/desk?stayed=1"]);
  });

  it("answers the busy page once a request has waited out the patience", async () => {
    const a = await heldWebProcess("a");
    const { port } = await balancerOver([a.port], {
      slots: 1,
      patienceMs: 40,
      busyPage: "<p>the desk is catching up</p>",
    });
    void call(port, "/hold/1");
    await until(() => a.seen.length === 1);
    const busy = await call(port, "/desk");
    expect(busy.status).toBe(503);
    expect(busy.body).toBe("<p>the desk is catching up</p>");
    expect(busy.headers["retry-after"]).toBe("1");
    expect(busy.headers["cache-control"]).toBe("no-store");
    expect(busy.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(a.seen).toEqual(["/hold/1"]);
  });

  it("lets the sign-in page and the assets past a full door", async () => {
    const a = await heldWebProcess("a");
    const { port } = await balancerOver([a.port], ONE_SLOT);
    void call(port, "/hold/1");
    await until(() => a.seen.length === 1);
    expect((await call(port, "/session/new")).body).toBe("a /session/new");
    expect((await call(port, "/_next/static/app.js")).body).toBe(
      "a /_next/static/app.js",
    );
  });

  it("lets the files in public and the media downloads past a full door while a page waits", async () => {
    const a = await heldWebProcess("a");
    const { port } = await balancerOver([a.port], ONE_SLOT);
    void call(port, "/hold/1");
    await until(() => a.seen.length === 1);
    const page = call(port, "/desk");
    await wait(50);
    for (const path of [
      "/scroll-story.mp4",
      "/fonts/barlow-400.woff2",
      "/maps/countries.geojson",
      "/audio/ping.mp3",
      "/media/42",
    ]) {
      expect((await call(port, path)).body).toBe(`a ${path}`);
    }
    expect(a.seen).not.toContain("/desk");
    a.releaseAll();
    expect((await page).body).toBe("a /desk");
  });
});

const PAGE_HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
  "sec-fetch-dest": "document",
};

const rawCall = (
  port: number,
  path: string,
  headers: Record<string, string> = {},
  body?: string,
) =>
  new Promise<{
    status: number;
    headers: IncomingHttpHeaders;
    body: Buffer;
  }>((resolve, reject) => {
    const request = httpRequest(
      {
        host: "127.0.0.1",
        port,
        path,
        method: body ? "POST" : "GET",
        headers,
        agent: false,
      },
      (reply) => {
        const chunks: Buffer[] = [];
        reply.on("data", (chunk: Buffer) => chunks.push(chunk));
        reply.on("end", () =>
          resolve({
            status: reply.statusCode ?? 0,
            headers: reply.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    request.on("error", reject);
    request.end(body);
  });

const pageHtml = (name: string, url: string) => `<html>${name} ${url}</html>`;

const pageProcess = async (name: string, status = 200) => {
  const seen: Seen[] = [];
  const server = createServer((client, answer) => {
    client.resume();
    client.on("end", () => {
      seen.push({
        method: client.method,
        url: client.url,
        host: client.headers.host,
        cookie: client.headers.cookie,
        acceptEncoding: client.headers["accept-encoding"],
        body: "",
      });
      answer.writeHead(status, {
        "content-type": "text/html; charset=utf-8",
        "cache-control":
          "private, no-cache, no-store, max-age=0, must-revalidate",
        "set-cookie": [`who=${name}`],
      });
      answer.end(
        status === 200
          ? pageHtml(name, client.url ?? "/")
          : `<html>${name} broke</html>`,
      );
    });
  });
  started.push(server);
  return { port: await listening(server), seen };
};

const redirectProcess = async (name: string) => {
  const seen: Seen[] = [];
  const server = createServer((client, answer) => {
    client.resume();
    client.on("end", () => {
      seen.push({
        method: client.method,
        url: client.url,
        host: client.headers.host,
        cookie: client.headers.cookie,
        acceptEncoding: client.headers["accept-encoding"],
        body: "",
      });
      const at = (client.url ?? "").indexOf("?");
      const query = at === -1 ? "" : (client.url ?? "").slice(at);
      answer.writeHead(307, {
        "content-type": "text/html; charset=utf-8",
        "cache-control":
          "private, no-cache, no-store, max-age=0, must-revalidate",
        location: `/map${query}`,
        "set-cookie": [`who=${name}`],
      });
      answer.end();
    });
  });
  started.push(server);
  return { port: await listening(server), seen };
};

const slowPageProcess = async (name: string) => {
  const seen: Seen[] = [];
  const holding: (() => void)[] = [];
  const server = createServer((client, answer) => {
    client.resume();
    client.on("end", () => {
      seen.push({
        method: client.method,
        url: client.url,
        host: client.headers.host,
        cookie: client.headers.cookie,
        acceptEncoding: client.headers["accept-encoding"],
        body: "",
      });
      holding.push(() => {
        answer.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": [`who=${name}`],
        });
        answer.end(pageHtml(name, client.url ?? "/"));
      });
    });
  });
  started.push(server);
  const releaseAll = () => {
    for (const finish of holding.splice(0)) finish();
  };
  closings.push(async () => releaseAll());
  return { port: await listening(server), seen, releaseAll };
};

const heldCookies = (answer: { headers: IncomingHttpHeaders }, name: string) =>
  (answer.headers["set-cookie"] ?? []).filter((one) => one.startsWith(name));

const firstTouchOfAnswer = (answer: { headers: IncomingHttpHeaders }) => {
  const [cookie] = heldCookies(answer, `${ACQUISITION_COOKIE}=`);
  if (!cookie) return null;
  const value = cookie.slice(cookie.indexOf("=") + 1).split(";")[0] ?? "";
  return readFirstTouch(decodeURIComponent(value));
};

describe("the guest's own bytes, in front of the web processes", () => {
  it("builds the page once a minute and answers the next guest from memory", async () => {
    const a = await pageProcess("a");
    const { port } = await balancerOver([a.port]);
    const asked = { ...PAGE_HEADERS, "accept-encoding": "identity" };
    const first = await rawCall(port, "/", asked);
    expect(first.status).toBe(200);
    expect(first.body.toString()).toBe(pageHtml("a", "/"));
    expect(first.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(first.headers["content-length"]).toBe(String(first.body.length));
    expect(a.seen).toHaveLength(1);
    expect(a.seen[0]?.acceptEncoding).toBe("identity");
    const second = await rawCall(port, "/", asked);
    expect(second.body.toString()).toBe(pageHtml("a", "/"));
    expect(a.seen).toHaveLength(1);
  });

  it("picks brotli or gzip by what the guest asked for, from one build", async () => {
    const a = await pageProcess("a");
    const { port } = await balancerOver([a.port]);
    const zipped = await rawCall(port, "/desk", {
      ...PAGE_HEADERS,
      "accept-encoding": "gzip, deflate",
    });
    expect(zipped.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(zipped.body).toString()).toBe(pageHtml("a", "/desk"));
    const packed = await rawCall(port, "/desk", {
      ...PAGE_HEADERS,
      "accept-encoding": "br",
    });
    expect(packed.headers["content-encoding"]).toBe("br");
    expect(brotliDecompressSync(packed.body).toString()).toBe(
      pageHtml("a", "/desk"),
    );
    const plain = await rawCall(port, "/desk", {
      ...PAGE_HEADERS,
      "accept-encoding": "deflate",
    });
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(plain.body.toString()).toBe(pageHtml("a", "/desk"));
    expect(a.seen).toHaveLength(1);
  });

  it("sets the guest's own first touch on the bytes it serves", async () => {
    const a = await pageProcess("a");
    const { port } = await balancerOver([a.port]);
    const asked = { ...PAGE_HEADERS, "accept-encoding": "identity" };
    await rawCall(port, "/", asked);
    const answer = await rawCall(port, "/?utm_source=hn", {
      ...asked,
      referer: "https://news.ycombinator.com/",
    });
    const touch = firstTouchOfAnswer(answer);
    expect(touch?.landingPath).toBe("/?utm_source=hn");
    expect(touch?.referrer).toBe("https://news.ycombinator.com/");
    expect(touch?.utm.source).toBe("hn");
    expect(heldCookies(answer, "who=")).toEqual([]);
    expect(a.seen).toHaveLength(1);

    const kept = await rawCall(port, "/", {
      ...asked,
      cookie: `${ACQUISITION_COOKIE}=%7B%7D`,
    });
    expect(heldCookies(kept, `${ACQUISITION_COOKIE}=`)).toEqual([]);
    expect(a.seen).toHaveLength(1);
  });

  it("always serves a fresh page to a live or signed-in visitor, a read query or a flash", async () => {
    const a = await pageProcess("a");
    const { port } = await balancerOver([a.port]);
    const fresh = [
      {
        path: "/desk",
        headers: {
          ...PAGE_HEADERS,
          cookie: "__Secure-better-auth.session_token=abc",
        },
      },
      {
        path: "/desk",
        headers: { ...PAGE_HEADERS, cookie: "qa_view_as=lifetime" },
      },
      { path: "/?error=credentials", headers: PAGE_HEADERS },
      {
        path: "/",
        headers: { ...PAGE_HEADERS, cookie: "flash_email=a%40b.co" },
      },
      { path: "/desk", headers: { ...PAGE_HEADERS, rsc: "1" } },
      { path: "/privacy", headers: PAGE_HEADERS },
    ];
    for (const one of fresh) {
      const answer = await rawCall(port, one.path, one.headers);
      expect(answer.status).toBe(200);
      expect(heldCookies(answer, "who=")).toEqual(["who=a"]);
    }
    expect(a.seen.map((one) => one.url)).toEqual(fresh.map((one) => one.path));
  });

  it("sends a browser the site turns away to the web process, even once the page is kept", async () => {
    const a = await pageProcess("a");
    const { port } = await balancerOver([a.port]);
    const asked = { ...PAGE_HEADERS, "accept-encoding": "identity" };
    await rawCall(port, "/desk", asked);
    await rawCall(port, "/desk", asked);
    expect(a.seen).toHaveLength(1);
    const old = await rawCall(port, "/desk", {
      ...asked,
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.127 Safari/537.36",
    });
    expect(heldCookies(old, "who=")).toEqual(["who=a"]);
    const ie = await rawCall(port, "/desk", {
      ...asked,
      "user-agent":
        "Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)",
    });
    expect(heldCookies(ie, "who=")).toEqual(["who=a"]);
    expect(a.seen).toHaveLength(3);
  });

  it("never answers a write from memory", async () => {
    const a = await pageProcess("a");
    const { port } = await balancerOver([a.port]);
    await rawCall(port, "/desk", PAGE_HEADERS, "email=a%40b.co");
    await rawCall(port, "/desk", PAGE_HEADERS, "email=a%40b.co");
    expect(a.seen).toHaveLength(2);
  });

  it("lets a guest who arrives while the bytes are built wait for them", async () => {
    const a = await slowPageProcess("a");
    const { port } = await balancerOver([a.port]);
    const building = rawCall(port, "/", {
      ...PAGE_HEADERS,
      "accept-encoding": "gzip",
    });
    await until(() => a.seen.length === 1);
    const waiting = rawCall(port, "/", {
      ...PAGE_HEADERS,
      "accept-encoding": "br",
    });
    await wait(50);
    expect(a.seen).toHaveLength(1);
    a.releaseAll();
    const built = await building;
    const served = await waiting;
    expect(gunzipSync(built.body).toString()).toBe(pageHtml("a", "/"));
    expect(brotliDecompressSync(served.body).toString()).toBe(
      pageHtml("a", "/"),
    );
    expect(heldCookies(built, "who=")).toEqual([]);
    expect(heldCookies(served, "who=")).toEqual([]);
    expect(a.seen).toHaveLength(1);
  });

  it("answers the busy page to a guest who waited out the patience for bytes", async () => {
    const a = await slowPageProcess("a");
    const { port } = await balancerOver([a.port], {
      slots: 1,
      patienceMs: 40,
      busyPage: "<p>the desk is catching up</p>",
    });
    const building = rawCall(port, "/", PAGE_HEADERS);
    await until(() => a.seen.length === 1);
    const busy = await rawCall(port, "/", PAGE_HEADERS);
    expect(busy.status).toBe(503);
    expect(busy.body.toString()).toBe("<p>the desk is catching up</p>");
    a.releaseAll();
    await building;
  });

  it("builds the page again in the next minute", async () => {
    const a = await pageProcess("a");
    let at = new Date("2026-10-26T18:05:10Z");
    const { port } = await balancerOver([a.port], OPEN_DOOR, () => at);
    await rawCall(port, "/", PAGE_HEADERS);
    await rawCall(port, "/", PAGE_HEADERS);
    expect(a.seen).toHaveLength(1);
    at = new Date(at.getTime() + 61_000);
    await rawCall(port, "/", PAGE_HEADERS);
    expect(a.seen).toHaveLength(2);
  });

  it("keeps nothing when the page came back as an error", async () => {
    const a = await pageProcess("a", 500);
    const { port } = await balancerOver([a.port]);
    expect((await rawCall(port, "/", PAGE_HEADERS)).status).toBe(500);
    expect((await rawCall(port, "/", PAGE_HEADERS)).status).toBe(500);
    expect(a.seen).toHaveLength(2);
  });

  it("answers an old map link from the redirect it kept for the minute", async () => {
    const a = await redirectProcess("a");
    const { port } = await balancerOver([a.port]);
    const asked = { ...PAGE_HEADERS, "accept-encoding": "identity" };
    const first = await rawCall(port, "/map/hormuz", asked);
    expect(first.status).toBe(307);
    expect(first.headers.location).toBe("/map");
    expect(a.seen).toHaveLength(1);
    const second = await rawCall(port, "/map/hormuz", asked);
    expect(second.status).toBe(307);
    expect(second.headers.location).toBe("/map");
    expect(heldCookies(second, "who=")).toEqual([]);
    expect(a.seen).toHaveLength(1);
  });

  it("never answers a signed-in reader's old map link from the kept redirect", async () => {
    const a = await redirectProcess("a");
    const { port } = await balancerOver([a.port]);
    const readers = [
      "__Secure-better-auth.session_token=abc",
      "qa_view_as=lifetime",
    ];
    for (const cookie of readers) {
      const asked = { ...PAGE_HEADERS, cookie, "accept-encoding": "identity" };
      await rawCall(port, "/map/hormuz", asked);
      const fresh = await rawCall(port, "/map/hormuz", asked);
      expect(fresh.headers.location).toBe("/map");
      expect(heldCookies(fresh, "who=")).toEqual(["who=a"]);
    }
    expect(a.seen).toHaveLength(4);
  });

  it("keeps no redirect a visitor's own query would ride in", async () => {
    const a = await redirectProcess("a");
    const { port } = await balancerOver([a.port]);
    const asked = { ...PAGE_HEADERS, "accept-encoding": "identity" };
    await rawCall(port, "/map/hormuz?utm_source=hn", asked);
    const second = await rawCall(port, "/map/hormuz?utm_source=hn", asked);
    expect(second.headers.location).toBe("/map?utm_source=hn");
    expect(heldCookies(second, "who=")).toEqual(["who=a"]);
    expect(a.seen).toHaveLength(2);
  });

  it("sends an old map link that asks a query to the web process, even with the bare one kept", async () => {
    const a = await redirectProcess("a");
    const { port } = await balancerOver([a.port]);
    const asked = { ...PAGE_HEADERS, "accept-encoding": "identity" };
    const bare = await rawCall(port, "/map/hormuz", asked);
    expect(bare.headers.location).toBe("/map");
    const queried = await rawCall(port, "/map/hormuz?utm_source=hn", asked);
    expect(queried.headers.location).toBe("/map?utm_source=hn");
    expect(heldCookies(queried, "who=")).toEqual(["who=a"]);
    expect(a.seen.map((one) => one.url)).toEqual([
      "/map/hormuz",
      "/map/hormuz?utm_source=hn",
    ]);
  });

  it("renders an old map link with no map through the web process every time", async () => {
    const a = await pageProcess("a", 404);
    const { port } = await balancerOver([a.port]);
    const asked = { ...PAGE_HEADERS, "accept-encoding": "identity" };
    expect((await rawCall(port, "/map/nowhere", asked)).status).toBe(404);
    expect((await rawCall(port, "/map/nowhere", asked)).status).toBe(404);
    expect(a.seen).toHaveLength(2);
  });

  it("keeps each covered page apart, and serves a guest of its own", async () => {
    const a = await pageProcess("a");
    const { port } = await balancerOver([a.port]);
    await rawCall(port, "/desk", PAGE_HEADERS);
    await rawCall(port, "/map/hormuz", PAGE_HEADERS);
    await rawCall(port, "/desk", PAGE_HEADERS);
    await rawCall(port, "/map/hormuz", PAGE_HEADERS);
    expect(a.seen.map((one) => one.url)).toEqual(["/desk", "/map/hormuz"]);
  });
});
