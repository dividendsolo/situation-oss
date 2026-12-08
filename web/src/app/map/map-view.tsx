import { AccountMenu } from "@/app/desk/account-menu";
import { remainingSeconds } from "@/app/desk/behaviour/cycle";
import type { MapSituation } from "@/config/situations";
import type { oilStats } from "@/db/schema";
import type { WireContext } from "@/desk/render";
import { readerState, type Visitor } from "@/desk/visitor";
import { OIL_SERIES } from "@/jobs/eia-oil";
import { BoardView } from "@/map/board-view";
import type { CornerStream } from "@/map/corner";
import type { MapReadings } from "@/map/data";
import { mapEmbedUrl } from "@/map/embed";
import { ALL, ALL_NAME, type Frame } from "@/map/merge";
import { isOilPeriodStale } from "@/map/oil-period";
import { wireCount } from "@/map/render";
import { zoneValues } from "@/map/serialize";
import { mapStill, openingCamera } from "@/map/still";
import { MapStillView } from "@/map/still-view";
import { IRAN_WAR_MAP, UKRAINE_WAR_MAP } from "@/search-pages/pages";
import { CornerView } from "./corner-view";
import { CLOSE } from "./icons";
import { Legend } from "./legend";
import { MapClient } from "./map-client";

type OilRow = typeof oilStats.$inferSelect;

export type MapViewProps = {
  visitor: Visitor;
  readings: MapReadings;
  maps: MapSituation[];
  frames: Frame[];
  sun: Record<string, [number, number]>;
  selected: MapSituation | null;
  oil: OilRow[];
  embed: boolean;
  ownFrame: boolean;
  live: boolean;
  weekOver: boolean;
  tester: boolean;
  threeD: boolean;
  moves: boolean;
  switching: boolean;
  cornerParam: string | null;
  corner: CornerStream | null;
  cornerStreams: CornerStream[];
  stamp: number;
  context: WireContext;
  shared: number | null;
  path: string;
  board: string;
  build: string;
};

const SCOPE = (
  <span className="desk-scope" aria-hidden="true">
    <span className="desk-scope-sweep" />
    {[0, 1, 2, 3].map((i) => (
      <span key={i} className={`desk-scope-blip b${i}`} />
    ))}
  </span>
);

const ARROW = (
  <svg
    className="leave-desk-arrow"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M7 17L17 7" />
    <polyline points="8 7 17 7 17 16" />
  </svg>
);

const BACK = (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m15 18-6-6 6-6" />
  </svg>
);

const fragment = (text: string) =>
  Array.from(new TextEncoder().encode(text), (byte) => {
    const c = String.fromCharCode(byte);
    return /[a-zA-Z0-9_.~]/.test(c)
      ? c
      : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }).join("");

export function statSourceUrl(
  url: string,
  start: string | null,
  end: string | null = null,
) {
  if (!start) return url;
  const parts = [start, end]
    .filter((t): t is string => Boolean(t))
    .map(fragment);
  return `${url}#:~:text=${parts.join(",")}`;
}

const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];
const updatedAt = (at: Date) =>
  `${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()} ${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")}Z`;

const twoPlaces = (value: number) => value.toFixed(2);

