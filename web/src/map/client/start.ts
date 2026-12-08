import { Application } from "@hotwired/stimulus";
import * as maplibregl from "maplibre-gl";
import LabBoardController from "./lab-board-controller";
import MapController from "./map-controller";
import ModeSwitchController from "./mode-switch-controller";
import OriginalController from "./original-controller";
import ShareController from "./share-controller";
import TopController from "./top-controller";

export function startMap(root: HTMLElement) {
  maplibregl.setWorkerUrl(
    new URL(
      "maplibre-gl/dist/maplibre-gl-worker.mjs",
      import.meta.url,
    ).toString(),
  );
  Object.assign(globalThis, { maplibregl });
  const app = Application.start(root);
  app.register("map", MapController);
  app.register("lab-board", LabBoardController);
  app.register("mode-switch", ModeSwitchController);
  app.register("top", TopController);
  app.register("share", ShareController);
  app.register("original", OriginalController);
  return () => app.stop();
}
