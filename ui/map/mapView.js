// Puts the map on the page, moves the camera (drag, pinch, wheel, WASD / arrow keys, zoom buttons)
// and turns pointer input into province ids. Hit-testing uses the polygons (createHitTester), not the
// element under the pointer, so it works the same for mouse and touch at any pan and zoom.
//
// Zooming changes the SVG viewBox. Lines keep their screen width (non-scaling strokes); markers,
// labels are resized here whenever the zoom changes, and names appear once they fit their province
// (ui/map/labels.js). Terrain marks are fixed to the land: they move and zoom with it, and only
// switch to a tile half or twice the size when they get too small or too large (mapSvg.js).
//
// Two layers (D-083): the base map SVG changes only when an owner or the map mode changes; hover, selection, routes
// and army markers live on an overlay SVG above it with the same viewBox, which is moved with the
// base map during gestures. Army markers are hit-tested from their positions, like provinces.
// What moves on it is drawn by unitLayer.js and routeLayer.js, what players build by
// worksLayer.js; pick.js finds what is under a point, and the keyboard is in keyPan.js.

import { lanePoint } from "../../engine/lanes.js";
import { FLEET, seaChart } from "./fleets.js";
import { fogMarks, buildMapSvg, buildOverlaySvg, createMapModel, patternTransform, provinceFill, realmNameMarks, SCREEN, seatMarks, seatRadii, starTransform, terrainTile } from "./mapSvg.js";
import { viewBoxOf, centerCamera, clampCamera, fitCamera, gestureTransform, overscanPx, overscanViewBox, panBy, pinchCamera, pxPerUnit, revealCamera, startCamera, wheelFactor, zoomAt } from "./camera.js";
import { createGestures } from "./gestures.js";
import { bbox } from "./geometry.js";
import { namePlaces, placeNames } from "./placeNames.js";
import { placeRealmNames, realmNameSpots } from "./realmNames.js";
import { icon } from "../parts/icons.js";
import { createBadgeLayer } from "./badgeLayer.js";
import { LONG_PRESS_MS } from "../parts/tooltip.js";
import { coastLinks, shorePoint, roadLinks } from "./roads.js";
import { extend, inside, lassoShape } from "./lasso.js";
import { clearSeaNames, hideSeaNames, SEA_NAMES_PPU, SEA_SCREEN } from "./seaLanes.js";
import { createInView } from "./inView.js";
import { PORT_MARK } from "./ports.js";
import { TAP_SLOP_PX } from "./gestures.js";
import { annals } from "../annals.js";
import { TOWN_STAR, TOWNS_PPU } from "./towns.js";
import { armyMarkers, linePath, markerCentre, seatPoints } from "./armies.js";
import { WATER_NAMES_PPU, waterNameSize } from "./waters.js";
import { FORT_MARK } from "./borderForts.js";
import { createKeyPan } from "./keyPan.js";
import { createPicker } from "./pick.js";
import { createRiders } from "./riders.js";
import { createUnitLayer } from "./unitLayer.js";
import { createWorksLayer } from "./worksLayer.js";

/** Zoom step of the + / − buttons and keys. */
const ZOOM_STEP = 1.5;
/** Redraw this long after the last wheel step; until then the picture is only moved. */
const WHEEL_REDRAW_MS = 150;
/** How long the map takes to slide to a province or out from under a window. */
const GLIDE_MS = 240;
/** An army dragged this near the edge of the open map moves the map along, this far a frame (px). */
const CARRY_EDGE_PX = 36;
const CARRY_STEP_PX = 9;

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

/** Realms are named instead of provinces while most of the map is in view: up to this zoom (1 = the
 *  whole map), or this many screen px per map unit. Roads show from ROADS_PPU, or for a selected army (D-110). */
