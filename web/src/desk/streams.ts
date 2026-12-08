import type { Situation } from "@/config/situations";
import { carries } from "@/wire/home";

const NAMELESS_WAR_WORDS = ["war", "troops"];

const says = (title: string, words: string[]) =>
  words.some((word) => carries(word, title.toLowerCase()));

export function streamSituations(
  title: string,
  situations: Situation[],
  standingWar: string | null,
): Situation[] {
  return situations.filter(
    (situation) =>
      says(title, situation.keywords) ||
      (situation.key === standingWar && says(title, NAMELESS_WAR_WORDS)),
  );
}
