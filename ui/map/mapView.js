// Puts the map on the page and connects its parts (D-345); what each does is told in its own file.
//
// Three layers (D-083), moved together by mapCamera.js:
//   the base map (an SVG, mapSvg.js) changes only when an owner, a capital, the zoom or the map mode does:
//     provinceColours.js, seatDots.js, zoomDetail.js, inView.js; what players build: worksLayer.js, badgeLayer.js;
//   the fog of war (a canvas, fogLayer.js);
//   the overlay (an SVG): armies and fleets (unitLayer.js), their ways (routeLayer.js), hover and selection (mapMarks.js).
//
// Input: pointer.js decides who a press belongs to: the lasso (lassoTool.js), a dragged army (carry.js) or the
// camera; keyPan.js is the keyboard. pick.js finds what is under a point by the map data and the camera, not by the
// element there, so mouse and touch work the same at any pan and zoom; aim.js says what an order there would mean.

import { icon } from "../parts/icons.js";
import { annals } from "../annals.js";
import { createAim } from "./aim.js";
import { seatPoints } from "./armies.js";
import { createBadgeLayer } from "./badgeLayer.js";
import { createCarry } from "./carry.js";
import { seaChart } from "./fleets.js";
import { createFogLayer } from "./fogLayer.js";
import { createInView } from "./inView.js";
import { createKeyPan } from "./keyPan.js";
import { createLassoTool } from "./lassoTool.js";
import { createMapCamera } from "./mapCamera.js";
import { createMapMarks } from "./mapMarks.js";
import { buildMapSvg, buildOverlaySvg, createMapModel } from "./mapSvg.js";
import { createPicker } from "./pick.js";
import { namePlaces } from "./placeNames.js";
import { mountPointer } from "./pointer.js";
import { createProvinceColours } from "./provinceColours.js";
import { createRiders } from "./riders.js";
import { coastLinks, roadLinks } from "./roads.js";
import { createSeatDots } from "./seatDots.js";
import { createShowPlace } from "./showPlace.js";
import { createUnitLayer } from "./unitLayer.js";
import { createWorksLayer } from "./worksLayer.js";
import { createZoomDetail } from "./zoomDetail.js";

/** Zoom step of the + / − buttons and keys. */
const ZOOM_STEP = 1.5;

function zoomControls() {
  const box = document.createElement("div");
  box.className = "map-controls";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Map zoom");
  box.innerHTML = `<button type="button" class="btn btn-secondary btn-icon" data-lasso data-hint="Select several armies: draw around them. Shift + drag does the same." aria-label="Select several armies" aria-pressed="false">${icon("lasso")}</button>
<button type="button" class="btn btn-secondary btn-icon" data-zoom="in" data-hint="Zoom in (+ or mouse wheel)" aria-label="Zoom in">${icon("plus")}</button>
<button type="button" class="btn btn-secondary btn-icon" data-zoom="out" data-hint="Zoom out (−)" aria-label="Zoom out">${icon("minus")}</button>
<button type="button" class="btn btn-secondary btn-icon" data-zoom="fit" data-hint="Whole map (Home)" aria-label="Show the whole map">${icon("fit")}</button>`;
  return box;
}

/** @typedef {{province?: string, road?: {a: string, b: string, f: number}}} Target  where an army can be sent */

