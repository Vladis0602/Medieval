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

import { buildMapSvg, buildOverlaySvg, createMapModel, PALETTE, ownerBorders, patternTransform, provinceFill, realmNameMarks, SCREEN, seatMarks, seatRadii, terrainTile } from "./mapSvg.js";
import { centerCamera, clampCamera, fitCamera, gestureTransform, overscanPx, overscanViewBox, panBy, pinchCamera, pxPerUnit, revealCamera, screenToMap, startCamera, wheelFactor, zoomAt } from "./camera.js";
import { createGestures } from "./gestures.js";
import { bbox } from "./geometry.js";
import { layoutLabels } from "./labels.js";
import { realmNameSpots } from "./realmNames.js";
import { icon } from "../parts/icons.js";
import { LONG_PRESS_MS } from "../parts/tooltip.js";
import { roadAt, roadLinks, pointXY } from "./roads.js";
import { armyMarkers, battleMarkers, BATTLE_MARK_Y, linePath, MARKER, markerAt, routeLine, seatPoints, shieldPath, siegeMarkers, swordsPath, textOn, towerPath, raidMarkers, flamePath, crackPath } from "./armies.js";
/** Keyboard panning speed (CSS px per second). */
const KEY_PAN_PX_PER_S = 700;
/** Zoom step of the + / − buttons and keys. */
const ZOOM_STEP = 1.5;
/** Redraw this long after the last wheel step; until then the picture is only moved. */
const WHEEL_REDRAW_MS = 150;
/** How long the map takes to slide to a province or out from under a window. */
const GLIDE_MS = 240;

const PAN_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0],
};

const isTyping = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function zoomControls() {
  const box = document.createElement("div");
  box.className = "map-controls";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Map zoom");
  box.innerHTML = `<button type="button" class="btn btn-secondary btn-icon" data-zoom="in" data-hint="Zoom in (+ or mouse wheel)" aria-label="Zoom in">${icon("plus")}</button>
<button type="button" class="btn btn-secondary btn-icon" data-zoom="out" data-hint="Zoom out (−)" aria-label="Zoom out">${icon("minus")}</button>
<button type="button" class="btn btn-secondary btn-icon" data-zoom="fit" data-hint="Whole map (Home)" aria-label="Show the whole map">${icon("fit")}</button>`;
  return box;
}

/** How far from a road line, in screen px, Shift still aims at it (PC), and how near a tap must be
 *  for "Hold the road" to mean the spot tapped (D-108). */
const ROAD_HIT_AIM = 24;
const ROAD_HIT_TAP = 14;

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
 * @param {(id: string|null, army: string|null) => void} [opts.onHover]   the province and army marker under the mouse
 * @param {(at: {province: string|null, army: string|null, x: number, y: number}) => void} [opts.onHold]   a long press on a touch screen
 * @param {(id: string|null) => void} [opts.onSelect]  the province marked as selected, by select()
 * @param {(tap: {province: string|null, army: string|null, target: Target|null, road: Target["road"]|null, shift: boolean}) => void} [opts.onTap]
 *   click or tap: the province there (null = sea / off-map), the army marker, and with an army selected
 *   what it would be sent to and the road close by
 * @param {(target: Target|null) => void} [opts.onCommand]  right-click (PC) with an army selected; null = nothing to aim at there
 * @param {(target: Target|null) => void} [opts.onAim]      what a right-click would go to, while an army is selected
 * @param {string|null} [opts.playerRealm]  route lines are drawn for this realm's armies, and the map opens on its capital
 * @param {() => import("./camera.js").Pad} [opts.room]  how far the map may be pulled past its edges, so that no
 *   province stays under a window; the same whether a window is open or not, so closing one moves nothing
 * @param {import("./camera.js").Pad} [opts.openingPad]  what the opening view leaves free for a window
 */
