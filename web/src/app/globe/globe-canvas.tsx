"use client";

import type { GlobeInstance } from "globe.gl";
import { useEffect, useRef, useState } from "react";
import type { MeshPhongMaterial } from "three";
import {
  ATMOSPHERE_ALTITUDE,
  CAMERA_DISTANCE,
  fitAltitude,
  globeTurn,
  OPENING_VIEW,
} from "@/globe/camera";
import type { LandFeature, LatLng } from "@/globe/grid";
import { LAND_DOTS_PATH, LAND_PATH, readLandDots } from "@/globe/land";
import { globeLayers, NO_FILL } from "@/globe/layers";
import { type GlobePalette, globePalette } from "@/globe/palette";
import {
  type LabelSide,
  layoutLabels,
  PIN_ALTITUDE,
  PIN_DOT_PX,
  PIN_GAP_PX,
  projectPlace,
} from "@/globe/pins";
import type { GlobePlace } from "@/globe/places";
import {
  DEFAULT_GLOBE_STYLE,
  GLOBE_STYLES,
  type GlobeStyleId,
} from "@/globe/styles";

type Draw = (style: GlobeStyleId) => void;

type Turning = GlobeInstance & {
  pauseAnimation(): void;
  resumeAnimation(): void;
};

type LandPayload = { features?: LandFeature[] };

const DOT_ALTITUDE = 0.004;

const DOT_RADIUS = 0.34;

const LAND_ALTITUDE = 0.004;

const PIXEL_RATIO = 1.5;

const pinOf = (place: GlobePlace) => {
  const pin = document.createElement("a");
  pin.className = "globe-pin";
  pin.href = place.href;
  pin.title = place.name;
  pin.dataset.side = "none";
  pin.style.setProperty("--pin-dot", `${PIN_DOT_PX}px`);
  pin.style.setProperty("--pin-gap", `${PIN_GAP_PX}px`);
  pin.setAttribute("aria-label", `Open the ${place.name} desk`);
  const name = document.createElement("span");
  name.className = "globe-pin-name";
  name.textContent = place.short;
  pin.append(name);
  return pin;
};

