import { wireClock } from "@/desk/format";
import {
  type SharedLine,
  shareTitle,
  tokenQuery,
  truncate,
  WIRE_HOME,
} from "./share";
import { SITE_DOMAIN } from "./site";

export type ShareCard = {
  situation: string;
  source: string;
  clock: string;
  headline: string;
  host: string;
};

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const HEADLINE_LIMIT = 200;

const X_MARK = /\ud835\udd4f/g;

const UNDRAWABLE =
  /[^\n\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u00ab\u00bb]/gu;

export function cardText(text: string) {
  return text
    .replace(X_MARK, "X")
    .replace(UNDRAWABLE, "")
    .replace(/\s+/gu, " ")
    .trim();
}

export function cardHost(env: NodeJS.ProcessEnv = process.env) {
  try {
    return new URL(
      env.BETTER_AUTH_URL ?? `https://${SITE_DOMAIN}`,
    ).host.toUpperCase();
  } catch {
    return SITE_DOMAIN.toUpperCase();
  }
}

export const cardImagePath = (id: string, token: string | null = null) =>
  `/s/${id}/card.png${tokenQuery(token)}`;

export function shareCard(line: SharedLine): ShareCard {
  return {
    situation:
      line.home === WIRE_HOME ? WIRE_HOME : `${line.home} · ${WIRE_HOME}`,
    source: cardText(line.xPost ? `X ${line.source}` : line.source),
    clock: wireClock(line.at),
    headline: truncate(cardText(shareTitle(line)), HEADLINE_LIMIT),
    host: cardHost(),
  };
}