export function mountMap(container, { mapData, world, view, debug = false, keyboard = true, onHover = () => {}, onHold = () => {}, onSelect = () => {}, onTap = () => {}, onCommand = () => {}, onAim = () => {}, playerRealm = null, foodMax = undefined, room = () => ({}), openingPad = {} }) {
  const model = createMapModel(mapData);
  container.innerHTML = buildMapSvg(model, world, view, { debug }) + buildOverlaySvg(model);
  container.append(zoomControls());
  const svg = /** @type {SVGSVGElement} */ (container.querySelector("svg.map"));
  const overlay = /** @type {SVGSVGElement} */ (container.querySelector("svg.map-overlay"));
  const layers = [svg, overlay];
  const uses = new Map([...svg.querySelectorAll("use.province")].map((el) => [el.dataset.province, el]));
  const labelEls = [...svg.querySelectorAll("text[data-label]")];
  const labelGroup = svg.querySelector("g.labels");
  const realmNames = svg.querySelector("g.realm-names");
  const roads = svg.querySelector("g.roads");
  const patterns = [...svg.querySelectorAll(".terrain-pattern")];
  const seatEls = {};
  const findSeats = () => {
    seatEls.capital = [...svg.querySelectorAll("circle.capital")];
    seatEls.capitalDot = [...svg.querySelectorAll("circle.capital-dot")];
    seatEls.seat = [...svg.querySelectorAll("circle.seat")];
  };
  findSeats();
  const capitalKey = (v) => Object.values(v.realms ?? {}).map((r) => r.capital).filter(Boolean).sort().join(",");
  let capitals = capitalKey(view);
  const hoverMark = overlay.querySelector(".hover-mark");
  const selectMark = overlay.querySelector(".select-mark");
  const armyLayer = overlay.querySelector("g.armies");
  const routeLayer = overlay.querySelector("g.routes");
  const battleLayer = overlay.querySelector("g.battles");
  const seats = seatPoints(model);
  const links = roadLinks(mapData);
  const mapSize = { width: model.proj.width, height: model.proj.height };
  let owners = Object.fromEntries(model.provinces.map((p) => [p.id, view.provinces[p.id]?.owner]));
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

  /** The visible map box (CSS px); the SVG element itself is larger by `margin` on each side. */
  /** The box's size, kept: reading it from the page in the middle of a frame forces a layout. */
  let box = null;
  const boxSize = () => (box ??= { width: container.clientWidth || 1, height: container.clientHeight || 1 });

  /** Resize markers and labels for a new zoom; pick the terrain tile size. */
  function rescale(ppu) {
    const r = seatRadii(ppu);
    for (const [kind, els] of Object.entries(seatEls)) for (const el of els) el.setAttribute("r", r[kind].toFixed(2));
    setTerrainTile(terrainTile(ppu, tile, gesturing));
    labelGroup.setAttribute("stroke-width", (SCREEN.labelHalo / ppu).toFixed(2));
    const layout = layoutLabels(model.labels, ppu);
    for (const el of labelEls) {
      const l = layout[el.dataset.label];
      // Hidden names are taken out as a whole: every zoom lays out all text there is, seen or not (D-168).
      if (l.visible) el.setAttribute("font-size", l.fontUnits.toFixed(2));
      const display = l.visible ? "" : "none";
      if (el.style.display !== display) el.style.display = display;
    }
    showDetail(ppu);
    drawArmies(ppu);
  }

  // ---- Detail by zoom, and map modes (D-110) ----
  let nameSpots = null;
  const show = (el, on) => { const v = on ? "visible" : "hidden"; if (el.getAttribute("visibility") !== v) el.setAttribute("visibility", v); };
  function showDetail(ppu = lastPpu) {
    const far = cam.zoom < REALM_NAMES_ZOOM || ppu < REALM_NAMES_PPU;
    show(roads, ppu >= ROADS_PPU || Boolean(selectedArmy));
    show(realmNames, far);
    // Names carry their own visibility, so the group is taken out as a whole.
    if ((labelGroup.style.display === "none") !== far) labelGroup.style.display = far ? "none" : "";
    if (!far) return;
    nameSpots ??= realmNameSpots(model, world, (id) => owners[id], (r) => armyView.realms?.[r]?.capital);
    realmNames.innerHTML = realmNameMarks(nameSpots, ppu);
  }

  /** @type {null|((state: any) => Record<string, string>)} the map mode's colours; null = realms */
  let fillsFor = null;
  let fillsAt = -Infinity;
  function paint(state) {
    fillsAt = performance.now();
    const fills = fillsFor?.(state);
    for (const [id, el] of uses) {
      const next = fills?.[id] ?? provinceFill(world, state.provinces[id]?.owner, state.sight?.[id] === "none");
      if (el.getAttribute("fill") !== next) el.setAttribute("fill", next);
    }
  }
  /** The provinces out of sight, drawn dimmed: it changes only when an army enters a province. */
  const darkKey = (state) => (state.sight ? model.provinces.filter((p) => state.sight[p.id] === "none").map((p) => p.id).join() : "");
  let unseen = null;
  /** Colour the provinces another way, or by realm with null. */
  function setFills(fn) { fillsFor = fn; paint(armyView); }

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
    const vb = overscanViewBox(cam, mapSize, box, margin).map((v) => v.toFixed(2)).join(" ");
    for (const el of layers) { el.setAttribute("viewBox", vb); el.style.transform = ""; }
    drawn = cam;
    const ppu = pxPerUnit(cam, mapSize, box);
    if (ppu !== lastPpu) { rescale(ppu); lastPpu = ppu; }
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
    const area = provinceArea(id);
    if (area) glideTo(revealCamera(cam, mapSize, boxSize(), { spots: [seats[id], labelXY(id)], area }, pad));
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

  /** A client point (pointer events) in the visible box's px. */
  const toBox = (clientX, clientY) => {
    const r = container.getBoundingClientRect();
    return /** @type {[number, number]} */ ([clientX - r.left, clientY - r.top]);
  };

  /** Province under a screen point (CSS px, as in pointer events), or null. Uses the camera, so
   *  it is right while the picture is being moved too. */
  function provinceAtClient(clientX, clientY) {
    const [sx, sy] = toBox(clientX, clientY);
    const [x, y] = screenToMap(cam, mapSize, boxSize(), sx, sy);
    if (x < 0 || y < 0 || x > model.proj.width || y > model.proj.height) return null;
    const [lon, lat] = model.proj.toLonLat(x, y);
    return model.hitTest(lon, lat);
  }

  /** A map point in the visible box's px, by the current camera (right during gestures too). */
  const toScreen = (x, y) => {
    const box = boxSize();
    const ppu = pxPerUnit(cam, mapSize, box);
    return /** @type {[number, number]} */ ([(x - cam.cx) * ppu + box.width / 2, (y - cam.cy) * ppu + box.height / 2]);
  };
  const coarse = window.matchMedia("(pointer: coarse)");
  /** Army marker under a screen point (CSS px, as in pointer events), or null. */
  function armyAtClient(clientX, clientY) {
    const [sx, sy] = toBox(clientX, clientY);
    return markerAt(markers, toScreen, sx, sy, coarse.matches ? MARKER.hitTouch : MARKER.hitMouse);
  }

  /** Road point near a screen point, or null. */
  function roadAtClient(clientX, clientY, radius) {
    const [sx, sy] = toBox(clientX, clientY);
    return roadAt(links, seats, toScreen, sx, sy, radius);
  }

  /**
   * What the selected army is sent to from a screen point (D-108): the province there; the place of
   * another army when its marker is under the pointer; with Shift only the road close by.
   * @returns {Target|null}
   */
  function aimAt(clientX, clientY, shift = false) {
    if (!selectedArmy) return null;
    if (shift) {
      const road = roadAtClient(clientX, clientY, ROAD_HIT_AIM);
      return road && { road };
    }
    const other = armyView.armies[armyAtClient(clientX, clientY)];
    if (other && other.id !== selectedArmy) return other.road ? { road: other.road } : { province: other.location };
    const id = provinceAtClient(clientX, clientY);
    return id && { province: id };
  }
  /** @type {Target|null} */
  let aim = null;
  let mouse = null; // the last mouse position over the map, for Shift pressed while it rests
  function setAim(next) {
    const key = (t) => (t?.road ? `${t.road.a}|${t.road.b}|${t.road.f}` : t?.province ?? "");
    if (key(next) === key(aim)) return;
    aim = next;
    svg.classList.toggle("over-road", Boolean(next?.road));
    onAim(next);
  }
  const onShift = (e) => { if (e.key === "Shift" && mouse && !gestures.active()) setAim(aimAt(mouse[0], mouse[1], e.type === "keydown")); };

  // ---- Army markers and routes (overlay) ----
  let armyView = view;
  let markers = [];
  let selectedArmy = null;
  const markerEls = new Map();
  const routeEls = new Map();
  /** The proposed march being previewed (D-095): {armyId, path, point} or null (point: a road target, D-097). */
  let proposed = null;
  let previewEl = null;
  let previewEnd = null;
  const SVGNS = "http://www.w3.org/2000/svg";
  const shield = shieldPath();
  const swords = swordsPath();
  const battleEls = new Map();
  const siegeEls = new Map();
  const tower = towerPath();
  const crack = crackPath();
  const raidEls = new Map();
  const flame = flamePath();
  const RAID_DX = 15; // screen px right of the city dot, level with it: clear of the shields and towers above
  const FIGHT = "#a3271f";

  function markerEl(m) {
    const g = document.createElementNS(SVGNS, "g");
    g.setAttribute("class", "army");
    g.dataset.army = m.id;
    const color = world.realms[m.owner]?.color;
    const fill = /^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : "#888888";
    g.innerHTML = `<path d="${shield}" fill="${fill}" stroke="#2b2116" stroke-width="1.5" stroke-linejoin="round"/>` +
      `<text y="${(-MARKER.height * 0.42).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="bold" fill="${textOn(fill)}"></text>` +
      (m.age === null ? "" : `<text class="age" y="7" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="bold" fill="#2b2116" stroke="#f4ecd8" stroke-width="3" paint-order="stroke"></text>`);
    if (m.age !== null) { // last seen (D-137): faded and dashed, with its age
      g.classList.add("last-seen");
      g.firstElementChild.setAttribute("fill-opacity", "0.45");
      g.firstElementChild.setAttribute("stroke-dasharray", "3 2");
    }
    armyLayer.append(g);
    return g;
  }

  /** Position every marker and route for the current zoom and game time. Once per frame at most. */
  function drawArmies(ppu = lastPpu) {
    if (!ppu) return;
    markers = armyMarkers(seats, armyView, armyView.time);
    const seen = new Set();
    for (const m of markers) {
      seen.add(m.id);
      let g = markerEls.get(m.id);
      if (!g) { g = markerEl(m); markerEls.set(m.id, g); }
      const tf = `translate(${(m.x + m.dx / ppu).toFixed(2)} ${m.y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})`;
      if (g.getAttribute("transform") !== tf) g.setAttribute("transform", tf);
      const label = m.text;
      const text = g.children[1];
      if (text.textContent !== label) text.textContent = label;
      if (m.age !== null) {
        if (g.lastElementChild.textContent !== m.age) g.lastElementChild.textContent = m.age;
        continue;
      }
      const sel = m.id === selectedArmy;
      // Outline: gold when selected, red while fighting, ink otherwise; a retreating army is dashed.
      const look = sel ? "sel" : m.fighting ? "fight" : m.retreating ? "retreat" : "";
      if (g.dataset.look !== look) {
        g.dataset.look = look;
        g.classList.toggle("selected", sel);
        const outline = g.firstElementChild;
        outline.setAttribute("stroke", sel ? "#c9a227" : m.fighting ? FIGHT : "#2b2116");
        outline.setAttribute("stroke-width", sel ? "3" : m.fighting ? "2.5" : "1.5");
        outline.setAttribute("stroke-dasharray", look === "retreat" ? "3 2" : "none");
        if (sel) armyLayer.append(g); // on top of the others
      }
    }
    for (const [id, g] of markerEls) if (!seen.has(id)) { g.remove(); markerEls.delete(id); }
    drawBattles(ppu);
    drawRoutes();
  }

  /** Crossed swords over every province with a battle under way, at a fixed size on screen. */
  function drawBattles(ppu) {
    const seen = new Set();
    for (const b of battleMarkers(seats, armyView)) {
      seen.add(b.id);
      let g = battleEls.get(b.id);
      if (!g) {
        g = document.createElementNS(SVGNS, "g");
        g.setAttribute("class", "battle");
        g.dataset.battle = b.id;
        g.innerHTML = `<circle cy="${BATTLE_MARK_Y}" r="11" fill="#f4ecd8" stroke="${FIGHT}" stroke-width="2"/>` +
          `<path transform="translate(0 ${BATTLE_MARK_Y})" d="${swords}" fill="none" stroke="${FIGHT}" stroke-width="2.2" stroke-linecap="round"/>`;
        battleLayer.append(g);
        battleEls.set(b.id, g);
      }
      const tf = `translate(${b.x.toFixed(2)} ${b.y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})`;
      if (g.getAttribute("transform") !== tf) g.setAttribute("transform", tf);
    }
    for (const [id, g] of battleEls) if (!seen.has(id)) { g.remove(); battleEls.delete(id); }
    drawSieges(ppu);
  }

  /** A tower in the occupier's colour over every occupied city (D-098). At a siege its ring is the
   *  garrison's food: it empties, then turns red while they starve; a cracked tower means breached
   *  walls (D-127). Dashed while the city is held with no garrison left. */
  function drawSieges(ppu) {
    const seen = new Set();
    for (const s of siegeMarkers(seats, armyView, foodMax)) {
      const key = `${s.id}|${s.realm}|${s.blockade ? `b${s.food}` : "h"}|${s.breached}`;
      seen.add(key);
      let g = siegeEls.get(key);
      if (!g) {
        const color = world.realms[s.realm]?.color;
        const fill = /^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : "#888888";
        g = document.createElementNS(SVGNS, "g");
        g.setAttribute("class", "siege");
        g.dataset.siege = s.id;
        g.innerHTML = `<circle cy="${BATTLE_MARK_Y}" r="10" fill="#f4ecd8" stroke="${!s.blockade || s.food === null ? fill : s.food ? "#b8a888" : FIGHT}" stroke-width="${s.blockade && s.food ? 3.5 : 2.5}"${s.blockade ? "" : ` stroke-dasharray="4 3"`}/>` +
          (s.blockade && s.food ? `<circle cy="${BATTLE_MARK_Y}" r="10" fill="none" stroke="${fill}" stroke-width="3.5" pathLength="8" stroke-dasharray="${s.food} 8" transform="rotate(-90 0 ${BATTLE_MARK_Y})"/>` : "") +
          `<path transform="translate(0 ${BATTLE_MARK_Y})" d="${tower}" fill="${fill}" stroke="#2b2116" stroke-width="1"/>` +
          (s.breached ? `<path transform="translate(0 ${BATTLE_MARK_Y})" d="${crack}" fill="none" stroke="#2b2116" stroke-width="3.6"/><path transform="translate(0 ${BATTLE_MARK_Y})" d="${crack}" fill="none" stroke="#f4ecd8" stroke-width="2"/>` : "");
        battleLayer.append(g);
        siegeEls.set(key, g);
      }
      const tf = `translate(${s.x.toFixed(2)} ${s.y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})`;
      if (g.getAttribute("transform") !== tf) g.setAttribute("transform", tf);
    }
    for (const [key, g] of siegeEls) if (!seen.has(key)) { g.remove(); siegeEls.delete(key); }
    drawRaids(ppu);
  }

  /** A flame in the raider's colour beside every raided province's city (D-099); fixed size,
   *  just right of the city dot, so a shield, siege tower or battle above it stays visible. */
  function drawRaids(ppu) {
    const seen = new Set();
    for (const r of raidMarkers(seats, armyView)) {
      const key = `${r.id}|${r.realm}`;
      seen.add(key);
      let g = raidEls.get(key);
      if (!g) {
        const color = world.realms[r.realm]?.color;
        const fill = /^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : "#888888";
        g = document.createElementNS(SVGNS, "g");
        g.setAttribute("class", "raid");
        g.dataset.raid = r.id;
        g.innerHTML = `<g transform="translate(${RAID_DX} 0)"><circle r="8" fill="#f4ecd8" stroke="#b5401c" stroke-width="2"/>` +
          `<path d="${flame}" fill="${fill}" stroke="#7a2a10" stroke-width="1"/></g>`;
        battleLayer.append(g);
        raidEls.set(key, g);
      }
      const tf = `translate(${r.x.toFixed(2)} ${r.y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})`;
      if (g.getAttribute("transform") !== tf) g.setAttribute("transform", tf);
    }
    for (const [key, g] of raidEls) if (!seen.has(key)) { g.remove(); raidEls.delete(key); }
  }

  /** Route lines of the player's own moving armies; the selected one stronger. */
  function drawRoutes() {
    const seen = new Set();
    for (const a of Object.values(armyView.armies ?? {})) {
      if (!a.move || a.owner !== playerRealm) continue;
      seen.add(a.id);
      let el = routeEls.get(a.id);
      if (!el) {
        el = document.createElementNS(SVGNS, "path");
        el.setAttribute("vector-effect", "non-scaling-stroke");
        el.setAttribute("stroke-dasharray", "7 5");
        routeLayer.append(el);
        routeEls.set(a.id, el);
      }
      const d = linePath(routeLine(seats, a, armyView.time));
      if (el.getAttribute("d") !== d) el.setAttribute("d", d);
      const sel = a.id === selectedArmy;
      el.setAttribute("stroke-width", sel ? "3" : "1.8");
      el.setAttribute("stroke-opacity", sel ? "0.9" : "0.55");
    }
    for (const [id, el] of routeEls) if (!seen.has(id)) { el.remove(); routeEls.delete(id); }
    drawPreview();
  }

  /** The previewed route: from the army's marker through every province to the destination. */
  function drawPreview() {
    const m = proposed && markers.find((x) => x.id === proposed.armyId);
    const endPoint = proposed?.point ? pointXY(seats, proposed.point) : null;
    if (!m || (proposed.path.length < 2 && !endPoint)) {
      previewEl?.setAttribute("visibility", "hidden");
      previewEnd?.setAttribute("visibility", "hidden");
      return;
    }
    if (!previewEl) {
      previewEl = document.createElementNS(SVGNS, "path");
      previewEl.setAttribute("class", "route-preview");
      previewEl.setAttribute("vector-effect", "non-scaling-stroke");
      previewEl.setAttribute("stroke", PALETTE.select);
      previewEl.setAttribute("stroke-width", "3.5");
      previewEl.setAttribute("stroke-dasharray", "2 7");
      previewEnd = document.createElementNS(SVGNS, "circle");
      previewEnd.setAttribute("fill", PALETTE.select);
      previewEnd.setAttribute("stroke", PALETTE.ink);
      previewEnd.setAttribute("vector-effect", "non-scaling-stroke");
      routeLayer.append(previewEl, previewEnd);
    }
    const army = armyView.armies?.[proposed.armyId];
    // A standing army's route starts in its own province: start the line at the marker instead.
    const path = !army?.move && proposed.path[0] === army?.location ? proposed.path.slice(1) : proposed.path;
    const d = linePath([[m.x, m.y], ...path.map((p) => seats[p]).filter(Boolean), ...(endPoint ? [endPoint] : [])]);
    if (previewEl.getAttribute("d") !== d) previewEl.setAttribute("d", d);
    const end = endPoint ?? seats[proposed.path.at(-1)];
    previewEnd.setAttribute("cx", end[0].toFixed(1));
    previewEnd.setAttribute("cy", end[1].toFixed(1));
    previewEnd.setAttribute("r", (5 / (lastPpu || 1)).toFixed(2));
    previewEl.setAttribute("visibility", "visible");
    previewEnd.setAttribute("visibility", "visible");
  }

  /** Show (or with null, hide) a proposed march on the map. Cheap when it didn't change. */
  function setRoutePreview(next) {
    const key = (p) => `${p.armyId}:${p.path.join()}:${p.point ? `${p.point.a}|${p.point.b}|${p.point.f}` : ""}`;
    const same = next && proposed && key(next) === key(proposed);
    if (same || (!next && !proposed)) return;
    proposed = next;
    drawPreview();
  }

  function selectArmy(id) {
    selectedArmy = id;
    if (!id) setAim(null);
    show(roads, lastPpu >= ROADS_PPU || Boolean(id));
    drawArmies();
  }

  /** Crosshair while the army bar waits for a target. */
  const setAiming = (on) => { svg.classList.toggle("aiming", on); };

  function mark(el, id) {
    if (id) { el.setAttribute("href", `#shape-${id}`); el.setAttribute("visibility", "visible"); }
    else el.setAttribute("visibility", "hidden");
  }

  let hoveredArmy = null;
  function setHover(id, army = null) {
    if (id === hovered && army === hoveredArmy) return;
    if (id !== hovered) mark(hoverMark, id);
    hovered = id;
    hoveredArmy = army;
    onHover(id, army);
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
  const toLocal = ([x, y]) => toBox(x, y);
  function onGesture(g) {
    if (!g) return;
    if (g.type !== "tap") stopGlide();
    if (g.type === "tap") {
      onTap({
        province: provinceAtClient(g.x, g.y), army: armyAtClient(g.x, g.y), shift: tapShift,
        target: aimAt(g.x, g.y, tapShift), road: selectedArmy ? roadAtClient(g.x, g.y, ROAD_HIT_TAP) : null,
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
      if (gestures.mode() !== "press") return;
      gestures.reset();
      onHold({ province: provinceAtClient(e.clientX, e.clientY), army: armyAtClient(e.clientX, e.clientY), x: e.clientX, y: e.clientY });
    }, LONG_PRESS_MS);
  }
  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    onGesture(gestures.down(e.pointerId, e.clientX, e.clientY));
    hold(e);
    try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  svg.addEventListener("pointermove", (e) => {
    if (gestures.active()) {
      onGesture(gestures.move(e.pointerId, e.clientX, e.clientY));
      if (gestures.mode() !== "press") return;
    }
    if (e.pointerType === "mouse") {
      const army = armyAtClient(e.clientX, e.clientY);
      mouse = [e.clientX, e.clientY];
      setAim(aimAt(e.clientX, e.clientY, e.shiftKey));
      setHover(provinceAtClient(e.clientX, e.clientY), army);
      svg.classList.toggle("over-army", !!army);
    }
  });
  let tapShift = false;
  svg.addEventListener("pointerup", (e) => { tapShift = e.shiftKey; onGesture(gestures.up(e.pointerId, e.clientX, e.clientY)); });
  // A tap opens the sheet and lifts the map buttons above it: without this, the click a phone sends
  // after the tap would press the button that has just arrived under the finger.
  svg.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  svg.addEventListener("pointercancel", (e) => onGesture(gestures.up(e.pointerId, e.clientX, e.clientY, true)));
  svg.addEventListener("pointerleave", () => { if (!gestures.active()) { mouse = null; setAim(null); setHover(null); } });
  // Right-click (PC): an order for the selected army, given by main.js. Never the browser menu.
  svg.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (selectedArmy && e.pointerType !== "touch") onCommand(aimAt(e.clientX, e.clientY, e.shiftKey));
  });

  // Wheel (and trackpad pinch, which arrives as ctrl + wheel) zooms around the pointer.
  let wheelTimer = 0;
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (gestures.mode() === "pan" || gestures.mode() === "pinch") return; // the gesture owns the camera
    const [sx, sy] = toBox(e.clientX, e.clientY);
    stopGlide();
    preview(zoomAt(cam, mapSize, boxSize(), wheelFactor(e), sx, sy, room()));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => apply(cam), WHEEL_REDRAW_MS); // a trackpad sends many small steps
    setHover(provinceAtClient(e.clientX, e.clientY)); // near the edges the view is clamped, so the map can shift under the cursor
  }, { passive: false });

  /** Zoom around the middle of the part no window covers. */
  const zoomBy = (f) => {
    stopGlide();
    const box = boxSize();
    apply(zoomAt(cam, mapSize, box, f, (box.width + (pad.left ?? 0) - (pad.right ?? 0)) / 2, (box.height + (pad.top ?? 0) - (pad.bottom ?? 0)) / 2, room()));
  };
  /** Slide the view to centre a province (its label point) in the open, keeping the zoom. */
  const centerOn = (id) => {
    if (model.labels[id]) glideTo(centerCamera(cam, mapSize, boxSize(), labelXY(id), pad));
  };
  const fit = () => { stopGlide(); apply(fitCamera(mapSize)); };
  container.querySelector(".map-controls").addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-zoom]");
    if (!b) return;
    ({ in: () => zoomBy(ZOOM_STEP), out: () => zoomBy(1 / ZOOM_STEP), fit })[b.dataset.zoom]();
  });

  // Keyboard: hold WASD / arrows to pan; + / − zoom; Home shows the whole map.
  const held = new Set();
  let keyFrame = 0;
  let keyLast = 0;
  function keyLoop(t) {
    const dt = keyLast ? Math.min(0.05, (t - keyLast) / 1000) : 1 / 60;
    keyLast = t;
    let dx = 0, dy = 0;
    for (const k of held) { dx += PAN_KEYS[k][0]; dy += PAN_KEYS[k][1]; }
    const len = Math.hypot(dx, dy);
    if (len) preview(panBy(cam, mapSize, boxSize(), (dx / len) * KEY_PAN_PX_PER_S * dt, (dy / len) * KEY_PAN_PX_PER_S * dt, room()));
    keyFrame = held.size ? requestAnimationFrame(keyLoop) : 0;
    if (!keyFrame) { keyLast = 0; apply(cam); }
  }
  const onKeyDown = (e) => {
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (PAN_KEYS[e.code]) {
      e.preventDefault();
      held.add(e.code);
      stopGlide();
      if (!keyFrame) keyFrame = requestAnimationFrame(keyLoop);
    } else if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") { e.preventDefault(); zoomBy(ZOOM_STEP); }
    else if (e.key === "-" || e.code === "NumpadSubtract") { e.preventDefault(); zoomBy(1 / ZOOM_STEP); }
    else if (e.code === "Home") { e.preventDefault(); fit(); }
  };
  const onKeyUp = (e) => held.delete(e.code);
  const onBlur = () => { held.clear(); onGesture(gestures.reset()); };
  if (keyboard) {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
  }
  window.addEventListener("keydown", onShift);
  window.addEventListener("keyup", onShift);
  window.addEventListener("blur", onBlur);

  // Keep the same view when the window or layout changes size.
  const resize = new ResizeObserver(() => { box = null; apply(cam); });
  resize.observe(container);
  apply(openingCamera());

  /**
   * Redraw what changed in a new view: province colours and realm borders. Cheap when nothing changed.
   * @param {any} next
   */
  function update(next) {
    armyView = next;
    drawArmies();
    const dark = darkKey(next);
    const seen = dark !== unseen;
    unseen = dark;
    let changed = false;
    for (const p of model.provinces) {
      const owner = next.provinces[p.id]?.owner;
      if (owner === owners[p.id]) continue;
      owners = { ...owners, [p.id]: owner };
      changed = true;
    }
    if (changed || seen || (fillsFor && performance.now() - fillsAt > FILLS_MS)) paint(next);
    const caps = capitalKey(next);
    if (caps !== capitals) { // a capital moved (D-098): rare, so the seat dots are simply redrawn
      capitals = caps;
      const g = svg.querySelector("g.seats");
      g.innerHTML = seatMarks(model, new Set(caps.split(",").filter(Boolean)), lastPpu ?? 1);
      findSeats();
    }
    if (!changed) return;
    nameSpots = null;
    showDetail();
    const b = ownerBorders(model, (id) => owners[id]);
    svg.querySelector(".realm-borders").setAttribute("d", b.realm);
    svg.querySelector(".internal-borders").setAttribute("d", b.internal);
  }

  /** Remove listeners (e.g. before mounting another map). */
  function destroy() {
    resize.disconnect();
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("keydown", onShift);
    window.removeEventListener("keyup", onShift);
    window.removeEventListener("blur", onBlur);
    if (keyFrame) cancelAnimationFrame(keyFrame);
    if (frame) cancelAnimationFrame(frame);
    stopGlide();
    clearTimeout(wheelTimer);
  }

  return {
    svg, overlay, model, update, select, selectArmy, setAiming, setFills, setRoutePreview, provinceAtClient, armyAtClient, aimAt, destroy,
    selectedArmy: () => selectedArmy,
    selected: () => selected,
    hovered: () => hovered,
    camera: () => cam,
    setCamera: (c) => { stopGlide(); apply(c); },
    zoomBy,
    fit,
    centerOn,
    reveal,
    setPadding,
  };
}