function Stats({
  situation,
  stats,
  alarm,
  oil,
  now = new Date(),
}: {
  situation: string;
  stats: MapSituation["stats"];
  alarm: boolean;
  oil: OilRow[];
  now?: Date;
}) {
  const oilConfig = stats?.oil_through_hormuz;
  const oilStale = oilConfig ? isOilPeriodStale(oilConfig.period, now) : false;
  const order = (row: OilRow) =>
    OIL_SERIES.findIndex((s) => s.seriesId === row.seriesId);
  const rows = [...oil].sort((a, b) => order(a) - order(b));
  const newest = rows.reduce<Date | null>(
    (max, row) => (max === null || row.fetchedAt > max ? row.fetchedAt : max),
    null,
  );
  return (
    <div
      className="civ-stats-panel"
      data-map-target="statsPanel"
      data-situation={situation}
      hidden
    >
      <h2 className="civ-stats-head">
        <span className="civ-stat-tabs" role="tablist">
          {stats ? (
            <button
              type="button"
              className="civ-stat-tab"
              role="tab"
              aria-selected="true"
              aria-controls="civ-stats-oil-pane"
              id="civ-stat-tab-oil"
              data-action="map#selectTab"
              data-map-tab-param="oil"
            >
              OIL STATS
            </button>
          ) : null}
          <button
            type="button"
            className="civ-stat-tab"
            role="tab"
            aria-selected={stats ? "false" : "true"}
            aria-controls="civ-stats-legend-pane"
            id="civ-stat-tab-legend"
            data-action="map#selectTab"
            data-map-tab-param="legend"
          >
            KEY
          </button>
        </span>
        <button
          type="button"
          className="civ-stats-close"
          data-action="map#toggleStats"
          title="Close the panel"
          aria-label="Close the panel"
        >
          {CLOSE(14)}
        </button>
      </h2>
      {stats ? (
        <div
          className="civ-stats-pane"
          id="civ-stats-oil-pane"
          role="tabpanel"
          aria-labelledby="civ-stat-tab-oil"
          data-pane="oil"
        >
          {oilConfig ? (
            <div className="civ-stat-tile">
              <span className="civ-stat-label">
                <a
                  href={statSourceUrl(
                    oilConfig.source_url,
                    "Strait of Hormuz",
                    String(oilConfig.million_barrels_per_day),
                  )}
                  className="civ-stat-source"
                  target="_blank"
                  rel="noopener"
                  title={`Source: ${oilConfig.source_title} (opens in a new tab)`}
                >
                  {ARROW}Oil through Hormuz
                </a>
              </span>
              <span className="civ-stat-value">
                {oilConfig.million_barrels_per_day}
              </span>
              <span className="civ-stat-age">
                <span className="civ-stat-unit">million barrels/day</span> ·
                EIA, {oilConfig.period}
                {oilStale ? (
                  <>
                    {" · "}
                    <span
                      className="civ-stat-flag"
                      title="EIA has published a newer quarter"
                    >
                      STALE
                    </span>
                  </>
                ) : null}
              </span>
            </div>
          ) : null}
          {rows.length > 0 ? (
            <>
              {rows.map((stat) => {
                const value = stat.value === null ? null : Number(stat.value);
                const previous =
                  stat.previousValue === null
                    ? null
                    : Number(stat.previousValue);
                const change =
                  value !== null && previous !== null ? value - previous : null;
                const source = OIL_SERIES.find(
                  (s) => s.seriesId === stat.seriesId,
                );
                return (
                  <div key={stat.seriesId} className="civ-stat-tile">
                    <span className="civ-stat-label">
                      {source ? (
                        <a
                          href={statSourceUrl(
                            source.sourceUrl,
                            stat.highlightStart,
                            stat.highlightEnd,
                          )}
                          className="civ-stat-source"
                          target="_blank"
                          rel="noopener"
                          title={`Source: ${source.sourceTitle} (opens in a new tab)`}
                        >
                          {ARROW}
                          {stat.label}
                        </a>
                      ) : (
                        stat.label
                      )}
                    </span>
                    <span className="civ-stat-value">
                      {value === null ? "—" : twoPlaces(value)}
                    </span>
                    <span className="civ-stat-age">
                      <span className="civ-stat-unit">{stat.unit}</span> ·{" "}
                      {stat.ageText || "—"}
                    </span>
                    {change !== null ? (
                      <span
                        className={`civ-stat-change${change < 0 ? " down" : ""}`}
                      >
                        {change >= 0 ? "+" : ""}
                        {twoPlaces(change)}
                      </span>
                    ) : null}
                  </div>
                );
              })}
              <p className="civ-stat-updated">
                UPDATED <span>{newest ? updatedAt(newest) : ""}</span> · EIA
              </p>
            </>
          ) : (
            <div className="civ-stat-empty">
              <p>Waiting for the first EIA fetch.</p>
            </div>
          )}
        </div>
      ) : null}
      <div
        className="civ-stats-pane"
        id="civ-stats-legend-pane"
        role="tabpanel"
        aria-labelledby="civ-stat-tab-legend"
        data-pane="legend"
        hidden={Boolean(stats)}
      >
        <Legend alarm={alarm} />
      </div>
    </div>
  );
}

