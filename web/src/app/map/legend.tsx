import type { ReactNode } from "react";

const PLANE =
  "M0 -8L1.6 -5L1.6 -2L8 2L8 3.5L1.6 1.5L1.2 5.5L3.5 7L3.5 8L0 7L-3.5 8L-3.5 7L-1.2 5.5L-1.6 1.5L-8 3.5L-8 2L-1.6 -2L-1.6 -5Z";

function Row({
  children,
  label,
  note,
  hit = false,
  glyphClass,
}: {
  children: ReactNode;
  label: string;
  note?: string;
  hit?: boolean;
  glyphClass?: string;
}) {
  return (
    <div className={hit ? "civ-legend-hit" : undefined}>
      <dt>
        <svg viewBox="-10 -10 20 20" className={glyphClass} aria-hidden="true">
          {children}
        </svg>
      </dt>
      <dd>
        {label}
        {note ? <small>{note}</small> : null}
      </dd>
    </div>
  );
}

function OutbreakLegend() {
  return (
    <>
      <Row label="City">
        <circle r="4" />
      </Row>
      <Row label="Hospital or institute">
        <path d="M0 -7L7 0L0 7L-7 0Z" />
      </Row>
      <Row label="Outbreak area" note="7 DAYS">
        <path
          className="outbreak"
          d="M-7 -3Q-8 -8 -2 -7Q2 -10 6 -6Q10 -3 7 2Q8 7 2 7Q-1 10 -5 6Q-10 4 -7 -3Z"
        />
        <circle className="outbreak-core" cx="-1" cy="0" r="3" />
        <circle className="outbreak-core" cx="3" cy="-3" r="2" />
      </Row>
    </>
  );
}

function WarLegend() {
  return (
    <>
      <Row label="Capital">
        <rect x="-6" y="-6" width="12" height="12" />
      </Row>
      <Row label="City">
        <circle r="4" />
      </Row>
      <Row label="Base">
        <path d="M0 -7L7 6H-7Z" />
      </Row>
      <Row label="US base">
        <path d="M0 -8L1.9 -2.6L7.6 -2.5L3 1L4.7 6.5L0 3.2L-4.7 6.5L-3 1L-7.6 -2.5L-1.9 -2.6Z" />
      </Row>
      <Row label="Port">
        <path d="M-6 -3H6L0 7Z" />
      </Row>
      <Row label="Nuclear or oil site">
        <path d="M0 -7L7 0L0 7L-7 0Z" />
      </Row>
      <Row label="Strait">
        <path className="open" d="M-8 0H8M-4 -4L-8 0L-4 4M4 -4L8 0L4 4" />
      </Row>
      <Row label="Hit at sea">
        <path className="open" d="M-5 -5L5 5M5 -5L-5 5M0 -7V7M-7 0H7" />
      </Row>
      <Row label="Airspace">
        <path className="plane" d={PLANE} />
      </Row>
      <Row label="Internet" glyphClass="outage">
        <path d="M-3.5 6Q0 -1 3.5 6M-6.5 6Q0 -7 6.5 6M-9.5 6Q0 -13 9.5 6" />
        <circle cx="0" cy="6" r="1.2" />
      </Row>
      <Row label="GPS jamming" glyphClass="outage">
        <rect x="-2.5" y="-5" width="5" height="10" />
        <rect x="-7" y="-2.5" width="4" height="5" />
        <rect x="3" y="-2.5" width="4" height="5" />
      </Row>
      <Row label="Cyber attack" glyphClass="outage">
        <path d="M-3.2 -4.3L-6.3 0L-3.2 4.3M3.2 -4.3L6.3 0L3.2 4.3M-1.5 4.3L1.5 -4.3" />
      </Row>
      <Row label="Communications" glyphClass="outage">
        <path d="M-5 9L0 -4L5 9M-2.4 3H2.4M-3.6 6.5H3.6M-2.8 -2.9Q-4.2 -5 -2.8 -7.1M2.8 -2.9Q4.2 -5 2.8 -7.1M-4.9 -1.5Q-7 -5 -4.9 -8.5M4.9 -1.5Q7 -5 4.9 -8.5" />
        <circle cx="0" cy="-5" r="1.2" />
      </Row>
      <Row label="Power" glyphClass="outage">
        <path d="M2 -8L-4 0L-0.5 0L-2 8L4 0L0.5 0Z" />
      </Row>
      <Row label="US blockade">
        <path className="blockade" d="M-9 3Q0 -5 9 0" />
      </Row>
      <Row label="Declared restricted">
        <path className="zone" d="M-8 -6H8V6H-8Z" />
      </Row>
      <Row label="Launch under way" hit>
        <path className="arc" d="M-9 4Q0 -6 9 -2" />
      </Row>
      <Row label="Launch site" note="15 MIN" hit>
        <circle className="launch ring" r="7" />
      </Row>
      <Row label="Air raid alert" note="15 MIN" hit>
        <circle className="beacon" r="6" />
      </Row>
      <Row label="Air defense up" hit>
        <circle className="aa" r="3" />
        <circle className="aa ring" r="7" />
      </Row>
      <Row label="Hit" note="15 MIN" hit>
        <rect className="hit breathe" x="-4" y="-4" width="8" height="8" />
      </Row>
      <Row label="Hit" note="1 HOUR" hit>
        <rect className="hit dim" x="-4" y="-4" width="8" height="8" />
      </Row>
      <Row label="Hit" note="24 H" hit>
        <rect className="day" x="-4" y="-4" width="8" height="8" />
      </Row>
      <Row label="Hot this week" note="7 DAYS" hit>
        <circle className="heat" r="6" />
      </Row>
      <Row label="Military aircraft" note="ADS-B" hit>
        <path className="aircraft" d={PLANE} />
      </Row>
      <Row label="Airliners aloft" note="ADS-B" hit>
        <rect
          className="traffic"
          x="-8"
          y="-4.5"
          width="16"
          height="9"
          rx="2"
        />
      </Row>
      <div className="civ-legend-note">
        <p>Coverage comes from volunteer receivers, so gaps happen.</p>
      </div>
    </>
  );
}

export function Legend({ alarm }: { alarm: boolean }) {
  return (
    <dl className="civ-legend" aria-label="Map legend">
      {alarm ? <OutbreakLegend /> : <WarLegend />}
    </dl>
  );
}
