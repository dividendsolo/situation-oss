import { describe, expect, it } from "vitest";
import { accessFor } from "@/access/access";
import {
  loadMapSituation,
  loadMapSituations,
  loadSituations,
} from "@/config/situations";
import { SITUATION_URL } from "@/landing/seo";
import {
  answerMessages,
  MAX_BATCH,
  PROTOCOL_VERSION,
  SERVER_INFO,
  TOOLS,
} from "./server";
import type { ToolContext } from "./tools";

const now = new Date("2026-11-09T15:00:00Z");

const ctx: ToolContext = {
  db: {} as ToolContext["db"],
  now,
  access: accessFor(null, now),
  email: null,
  spend: () => true,
  confirmDaily: async () => {},
  checkoutUrl: async () => null,
};

const answer = async (message: unknown) => {
  const { status, body } = await answerMessages(message, ctx);
  return { status, body: body === null ? null : JSON.parse(body) };
};

describe("the /mcp wire", () => {
  it("answers initialize with the protocol version and the tools capability", async () => {
    const { status, body } = await answer({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: PROTOCOL_VERSION },
    });
    expect(status).toBe(200);
    expect(body.result.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(body.result.serverInfo).toEqual(SERVER_INFO);
    expect(body.result.serverInfo.version).toBe("1.0.2");
    expect(body.result.capabilities.tools).toEqual({ listChanged: false });
    expect(body.result.instructions).toContain("one hour behind");
  });

  it("lists every tool with a name, a description and a schema", async () => {
    const { body } = await answer({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    expect(
      body.result.tools.map((tool: { name: string }) => tool.name),
    ).toEqual(TOOLS.map((tool) => tool.name));
    for (const tool of body.result.tools)
      expect(tool.inputSchema.type).toBe("object");
  });

  it("answers a notification with nothing at all", async () => {
    const { status, body } = await answer({
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect(status).toBe(202);
    expect(body).toBeNull();
  });

  it("refuses a method it does not know", async () => {
    const { body } = await answer({
      jsonrpc: "2.0",
      id: 3,
      method: "resources/list",
    });
    expect(body.error.code).toBe(-32601);
  });

  it("refuses a batch longer than the cap and runs none of it", async () => {
    let spent = 0;
    const counting = {
      ...ctx,
      spend: () => {
        spent += 1;
        return true;
      },
    };
    const call = (id: number) => ({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name: "get_live", arguments: { confirmPaymentSpend: true } },
    });
    const { status, body } = await answerMessages(
      Array.from({ length: MAX_BATCH + 1 }, (_, n) => call(n + 1)),
      counting,
    );
    expect(status).toBe(400);
    expect(JSON.parse(body ?? "").error.code).toBe(-32600);
    expect(spent).toBe(0);
  });

  it("answers a batch at the cap", async () => {
    const { status, body } = await answer(
      Array.from({ length: MAX_BATCH }, (_, n) => ({
        jsonrpc: "2.0",
        id: n + 1,
        method: "ping",
      })),
    );
    expect(status).toBe(200);
    expect(body).toHaveLength(MAX_BATCH);
  });

  it("answers a bad tool call as an error inside the result", async () => {
    const { body } = await answer({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "get_wire", arguments: { situation: "atlantis" } },
    });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("No situation called");
  });
});

const call = (name: string, args: Record<string, unknown> = {}) =>
  answer({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name, arguments: args },
  });

describe("get_map_embed", () => {
  it("is listed as a tool that takes a situation key", async () => {
    const { body } = await answer({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/list",
    });
    const tool = body.result.tools.find(
      (one: { name: string }) => one.name === "get_map_embed",
    );
    expect(tool).toBeDefined();
    expect(tool.inputSchema.required).toEqual(["situation"]);
    expect(tool.inputSchema.properties.situation.type).toBe("string");
  });

  it("answers the ready-to-paste iframe for hormuz, at the absolute embed URL", async () => {
    const situation = loadMapSituation("hormuz");
    expect(situation).not.toBeNull();
    const { body } = await call("get_map_embed", { situation: "hormuz" });
    const text = body.result.content[0].text;
    expect(body.result.isError).toBeUndefined();
    expect(text).toContain(
      '<iframe src="https://situation.dividendsolo.com/map/hormuz/embed"',
    );
    expect(text).toContain(
      [
        `<iframe src="${SITUATION_URL}/map/hormuz/embed"`,
        `title="${situation?.short} on the Situation live map"`,
        'width="960"',
        'height="540"',
        'style="width:100%;max-width:960px;height:auto;aspect-ratio:16/9;border:0"',
        'loading="lazy"></iframe>',
      ].join(" "),
    );
    expect(text).toContain(
      `<p><a href="${SITUATION_URL}/?utm_source=embed&utm_medium=referral&utm_campaign=map-embed">Live map by Situation</a></p>`,
    );
  });

  it("answers a map for every situation that has one", async () => {
    for (const situation of loadMapSituations()) {
      const { body } = await call("get_map_embed", {
        situation: situation.key,
      });
      expect(body.result.content[0].text, situation.key).toContain(
        `src="${SITUATION_URL}/map/${situation.key}/embed"`,
      );
    }
  });

  it("refuses an unknown key exactly as the other tools do", async () => {
    const { body } = await call("get_map_embed", { situation: "atlantis" });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain(
      'No situation called "atlantis"',
    );
    expect(body.result.content[0].text).toContain("Keys: hormuz");
  });

  it("names the situations that have a map when the key has none", async () => {
    const withoutMap = loadSituations()
      .filter((situation) => !situation.hasMap)
      .map((situation) => situation.key);
    expect(withoutMap.length).toBeGreaterThan(0);
    const { body } = await call("get_map_embed", { situation: withoutMap[0] });
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain(
      `No map for "${withoutMap[0]}"`,
    );
    expect(body.result.content[0].text).toContain("hormuz");
  });

  it("asks for a key when the call carries none", async () => {
    const { body } = await call("get_map_embed");
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toContain("situation is required");
  });
});