function SchemeIndicator() {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round" as const,
  };
  const hidden: Record<string, boolean> = { hidden: true };
  return (
    <span
      className="civ-scheme"
      role="img"
      data-map-target="schemeIndicator"
      aria-label="Night"
      title="Night"
    >
      <svg
        className="civ-scheme-glyph"
        data-scheme-glyph="day"
        viewBox="0 0 24 24"
        aria-hidden="true"
        {...stroke}
        {...hidden}
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M19.07 4.93l-1.41 1.41M6.34 17.66l-1.41 1.41" />
      </svg>
      <svg
        className="civ-scheme-glyph"
        data-scheme-glyph="dawn"
        viewBox="0 0 24 24"
        aria-hidden="true"
        {...stroke}
        {...hidden}
      >
        <path d="M2 17h20M3 17a9 9 0 0 1 18 0" />
      </svg>
      <svg
        className="civ-scheme-glyph"
        data-scheme-glyph="dusk"
        viewBox="0 0 24 24"
        aria-hidden="true"
        {...stroke}
        {...hidden}
      >
        <path d="M2 17h20" />
        <path d="M3 17a9 9 0 0 1 18 0z" fill="currentColor" stroke="none" />
      </svg>
      <svg
        className="civ-scheme-glyph"
        data-scheme-glyph="night"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    </span>
  );
}

const tagged = <T extends object>(items: T[], situation: string): T[] =>
  items.map((item) => ({ ...item, situation }));

function sunValues(props: MapViewProps): Record<string, [number, number]> {
  const all = props.frames.find((frame) => frame.key === ALL)?.center;
  if (!all) return props.sun;
  return { ...props.sun, [ALL]: [all[1], all[0]] };
}

function mapValues(props: MapViewProps) {
  const { readings, selected } = props;
  const { entries } = readings;
  const places = entries.flatMap((entry) =>
    tagged(
      entry.board.tokens.map((p) => ({
        name: p.name,
        lat: p.lat,
        lng: p.lng,
        kind: p.kind,
        ...(p.priority === null ? {} : { priority: p.priority }),
      })),
      entry.situation.key,
    ),
  );
  const countries = entries.flatMap((entry) =>
    tagged(
      entry.board.countries.map((p) => ({ name: p.name, aliases: p.aliases })),
      entry.situation.key,
    ),
  );
  const waters = entries.flatMap((entry) =>
    tagged(
      entry.board.places
        .filter((p) => p.kind === "waters")
        .map((p) => ({ name: p.name, lat: p.lat, lng: p.lng })),
      entry.situation.key,
    ),
  );
  const lines = entries.flatMap((entry) =>
    tagged(entry.situation.map.lines ?? [], entry.situation.key),
  );
  const zones = entries.flatMap((entry) =>
    tagged(zoneValues(entry.situation.map.zones ?? []), entry.situation.key),
  );
  const allMaps = entries.map((entry) => entry.situation.map);
  return {
    "data-map-bounds-value": JSON.stringify([
      [readings.bounds[0][0], readings.bounds[0][1]],
      [readings.bounds[1][0], readings.bounds[1][1]],
    ]),
    "data-map-places-value": JSON.stringify(places),
    "data-map-countries-value": JSON.stringify(countries),
    "data-map-wind-value": String(selected?.map.wind ?? allMaps[0]?.wind ?? 90),
    "data-map-lines-value": JSON.stringify(lines),
    "data-map-zones-value": JSON.stringify(zones),
    "data-map-stamp-value": String(props.stamp),
    "data-map-frames-value": JSON.stringify(props.frames),
    "data-map-sun-value": JSON.stringify(sunValues(props)),
    "data-map-column-value": JSON.stringify(selected?.map.column ?? {}),
    "data-map-situation-value": selected?.key ?? ALL,
    "data-map-guest-value": String(!props.live),
    "data-map-behind-value": String(!props.live),
    "data-map-waters-value": JSON.stringify(waters),
  };
}

function labelOf(props: MapViewProps, selected: MapSituation | null) {
  if (selected) {
    return (
      props.frames.find((frame) => frame.key === selected.key)?.label ??
      selected.short.toUpperCase()
    );
  }
  return props.frames[0]?.label ?? "ALL";
}

