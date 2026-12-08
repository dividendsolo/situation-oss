import type { Place } from "@/map/board";
import { matchFrom } from "@/map/ruby";
import { ownWords } from "@/wire/quote";
import { namedPlaces } from "./events";
import type { RosterLine } from "./lines";

export type AddsInformation = (
  comment: string,
  quoted: string,
) => Promise<boolean | null>;

export type EchoRules = { maxWords: number; addsInformation: AddsInformation };

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

export const NUMBERS = /\d[\d,.]*/g;

export const numbersOf = (text: string): string[] => text.match(NUMBERS) ?? [];

export function newFacts(
  comment: string,
  quoted: string,
  places: Place[],
): { numbers: string[]; places: string[] } {
  const quotedNumbers = numbersOf(quoted);
  const quote = ownWords({ title: quoted });
  return {
    numbers: numbersOf(comment).filter(
      (number) => !quotedNumbers.includes(number),
    ),
    places: namedPlaces(comment, places)
      .filter((place) => !matchFrom(quote, place.pattern))
      .map((place) => place.name),
  };
}

export async function isEcho(
  line: RosterLine,
  places: Place[],
  { maxWords, addsInformation }: EchoRules,
): Promise<boolean> {
  if (line.quoteText === null) return false;
  const quoted = line.quoteText;
  const facts = newFacts(line.title, quoted, places);
  if (facts.numbers.length > 0 || facts.places.length > 0) return false;
  if (line.title.trim() === "") return true;
  if (words(line.title).length <= maxWords) return true;
  return (await addsInformation(line.title, quoted)) === false;
}

export async function echoFlags(
  lines: RosterLine[],
  placesFor: (line: RosterLine) => Place[],
  rules: EchoRules,
): Promise<Map<number, boolean>> {
  const flags = new Map<number, boolean>();
  for (const line of lines) {
    flags.set(line.id, await isEcho(line, placesFor(line), rules));
  }
  return flags;
}