export function GlobeCanvas({ places }: { places: GlobePlace[] }) {
  const [style, setStyle] = useState<GlobeStyleId>(DEFAULT_GLOBE_STYLE);
  const [failed, setFailed] = useState(false);
  const host = useRef<HTMLDivElement | null>(null);
  const draw = useRef<Draw | null>(null);
  const chosen = useRef<GlobeStyleId>(DEFAULT_GLOBE_STYLE);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let live = true;
    let instance: Turning | null = null;
    let dots: LatLng[] = [];
    let land: LandFeature[] = [];
    let palette: GlobePalette | null = null;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let turn = globeTurn(motion.matches);

    const drawStyle = (id: GlobeStyleId) => {
      const globe = instance;
      const colors = palette;
      if (!globe || !colors) return;
      const layers = globeLayers(id, colors, dots, land);
      globe
        .pointsData(layers.points)
        .pointLat("lat")
        .pointLng("lng")
        .pointColor(layers.pointColor)
        .pointAltitude(DOT_ALTITUDE)
        .pointRadius(DOT_RADIUS)
        .pointResolution(6)
        .pointsMerge(true)
        .polygonsData(layers.polygons)
        .polygonAltitude(LAND_ALTITUDE)
        .polygonCapColor(layers.capColor)
        .polygonSideColor(layers.sideColor)
        .polygonStrokeColor(layers.strokeColor)
        .polygonsTransitionDuration(0);
    };

    const turnWith = () => {
      const controls = instance?.controls();
      if (!controls) return;
      controls.autoRotate = turn.autoRotate;
      controls.autoRotateSpeed = turn.autoRotateSpeed;
    };

    const onMotion = () => {
      turn = globeTurn(motion.matches);
      turnWith();
    };
    motion.addEventListener("change", onMotion);

    const onLost = (event: Event) => {
      event.preventDefault();
      setFailed(true);
    };

    let seen = true;
    const watcher = new IntersectionObserver((entries) => {
      seen = entries.some((entry) => entry.isIntersecting);
      if (!instance) return;
      if (seen) instance.resumeAnimation();
      else instance.pauseAnimation();
    });
    watcher.observe(element);

    let framed = { width: 0, height: 0 };
    let sides: (LabelSide | null)[] = [];
    let tick = 0;
    const pins = new Map<string, HTMLAnchorElement>();
    const sizes = new Map<string, { width: number; height: number }>();
    document.fonts.ready.then(() => sizes.clear());

    const sizeOf = (key: string) => {
      const known = sizes.get(key);
      if (known) return known;
      const name = pins.get(key)?.firstElementChild?.getBoundingClientRect();
      const size = { width: name?.width ?? 0, height: name?.height ?? 0 };
      if (size.width > 0) sizes.set(key, size);
      return size;
    };

    const layout = () => {
      tick = requestAnimationFrame(layout);
      const globe = instance;
      if (!globe || !seen || framed.width === 0) return;
      const view = globe.pointOfView();
      const onScreen = places.map((place) => {
        const shown = pins.get(place.key)?.style.display !== "none";
        const size = shown ? sizeOf(place.key) : { width: 0, height: 0 };
        return { ...projectPlace(place, view, framed), ...size, shown };
      });
      sides = layoutLabels(onScreen, framed, sides);
      places.forEach((place, index) => {
        const pin = pins.get(place.key);
        const side = sides[index] ?? "none";
        if (pin && pin.dataset.side !== side) pin.dataset.side = side;
      });
    };

    const frame = () => {
      const globe = instance;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!globe) return;
      if (width === framed.width && height === framed.height) return;
      framed = { width, height };
      globe.width(width).height(height);
      return fitAltitude(width, height);
    };

    const sizer = new ResizeObserver(() => {
      const altitude = frame();
      if (altitude !== undefined) instance?.pointOfView({ altitude }, 0);
    });

    const start = async () => {
      const [globeModule, dotsResponse, landResponse] = await Promise.all([
        import("globe.gl"),
        fetch(LAND_DOTS_PATH),
        fetch(LAND_PATH),
      ]);
      if (!dotsResponse.ok || !landResponse.ok) {
        throw new Error("the land did not arrive");
      }
      const loadedDots = readLandDots(await dotsResponse.json());
      const loadedLand = (await landResponse.json()) as LandPayload;
      if (!live) return;
      dots = loadedDots;
      land = Array.isArray(loadedLand.features) ? loadedLand.features : [];
      palette = globePalette((token) =>
        getComputedStyle(document.documentElement).getPropertyValue(token),
      );
      const globe = new globeModule.default(element, {
        animateIn: false,
        rendererConfig: { antialias: true, alpha: true },
      }) as Turning;
      instance = globe;
      globe
        .backgroundColor(NO_FILL)
        .showAtmosphere(true)
        .atmosphereColor(palette["--color-amber"])
        .atmosphereAltitude(ATMOSPHERE_ALTITUDE)
        .htmlElementsData(places)
        .htmlLat("lat")
        .htmlLng("lng")
        .htmlAltitude(PIN_ALTITUDE)
        .htmlElement((datum) => {
          const place = datum as GlobePlace;
          const pin = pinOf(place);
          pins.set(place.key, pin);
          return pin;
        });
      const material = globe.globeMaterial() as MeshPhongMaterial;
      material.color.set(palette["--color-raised"]);
      material.shininess = 4;
      globe.renderer().domElement.addEventListener("webglcontextlost", onLost);
      globe
        .renderer()
        .setPixelRatio(Math.min(window.devicePixelRatio, PIXEL_RATIO));
      const controls = globe.controls();
      controls.enablePan = false;
      controls.minDistance = CAMERA_DISTANCE.min;
      controls.maxDistance = CAMERA_DISTANCE.max;
      const altitude = frame() ?? fitAltitude(framed.width, framed.height);
      globe.onGlobeReady(() => {
        requestAnimationFrame(() =>
          globe.pointOfView({ ...OPENING_VIEW, altitude }, turn.transitionMs),
        );
      });
      sizer.observe(element);
      turnWith();
      drawStyle(chosen.current);
      tick = requestAnimationFrame(layout);
    };

    start().catch(() => setFailed(true));

    draw.current = drawStyle;

    return () => {
      live = false;
      cancelAnimationFrame(tick);
      draw.current = null;
      motion.removeEventListener("change", onMotion);
      watcher.disconnect();
      sizer.disconnect();
      instance
        ?.renderer()
        .domElement.removeEventListener("webglcontextlost", onLost);
      instance?._destructor();
      instance = null;
    };
  }, [places]);

  useEffect(() => {
    chosen.current = style;
    draw.current?.(style);
  }, [style]);

  return (
    <>
      <form className="globe-styles" aria-label="Globe style">
        {GLOBE_STYLES.map((option) => (
          <button
            key={option.id}
            type="button"
            className="globe-style"
            aria-pressed={option.id === style}
            onClick={() => setStyle(option.id)}
          >
            {option.label}
          </button>
        ))}
      </form>
      <div className="globe-stage">
        <div className="globe-canvas" ref={host} />
        {failed ? (
          <p className="globe-fallback" role="status">
            This browser did not give the globe a WebGL canvas.
          </p>
        ) : null}
      </div>
    </>
  );
}
