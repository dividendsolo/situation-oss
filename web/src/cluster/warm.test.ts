import { createServer, get, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { SEARCH_PAGES } from "@/search-pages/pages";
import { WARM_PATHS, warmUp } from "./warm";

const COLD_MS = 400;

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((done) => {
          server.closeAllConnections();
          server.close(() => done());
        }),
    ),
  );
});

const listening = async (server: Server) => {
  servers.push(server);
  return new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : 0);
    });
  });
};

const coldOnce = (seen: string[]) =>
  createServer((client, answer) => {
    const path = client.url ?? "/";
    const cold = !seen.includes(path);
    seen.push(path);
    setTimeout(
      () => {
        answer.writeHead(200, { "content-type": "text/html" });
        answer.end(path);
      },
      cold ? COLD_MS : 0,
    );
  });

const firstByteMs = (port: number, path: string) =>
  new Promise<number>((resolve, reject) => {
    const start = performance.now();
    get({ host: "127.0.0.1", port, path }, (reply) => {
      reply.once("data", () => resolve(performance.now() - start));
      reply.resume();
    }).on("error", reject);
  });

describe("warmUp", () => {
  it("warms every search page and the daily page", () => {
    expect(WARM_PATHS).toEqual([
      ...SEARCH_PAGES.map((page) => page.path),
      "/situation-daily",
    ]);
    expect(WARM_PATHS).toEqual([
      "/ukraine-war-map",
      "/iran-war-map",
      "/strait-of-hormuz-map",
      "/cyber-attack-map",
      "/severe-weather",
      "/plague-map",
      "/situation-daily",
    ]);
  });

  it("asks the process for each page once, so a guest's first request is not the cold one", async () => {
    const seen: string[] = [];
    const port = await listening(coldOnce(seen));

    await warmUp("127.0.0.1", port, WARM_PATHS);

    expect([...seen].sort()).toEqual([...WARM_PATHS].sort());
    for (const path of WARM_PATHS) {
      expect(await firstByteMs(port, path)).toBeLessThan(COLD_MS / 2);
    }
  });

  it("gives up on a page that never answers, so the boot goes on", async () => {
    const port = await listening(createServer(() => {}));
    const start = performance.now();

    await warmUp("127.0.0.1", port, ["/iran-war-map"], 100);

    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it("goes on when the process refuses the connection", async () => {
    const server = createServer();
    const port = await listening(server);
    await new Promise<void>((done) => server.close(() => done()));

    await expect(
      warmUp("127.0.0.1", port, ["/iran-war-map"]),
    ).resolves.toBeUndefined();
  });
});