function Desk(props: MapViewProps) {
  const { readings, embed, ownFrame, threeD, switching, selected } = props;
  const trafficBox = (readings.traffic[selected?.key ?? ALL] ?? null) as {
    count: number;
    state: string;
    box: { floor: number; nm: number; around: string };
  } | null;
  const empty = trafficBox?.state === "empty";
  const mapOpen = ownFrame
    ? { href: "/map", label: "OPEN THE MAP" }
    : { href: mapEmbedUrl("/map"), label: "OPEN THE MAP ON SITUATION" };
  const anyAlarm = props.maps.some((map) => Boolean(map.map.alarm?.length));
  const airliners = props.maps.some((map) => map.map.airliners !== false);
  const still = mapStill(
    readings.entries.map((entry) => entry.situation),
    readings.entries.flatMap((entry) => entry.board.heat),
    openingCamera(
      props.frames,
      selected?.key ?? ALL,
      readings.bounds,
      selected?.map.column ?? null,
    ),
  );
  return (
    <div className="civ-desk" data-controller="top share original mode-switch">
      {embed ? null : (
        <>
          {readings.entries.map((entry) => (
            <Stats
              key={entry.situation.key}
              situation={entry.situation.key}
              stats={entry.situation.stats}
              alarm={Boolean(entry.situation.map.alarm?.length)}
              oil={entry.situation.stats?.oil_through_hormuz ? props.oil : []}
            />
          ))}
          <Stats situation={ALL} stats={null} alarm={anyAlarm} oil={[]} />
        </>
      )}
      <div className="civ-map" data-map-target="canvas">
        <div className="map-load" role="status">
          <MapStillView still={still} />
          <span className="map-load-label">LOADING THE MAP</span>
          <span className="map-load-scan" aria-hidden="true" />
        </div>
        {switching ? (
          <div className="map-switch map-switch-static" aria-hidden="true">
            <span className="map-switch-label">
              SWITCHING TO {threeD ? "3D" : "2D"}
            </span>
          </div>
        ) : null}
        {props.tester ? (
          <fieldset
            className="civ-schemes"
            data-map-target="schemes"
            aria-label="Map look"
          >
            {["auto", "dawn", "day", "dusk", "night"].map((name) => (
              <button
                key={name}
                type="button"
                data-action="map#pickScheme"
                data-map-name-param={name}
              >
                {name.toUpperCase()}
              </button>
            ))}
          </fieldset>
        ) : null}
        <button
          type="button"
          className="civ-home"
          data-action="map#home"
          title="Back to the opening view"
          aria-label="Back to the opening view"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="12" cy="12" r="6" />
            <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
            <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <output
          className="civ-zoom"
          data-map-target="zoom"
          title="Zoom level"
          aria-label="Zoom level"
        >
          -
        </output>
        {embed ? null : (
          <CornerView initial={props.corner} streams={props.cornerStreams} />
        )}
        <div className="map-chrome">
          {embed ? null : (
            <>
              {props.frames.length > 1 ? (
                <button
                  type="button"
                  className="map-chip map-one-chip"
                  data-action="map#cycleSituation"
                  data-map-target="situationChip"
                  aria-label="Filter the map and the wire: every situation"
                  title="Filter the map and the wire to one situation"
                >
                  SITUATIONS{" "}
                  <b data-map-target="situationLabel">
                    {labelOf(props, selected)}
                  </b>
                </button>
              ) : null}
              <button
                type="button"
                className="map-chip civ-stats-chip"
                data-map-target="statsChip"
                data-action="map#toggleStats"
                aria-label={`Open the panel: ${selected?.stats ? "oil stats and " : ""}the legend`}
              >
                <span className="map-key-mark" aria-hidden="true" />
                KEY
              </button>
              <button
                type="button"
                className="map-chip map-wire-chip"
                data-action="map#toggleWire"
                aria-label="Open the wire"
              >
                WIRE{" "}
                <span className="map-wire-count" data-map-target="wireCount">
                  {wireCount(readings)}
                </span>
              </button>
            </>
          )}
          <form
            className="map-modes"
            action={props.path}
            method="get"
            aria-label="Map mode"
            data-action="submit->mode-switch#leave"
          >
            {props.cornerParam ? (
              <input type="hidden" name="v" value={props.cornerParam} />
            ) : null}
            <input type="hidden" name="switch" value="1" />
            <button
              type="submit"
              name="view"
              value="2d"
              aria-pressed={threeD ? "false" : "true"}
              disabled={switching}
            >
              2D
            </button>
            <button
              type="submit"
              name="view"
              value="3d"
              aria-pressed={threeD ? "true" : "false"}
              disabled={switching}
            >
              3D
            </button>
          </form>
          {embed ? null : (
            <span className="map-chip map-scheme">
              <SchemeIndicator />
              SCHEME <b data-scheme-label>AUTO</b>
            </span>
          )}
          {embed || !airliners ? null : (
            <span
              className={`map-chip civ-traffic${empty ? " empty" : ""}`}
              data-map-target="trafficChip"
              data-action="mouseenter->map#showRadius mouseleave->map#hideRadius"
              data-tip={
                trafficBox
                  ? `${trafficBox.count} airliners above ${trafficBox.box.floor.toLocaleString("en-US")} ft within ${Math.round(trafficBox.box.nm)} nautical miles of ${trafficBox.box.around}, the ring on the map. When this falls to nothing, the airspace has emptied.`
                  : ""
              }
              hidden={!trafficBox}
            >
              AIRLINERS ALOFT {trafficBox?.count ?? 0}
              {empty ? " · EMPTY" : ""}
            </span>
          )}
          {embed ? (
            <>
              <a
                className="map-chip map-open"
                href={mapOpen.href}
                target="_top"
              >
                {mapOpen.label}
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M7 17 17 7" />
                  <path d="M8 7h9v9" />
                </svg>
              </a>
              {ownFrame ? null : (
                <a className="map-chip" href={mapEmbedUrl("/")} target="_top">
                  SITUATION
                </a>
              )}
            </>
          ) : null}
        </div>
      </div>
      <div
        className="civ-log"
        id={`board_${selected?.key ?? "all"}`}
        data-map-target="frame"
        data-wire="board"
        data-loaded=""
      >
        <BoardView
          readings={readings}
          context={props.context}
          build={props.build}
          shared={props.shared}
          moves={props.moves}
        />
      </div>
    </div>
  );
}

