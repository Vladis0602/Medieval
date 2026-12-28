// Leaves out of the base map what lies outside the part being drawn (D-226). Every redraw makes the browser
// go over all elements of the map again, seen or not, and a line is drawn whole however little of it is on
// screen. So provinces, towns and names out of view are taken out, and the borders and the coast are put
// together from the pieces in view. It changes only when the map is redrawn, never during a drag (D-083).

import { borderKind } from "./mapSvg.js";
import { landMarks, markPaths } from "./landMarks.js";
import { createRealmEdges, edgeMarks } from "./realmEdges.js";
import { seasonLook } from "./seasonLook.js";
import { bridgeMarks, riverCrossings } from "./bridges.js";
import { linesPath } from "./geometry.js";
import { WATER_NAMES_PPU, waterNameMarks, waterPlaces } from "./waters.js";

/** How far a mark or the width of a line may reach out of its box (px on screen). */
const REACH = 20;
/** The bridges are drawn and the names of the waters written this long after a zoom (ms). */
const WATER_WAIT = 160;
/** Mountains and trees show from this zoom (px on screen per map unit): smaller they are only specks. */
const MARKS_PPU = 1.1;
/** How far the name of a river or lake may reach from its middle (map units), and a bridge. */
const WATER_NAME = 45, BRIDGE_REACH = 4;

/** @typedef {[number, number, number, number]} Box  x0, y0, x1, y1 in map units */

