import {
  loadFeeds,
  loadSituations,
  loadXGlobal,
  situationsConfigPath,
} from "@/config/situations";

export type MemberKind = "x_global" | "x_pinned" | "feed";

export type Member = {
  id: string;
  kind: MemberKind;
  label: string;
  source: string;
  situations: string[];
};

export function rosterMembers(path = situationsConfigPath): Member[] {
  const members: Member[] = [];
  const pinned = new Map<string, { handle: string; situations: string[] }>();
  for (const situation of loadSituations(path)) {
    for (const handle of situation.xAccounts) {
      const key = handle.toLowerCase();
      const entry = pinned.get(key);
      if (entry) entry.situations.push(situation.key);
      else pinned.set(key, { handle, situations: [situation.key] });
    }
  }
  for (const handle of loadXGlobal(path)) {
    if (pinned.has(handle.toLowerCase())) continue;
    members.push({
      id: `x:${handle.toLowerCase()}`,
      kind: "x_global",
      label: `@${handle}`,
      source: `@${handle}`,
      situations: [],
    });
  }
  for (const [key, entry] of pinned) {
    members.push({
      id: `x:${key}`,
      kind: "x_pinned",
      label: `@${entry.handle}`,
      source: `@${entry.handle}`,
      situations: entry.situations,
    });
  }
  for (const feed of loadFeeds(path)) {
    members.push({
      id: `feed:${feed.name}`,
      kind: "feed",
      label: feed.name,
      source: feed.name,
      situations: [],
    });
  }
  return members;
}