/**
 * @param {HTMLElement} container  the map fills it
 * @param {object} opts
 * @param {any} opts.mapData       parsed map.json (with polygons)
 * @param {import("../../engine/world.js").World} opts.world
 * @param {any} opts.view          the state the player may see (visibleState from M9)
 * @param {boolean} [opts.debug]   show province ids
 * @param {boolean} [opts.keyboard]  WASD / arrows pan, + / − / Home zoom (default true)
 * @param {(id: string|null, army: string|null, sea: string|null, battle: string|null) => void} [opts.onHover]   the province, army marker, fleet or sea name, and battlefield under the mouse
 * @param {(at: {province: string|null, army: string|null, x: number, y: number}) => void} [opts.onHold]   a long press on a touch screen
 * @param {(id: string|null) => void} [opts.onSelect]  the province marked as selected, by select()
 * @param {(tap: {province: string|null, army: string|null, target: Target|null, road: Target["road"]|null, shift: boolean}) => void} [opts.onTap]
 *   click or tap: the province there (null = sea / off-map), the army marker, and with an army selected
 *   what it would be sent to and the road close by
 * @param {(target: Target|null) => void} [opts.onCommand]  right-click (PC) with an army selected; null = nothing to aim at there
 * @param {(target: Target|null) => void} [opts.onAim]      what a right-click would go to, while an army is selected
 * @param {(ids: string[]) => void} [opts.onLasso]  the player drew around these armies of his own (D-170); may be empty
 * @param {(mark: {army: string|null, fleet: string|null}) => boolean} [opts.mayDrag]  may the player give this selected army or fleet orders?
 * @param {(target: Target|null, touch: boolean) => void} [opts.onDrop]  it was dragged from its place and let go here (D-228); null = dropped back
 * @param {() => "plan"|"way"|null} [opts.bending]  which way the player may bend now (D-299): the one he plans, or that of the selected army
 * @param {(grip: any) => void} [opts.onGrip]  what of it is under the mouse (./bends.js); null: nothing
 * @param {(grip: any, target: Target|null, done?: boolean, remove?: boolean) => void} [opts.onPull]  it is pulled to there, or let go there
 * @param {(area: [number, number, number, number]) => void} [opts.onView]  what is on screen now, [x, y, width, height] in map units; once per frame at most
 * @param {string|null} [opts.playerRealm]  route lines are drawn for this realm's armies, and the map opens on its capital
 * @param {(view: any) => string|null} [opts.seasonOf]  the season, for the look of the land
 * @param {string[]} [opts.buildingOrder]  building ids in the order their tiles are shown
 * @param {() => import("./camera.js").Pad} [opts.room]  how far the map may be pulled past its edges, so that no
 *   province stays under a window; the same whether a window is open or not, so closing one moves nothing
 * @param {import("./camera.js").Pad} [opts.openingPad]  what the opening view leaves free for a window
 */