export function MapView(props: MapViewProps) {
  const { embed, live, weekOver, visitor, selected } = props;
  const controllers = `map${props.threeD ? " lab-board" : ""}`;
  return (
    <div
      className={`civ civ-skin${embed ? " civ-embed" : ""}`}
      data-controller={controllers}
      data-map-root
      data-map-key={selected?.key ?? ALL}
      data-map-board={props.board}
      data-build={props.build}
      data-reader-state={readerState(visitor)}
      {...(embed ? { "data-map-embed-value": "true" } : {})}
      {...mapValues(props)}
    >
      {embed ? null : (
        <header className="map-top">
          <a
            href="/desk"
            className="map-brand"
            aria-label="Situation, back to the desk"
          >
            <svg
              className="map-brand-back"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
            {SCOPE}
            <span className="map-brand-word">SITUATION</span>
          </a>
          <span className="map-rule" aria-hidden="true" />
          <div className="map-name">
            <h1 data-map-target="hero">{selected?.name ?? ALL_NAME}</h1>
          </div>
          <nav className="map-pages" aria-label="War maps">
            {[UKRAINE_WAR_MAP, IRAN_WAR_MAP].map((page) => (
              <a key={page.path} href={page.path}>
                {page.link}
              </a>
            ))}
          </nav>
          <span className="desk-countdown map-countdown" aria-hidden="true">
            UPDATES IN{" "}
            <span data-desk-countdown>
              {remainingSeconds(props.context.now.getTime())}
            </span>
          </span>
          <div className="map-access">
            <a
              href="/desk"
              className="desk-chip map-desk"
              aria-label="Back to the desk"
            >
              {BACK}THE DESK
            </a>
            <button
              type="button"
              className="desk-icon desk-sound map-sound"
              data-desk-bell
              aria-label="Sound: off"
              title="Sound: off"
            />
            {live ? (
              <span className="map-live">
                <span className="map-live-dot" aria-hidden="true" />
                LIVE
              </span>
            ) : (
              <>
                <span
                  className="map-behind"
                  data-map-target="behind"
                  title={
                    weekOver
                      ? "Your 7 days live are up. This map runs one hour behind."
                      : "This map runs one hour behind. Give your email to watch it live for 7 days."
                  }
                >
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  1 HR BEHIND
                </span>
                <a
                  className="desk-cta map-cta"
                  href={weekOver ? "/buy" : "/#week"}
                  data-get-it-live="map-bar"
                >
                  GET IT LIVE
                </a>
              </>
            )}
            {visitor.person ? (
              <AccountMenu
                person={visitor.person}
                access={visitor.access}
                tester={visitor.tester}
                viewAs={visitor.viewAs}
              />
            ) : (
              <a className="desk-chip desk-signin" href="/session/new">
                Sign in
              </a>
            )}
          </div>
        </header>
      )}
      <Desk {...props} />
      <MapClient embed={embed} board={props.board} />
    </div>
  );
}
