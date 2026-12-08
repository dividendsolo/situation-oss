import { runTool, type ToolContext, ToolError } from "./tools";

export const PROTOCOL_VERSION = "2025-06-18";

export const SERVER_INFO = {
  name: "situation",
  title: "Situation",
  version: "1.0.2",
};

export const SERVER_INSTRUCTIONS =
  "Situation is a live desk of the world's situations: a wire of headlines, a map of the events they name, the stories behind them and the numbers that go with them. Tools answer in plain text. With a live key (a paid plan or the free week) the lines are live; with no key or a plan that ended they are one hour behind, and each answer says so.";

export type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

const NO_ARGS = { type: "object", properties: {}, additionalProperties: false };

const SITUATION = {
  type: "string",
  description:
    "a situation key from list_situations; every situation when left out",
};

const MAP_SITUATION = {
  type: "string",
  description: "a situation key from list_situations that has a map",
};

export const TOOLS: Tool[] = [
  {
    name: "list_situations",
    title: "List the situations",
    description:
      "The situation keys and names Situation follows: Iran and the Strait of Hormuz, Ukraine and Russia, US Debt and Currency, the Plague Tracker, Weather, and AI and Hacking.",
    inputSchema: NO_ARGS,
  },
  {
    name: "get_wire",
    title: "Read the wire",
    description:
      "The newest lines on a situation's wire, newest first, each with its source and its source time.",
    inputSchema: {
      type: "object",
      properties: {
        situation: SITUATION,
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "how many lines per situation, 20 by default",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_map_events",
    title: "Read the map's events",
    description:
      "The events the map draws for a situation: the place, what kind of place it is, and the time of the line that named it.",
    inputSchema: {
      type: "object",
      properties: {
        situation: SITUATION,
        since: {
          type: "string",
          description:
            "an ISO time, for example 2026-11-09T12:00:00Z; the last 24 hours when left out",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_map_embed",
    title: "Put a live map on a page",
    description:
      "The markup to paste into a page to show one situation's live map, the same map the desk frames, with the SITUATION link back to the site.",
    inputSchema: {
      type: "object",
      properties: { situation: MAP_SITUATION },
      required: ["situation"],
      additionalProperties: false,
    },
  },
  {
    name: "get_stories",
    title: "Read the stories",
    description:
      "The stories of the last 24 hours: what broke first, who broke it, how many lines it has and whether one source has it alone.",
    inputSchema: {
      type: "object",
      properties: { situation: SITUATION },
      additionalProperties: false,
    },
  },
  {
    name: "get_data",
    title: "Read a data series",
    description:
      "One of the /data series as text: wire-volume, hormuz-air-traffic or roster-members.",
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          description:
            "the series: wire-volume, hormuz-air-traffic or roster-members",
        },
      },
      required: ["slug"],
      additionalProperties: false,
    },
  },
  {
    name: "subscribe_daily",
    title: "Subscribe to Situation Daily",
    description:
      "Send the confirm email for Situation Daily to an address new to Situation. The subscription starts only when the reader clicks the link in it. A reader who already has an account turns Daily on in the account menu.",
    inputSchema: {
      type: "object",
      properties: {
        email: { type: "string", description: "the reader's email address" },
      },
      required: ["email"],
      additionalProperties: false,
    },
  },
  {
    name: "get_live",
    title: "Live access and its price",
    description:
      "Without confirmPaymentSpend this only answers the price: nothing is charged and nothing is opened. With confirmPaymentSpend: true it answers the Polar checkout link for that plan.",
    inputSchema: {
      type: "object",
      properties: {
        plan: {
          type: "string",
          enum: ["monthly", "yearly"],
          description: "which plan, monthly when left out",
        },
        confirmPaymentSpend: {
          type: "boolean",
          description:
            "true opens the Polar checkout for the plan and answers its link",
        },
      },
      additionalProperties: false,
    },
  },
];

const result = (id: unknown, value: unknown) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  result: value,
});

const failure = (id: unknown, code: number, message: string) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message },
});

type Message = {
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

const isNotification = (message: Message) =>
  message.id === undefined || message.id === null;

async function answerOne(message: unknown, ctx: ToolContext) {
  if (
    !message ||
    typeof message !== "object" ||
    typeof (message as Message).method !== "string"
  )
    return failure(null, -32600, "Invalid Request");
  const { method, params } = message as Message;
  const id = (message as Message).id;
  if (method === "initialize")
    return result(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions: SERVER_INSTRUCTIONS,
    });
  if (method === "ping") return result(id, {});
  if (method === "tools/list") return result(id, { tools: TOOLS });
  if (method === "tools/call") {
    const name = String(params?.name ?? "");
    const args =
      params?.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};
    try {
      const text = await runTool(name, args, ctx);
      return result(id, { content: [{ type: "text", text }] });
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      return result(id, {
        content: [{ type: "text", text: error.message }],
        isError: true,
      });
    }
  }
  if (isNotification(message as Message)) return null;
  return failure(id, -32601, `Method not found: ${method}`);
}

export type Answer = { status: number; body: string | null };

export const MAX_BATCH = 10;

export const MAX_BODY_BYTES = 64 * 1024;

export async function answerMessages(
  message: unknown,
  ctx: ToolContext,
): Promise<Answer> {
  const batch = Array.isArray(message) ? message : [message];
  if (batch.length === 0 || batch.length > MAX_BATCH)
    return {
      status: 400,
      body: JSON.stringify(
        failure(
          null,
          -32600,
          batch.length
            ? `Invalid Request: at most ${MAX_BATCH} calls in one batch`
            : "Invalid Request",
        ),
      ),
    };
  const answered = (
    await Promise.all(batch.map((one) => answerOne(one, ctx)))
  ).filter((one) => one !== null);
  if (answered.length === 0) return { status: 202, body: null };
  const body = Array.isArray(message)
    ? JSON.stringify(answered)
    : JSON.stringify(answered[0]);
  return { status: 200, body };
}
