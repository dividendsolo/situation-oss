"use client";

import { useEffect } from "react";
import { startCycle } from "@/app/desk/behaviour/cycle";
import { startPing } from "@/app/desk/behaviour/ping";
import { PING_SOUNDS } from "@/app/desk/sounds";
import { DESK_REFRESH_TIMEOUT_MS } from "@/net/timeouts";

export function MapClient({ embed, board }: { embed: boolean; board: string }) {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-map-root]");
    const frame = root?.querySelector<HTMLElement>('[data-wire="board"]');
    if (!root || !frame) return;
    let stopMap: (() => void) | null = null;
    let gone = false;
    void import("@/map/client/start").then(({ startMap }) => {
      if (!gone) stopMap = startMap(root);
    });
    const refresh = () => {
      const url = new URL(board, window.location.origin);
      new URLSearchParams(window.location.search).forEach((value, name) => {
        if (!url.searchParams.has(name)) url.searchParams.set(name, value);
      });
      return url.pathname + url.search;
    };
    const stops = [
      embed ? () => {} : startPing(root, PING_SOUNDS),
      startCycle(root, {
        fetchRefresh: async () =>
          (
            await fetch(refresh(), {
              cache: "no-store",
              signal: AbortSignal.timeout(DESK_REFRESH_TIMEOUT_MS),
            })
          ).json(),
      }),
    ];
    return () => {
      gone = true;
      stopMap?.();
      for (const stop of stops) stop();
    };
  }, [embed, board]);
  return null;
}