export function mountMap(container, { mapData, world, view, rules = null, debug = false, keyboard = true, seasonOf = () => null, onHover = () => {}, onHold = () => {}, onSelect = () => {}, onTap = () => {}, onCommand = () => {}, onAim = () => {}, onLasso = () => {}, mayDrag = () => false, onDrop = () => {}, bending = () => null, onGrip = () => {}, onPull = () => {}, onView = () => {}, playerRealm = null, buildingOrder = [], isPort = () => false, crossings = null, foodMax = undefined, room = () => ({}), openingPad = {} }) {
  const model = createMapModel(mapData);
  container.innerHTML = buildMapSvg(model, world, view, { debug }) + buildOverlaySvg(model);
  container.append(zoomControls());
  const svg = /** @type {SVGSVGElement} */ (container.querySelector("svg.map"));
  const overlay = /** @type {SVGSVGElement} */ (container.querySelector("svg.map-overlay"));
  let works = null;
  const fog = createFogLayer({ model, world, rules, ports: () => works?.ports() ?? [] });
  svg.after(fog.el);
  const layers = [svg, fog.el, overlay];
  const chart = seaChart(model);
  const seats = seatPoints(model);
  const places = namePlaces(model, chart);
  const badges = createBadgeLayer(/** @type {SVGGElement} */ (svg.querySelector("g.badges")), { world, places, order: buildingOrder, nameRows: debug ? 2 : 1 });
  works = createWorksLayer(svg, { model, chart, seats, battlesOf: (v) => annals({ world, state: v }, playerRealm).battles, playerRealm, isPort });
  const mapSize = { width: model.proj.width, height: model.proj.height };
  const colours = createProvinceColours(svg, { model, world, view, fog });
  const inView = createInView(svg, model, colours.owner, world);
  const dots = createSeatDots(svg, { model, view });
  let armyView = view;
  const units = createUnitLayer(overlay, { world, view, chart, seats, roadWays: model.ways, playerRealm, crossings, ridersOf: rules ? createRiders({ rules, world, seats, ways: model.ways }) : null, foodMax, unitTypes: rules?.units });
  const camera = createMapCamera({ container, layers, mapSize, room, onView, draw });
  /** What depends on the camera, drawn for a new one. */
  function draw({ area, ppu, zoomed, width, height }) {
    badges.setArea(area);
    works.setArea(area);
    if (zoomed) { detail.rescale(ppu); units.draw(ppu); }
    inView.draw(area, ppu);
    if (!zoomed) detail.drawMoved(ppu);
    fog.setArea(area, width, height); // last: it asks which ports are drawn
  }

  const detail = createZoomDetail(svg, { model, world, seats, places, badges, works, inView, dots, camera, owner: colours.owner, state: () => armyView, armyChosen: () => aim.armyChosen(), playerRealm });
  const showPlace = createShowPlace({ camera, model, chart, seats, mapSize });
  const pick = createPicker({
    container, model, chart, mapSize, boxSize: camera.boxSize, links: [...roadLinks(mapData), ...coastLinks(mapData)], camera: camera.now,
    units, ports: works.ports, forts: works.forts, battlefields: works.battlefields,
  });
  const aim = createAim({
    svg, world, chart, pick, state: () => armyView, bending, onAim, onGrip,
    onChosen(armies, fleet) {
      units.proposeVoyage(null);
      detail.showRoads();
      units.mark({ armies, fleet });
      fog.mark(fleet ? [fleet] : armies);
    },
  });
  const marks = createMapMarks(overlay, { onHover, onSelect });
  const lasso = createLassoTool({ svg, overlay, button: container.querySelector("[data-lasso]"), camera, pick, units, playerRealm, onStart: () => marks.hover(null), onLasso });
  const carry = createCarry({ els: [svg, container], camera, pick, aim, marks, mayDrag, onDrop, onPull });
  const pointer = mountPointer(svg, { camera, pick, aim, marks, lasso, carry, onTap, onHold, onCommand, onPull });

  /** Crosshair while the army bar waits for a target. */
  const setAiming = (on) => { for (const el of [svg, container]) el.classList.toggle("aiming", on); };

  container.querySelector(".map-controls").addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-zoom]");
    if (!b) return;
    ({ in: () => camera.zoomBy(ZOOM_STEP), out: () => camera.zoomBy(1 / ZOOM_STEP), fit: camera.fit })[b.dataset.zoom]();
  });

  const keys = keyboard ? createKeyPan({
    start: camera.stop, pan: camera.push, end: camera.redraw,
    zoomIn: () => camera.zoomBy(ZOOM_STEP), zoomOut: () => camera.zoomBy(1 / ZOOM_STEP), fit: camera.fit,
  }) : null;
  const onBlur = () => keys?.release();
  window.addEventListener("blur", onBlur);

  detail.drawWorks(view);
  inView.setSeason(seasonOf(view));
  fog.update(view);
  camera.jump(showPlace.opening(view, playerRealm, openingPad));

  /**
   * Redraw what changed in a new view: province colours and realm borders. Cheap when nothing changed.
   * @param {any} next
   */
  function update(next) {
    armyView = next;
    units.update(next);
    detail.drawWorks(next);
    inView.setSeason(seasonOf(next));
    fog.update(next);
    const changed = colours.update(next);
    if (dots.update(next, camera.ppu() ?? 1)) {
      detail.rescale(camera.ppu() ?? 1);
      units.draw(camera.ppu() ?? 1);
      inView.drawProvinces();
    }
    if (!changed) return;
    detail.ownersChanged();
    inView.drawBorders();
  }

  /** Remove listeners (e.g. before mounting another map). */
  function destroy() {
    camera.destroy();
    pointer.destroy();
    window.removeEventListener("blur", onBlur);
    keys?.destroy();
    inView.destroy();
  }

  return {
    svg, overlay, model, update, destroy, select: marks.select,
    /** Switch the resource coins, building tiles or old battlefields on or off. @param {{resources?: boolean, buildings?: boolean, battles?: boolean}} next */
    setBadges(next) { badges.setShown(next); works.setFields(next.battles ?? true); detail.drawBadges(camera.ppu()); },
    othersAt: units.othersAt, selectArmies: aim.selectArmies, selectFleet: aim.selectFleet, setVoyage: units.proposeVoyage, setTold: units.tell, armiesInView: lasso.armiesInView, setAiming,
    setFills: (fn) => colours.setFills(fn, armyView), setRoutePreview: units.propose, provinceAtClient: pick.province, armyAtClient: pick.army, aimAt: aim.at,
    /** Stop dragging an army, waiting for a loop, or drawing one. @returns {boolean} was it? */
    cancelLasso() {
      if (!carry.dragging()) return lasso.cancel();
      carry.end();
      return true;
    },
    selected: marks.selected,
    hovered: marks.hovered,
    camera: camera.now,
    /** Is the map being moved or zoomed? Then the windows wait (ui/chores.js). */
    moving: () => camera.moving() || Boolean(keys?.moving()),
    /** Is the player dragging an army or a fleet? */
    carrying: () => carry.dragging(),
    /** What is on screen, [x, y, width, height] in map units. */
    view: camera.view,
    setCamera: camera.jump,
    zoomBy: camera.zoomBy,
    fit: camera.fit,
    centerOn: showPlace.centerOn,
    /** Put a point of the map in the middle, at once (the small map). */
    lookAt: (x, y) => camera.jump({ ...camera.now(), cx: x, cy: y }),
    reveal: showPlace.reveal,
    setPadding: camera.setPadding,
  };
}