const REALM_NAMES_ZOOM = 1.4;
const REALM_NAMES_PPU = 0.5;
const ROADS_PPU = 0.9;
/** While the game runs, a map mode's colours are worked out this often (real time). */
const FILLS_MS = 1000;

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
  const layers = [svg, overlay];
  const uses = new Map([...svg.querySelectorAll("use.province")].map((el) => [el.dataset.province, el]));
  const labelEls = [...svg.querySelectorAll("text[data-label]")];
  const labelGroup = svg.querySelector("g.labels");
  const realmNames = svg.querySelector("g.realm-names"), waterNames = svg.querySelector("g.water-names");
  const roads = svg.querySelector("g.roads");
  const seaNames = svg.querySelector("g.sea-names");
  const badgeGroup = /** @type {SVGGElement} */ (svg.querySelector("g.badges"));
  const patterns = [...svg.querySelectorAll(".terrain-pattern")];
  const seatEls = {};
  const findSeats = () => {
    seatEls.capital = [...svg.querySelectorAll("path.capital")];
    seatEls.seat = [...svg.querySelectorAll("circle.seat")];
  };
  findSeats();
  const capitalKey = (v) => Object.values(v.realms ?? {}).map((r) => r.capital).filter(Boolean).sort().join(",");
  let capitals = capitalKey(view);
  const hoverMark = overlay.querySelector(".hover-mark");
  const selectMark = overlay.querySelector(".select-mark");
  const chart = seaChart(model);
  const seats = seatPoints(model);
  const { ways: roadWays } = model;
  const places = namePlaces(model, chart);
  const badges = createBadgeLayer(badgeGroup, { world, places, order: buildingOrder, nameRows: debug ? 2 : 1 });
  const works = createWorksLayer(svg, { model, chart, seats, battlesOf: (v) => annals({ world, state: v }, playerRealm).battles, playerRealm, isPort });
  /** What was built: roads, forts, ports, and the badges with them. */
  function drawWorks(v) {
    const changed = works.update(v);
    if (!changed) return;
    badges.setView(v);
    if (lastPpu && badgeGroup.style.display !== "none") drawBadges(lastPpu);
  }
  const mapSize = { width: model.proj.width, height: model.proj.height };
  let owners = Object.fromEntries(model.provinces.map((p) => [p.id, view.provinces[p.id]?.owner]));
  const inView = createInView(svg, model, (id) => owners[id], world);
  let hovered = null;
  let selected = null;
  let cam = fitCamera(mapSize);
  let lastPpu = null;
  let tile = null; // terrain tile in map units (mapSvg.js terrainTile)
  let gesturing = false;
  /** @type {import("./camera.js").Pad} */
  let pad = {}; // what the open windows cover (setPadding)

  let drawn = null; // the camera the SVG was last drawn for
  let margin = 0; // px drawn past each edge of the visible box (overscanPx)

  /** The visible map box (CSS px); the SVG element itself is larger by `margin` on each side. Its size
   *  is kept: reading it from the page in the middle of a frame forces a layout. */
  let box = null;
  const boxSize = () => (box ??= { width: container.clientWidth || 1, height: container.clientHeight || 1 });

  /** Resize markers and labels for a new zoom; pick the terrain tile size. */
  function rescale(ppu) {
    const r = seatRadii(ppu);
    const towns = ppu >= TOWNS_PPU, [dx, dy] = towns ? TOWN_STAR.map((v) => v / ppu) : [0, 0]; // drawn towns take the place of the dots
    svg.classList.toggle("has-towns", towns);
    if (!towns) for (const el of seatEls.seat) el.setAttribute("r", r.seat.toFixed(2));
    for (const el of seatEls.capital) el.setAttribute("transform", starTransform(Number(el.dataset.x) + dx, Number(el.dataset.y) + dy, r.capital * (towns ? 0.8 : 1)));
    setTerrainTile(terrainTile(ppu, tile, gesturing));
    labelGroup.setAttribute("stroke-width", (SCREEN.labelHalo / ppu).toFixed(2));
    seaNames?.setAttribute("font-size", (SEA_SCREEN.nameSize / ppu).toFixed(2));
    seaNames?.setAttribute("stroke-width", (SEA_SCREEN.halo / ppu).toFixed(2));
    nameProvinces(ppu);
    showDetail(ppu);
    units.draw(ppu);
  }

  /** The province names, each on free ground (placeNames.js). */
  function nameProvinces(ppu) {
    placed = placeNames(places, ppu, new Set(capitals.split(",")));
    badges.setNames(placed);
    for (const el of labelEls) {
      const n = placed.names.get(el.dataset.label);
      if (!n) continue;
      el.setAttribute("font-size", (n.font / ppu).toFixed(2));
      el.setAttribute("transform", `translate(${(n.x / ppu - Number(el.getAttribute("x"))).toFixed(2)} ${(n.y / ppu - Number(el.getAttribute("y"))).toFixed(2)})`);
    }
    inView.setNames(new Set(placed.names.keys()));
  }
  /** @type {null|ReturnType<typeof placeNames>} */
  let placed = null;
  /** The coins and tiles the names of the waters were last placed around. */
  let clearFor = null;
  /** The coins and tiles, and then the names of the waters around them. */
  function drawBadges(ppu) {
    badges.draw(ppu);
    const spots = badges.spots();
    if (!spots) return;
    const covered = [...spots.values()].map((s) => s.box), r = FORT_MARK.size / 2 + 2;
    const forts = works.forts().map((m) => [m.x * ppu - r, m.y * ppu - r, m.x * ppu + r, m.y * ppu + r]);
    const boxes = () => [...placed.towns.values(), ...placed.ports, ...[...placed.names.values()].map((n) => n.box), ...covered, ...forts];
    works.placeFields(boxes);
    if (spots === clearFor) return;
    clearFor = spots;
    inView.clearWaters(() => boxes().map((b) => b.map((v) => v / ppu)), ppu);
  }

  // ---- Detail by zoom, and map modes (D-110) ----
  let nameSpots = null;
  const show = (el, on) => { const v = on ? "visible" : "hidden"; if (el.getAttribute("visibility") !== v) el.setAttribute("visibility", v); };
  function showDetail(ppu = lastPpu) {
    const far = cam.zoom < REALM_NAMES_ZOOM || ppu < REALM_NAMES_PPU;
    show(roads, ppu >= ROADS_PPU || chosen.size > 0);
    show(realmNames, far);
    show(waterNames, ppu >= WATER_NAMES_PPU);
    if (ppu >= WATER_NAMES_PPU) {
      waterNames.setAttribute("font-size", waterNameSize(ppu).toFixed(2));
      waterNames.setAttribute("stroke-width", (2.6 / ppu).toFixed(2));
    }
    if (seaNames) show(seaNames, ppu >= SEA_NAMES_PPU);
    works.draw(ppu, !far);
    clearSeaNames(seaNames, works.ports(), PORT_MARK.radius, ppu); // no icons, no moves, when far out
    if ((badgeGroup.style.display === "none") !== far) badgeGroup.style.display = far ? "none" : "";
    if (!far) drawBadges(ppu);
    // Names carry their own visibility, so the group is taken out as a whole.
    if ((labelGroup.style.display === "none") !== far) labelGroup.style.display = far ? "none" : "";
    if (!far) { hideSeaNames(seaNames, [], ppu); return; }
    nameSpots ??= realmNameSpots(model, world, (id) => owners[id], (r) => armyView.realms?.[r]?.capital);
    const shields = armyMarkers(seats, armyView, armyView.time, roadWays).filter((m) => !m.moving).map((m) => [m.x + m.dx / ppu, m.y + m.dy / ppu]);
    const names = placeRealmNames(nameSpots, ppu, model.proj, { shields, first: playerRealm });
    realmNames.innerHTML = realmNameMarks(names, ppu);
    hideSeaNames(seaNames, names.flatMap((n) => n.boxes), ppu);
  }

  /** @type {null|((state: any) => Record<string, string>)} the map mode's colours; null = realms */
  let fillsFor = null;
  let fillsAt = -Infinity;
  function paint(state) {
    fillsAt = performance.now();
    const fills = fillsFor?.(state);
    for (const [id, el] of uses) {
      const next = fills?.[id] ?? provinceFill(world, state.provinces[id]?.owner);
      if (el.getAttribute("fill") !== next) el.setAttribute("fill", next);
    }
  }
  const fogLayer = svg.querySelector("g.fog");
  let fogKey = "";
  /** The fog of war: drawn anew only when sight changes, or the map mode. */
  function drawFog(state) {
    const key = `${darkKey(state)}|${Boolean(fillsFor)}`;
    if (key === fogKey) return;
    fogKey = key;
    fogLayer.innerHTML = fogMarks(model, (id) => state.sight?.[id] === "none", Boolean(fillsFor));
  }
  /** The provinces out of sight: it changes only when an army enters a province. */
  const darkKey = (state) => (state.sight ? model.provinces.filter((p) => state.sight[p.id] === "none").map((p) => p.id).join() : "");
  /** Colour the provinces another way, or by realm with null. */
  function setFills(fn) {
    fillsFor = fn;
    svg.querySelector("g.edges").style.display = fn ? "none" : ""; // the realms' own colours
    svg.querySelector("g.season").style.display = fn ? "none" : ""; // nothing that changes what a colour means
    paint(armyView);
    drawFog(armyView);
  }

  /** Terrain marks are fixed to the land; only a new tile size rewrites the patterns. */
  function setTerrainTile(next) {
    if (next === tile) return;
    tile = next;
    for (const el of patterns) el.setAttribute("patternTransform", patternTransform(tile));
  }

  /** Draw the camera: viewBox (with the overscan margin), and the zoom-dependent sizes. */
  function apply(next) {
    const box = boxSize();
    cam = clampCamera(next, mapSize, box, room());
    const m = overscanPx(box);
    if (m !== margin || svg.style.width !== `${box.width + 2 * m}px` || svg.style.height !== `${box.height + 2 * m}px`) {
      margin = m;
      for (const el of layers) Object.assign(el.style, { left: `${-m}px`, top: `${-m}px`, width: `${box.width + 2 * m}px`, height: `${box.height + 2 * m}px` });
    }
    onView(viewBoxOf(cam, mapSize, box));
    const area = overscanViewBox(cam, mapSize, box, margin);
    badges.setArea(area);
    works.setArea(area);
    const vb = area.map((v) => v.toFixed(2)).join(" ");
    for (const el of layers) { el.setAttribute("viewBox", vb); el.style.transform = ""; }
    drawn = cam;
    const ppu = pxPerUnit(cam, mapSize, box);
    const zoomed = ppu !== lastPpu;
    if (zoomed) { rescale(ppu); lastPpu = ppu; }
    inView.draw(area, ppu);
    if (zoomed) return;
    if (badgeGroup.style.display !== "none") { drawBadges(ppu); works.draw(ppu); } // after a drag: other provinces are in view
  }

  /**
   * Show the camera without redrawing: move and scale the picture already drawn (a GPU transform,
   * cheap on phones). Redraws only when the picture no longer covers the box or gets too blurry.
   */
  function preview(next) {
    const box = boxSize();
    const c = clampCamera(next, mapSize, box, room());
    const t = drawn && gestureTransform(drawn, c, mapSize, box, margin);
    if (!t || !t.ok) { apply(c); return; }
    cam = c;
    onView(viewBoxOf(cam, mapSize, box));
    const tf = `translate(${t.tx.toFixed(2)}px, ${t.ty.toFixed(2)}px) scale(${t.scale.toFixed(5)})`;
    for (const el of layers) el.style.transform = tf;
  }

  // ---- Floating windows and glides (D-106) ----
  let glideFrame = 0;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const stopGlide = () => { cancelAnimationFrame(glideFrame); glideFrame = 0; };

  /** Slide the map to a camera: moves the picture already drawn, and redraws once at the end. */
  function glideTo(target) {
    stopGlide();
    const from = cam;
    if (Math.hypot(target.cx - from.cx, target.cy - from.cy) * (lastPpu || 1) < 1) return;
    if (calm.matches || document.hidden) { apply(target); return; }
    let t0 = null;
    const step = (t) => {
      t0 ??= t;
      const k = Math.min(1, (t - t0) / GLIDE_MS);
      const e = 1 - (1 - k) ** 3;
      if (k === 1) { glideFrame = 0; apply(target); return; }
      preview({ zoom: target.zoom, cx: from.cx + (target.cx - from.cx) * e, cy: from.cy + (target.cy - from.cy) * e });
      glideFrame = requestAnimationFrame(step);
    };
    glideFrame = requestAnimationFrame(step);
  }

  /** Tell the map what the open windows cover. The map itself stays where it is. */
  const setPadding = (next) => { pad = next; };

  /** Slide a province out from under a window; nothing moves when it is already in the open. */
  function reveal(id) {
    const zone = chart?.zones[id];
    const r = FLEET.belowName * 1.5 / (lastPpu || 1);
    const area = zone ? /** @type {[number, number, number, number]} */ ([zone[0] - r, zone[1] - r, zone[0] + r, zone[1] + r]) : provinceArea(id);
    if (area) glideTo(revealCamera(cam, mapSize, boxSize(), { spots: zone ? [zone] : [seats[id], labelXY(id)], area }, pad));
  }

  const labelXY = (id) => model.proj.toXY(model.labels[id].at[0], model.labels[id].at[1]);
  /** A province's bounding box in map units, or null. */
  function provinceArea(id) {
    const p = model.provinces.find((q) => q.id === id);
    if (!p) return null;
    const [w, s, e, n] = bbox(p.polygon);
    const [x0, y0] = model.proj.toXY(w, n), [x1, y1] = model.proj.toXY(e, s);
    return /** @type {[number, number, number, number]} */ ([x0, y0, x1, y1]);
  }

  /** The opening view: the player's capital, or the whole map. */
  function openingCamera() {
    const capital = view.realms?.[playerRealm]?.capital;
    if (!seats[capital]) return cam;
    const own = Object.keys(seats).filter((id) => view.provinces[id]?.owner === playerRealm);
    return startCamera(mapSize, boxSize(), seats[capital], own.map((id) => seats[id]), openingPad);
  }

  const pick = createPicker({
    container, model, chart, mapSize, boxSize, links: [...roadLinks(mapData), ...coastLinks(mapData)], camera: () => cam,
    units: { markers: () => units.markers(), ships: () => units.ships(), riders: () => units.riders(), gripAt: (...a) => units.gripAt(...a) }, ports: works.ports, forts: works.forts, battlefields: works.battlefields,
  });
  /**
   * What the selected army is sent to from a screen point (D-108, D-249): the point of a road under the pointer
   * (`near`: the province there); the place of another army when its marker is under it; else the province there.
   * With Shift it is the next stop of a way the player draws (D-275): a province or a road between two, never the shore.
   * @returns {Target|null}
   */
  function aimAt(clientX, clientY, shift = false) {
    if (fleet) {
      const other = armyView.fleets?.[pick.fleet(clientX, clientY)];
      if (other && other.id !== fleet && !other.move) return { place: other.at, ...(other.spot && { lane: { at: other.at, ...other.spot } }) };
      const on = pick.onLane(clientX, clientY), lane = on && lanePoint(world, { at: on.a, to: on.b, f: on.f });
      const at = lane?.at ?? pick.place(clientX, clientY);
      return at && { place: at, ...(lane && { lane }) };
    }
    if (!chosen.size) return null;
    const fort = shift || armyView.voyages?.[[...chosen][0]] ? null : pick.fort(clientX, clientY);
    if (fort) return { road: fort.point };
    // The port icon of the province it stands in: down to the shore, to hold it (D-221), or into the fort there (D-222).
    const first = armyView.armies?.[[...chosen][0]];
    const port = first && !shift && pick.port(clientX, clientY);
    if (port && port.province === first.location) return { road: shorePoint(armyView, port.province, port.zone) };
    const other = armyView.armies[pick.army(clientX, clientY)];
    if (other && !chosen.has(other.id)) return other.road ? { road: other.road } : { province: other.location };
    const id = pick.province(clientX, clientY);
    const line = armyView.voyages?.[[...chosen][0]] ? null : pick.onRoad(clientX, clientY);
    const road = shift && chart?.zones[line?.b] ? null : line;
    return road ? { road, near: id ?? undefined } : id && { province: id };
  }
  // Bending the way (D-299): the line or a stop under the pointer. A finger bends only a way being planned: else it moves the map.
  /** @returns {import("./bends.js").Grip|null} */
  const gripUnder = (x, y, touch) => { const plan = chosen.size && bending(); return plan && (!touch || plan === "plan") && !pick.army(x, y) ? pick.grip(x, y, plan === "plan", touch) : null; };
  let grip = null;
  function setGrip(next) {
    if (next?.index === grip?.index && next?.stop === grip?.stop) return;
    grip = next;
    svg.classList.toggle("over-way", Boolean(next));
    onGrip(next);
  }
  /** @type {Target|null} */
  let aim = null;
  let mouse = null; // the last mouse position over the map, for Shift pressed while it rests
  function setAim(next) {
    const key = (t) => (t?.road ? `${t.road.a}|${t.road.b}|${t.road.f}` : t?.lane ? `${t.lane.at}|${t.lane.to}|${t.lane.f}` : t?.province ?? t?.place ?? "");
    if (key(next) === key(aim)) return;
    aim = next;
    svg.classList.toggle("over-road", Boolean(next?.road ?? next?.lane));
    onAim(next);
  }
  const onShift = (e) => { if (e.key === "Shift" && mouse && !gestures.active()) setAim(aimAt(mouse[0], mouse[1], e.type === "keydown")); };

  // ---- Army markers and routes (overlay) ----
  let armyView = view;
  /** The selected armies. @type {Set<string>} */
  let chosen = new Set();
  /** The selected fleet. @type {string|null} */
  let fleet = null;
  const units = createUnitLayer(overlay, { world, view, chart, seats, roadWays, playerRealm, crossings, ridersOf: rules ? createRiders({ rules, world, seats, ways: roadWays }) : null, foodMax, unitTypes: rules?.units });

  /** Mark these armies as selected; none with []. @param {string[]} ids */
  function selectArmies(ids) {
    fleet = null;
    chosen = new Set(ids);
    units.proposeVoyage(null);
    if (!ids.length) setAim(null);
    show(roads, lastPpu >= ROADS_PPU || ids.length > 0);
    units.mark({ armies: chosen, fleet });
  }

  /** Mark this fleet as selected, in place of any army. @param {string} id */
  function selectFleet(id) {
    selectArmies([]);
    fleet = id;
    units.mark({ fleet });
  }

  // ---- Drawing around armies (D-170): Shift + drag, or the button and then a drag ----
  const lassoMark = overlay.querySelector(".lasso");
  const lassoBtn = container.querySelector("[data-lasso]");
  let lassoArmed = false;
  /** @type {{pointer: number, start: [number, number], points: [number, number][]}|null} */
  let stroke = null;
  function armLasso(on) {
    lassoArmed = on;
    lassoBtn.setAttribute("aria-pressed", String(on));
    lassoBtn.classList.toggle("is-on", on);
    svg.classList.toggle("lassoing", on);
  }
  /** The player's own field armies whose shields are inside a shape. */
  const armiesIn = (shape) => units.markers().filter((m) => m.owner === playerRealm && m.age === null && !m.sea && inside(shape, markerCentre(m, pick.toScreen))).map((m) => m.id);
  /** The player's own field armies in the part of the map no window covers. */
  function armiesInView() {
    const b = boxSize();
    const [l, t, r, d] = [pad.left ?? 0, pad.top ?? 0, b.width - (pad.right ?? 0), b.height - (pad.bottom ?? 0)];
    return armiesIn([[l, t], [r, t], [r, d], [l, d]]);
  }
  /** The armies inside the loop being drawn. @type {Set<string>} */
  let caught = new Set();
  function drawStroke() {
    const shape = stroke && stroke.points.length > 1 ? lassoShape(stroke.points) : [];
    lassoMark.setAttribute("visibility", shape.length ? "visible" : "hidden");
    if (shape.length) {
      const b = boxSize(), ppu = pxPerUnit(cam, mapSize, b);
      lassoMark.setAttribute("d", `${linePath(shape.map(([x, y]) => [(x - b.width / 2) / ppu + cam.cx, (y - b.height / 2) / ppu + cam.cy]))}Z`);
    }
    const ids = armiesIn(shape);
    if (ids.length === caught.size && ids.every((id) => caught.has(id))) return;
    caught = new Set(ids);
    units.mark({ caught });
  }
  let strokeFrame = 0;
  /** The stroke is over: select what it caught, or with `drop` nothing. */
  function endStroke(drop = false) {
    const ids = [...caught];
    stroke = null;
    cancelAnimationFrame(strokeFrame);
    strokeFrame = 0;
    drawStroke();
    if (drop) return;
    if (ids.length) armLasso(false); // nothing caught: the button stays on for another try
    onLasso(ids);
  }

  /** Crosshair while the army bar waits for a target. */
  const setAiming = (on) => { for (const el of [svg, container]) el.classList.toggle("aiming", on); };

  function mark(el, id) {
    if (id) { el.setAttribute("href", `#shape-${id}`); el.setAttribute("visibility", "visible"); }
    else el.setAttribute("visibility", "hidden");
  }

  let hoveredArmy = null;
  /** The fleet, or the name of a sea, under the mouse. @type {string|null} */
  let hoveredSea = null;
  /** The battlefield under the mouse. @type {string|null} */
  let hoveredBattle = null;
  function setHover(id, army = null, sea = null, battle = null) {
    if (id === hovered && army === hoveredArmy && sea === hoveredSea && battle === hoveredBattle) return;
    if (id !== hovered) mark(hoverMark, id);
    hovered = id;
    hoveredArmy = army;
    hoveredSea = sea;
    hoveredBattle = battle;
    onHover(id, army, sea, battle);
  }

  function select(id) {
    selected = id;
    mark(selectMark, id);
    onSelect(id);
  }

  // Drag and pinch move the picture at most once per frame (touch screens send more moves than
  // that) and redraw it sharp when the fingers lift.
  let pending = null;
  let frame = 0;
  const schedule = (next) => {
    pending = next;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; preview(pending); });
  };
  const flush = () => {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    preview(pending);
  };

  // Mouse, pen or one finger: drag to pan, a press that hardly moves is a click / tap.
  // Two fingers: pinch to zoom and pan together (ui/map/gestures.js).
  const gestures = createGestures();
  let base = cam;
  const toLocal = ([x, y]) => pick.toBox(x, y);
  function onGesture(g) {
    if (!g) return;
    if (g.type !== "tap") stopGlide();
    if (g.type === "tap") {
      onTap({
        x: g.x, y: g.y, province: pick.province(g.x, g.y), army: pick.army(g.x, g.y), fleet: pick.fleet(g.x, g.y), rider: pick.rider(g.x, g.y)?.armyId ?? null, battle: pick.battlefield(g.x, g.y), shift: tapShift,
        target: aimAt(g.x, g.y, tapShift),
      });
      return;
    }
    if (g.type === "end") {
      flush();
      gesturing = false;
      apply(cam); // redraw sharp, with the normal terrain tile bounds
      svg.classList.remove("dragging");
      return;
    }
    if (g.begin) {
      flush();
      gesturing = true;
      base = cam;
      svg.classList.add("dragging");
      setHover(null);
    }
    if (g.type === "pan") schedule(panBy(base, mapSize, boxSize(), g.to[0] - g.from[0], g.to[1] - g.from[1], room()));
    else schedule(pinchCamera(base, mapSize, boxSize(), [toLocal(g.from[0]), toLocal(g.from[1])], [toLocal(g.to[0]), toLocal(g.to[1])], room()));
  }
  /** A finger that stays put asks what is there; lifting it then is no tap. */
  let holdTimer = 0;
  function hold(e) {
    clearTimeout(holdTimer);
    if (e.pointerType === "mouse") return;
    holdTimer = setTimeout(() => {
      if (gestures.mode() !== "press" && !(carry && !carry.on)) return;
      gestures.reset();
      carry = null;
      onHold({ province: pick.province(e.clientX, e.clientY), army: pick.army(e.clientX, e.clientY), sea: pick.fleet(e.clientX, e.clientY) ?? pick.rider(e.clientX, e.clientY)?.id ?? pick.zone(e.clientX, e.clientY), x: e.clientX, y: e.clientY });
    }, LONG_PRESS_MS);
  }
  // A selected army or fleet dragged from its marker (D-228): what it would do shows as for a right-click, and
  // letting go gives the order. Near an edge the map moves along.
  // The way itself is pulled in the same manner (`grip`).
  /** @type {null|{pointer: number, start: [number, number], at: [number, number], on: boolean, touch: boolean, shift: boolean, id: string|null, grip: any}} */
  let carry = null;
  let carryFrame = 0;
  const grabbed = (e) => {
    const army = pick.army(e.clientX, e.clientY), ship = army ? null : pick.fleet(e.clientX, e.clientY);
    return (army ? chosen.has(army) : ship && ship === fleet) && mayDrag({ army, fleet: ship }) ? army ?? ship : null;
  };
  const markAt = (x, y) => pick.army(x, y) ?? pick.fleet(x, y);
  function carryAlong() {
    carryFrame = 0;
    if (!carry?.on) return;
    const [x, y] = pick.toBox(...carry.at), { width, height } = boxSize();
    const push = (v, before, after) => (v < before + CARRY_EDGE_PX ? CARRY_STEP_PX : v > after - CARRY_EDGE_PX ? -CARRY_STEP_PX : 0);
    const dx = push(x, pad.left ?? 0, width - (pad.right ?? 0)), dy = push(y, pad.top ?? 0, height - (pad.bottom ?? 0));
    if (dx || dy) { preview(panBy(cam, mapSize, boxSize(), dx, dy, room())); carryFrame = requestAnimationFrame(carryAlong); }
    if (carry.grip) onPull(carry.grip, aimAt(...carry.at, true));
    else setAim(aimAt(...carry.at, carry.shift));
    if (!carry.touch) setHover(pick.province(...carry.at));
  }
  function carryMove(e) {
    carry.at = [e.clientX, e.clientY];
    carry.shift = e.shiftKey;
    if (!carry.on) {
      if (Math.hypot(e.clientX - carry.start[0], e.clientY - carry.start[1]) <= TAP_SLOP_PX) return;
      clearTimeout(holdTimer);
      stopGlide();
      carry.on = true;
      for (const el of [svg, container]) el.classList.add("carrying");
    }
    carryFrame ||= requestAnimationFrame(carryAlong);
  }
  /** The drag is over; without `drop` nothing is ordered. */
  function endCarry(drop = false) {
    const { on, at, touch, shift, id, grip: held } = carry;
    cancelAnimationFrame(carryFrame);
    carryFrame = 0;
    const target = held ? null : on && drop && markAt(...at) !== id ? aimAt(...at, shift) : null;
    carry = null;
    if (!on) return;
    for (const el of [svg, container]) el.classList.remove("carrying");
    apply(cam);
    setAim(null);
    setGrip(null);
    if (held) onPull(held, drop ? aimAt(...at, true) : null, true);
    else onDrop(target, touch);
  }
  let middle = false; // the middle button only moves the map: its click is no tap
  svg.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // no scrolling circle
  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    middle = e.button === 1;
    if (middle && !stroke) {
      onGesture(gestures.down(e.pointerId, e.clientX, e.clientY));
      try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      return;
    }
    if (stroke) { endStroke(true); return; } // a second finger: not a loop after all
    if (carry) { endCarry(); return; }
    if ((lassoArmed || (e.shiftKey && e.pointerType === "mouse")) && !gestures.active()) {
      stopGlide();
      apply(cam);
      stroke = { pointer: e.pointerId, start: pick.toBox(e.clientX, e.clientY), points: [] };
      try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      return;
    }
    const id = gestures.active() ? null : grabbed(e), touch = e.pointerType === "touch";
    const held = id || gestures.active() || e.shiftKey ? null : gripUnder(e.clientX, e.clientY, touch);
    if (id || held) carry = { grip: held, pointer: e.pointerId, start: [e.clientX, e.clientY], at: [e.clientX, e.clientY], on: false, touch, shift: e.shiftKey, id };
    else onGesture(gestures.down(e.pointerId, e.clientX, e.clientY));
    hold(e);
    try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  svg.addEventListener("pointermove", (e) => {
    if (carry) { if (e.pointerId === carry.pointer) carryMove(e); return; }
    if (stroke) {
      if (e.pointerId !== stroke.pointer) return;
      const at = pick.toBox(e.clientX, e.clientY);
      if (!stroke.points.length) {
        if (Math.hypot(at[0] - stroke.start[0], at[1] - stroke.start[1]) <= TAP_SLOP_PX) return;
        stroke.points = [stroke.start];
        setHover(null);
      }
      stroke.points = extend(stroke.points, at);
      strokeFrame ||= requestAnimationFrame(() => { strokeFrame = 0; if (stroke) drawStroke(); });
      return;
    }
    if (gestures.active()) {
      onGesture(gestures.move(e.pointerId, e.clientX, e.clientY));
      if (gestures.mode() !== "press") return;
    }
    if (e.pointerType === "mouse") {
      const army = pick.army(e.clientX, e.clientY);
      mouse = [e.clientX, e.clientY];
      const held = e.shiftKey ? null : gripUnder(e.clientX, e.clientY, false);
      setAim(held ? null : aimAt(e.clientX, e.clientY, e.shiftKey));
      setGrip(held);
      const ship = army ? null : pick.fleet(e.clientX, e.clientY) ?? pick.rider(e.clientX, e.clientY)?.id ?? null;
      const field = army || ship ? null : pick.battlefield(e.clientX, e.clientY);
      setHover(pick.province(e.clientX, e.clientY), army, ship ?? pick.zone(e.clientX, e.clientY), field);
      svg.classList.toggle("over-army", Boolean(army ?? ship ?? field));
    }
  });
  let tapShift = false;
  svg.addEventListener("pointerup", (e) => {
    if (carry?.pointer !== e.pointerId) return;
    clearTimeout(holdTimer);
    if (carry.on) { carry.at = [e.clientX, e.clientY]; endCarry(true); return; }
    const flag = carry.grip?.stop ? carry.grip : null;
    carry = null; // a click after all
    if (flag) { setGrip(null); onPull(flag, null, true, true); return; }
    tapShift = e.shiftKey;
    onGesture({ type: "tap", x: e.clientX, y: e.clientY });
  });
  svg.addEventListener("pointerup", (e) => {
    if (!stroke) return;
    if (e.pointerId !== stroke.pointer) return;
    if (stroke.points.length) { drawStroke(); endStroke(); return; }
    stroke = null; // a click after all
    tapShift = e.shiftKey;
    onGesture({ type: "tap", x: e.clientX, y: e.clientY });
  });
  svg.addEventListener("pointerup", (e) => { tapShift = e.shiftKey; onGesture(gestures.up(e.pointerId, e.clientX, e.clientY, middle)); });
  // A tap opens the sheet and lifts the map buttons above it: without this, the click a phone sends
  // after the tap would press the button that has just arrived under the finger.
  svg.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  svg.addEventListener("pointercancel", (e) => { if (carry?.pointer === e.pointerId) endCarry(); });
  svg.addEventListener("pointercancel", (e) => { if (stroke?.pointer === e.pointerId) endStroke(true); });
  svg.addEventListener("pointercancel", (e) => onGesture(gestures.up(e.pointerId, e.clientX, e.clientY, true)));
  svg.addEventListener("pointerleave", () => { if (!gestures.active()) { mouse = null; setAim(null); setGrip(null); setHover(null); } });
  // Right-click (PC): an order for the selected army, given by main.js. Never the browser menu.
  svg.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if ((chosen.size || fleet) && e.pointerType !== "touch") onCommand(aimAt(e.clientX, e.clientY, e.shiftKey), e.shiftKey);
  });

  // Wheel (and trackpad pinch, which arrives as ctrl + wheel) zooms around the pointer.
  let wheelTimer = 0;
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (stroke || carry || gestures.mode() === "pan" || gestures.mode() === "pinch") return; // the gesture owns the camera
    const [sx, sy] = pick.toBox(e.clientX, e.clientY);
    stopGlide();
    preview(zoomAt(cam, mapSize, boxSize(), wheelFactor(e), sx, sy, room()));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { wheelTimer = 0; apply(cam); }, WHEEL_REDRAW_MS); // a trackpad sends many small steps
    setHover(pick.province(e.clientX, e.clientY)); // near the edges the view is clamped, so the map can shift under the cursor
  }, { passive: false });

  /** Zoom around the middle of the part no window covers. */
  const zoomBy = (f) => {
    stopGlide();
    const box = boxSize();
    apply(zoomAt(cam, mapSize, box, f, (box.width + (pad.left ?? 0) - (pad.right ?? 0)) / 2, (box.height + (pad.top ?? 0) - (pad.bottom ?? 0)) / 2, room()));
  };
  /** Slide the view to centre a province (its label point) in the open, keeping the zoom. */
  const centerOn = (id) => {
    const at = model.labels[id] ? labelXY(id) : chart?.zones[id];
    if (at) glideTo(centerCamera(cam, mapSize, boxSize(), at, pad));
  };
  const fit = () => { stopGlide(); apply(fitCamera(mapSize)); };
  lassoBtn.addEventListener("click", () => armLasso(!lassoArmed));
  container.querySelector(".map-controls").addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-zoom]");
    if (!b) return;
    ({ in: () => zoomBy(ZOOM_STEP), out: () => zoomBy(1 / ZOOM_STEP), fit })[b.dataset.zoom]();
  });

  const keys = keyboard ? createKeyPan({
    start: stopGlide,
    pan: (dx, dy) => preview(panBy(cam, mapSize, boxSize(), dx, dy, room())),
    end: () => apply(cam),
    zoomIn: () => zoomBy(ZOOM_STEP), zoomOut: () => zoomBy(1 / ZOOM_STEP), fit,
  }) : null;
  const onBlur = () => { keys?.release(); if (carry) endCarry(); if (stroke) endStroke(true); onGesture(gestures.reset()); };
  window.addEventListener("keydown", onShift);
  window.addEventListener("keyup", onShift);
  window.addEventListener("blur", onBlur);

  // Keep the same view when the window or layout changes size.
  const resize = new ResizeObserver(() => { box = null; apply(cam); });
  resize.observe(container);
  drawWorks(view);
  inView.setSeason(seasonOf(view));
  drawFog(view);
  apply(openingCamera());

  /**
   * Redraw what changed in a new view: province colours and realm borders. Cheap when nothing changed.
   * @param {any} next
   */
  function update(next) {
    armyView = next;
    units.update(next);
    drawWorks(next);
    inView.setSeason(seasonOf(next));
    drawFog(next);
    let changed = false;
    for (const p of model.provinces) {
      const owner = next.provinces[p.id]?.owner;
      if (owner === owners[p.id]) continue;
      owners = { ...owners, [p.id]: owner };
      changed = true;
    }
    if (changed || (fillsFor && performance.now() - fillsAt > FILLS_MS)) paint(next);
    const caps = capitalKey(next);
    if (caps !== capitals) { // a capital moved (D-098): rare, so the seat dots are simply redrawn
      capitals = caps;
      const g = svg.querySelector("g.seats");
      g.innerHTML = seatMarks(model, new Set(caps.split(",").filter(Boolean)), lastPpu ?? 1);
      findSeats();
      rescale(lastPpu ?? 1);
      inView.drawProvinces();
    }
    if (!changed) return;
    nameSpots = null;
    showDetail();
    inView.drawBorders();
  }

  /** Remove listeners (e.g. before mounting another map). */
  function destroy() {
    resize.disconnect();
    window.removeEventListener("keydown", onShift);
    window.removeEventListener("keyup", onShift);
    window.removeEventListener("blur", onBlur);
    keys?.destroy();
    if (frame) cancelAnimationFrame(frame);
    stopGlide();
    clearTimeout(wheelTimer);
    inView.destroy();
  }

  return {
    svg, overlay, model, update, select,
    /** Switch the resource coins, building tiles or old battlefields on or off. @param {{resources?: boolean, buildings?: boolean, battles?: boolean}} next */
    setBadges(next) { badges.setShown(next); works.setFields(next.battles ?? true); drawBadges(lastPpu); },
    othersAt: units.othersAt, selectArmies, selectFleet, setVoyage: units.proposeVoyage, setTold: units.tell, armiesInView, setAiming, setFills, setRoutePreview: units.propose, provinceAtClient: pick.province, armyAtClient: pick.army, aimAt, destroy,
    /** Stop dragging an army, waiting for a loop, or drawing one. @returns {boolean} was it? */
    cancelLasso() { if (carry?.on) { endCarry(); return true; } const on = lassoArmed || Boolean(stroke); if (stroke) endStroke(true); armLasso(false); return on; },
    selected: () => selected,
    hovered: () => hovered,
    camera: () => cam,
    /** Is the map being moved or zoomed? Then the windows wait (ui/chores.js). */
    moving: () => gesturing || Boolean(wheelTimer || glideFrame || keys?.moving()),
    /** Is the player dragging an army or a fleet? */
    carrying: () => Boolean(carry?.on),
    /** What is on screen, [x, y, width, height] in map units. */
    view: () => viewBoxOf(cam, mapSize, boxSize()),
    setCamera: (c) => { stopGlide(); apply(c); },
    zoomBy,
    fit,
    centerOn,
    /** Put a point of the map in the middle, at once (the small map). */
    lookAt(x, y) { stopGlide(); apply({ ...cam, cx: x, cy: y }); },
    reveal,
    setPadding,
  };
}
