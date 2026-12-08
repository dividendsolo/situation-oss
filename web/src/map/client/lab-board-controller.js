import { Controller } from "@hotwired/stimulus";
import { arcLayer } from "./arc-layer";
import {
  boardPitch,
  buildingsLayer,
  DEM_SOURCE,
  DEMO_TICK_MS,
  demoBoard,
  demoTick,
  liftedCurve,
  MAX_PITCH,
  MOBILE,
  PITCH,
  RELIEF_LAYER,
  sky,
  TERRAIN,
  tokenBuildings,
} from "./lab-board";
import { SCHEMES } from "./map-controller";
import { waterShimmerLayer } from "./water-shimmer";

export default class extends Controller {
  connect() {
    this.demo = new URLSearchParams(window.location.search).has("demo");
    this.armed = false;
    this.tries = 0;
    this.arm();
  }

  disconnect() {
    if (this.poll) clearInterval(this.poll);
    if (!this.map) return;
    if (this.onHover) this.map.off("mousemove", this.onHover);
    if (this.onHover) this.map.off("click", this.onHover);
    if (this.onIdle) this.map.off("idle", this.onIdle);
    if (this.onHoverOut)
      this.map.getCanvas().removeEventListener("mouseleave", this.onHoverOut);
  }

  arm() {
    const map = this.application.getControllerForElementAndIdentifier(
      this.element,
      "map",
    );
    if (!map?.map) {
      if (this.tries++ < 50) {
        setTimeout(() => this.arm(), 100);
      } else {
        map?.announceOpened();
      }
      return;
    }
    this.mapController = map;
    this.map = map.map;
    if (this.map.getLayer("flyers")) this.build();
    else this.map.once("load", () => setTimeout(() => this.build(), 0));
  }

  build() {
    if (this.armed) return;
    this.armed = true;
    const scheme = SCHEMES[this.mapController.schemeName] || SCHEMES.night;
    if (!window.matchMedia(MOBILE).matches) {
      this.map.addSource("dem", DEM_SOURCE);
      this.map.addLayer(RELIEF_LAYER, "water");
      this.map.setTerrain(TERRAIN);
      this.map.setCenterClampedToGround(false);
      this.map.setSky(sky(scheme));
      this.map.setMaxPitch(MAX_PITCH);
      this.waterShimmer = waterShimmerLayer(this.mapController);
      const layers = this.map.getStyle().layers;
      const above = layers[layers.findIndex((l) => l.id === "water") + 1];
      this.map.addLayer(this.waterShimmer, above?.id);
      this.wantPitch = PITCH;
      this.tilting = false;
      this.map.on("pitchstart", (e) => {
        if (e.originalEvent) this.tilting = true;
      });
      this.map.on("pitchend", () => {
        if (!this.tilting) return;
        this.tilting = false;
        this.wantPitch = this.map.getPitch();
      });
      this.map.setTransformCameraUpdate(({ zoom, pitch }) => {
        const p = boardPitch(zoom, pitch, this.wantPitch, this.tilting);
        return Math.abs(p - pitch) > 0.01 ? { pitch: p } : {};
      });
      this.map.dragRotate._pitchWithRotate = true;
      this.map.dragRotate.enable();
      this.map.touchZoomRotate.enableRotation();
      this.map.keyboard.enableRotation();
      this.map.once("moveend", () => this.mapController.announceOpened());
      this.map.easeTo({
        pitch: PITCH,
        duration: this.mapController.reduceMotion ? 0 : 700,
      });
      this.mapController.homeIn = (duration) => {
        this.wantPitch = PITCH;
        const frame = this.mapController.frameNow();
        if (frame.center)
          return this.map.easeTo({
            center: frame.center,
            zoom: frame.zoom,
            offset: this.mapController.offset(),
            pitch: PITCH,
            bearing: 0,
            duration,
          });
        return this.map.fitBounds(frame.bounds.flat(), {
          padding: this.mapController.fit(),
          pitch: PITCH,
          bearing: 0,
          duration,
        });
      };
      this.map.addSource("buildings", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: tokenBuildings(this.mapController.placesValue),
        },
      });
      this.map.addLayer(buildingsLayer(scheme), "tokens");
      this.map.setPaintProperty("tokens", "icon-opacity", 0);
      this.arcLayer = arcLayer(this.mapController);
      this.map.addLayer(this.arcLayer, "arcs");
      this.mapController.curve = (from, to, steps) =>
        this.arcLayer.liftToGround(
          liftedCurve(from, to, steps, this.map.getZoom()),
        );
      this.map.setPaintProperty("arcs", "line-opacity", 0);
      this.map.setPaintProperty("arcs-hover", "line-width", 0);
      this.map.setPaintProperty("ghost", "line-opacity", 0);
      this.hoverId = null;
      this.onHover = (event) => {
        const id = this.arcLayer.hitTest(event.point) ?? null;
        if (id === this.hoverId) return;
        this.hoverId = id;
        this.mapController.point(id);
      };
      this.onHoverOut = () => {
        this.hoverId = null;
        this.mapController.point(null);
      };
      this.onIdle = () => {
        this.arcLayer.meshKey = null;
      };
      this.map.on("mousemove", this.onHover);
      this.map.on("click", this.onHover);
      this.map.on("idle", this.onIdle);
      this.map.getCanvas().addEventListener("mouseleave", this.onHoverOut);
    } else {
      this.mapController.announceOpened();
    }
    if (this.demo) this.startDemo();
  }

  startDemo() {
    const clock = () => this.mapController.boardClock();
    this.board = demoBoard(this.mapController.placesValue, clock());
    this.stage();
    this.poll = setInterval(() => {
      demoTick(this.board, clock());
      this.stage();
    }, DEMO_TICK_MS);
  }

  stage() {
    const m = this.mapController;
    const write = (target, rows) => {
      if (m[`has${target[0].toUpperCase()}${target.slice(1)}Target`])
        m[`${target}Target`].textContent = JSON.stringify(rows);
    };
    write("arcs", this.board.arcs);
    write("landed", this.board.landed);
    write("hits", this.board.hits);
    write("launches", this.board.launches);
    write("alerts", this.board.alerts);
    write("defenses", this.board.defenses);
    write("closures", this.board.closures);
    m.hit();
  }
}
