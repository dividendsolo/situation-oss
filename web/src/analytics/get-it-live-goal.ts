"use client";

import { useEffect } from "react";
import { type GoalName, sendGoal } from "./goals";

export const GET_IT_LIVE = "get_it_live" satisfies GoalName;

export const GET_IT_LIVE_ATTRIBUTE = "data-get-it-live";

export const GET_IT_LIVE_PLACES = [
  "desk-bar",
  "locked-row",
  "account-menu",
  "map-bar",
] as const;

export type GetItLivePlace = (typeof GET_IT_LIVE_PLACES)[number];

function placeOf(target: EventTarget | null): GetItLivePlace | null {
  const link = (target as Element | null)?.closest(
    `[${GET_IT_LIVE_ATTRIBUTE}]`,
  );
  const place = link?.getAttribute(GET_IT_LIVE_ATTRIBUTE)?.trim();
  return GET_IT_LIVE_PLACES.find((known) => known === place) ?? null;
}

export function watchGetItLiveClicks(site: string | null): () => void {
  if (site === null) return () => {};
  if (typeof document === "undefined") return () => {};

  const onClick = (event: Event) => {
    const place = placeOf(event.target);
    if (place === null) return;
    sendGoal(GET_IT_LIVE, site, { place });
  };

  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}

export function GetItLiveGoal({ site }: { site: string | null }) {
  useEffect(() => watchGetItLiveClicks(site), [site]);
  return null;
}