/** The box around a list of lines of [lon, lat]. @returns {Box} */
function boxOf(lines, proj) {
  const box = /** @type {Box} */ ([Infinity, Infinity, -Infinity, -Infinity]);
  for (const line of lines) for (const [lon, lat] of line) {
    const [x, y] = proj.toXY(lon, lat);
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  return box;
}

/**
 * What is in view of a map.
 * @param {ReturnType<typeof import("./mapSvg.js").createMapModel>} model
 */
export function createViewFilter(model) {
  const { proj } = model;
  const provinces = model.provinces.map((p) => {
    const box = boxOf(p.polygon, proj), { at, width } = model.labels[p.id], [x, y] = proj.toXY(at[0], at[1]);
    // With the room its name may take (labels.js), which can be wider than a narrow province.
    return { id: p.id, box: /** @type {Box} */ ([Math.min(box[0], x - width / 2), box[1], Math.max(box[2], x + width / 2), box[3]]) };
  });
  const pieces = model.borders.map((border) => ({ border, box: boxOf(border.lines, proj), d: linesPath(border.lines, proj) }));
  const meets = ([ax, ay, aw, ah], near) => ([x0, y0, x1, y1]) => x1 > ax - near && x0 < ax + aw + near && y1 > ay - near && y0 < ay + ah + near;
  return {
    /** Does a box meet an area, or nearly? */
    meets,
    /** The provinces in an area ([x, y, width, height]) at `ppu` px per map unit. @returns {Set<string>} */
    provinces(area, ppu) {
      const inside = meets(area, REACH / ppu);
      return new Set(provinces.filter((p) => inside(p.box)).map((p) => p.id));
    },
    /** Path data of the coast, realm and internal borders in an area. @returns {{coast: string, realm: string, internal: string}} */
    borders(area, ppu, ownerOf) {
      const inside = meets(area, REACH / ppu);
      const d = { coast: "", realm: "", internal: "" };
      for (const p of pieces) if (inside(p.box)) d[borderKind(p.border, ownerOf)] += p.d;
      return d;
    },
  };
}

/**
 * Keeps the base map to what is in view.
 * @param {SVGSVGElement} svg
 * @param {ReturnType<typeof import("./mapSvg.js").createMapModel>} model
 * @param {(provinceId: string) => string|undefined} ownerOf
 * @param {import("../../engine/world.js").World} world  the realms' colours
 */
export function createInView(svg, model, ownerOf, world) {
  const filter = createViewFilter(model);
  const drawings = landMarks(model), edges = createRealmEdges(model), edgeLayer = svg.querySelector("g.edges");
  const markLayer = svg.querySelector("g.terrain"), markOf = /** @type {Map<string, Element|null>} */ (new Map());
  let edgesFor = "", seenNow = /** @type {Set<string>} */ (new Set());
  const shapes = new Map(model.provinces.map((p) => [p.id, /** @type {Element[]} */ ([])]));
  for (const el of svg.querySelectorAll("g.provinces > use")) shapes.get(el.getAttribute("href").slice("#shape-".length))?.push(el);
  const names = new Map([...svg.querySelectorAll("text[data-label]")].map((el) => [el.dataset.label, el]));
  const lines = { coast: [...svg.querySelectorAll(".coast, .coast-shade")], realm: [...svg.querySelectorAll(".realm-borders")], internal: [...svg.querySelectorAll(".internal-borders")] };
  const last = { coast: "", realm: "", internal: "" };
  let area = null, ppu = 1;
  const seasonLayer = svg.querySelector("g.season");
  let season = null, seasonFor = "";
  const waterNames = svg.querySelector("g.water-names"), bridgeLayer = svg.querySelector("g.bridges");
  /** The bridges at this zoom, and every place for one. */
  let bridges = [], crossings = null, bridgesFor = "";
  /** The names of the waters at this zoom, and all the places for them. */
  let named = null, waterSpots = null, writing = 0, namesFor = "";
  /** What they must keep clear of (map units). */
  let taken = () => /** @type {number[][]} */ ([]);
  const waters = [...svg.querySelectorAll("g.waters [data-box]")].map((el) => ({ el, box: el.dataset.box.split(" ").map(Number) }));
  /** Provinces whose name fits at this zoom. */
  let fits = new Set();
  const put = (el, on) => { const v = on ? "" : "none"; if (el && el.style.display !== v) el.style.display = v; };

  const lookOf = (id) => seasonLook(season, world.provinces[id] ?? {});
  /** Snow on the trees, brown leaves, or sheaves in the fields (ui/styles.css). */
  const dress = (id, el) => { if (el) el.dataset.season = lookOf(id)?.marks ?? ""; };
  /** Snow, over the provinces in view. */
  function drawSeason() {
    const looks = [...seenNow].map((id) => [id, lookOf(id)]).filter(([, l]) => l?.snow), key = `${season}|${looks.map(([id]) => id).join()}`;
    if (key === seasonFor) return;
    seasonFor = key;
    seasonLayer.innerHTML = looks.map(([id, l]) => `<use href="#shape-${id}" fill="#fff" fill-opacity="${l.snow}"/>`).join("");
  }

  /** A province's mountains and trees, one drawing each: so the browser can leave out those off screen. */
  function marksOf(id) {
    if (markOf.has(id)) return markOf.get(id);
    const d = drawings(id), el = d && document.createElementNS("http://www.w3.org/2000/svg", "g");
    if (el) {
      el.style.display = "none";
      el.innerHTML = markPaths(d);
      markLayer.append(el);
    }
    markOf.set(id, el);
    dress(id, el);
    return el;
  }
  /** Works out the drawings of all provinces while nothing else is going on, so scrolling to new land needn't. */
  const later = window.requestIdleCallback?.bind(window) ?? ((fn) => setTimeout(() => fn({ timeRemaining: () => 5 }), 50));
  let ready = false; // the map itself comes first, its details right after
  const waiting = model.provinces.map((p) => p.id);
  later(function prepare(idle) {
    if (!ready) { ready = true; if (area) drawLand(); }
    while (waiting.length && idle.timeRemaining() > 3) { const id = waiting.pop(); marksOf(id); edges.prepare(id); }
    if (waiting.length) later(prepare);
    else later(() => { crossings ??= riverCrossings(model); });
  });

  /** The mountains and trees, and the colour along the borders, of the provinces in view. */
  function drawLand() {
    if (!ready) return;
    const ids = [...seenNow], near = ppu >= MARKS_PPU;
    put(markLayer, near);
    if (near) {
      for (const id of ids) marksOf(id);
      for (const [id, el] of markOf) put(el, seenNow.has(id));
    }
    const owners = ids.map((id) => `${id}:${ownerOf(id)}`).join();
    if (owners === edgesFor) return;
    edgesFor = owners;
    edgeLayer.innerHTML = edgeMarks(edges.of(ownerOf, (id) => seenNow.has(id)), world);
  }

  function drawBorders() {
    if (!area) return;
    drawLand();
    drawSeason();
    const next = filter.borders(area, ppu, ownerOf);
    for (const kind of Object.keys(next)) {
      if (next[kind] === last[kind]) continue;
      last[kind] = next[kind];
      for (const el of lines[kind]) el.setAttribute("d", next[kind]);
    }
  }
  /** Lakes and rivers. */
  function drawWaters() {
    for (const { el, box } of waters) put(el, filter.meets(area, REACH / ppu)(box));
    drawBridges();
    nameWaters();
  }
  /** What of a list is in view, a bit around it included. */
  const inArea = (list, near) => { const [x, y, w, h] = area; return list.filter((n) => n.x > x - near && n.x < x + w + near && n.y > y - near && n.y < y + h + near); };
  /** Where roads cross rivers. */
  function drawBridges() {
    if (!area || !bridgeLayer) return;
    const now = inArea(bridges, BRIDGE_REACH), key = now.length ? `${ppu}|${now.map((b) => b.id).join()}` : "";
    if (key === bridgesFor) return;
    bridgesFor = key;
    bridgeLayer.innerHTML = now.map((b) => b.svg).join("");
  }
  /** Their names: only those in view are on the page at all. Text along a line slows every redraw, even hidden. */
  function nameWaters() {
    if (!area || !waterNames) return;
    const now = inArea(ppu < WATER_NAMES_PPU ? [] : named ?? [], WATER_NAME);
    const key = now.map((n) => n.id).join();
    if (key === namesFor) return;
    namesFor = key;
    waterNames.innerHTML = now.map((n) => n.svg).join("");
  }
  /** They are the last to be placed, a moment after a zoom, so that zooming itself stays quick. */
  function writeWaters(at) {
    const first = taken();
    bridges = bridgeMarks(crossings ??= riverCrossings(model), at, first);
    named = waterNameMarks(waterSpots ??= waterPlaces(model), at, [...first, ...bridges.map((b) => b.box)]);
    drawBridges();
    nameWaters();
  }
  function drawProvinces() {
    if (!area) return;
    const seen = seenNow = filter.provinces(area, ppu);
    const seats = svg.querySelector("g.seats").children; // in the order of model.provinces (mapSvg.js seatMarks)
    model.provinces.forEach(({ id }, i) => {
      const on = seen.has(id);
      for (const el of shapes.get(id)) put(el, on);
      put(seats[i], on);
      // Names that don't fit are taken out too: every zoom lays out all text there is, seen or not (D-168).
      put(names.get(id), on && fits.has(id));
    });
  }
  return {
    /** The map is redrawn. @param {[number, number, number, number]} nextArea  @param {number} nextPpu */
    draw(nextArea, nextPpu) { area = nextArea; ppu = nextPpu; drawProvinces(); drawBorders(); drawWaters(); },
    /** Names that fit inside their province at this zoom; shown at the next draw(). @param {Set<string>} ids */
    setNames(ids) { fits = ids; },
    /** What is written and drawn has moved: the bridges and the names of the waters go around it. @param {() => number[][]} boxes  x0 y0 x1 y1 in map units  @param {number} ppuOf  the zoom */
    clearWaters(boxes, ppuOf) { taken = boxes; named = null; bridges = []; if (area) { drawBridges(); nameWaters(); } clearTimeout(writing); if (ppuOf >= WATER_NAMES_PPU) writing = setTimeout(writeWaters, WATER_WAIT, ppuOf); },
    destroy() { clearTimeout(writing); },
    /** Another season: snow, ripe fields. @param {string|null} next */
    setSeason(next) {
      if (next === season) return;
      season = next;
      for (const [id, el] of markOf) dress(id, el);
      if (area) drawSeason();
    },
    /** Provinces changed hands. */
    drawBorders,
    /** The seat marks were made anew. */
    drawProvinces,
  };
}
