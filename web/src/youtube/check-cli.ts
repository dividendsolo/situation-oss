import { loadLiveChannels } from "@/config/situations";
import { connect } from "@/db/client";
import { refreshLiveState } from "@/jobs/youtube-live";
import { YOUTUBE_API_BASE } from "./api";
import { lastKnownStatuses } from "./store";

const apiKey = process.env.YOUTUBE_API_KEY ?? "";
if (!apiKey) {
  console.error("YOUTUBE_API_KEY is not set");
  process.exit(1);
}

const baseUrl = process.env.YOUTUBE_API_BASE_URL;
const onBase = (base: string): typeof fetch =>
  ((input, init) =>
    fetch(String(input).replace(YOUTUBE_API_BASE, base), init)) as typeof fetch;
const fetcher = baseUrl ? onBase(baseUrl) : fetch;

const db = connect(process.env.DATABASE_URL, "cli");
const channels = loadLiveChannels();

console.log(
  JSON.stringify(
    await refreshLiveState(db, channels, apiKey, new Date(), fetcher),
  ),
);

const known = await lastKnownStatuses(db);
for (const { channelId, title } of channels) {
  const status = known.get(channelId);
  console.log(
    [
      channelId,
      title,
      status?.state ?? "offline",
      status?.videoId ?? "",
      status?.startsAt?.toISOString() ?? "",
    ].join("\t"),
  );
}
process.exit(0);
