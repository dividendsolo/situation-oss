import { loadSituations, type Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import type { DailyIssueSection } from "@/db/schema";
import { readIssuedDay } from "./archive";

export type ShownEntry = Omit<
  DailyIssueSection["entries"][number],
  "postedAt"
> & { postedAt: Date };

export type ShownSection = {
  situation: Situation;
  entries: ShownEntry[];
};

export type ShownDay = {
  day: string;
  sentAt: Date;
  places: string;
  events: number;
  sections: ShownSection[];
};

const situationName = (situation: string, situations: Situation[]) =>
  situations.find((one) => one.key === situation)?.name ?? situation;

const place = (name: string) => name.split(" / ")[0] ?? name;

export const dayPlaces = (
  sections: { situation: string }[],
  situations: Situation[] = loadSituations(),
) =>
  sections
    .map(({ situation }) => place(situationName(situation, situations)))
    .join(", ");

export function shownSections(sections: DailyIssueSection[]): ShownSection[] {
  const situations = loadSituations();
  return sections.flatMap((section) => {
    const situation = situations.find((one) => one.key === section.situation);
    if (!situation) return [];
    return [
      {
        situation,
        entries: section.entries.map((entry) => ({
          ...entry,
          postedAt: new Date(entry.postedAt),
        })),
      },
    ];
  });
}

export async function readShownDay(
  db: AnyDatabase,
  day: string,
): Promise<ShownDay | null> {
  const issued = await readIssuedDay(db, day);
  if (!issued) return null;
  const situations = loadSituations();
  return {
    day: issued.day,
    sentAt: issued.sentAt,
    places: dayPlaces(issued.sections, situations),
    events: issued.sections.reduce(
      (count, section) => count + section.entries.length,
      0,
    ),
    sections: shownSections(issued.sections),
  };
}
