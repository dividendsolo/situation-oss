export const AUTHOR_NAME = "James";

export const AUTHOR_PATH = "/about";

export const FOUNDER_SENTENCE =
  "I built Situation because following world events meant jumping between X, YouTube and three open screens. Now every situation is in one place, and the alerts come to you.";

export const ABOUT_TITLE = "Who makes Situation · Situation";

export const ABOUT_DESCRIPTION =
  "James builds Situation, the live world map of every situation that moves a market: who he is, what the desk is, and how to reach him.";

export const ABOUT_BAR = "ABOUT // WHO MAKES SITUATION // ONE PERSON, ONE DESK";

export const ABOUT_HEADING = "Who makes Situation";

export const authorId = (origin: string) => `${origin}${AUTHOR_PATH}`;

export function authorNode(origin: string) {
  return {
    "@type": "Person",
    "@id": authorId(origin),
    name: AUTHOR_NAME,
    url: authorId(origin),
  };
}
