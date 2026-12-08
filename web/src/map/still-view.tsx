import { type MapStill, stillRadius } from "./still";

export function MapStillView({ still }: { still: MapStill }) {
  return (
    <svg
      className="map-load-still"
      data-frame={still.fit ? "fit" : "camera"}
      viewBox={`0 0 ${still.width} ${still.height}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {still.land.map((path) => (
        <path key={path} className="map-still-land" d={path} />
      ))}
      {still.dots.map((dot) => (
        <circle
          key={`${dot.x},${dot.y}`}
          className="map-still-dot"
          cx={dot.x}
          cy={dot.y}
          r={stillRadius(dot)}
        />
      ))}
    </svg>
  );
}
