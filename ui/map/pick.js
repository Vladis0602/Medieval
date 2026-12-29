// What is under a point of the screen: a province, an army, a fleet, a sea, a border fort, a port or
// a road. By the camera and the map data, not the element there, so it is right for mouse and touch at
// any zoom, and while the picture is being moved too. Points are CSS px as in pointer events.

import { MARKER, markerAt } from "./armies.js";
import { FIELD_MARK } from "./battlefields.js";
import { FORT_MARK, fortNear } from "./borderForts.js";
import { pxPerUnit, screenToMap } from "./camera.js";
import { FLEET } from "./fleets.js";
import { PORT_MARK } from "./ports.js";
import { RIDER } from "./riders.js";
import { roadAt } from "./roads.js";

/** The province is meant unless the mouse or a finger is really on a road's line: px from it, px off the towns, and the
 *  road long enough on screen to leave room for a click on the province (D-249, D-296). */
const ROAD_HIT = { hitMouse: 5, hitTouch: 15 };
const ROAD_PLAIN = { minLine: 56, offTown: 24 };
const ZONE_HIT = 45; // px around the point of a zone where its name is

/**
 * @param {object} o
 * @param {HTMLElement} o.container  the visible map box
 * @param {any} o.model
 * @param {any} o.chart  the sea chart, or null
 * @param {any[]} o.links  roads that can be aimed at
 * @param {{width: number, height: number}} o.mapSize
 * @param {() => {width: number, height: number}} o.boxSize
 * @param {() => any} o.camera
 * @param {any} o.units  unitLayer.js
 * @param {() => any[]} o.ports  the port icons shown now
 * @param {() => any[]} o.forts  the border forts shown now
 * @param {() => any[]} o.battlefields  the marks of battles shown now
 */
export function createPicker({ container, model, chart, links, mapSize, boxSize, camera, units, ports, forts, battlefields }) {
  const coarse = window.matchMedia("(pointer: coarse)");
  const reach = (mark) => (coarse.matches ? mark.hitTouch : mark.hitMouse);
  /** In the visible box's px. */
  const toBox = (clientX, clientY) => {
    const r = container.getBoundingClientRect();
    return /** @type {[number, number]} */ ([clientX - r.left, clientY - r.top]);
  };
  /** A map point in the visible box's px, by the current camera. */
  const toScreen = (x, y) => {
    const box = boxSize(), cam = camera();
    const ppu = pxPerUnit(cam, mapSize, box);
    return /** @type {[number, number]} */ ([(x - cam.cx) * ppu + box.width / 2, (y - cam.cy) * ppu + box.height / 2]);
  };
  const toMap = (clientX, clientY) => screenToMap(camera(), mapSize, boxSize(), ...toBox(clientX, clientY));
  const offMap = (x, y) => x < 0 || y < 0 || x > mapSize.width || y > mapSize.height;
  const portNear = (clientX, clientY, radius) => fortNear(ports(), toScreen, ...toBox(clientX, clientY), radius);

  /** A province, or null. A port icon stands for its province: on the icon itself, and on the water around it. */
  function province(clientX, clientY) {
    const [x, y] = toMap(clientX, clientY);
    if (offMap(x, y)) return null;
    const pid = model.hitTest(...model.proj.toLonLat(x, y));
    return portNear(clientX, clientY, pid ? PORT_MARK.radius : reach(PORT_MARK))?.province ?? pid;
  }

  return {
    toBox, toScreen, province,
    army: (clientX, clientY) => markerAt(units.markers(), toScreen, ...toBox(clientX, clientY), reach(MARKER)),
    fleet: (clientX, clientY) => markerAt(units.ships(), toScreen, ...toBox(clientX, clientY), reach(FLEET)),
    /** A commander on his way to an army. */
    rider: (clientX, clientY) => fortNear(units.riders(), toScreen, ...toBox(clientX, clientY), reach(RIDER)),
    /** On the sea chart: a province, or on water the nearest zone. */
    place(clientX, clientY) {
      const pid = province(clientX, clientY);
      if (pid || !chart) return pid;
      const [x, y] = toMap(clientX, clientY);
      return offMap(x, y) ? null : chart.nearest(x, y)?.id ?? null;
    },
    /** The point of a way for ships right under the pointer, on open water (D-301). @returns {{a: string, b: string, f: number}|null} */
    onLane: (clientX, clientY) => (!chart || province(clientX, clientY) ? null : roadAt(chart.lanes, chart.laneWays, toScreen, ...toBox(clientX, clientY), reach(ROAD_HIT), ROAD_PLAIN)),
    /** The zone whose name is there, or null. */
    zone(clientX, clientY) {
      if (!chart || province(clientX, clientY)) return null;
      const near = chart.nearest(...toMap(clientX, clientY));
      return near && near.d * pxPerUnit(camera(), mapSize, boxSize()) <= ZONE_HIT ? near.id : null;
    },
    /** What of a way the player may bend; an army there is meant itself. @param {boolean} plan  the way he is planning, not the one under way */
    grip: (clientX, clientY, plan, touch) => units.gripAt(toScreen, ...toBox(clientX, clientY), touch, plan),
    port: (clientX, clientY) => portNear(clientX, clientY, reach(PORT_MARK)),
    fort: (clientX, clientY) => fortNear(forts(), toScreen, ...toBox(clientX, clientY), reach(FORT_MARK)),
    /** The event of the battle fought there, or null. */
    battlefield: (clientX, clientY) => fortNear(battlefields(), toScreen, ...toBox(clientX, clientY), reach(FIELD_MARK))?.id ?? null,
    /** The point of a road right under the pointer. */
    onRoad: (clientX, clientY) => roadAt(links, model.ways, toScreen, ...toBox(clientX, clientY), reach(ROAD_HIT), ROAD_PLAIN),
  };
}
