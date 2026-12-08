import type { AnyDatabase } from "@/db/database";
import { youtubeLive } from "@/db/schema";
import type { ChannelStatus } from "./live";

export const lastKnownStatuses = async (db: AnyDatabase) => {
  const rows = await db.select().from(youtubeLive);
  return new Map<string, ChannelStatus>(
    rows.map((row) => [
      row.channelId,
      {
        state: row.state,
        videoId: row.videoId,
        title: row.title,
        startsAt: row.startsAt,
      },
    ]),
  );
};

export async function saveStatuses(
  db: AnyDatabase,
  statuses: Map<string, ChannelStatus>,
  now: Date,
) {
  for (const [channelId, status] of statuses) {
    const row = { channelId, ...status, checkedAt: now };
    await db
      .insert(youtubeLive)
      .values(row)
      .onConflictDoUpdate({ target: youtubeLive.channelId, set: row });
  }
  return statuses.size;
}
