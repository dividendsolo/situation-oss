import { count, desc, isNotNull } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { people } from "@/db/schema";

export type {
  AttributionColumns,
  FirstTouch,
  PageRequest,
  Utm,
} from "./first-touch";
export {
  ACQUISITION_COOKIE,
  ACQUISITION_SECONDS,
  attributionOf,
  firstTouchCookie,
  firstTouchOf,
  firstTouchValue,
  readFirstTouch,
} from "./first-touch";

export type CampaignSignUps = { campaign: string; signUps: number };

export async function signUpsByCampaign(
  db: AnyDatabase,
): Promise<CampaignSignUps[]> {
  const rows = await db
    .select({ campaign: people.utmCampaign, signUps: count() })
    .from(people)
    .where(isNotNull(people.utmCampaign))
    .groupBy(people.utmCampaign)
    .orderBy(desc(count()), people.utmCampaign);
  return rows.flatMap((row) =>
    row.campaign === null
      ? []
      : [{ campaign: row.campaign, signUps: row.signUps }],
  );
}

export function renderCampaigns(rows: CampaignSignUps[]): string {
  if (rows.length === 0) return "no sign-up carries a campaign";
  const width = Math.max(...rows.map((row) => row.campaign.length));
  return rows
    .map((row) => `${row.campaign.padEnd(width)}  ${row.signUps}`)
    .join("\n");
}
