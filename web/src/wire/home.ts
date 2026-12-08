import type { Situation } from "@/config/situations";
import type { QuotedLine } from "./quote";

export const routingTitle = (line: QuotedLine) =>
  line.title !== "" ? line.title : (line.quoteText ?? "");

const LAUNCH_VERB = "launched|released|introduced|unveiled|debuted|rolled out";

const PAST_LAUNCH = new RegExp(
  `(?<=\\b(?:since|after)\\s+(?:[\\w'-]+\\s+){0,3}?)\\b(?:${LAUNCH_VERB})\\b|\\b(?:${LAUNCH_VERB})(?=\\s+(?:in|back in)\\s+(?:[a-z]+\\s+)?(?:19|20)\\d{2}\\b)`,
  "g",
);

const withoutPastLaunch = (downcased: string) =>
  downcased.replace(PAST_LAUNCH, " ");

const namesALaunch = (words: string[]) => words.includes("launch");

const partsOf = new Map<string, string[][]>();

const keywordParts = (keyword: string) => {
  let parts = partsOf.get(keyword);
  if (!parts) {
    parts = keyword.split(" + ").map((part) => part.split("|"));
    partsOf.set(keyword, parts);
  }
  return parts;
};

export const carries = (keyword: string, downcased: string) =>
  keywordParts(keyword).every((words) => {
    const text = namesALaunch(words) ? withoutPastLaunch(downcased) : downcased;
    return words.some((word) => text.includes(word));
  });

export function matchCount(situation: Situation, line: QuotedLine) {
  const downcased = routingTitle(line).toLowerCase();
  return situation.keywords.filter((keyword) => carries(keyword, downcased))
    .length;
}

export function homeFor(
  situations: Situation[],
  line: QuotedLine & { source: string },
): Situation | null {
  const handle = line.source.replace(/^@/, "");
  const pinned = situations.find((s) => s.xAccounts.includes(handle));
  if (pinned && matchCount(pinned, line) > 0) return pinned;
  let best: Situation | null = null;
  let bestScore = [-1, -1];
  for (const situation of situations) {
    const score = [matchCount(situation, line), situation.winsTies ? 1 : 0];
    if (
      score[0] > bestScore[0] ||
      (score[0] === bestScore[0] && score[1] > bestScore[1])
    ) {
      best = situation;
      bestScore = score;
    }
  }
  return best && bestScore[0] > 0 ? best : null;
}
