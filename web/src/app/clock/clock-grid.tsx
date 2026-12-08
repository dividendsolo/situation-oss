import {
  clockFigure,
  clockRate,
  clockSourceLine,
  isoSeconds,
  SOURCE_URL,
} from "@/clock/format";
import type { ClockReading } from "@/clock/readings";
import { ClockTicker } from "./clock-ticker";

function ClockCell({ reading }: { reading: ClockReading }) {
  if (reading.base === null || reading.at === null)
    return (
      <article className="clock-cell is-down">
        <div className="clock-head">
          <h2 className="clock-label">{reading.label}</h2>
        </div>
        <p className="clock-down">
          <span className="clock-down-dot" aria-hidden="true" />
          {clockFigure(reading)}
        </p>
        <p className="clock-source">
          Treasury did not answer · back on the next refresh
        </p>
      </article>
    );
  return (
    <article
      className="clock-cell"
      data-controller="clock-ticker"
      data-clock-ticker-base-value={String(reading.base)}
      data-clock-ticker-at-value={reading.at.toISOString()}
      data-clock-ticker-per-second-value={String(reading.perSecond)}
      data-clock-ticker-decimals-value={String(reading.decimals)}
      data-clock-ticker-resets-at-value={
        reading.resetsAt ? isoSeconds(reading.resetsAt) : undefined
      }
      data-clock-ticker-after-base-value={
        reading.after ? String(reading.after.base) : undefined
      }
      data-clock-ticker-after-per-second-value={
        reading.after ? String(reading.after.perSecond) : undefined
      }
    >
      <div className="clock-head">
        <h2 className="clock-label">{reading.label}</h2>
        <span className="clock-rate">
          <span className="clock-rate-dot" aria-hidden="true" />
          {clockRate(reading)}
        </span>
      </div>
      <p className="clock-figure">
        {reading.unit === "usd" ? (
          <span className="clock-unit" aria-hidden="true">
            $
          </span>
        ) : null}
        <span data-clock-ticker-target="figure">{clockFigure(reading)}</span>
      </p>
      <p className="clock-source" title={clockSourceLine(reading)}>
        <a href={SOURCE_URL}>{reading.source}</a> ·{" "}
        {reading.note ? (
          <span className="clock-note">{reading.note}</span>
        ) : (
          `Released ${reading.released}`
        )}
      </p>
    </article>
  );
}

export function ClockGrid({ readings }: { readings: ClockReading[] }) {
  return (
    <main className="clock-grid">
      {readings.map((reading) => (
        <ClockCell key={reading.key} reading={reading} />
      ))}
      <ClockTicker />
    </main>
  );
}
