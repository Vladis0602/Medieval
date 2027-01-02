// Turning the camera to a province or a sea by its id: into the open, to the middle, and the view a
// match opens on.

import { startCamera } from "./camera.js";
import { FLEET } from "./fleets.js";
import { bbox } from "./geometry.js";

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./mapCamera.js").createMapCamera>} o.camera
 * @param {any} o.model
 * @param {any} o.chart  the sea chart, or null
 * @param {Record<string, [number, number]>} o.seats
 * @param {{width: number, height: number}} o.mapSize
 */
export function createShowPlace({ camera, model, chart, seats, mapSize }) {
  const labelXY = (id) => model.proj.toXY(model.labels[id].at[0], model.labels[id].at[1]);

  /** A province's bounding box in map units, or null. @returns {[number, number, number, number]|null} */
  function provinceArea(id) {
    const p = model.provinces.find((q) => q.id === id);
    if (!p) return null;
    const [w, s, e, n] = bbox(p.polygon);
    const [x0, y0] = model.proj.toXY(w, n), [x1, y1] = model.proj.toXY(e, s);
    return [x0, y0, x1, y1];
  }

  return {
    /** Slide a province or sea out from under a window. @param {string} id */
    reveal(id) {
      const zone = chart?.zones[id];
      const r = FLEET.belowName * 1.5 / (camera.ppu() || 1);
      const area = zone ? [zone[0] - r, zone[1] - r, zone[0] + r, zone[1] + r] : provinceArea(id);
      if (area) camera.reveal({ spots: zone ? [zone] : [seats[id], labelXY(id)], area });
    },
    /** Slide the view to centre a province (its label point) in the open, keeping the zoom. @param {string} id */
    centerOn(id) {
      const at = model.labels[id] ? labelXY(id) : chart?.zones[id];
      if (at) camera.center(at);
    },
    /**
     * The opening view: the player's capital, or the whole map.
     * @param {any} view @param {string|null} realm @param {import("./camera.js").Pad} pad  left free for a window
     */
    opening(view, realm, pad) {
      const capital = view.realms?.[realm]?.capital;
      if (!seats[capital]) return camera.now();
      const own = Object.keys(seats).filter((id) => view.provinces[id]?.owner === realm);
      return startCamera(mapSize, camera.boxSize(), seats[capital], own.map((id) => seats[id]), pad);
    },
  };
}
