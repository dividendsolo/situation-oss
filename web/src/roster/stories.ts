import type { SameStory } from "@/daily/jev";
import { sameArea, sameEvent } from "./events";
import type { RosterLine } from "./lines";

export type Story = {
  situation: string;
  lines: RosterLine[];
};

export type StoryRules = {
  sameStory: SameStory;
  windowMs: number;
  areaKm: number;
};

const byTime = (a: RosterLine, b: RosterLine) =>
  a.postedAt.getTime() - b.postedAt.getTime() || a.id - b.id;

const lastAt = (story: Story) =>
  story.lines[story.lines.length - 1].postedAt.getTime();

const shareAnEvent = (a: RosterLine, b: RosterLine) =>
  a.events.some((one) => b.events.some((other) => sameEvent(one, other)));

const shareAnArea = (a: RosterLine, b: RosterLine, areaKm: number) =>
  a.events.some((one) =>
    b.events.some((other) => sameArea(one, other, areaKm)),
  );

export async function groupStories(
  lines: RosterLine[],
  { sameStory, windowMs, areaKm }: StoryRules,
): Promise<Story[]> {
  const sorted = lines.filter((line) => line.situation !== null);
  sorted.sort(byTime);
  const stories: Story[] = [];
  const open = new Map<string, Story[]>();
  for (const line of sorted) {
    const situation = line.situation ?? "";
    const candidates = (open.get(situation) ?? []).filter(
      (story) => lastAt(story) >= line.postedAt.getTime() - windowMs,
    );
    const joined = candidates
      .slice()
      .reverse()
      .find((story) =>
        story.lines.some((member) => shareAnEvent(member, line)),
      );
    if (joined) {
      joined.lines.push(line);
      continue;
    }
    const nearest = candidates[candidates.length - 1];
    if (nearest) {
      const last = nearest.lines[nearest.lines.length - 1];
      const gray = line.events.length === 0 || shareAnArea(line, last, areaKm);
      if (gray && (await sameStory(line.title, last.title)) === true) {
        nearest.lines.push(line);
        continue;
      }
    }
    const story: Story = { situation, lines: [line] };
    stories.push(story);
    open.set(situation, [...candidates, story]);
  }
  return stories;
}
