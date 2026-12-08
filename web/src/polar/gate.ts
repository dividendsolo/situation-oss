import { isAiCrawler, isLinkPreviewer } from "@/share/crawler";

const NAVIGATION = (headers: Headers) =>
  headers.get("sec-fetch-mode") === "navigate";

export const mayOpenCheckout = (request: Request) => {
  const agent = request.headers.get("user-agent") ?? "";
  if (isAiCrawler(agent) || isLinkPreviewer(agent)) return false;
  return NAVIGATION(request.headers);
};
