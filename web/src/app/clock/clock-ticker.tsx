"use client";

import { useEffect } from "react";
import { tickFigure } from "@/clock/format";
import { projectedValue, type ResetAware } from "@/clock/projection";

type Cell = ResetAware & {
  figure: Element;
  decimals: number;
};

function cellsIn(root: ParentNode): Cell[] {
  return [
    ...root.querySelectorAll<HTMLElement>('[data-controller="clock-ticker"]'),
  ].flatMap((element) => {
    const figure = element.querySelector('[data-clock-ticker-target="figure"]');
    const data = element.dataset;
    if (!figure || data.clockTickerBaseValue === undefined) return [];
    const resetsAt = data.clockTickerResetsAtValue
      ? new Date(data.clockTickerResetsAtValue)
      : null;
    const afterBase = data.clockTickerAfterBaseValue;
    const afterPerSecond = data.clockTickerAfterPerSecondValue;
    return [
      {
        figure,
        base: Number(data.clockTickerBaseValue),
        at: new Date(data.clockTickerAtValue ?? ""),
        perSecond: Number(data.clockTickerPerSecondValue),
        resetsAt,
        after:
          resetsAt && afterBase !== undefined && afterPerSecond !== undefined
            ? {
                base: Number(afterBase),
                at: resetsAt,
                perSecond: Number(afterPerSecond),
              }
            : null,
        decimals: Number(data.clockTickerDecimalsValue),
      },
    ];
  });
}

export function ClockTicker() {
  useEffect(() => {
    const cells = cellsIn(document);
    const tick = () => {
      const now = new Date();
      for (const cell of cells) {
        const text = tickFigure(projectedValue(cell, now), cell.decimals);
        if (cell.figure.textContent !== text) cell.figure.textContent = text;
      }
    };
    tick();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const timer = setInterval(tick, 1000);
      return () => clearInterval(timer);
    }
    let frame = requestAnimationFrame(function loop() {
      tick();
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
