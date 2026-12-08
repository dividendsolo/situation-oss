export const MCP_PATH = "/mcp-server";

export const MCP_URL_PATH = "/mcp";

export const MCP_HEADING = "Situation from any agent";

export const MCP_TITLE = "Situation as an MCP server · Situation";

export const MCP_DESCRIPTION =
  "Connect Claude, Cursor or any MCP agent to Situation: the live wire, the events on the map and the stories behind them, read without the desk open.";

export const MCP_BAR =
  "MCP // THE WIRE, THE MAP AND THE STORIES FROM ANY AGENT";

export const MCP_LEAD =
  "Situation speaks MCP, so an agent can read the desk without a browser. Ask it what is on the Iran wire, what the map drew in the last day, which source broke a story first, or for the markup that puts one of the maps on a page. It answers in plain text: no JSON to unpack, no page to open.";

export const MCP_CONNECT =
  "Point your agent at this URL. It is a stateless streamable HTTP server, so nothing needs a session:";

export const MCP_KEY_LEAD =
  "A key is optional. Without one the agent reads the desk as a guest, one hour behind, and every answer says so. Make a key in the account menu on the desk and send it as this header:";

export const MCP_KEY_NOTE =
  "A key with live access reads the last hour too. Keys are stored hashed, are shown once when you make one, and you can revoke any of them from the account menu. Nothing else on your account is reachable through the server.";

export const MCP_LIVE_LEAD =
  "get_live answers the price and charges nothing. It opens the Polar checkout only when the caller asks for it a second time with confirmPaymentSpend, and even then the payment happens on Polar's own page:";

export const MCP_TOOLS_LEAD = "The tools:";

export const MCP_REGISTRY_NAME = "com.dividendsolo.situation/situation";

export const MCP_REGISTRY_URL =
  "https://registry.modelcontextprotocol.io/?q=com.dividendsolo.situation%2Fsituation";

export const MCP_GLAMA_NAME =
  "glama.ai/mcp/connectors/com.dividendsolo.situation/situation";

export const MCP_GLAMA_URL = `https://${MCP_GLAMA_NAME}`;

export const MCP_LISTINGS_LEAD =
  "Situation is listed in the official MCP registry and on Glama, so a client that reads either finds it by name:";
