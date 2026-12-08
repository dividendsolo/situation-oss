import type { LiveChannel } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { liveApi } from "@/youtube/api";
import { saveStatuses } from "@/youtube/store";

export async function refreshLiveState(
  db: AnyDatabase,
  channels: LiveChannel[],
  apiKey: string,
  now: Date,
  fetcher: typeof fetch = fetch,
  warn: (message: string) => void = console.warn,
) {
  if (channels.length === 0) return { checked: 0, live: 0 };
  try {
    const statuses = await liveApi(apiKey, { fetcher }).statuses(
      channels.map((channel) => channel.channelId),
    );
    return {
      checked: await saveStatuses(db, statuses, now),
      live: [...statuses.values()].filter((status) => status.state === "live")
        .length,
    };
  } catch (error) {
    warn(
      `youtube-live: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { checked: 0, failed: channels.length };
  }
}
