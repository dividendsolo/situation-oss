"use client";

import { useEffect } from "react";
import { startCycle } from "./behaviour/cycle";
import { startMast } from "./behaviour/mast";
import { startOrder } from "./behaviour/order";
import { startPanels } from "./behaviour/panels";
import { type Sounds, startPing } from "./behaviour/ping";
import { startRailSignal } from "./behaviour/rail";
import { startSharedLine } from "./behaviour/shared";
import { startStrip } from "./behaviour/tape";
import { startTickers } from "./behaviour/tickers";

export function DeskClient({ sounds }: { sounds: Sounds }) {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-desk]");
    const strip = root?.querySelector<HTMLElement>("[data-desk-strip]");
    if (!root || !strip) return;
    const stripPages = startStrip(strip);
    const mine = startTickers(strip, { onStrip: () => stripPages.remount() });
    const mast = startMast(root);
    const shared = startSharedLine(root);
    const stops = [
      startPing(root, sounds),
      startPanels(root),
      startOrder(root),
      startRailSignal(root),
      startCycle(root, {
        shared,
        onStrip: () => stripPages.remount(),
        onChangelog: mast.onVersion,
      }),
      stripPages.stop,
      mine.stop,
      mast.stop,
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [sounds]);
  return null;
}
