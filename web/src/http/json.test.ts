import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  NodeNextRequest,
  NodeNextResponse,
} from "next/dist/server/base-http/node";
import { sendResponse } from "next/dist/server/send-response";
import { afterEach, describe, expect, it } from "vitest";
import { noStoreJson } from "./json";

const servers: ReturnType<typeof createServer>[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

const servedByNext = async (reply: () => Response) => {
  const server = createServer(async (req, res) => {
    await sendResponse(
      new NodeNextRequest(req),
      new NodeNextResponse(res),
      reply(),
    );
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
};

describe("a JSON reply sent through Next", () => {
  it.each(["br, gzip", "gzip", "identity"])(
    "reads back as the same JSON for a client that accepts %s",
    async (accepts) => {
      const url = await servedByNext(() =>
        noStoreJson({ desk: "live", lines: [1, 2] }),
      );
      const answer = await fetch(url, {
        headers: { "accept-encoding": accepts },
      });
      expect(await answer.json()).toEqual({ desk: "live", lines: [1, 2] });
      expect(answer.headers.get("cache-control")).toBe("no-store");
      expect(answer.headers.get("content-type")).toBe("application/json");
    },
  );
});
