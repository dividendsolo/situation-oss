import type { WireContext } from "@/desk/render";
import { Lockbox, WireRow } from "@/desk/views";
import type { MapReadings } from "./data";
import { movesData } from "./moves";
import { lockedBySituation, scriptJson, wireCount } from "./render";
import { mergedBoardData, TARGETS } from "./serialize";

type BoardProps = {
  readings: MapReadings;
  context: WireContext;
  build: string;
  shared: number | null;
  moves: boolean;
};

export function BoardView({
  readings,
  context,
  build,
  shared,
  moves: movesOn,
}: BoardProps) {
  const data = mergedBoardData(
    readings.entries.map((entry) => ({
      situation: entry.situation.key,
      board: entry.board,
    })),
  );
  const trucks = movesOn
    ? movesData(
        readings.entries.map((entry) => ({
          situation: entry.situation.key,
          board: entry.board,
        })),
      )
    : [];
  const onTruck = new Set(trucks.map((move) => move.id));
  const json: [string, unknown][] = [
    ...TARGETS.map((target): [string, unknown] => [target, data[target]]),
    ["vessels", []],
    ["moves", trucks],
    ["aircraft", readings.aircraft],
    ["traffic", readings.traffic],
    ["wireCounts", readings.wire.counts],
  ];
  const withheld = lockedBySituation(readings);
  return (
    <>
      <div hidden data-build={build} />
      {json.map(([target, value]) => (
        <script key={target} type="application/json" data-map-target={target}>
          {scriptJson(value)}
        </script>
      ))}
      <h2 className="civ-log-head">
        <span className="civ-log-title">
          THE WIRE <span className="civ-log-count">{wireCount(readings)}</span>
        </span>
        <button
          type="button"
          className="civ-lock"
          data-map-target="lock"
          title="Lock the wire: exploring the map will not scroll it"
          aria-label="Lock the wire"
          aria-pressed="false"
        >
          <svg
            className="lock-open"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 7.9-1" />
          </svg>
          <svg
            className="lock-closed"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
        </button>
        <button
          type="button"
          className="civ-top"
          title="Back to the top of the wire"
          aria-label="Back to the top of the wire"
        >
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 15 6-6 6 6" />
          </svg>
        </button>
        <button
          type="button"
          className="civ-wire-close"
          aria-label="Close the wire"
        >
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <path d="m6 6 12 12" />
            <path d="m18 6-12 12" />
          </svg>
        </button>
        <span className="civ-log-hint">
          HOVER A MAPPED ROW · THE MAP SLIDES
        </span>
      </h2>
      <ul className="wire civ-wire">
        {withheld.map(([situation, locked]) => (
          <Lockbox
            key={situation}
            locked={locked}
            context={context}
            situation={situation}
          />
        ))}
        {readings.wire.rows.length === 0 &&
        readings.wire.withheld.length === 0 ? (
          <li className="wire-empty">Wire quiet.</li>
        ) : null}
        {readings.wire.rows.map((row) => (
          <WireRow
            key={row.line.id}
            line={row.line}
            context={context}
            extras={{
              axios: false,
              place: row.place,
              mapped: row.mapped || onTruck.has(row.line.id),
              shared: row.line.id === shared,
              mediaTitle: "Show over the map",
              situation: row.situation,
              ...(onTruck.has(row.line.id) ? { replay: "", sound: "" } : {}),
            }}
          />
        ))}
      </ul>
    </>
  );
}
