"use client";

import { useEffect } from "react";
import { type GoalName, sendGoal } from "./goals";

export const EMBED_VIEW = "embed_view" satisfies GoalName;

const seenKey = (embed: string) => `situation_${EMBED_VIEW}_${embed}`;

function firstThisVisit(embed: string) {
  try {
    const seen = seenKey(embed);
    if (sessionStorage.getItem(seen)) return false;
    sessionStorage.setItem(seen, "1");
  } catch {}
  return true;
}

export function EmbedViewGoal({
  embed,
  site,
}: {
  embed: string;
  site: string | null;
}) {
  useEffect(() => {
    if (!firstThisVisit(embed)) return;
    sendGoal(EMBED_VIEW, site, { key: embed });
  }, [embed, site]);
  return null;
}
