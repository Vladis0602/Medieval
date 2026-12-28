// Builds the map as SVG markup: parchment style, realm colours, province and realm borders,
// coasts. The look is an illuminated manuscript (D-245): land.webp shades the land, landMarks.js draws
// the mountains and trees, realmEdges.js the strong colour along the borders. Pure (returns strings), so it is tested in Node; ui/map/mapView.js
// puts it on the page and handles input.
//
// The map reads ownership from the player's view of the game state (visibleState, D-136).

import { createProjection, frameOf } from "./projection.js";
import { bordersOf, createHitTester, labelPoint, linesPath, ringArea, ringsPath } from "./geometry.js";
import { layoutLabels } from "./labels.js";
import { coastLinks, roadLinks } from "./roads.js";
import { createWays } from "./ways.js";
import { seaMarks, seaNameMarks } from "./seaLanes.js";
import { waterMarks } from "./waters.js";
import { esc, hexColor } from "../html.js";

/** Parchment palette (docs/wireframes/). Visual only: no game numbers live here. */
export const PALETTE = Object.freeze({
  parchment: "#efe3c8",
  sea: "#b8c9c2",
  seaShade: "#8fa9a3",
  offMap: "#e0d4b6",
  ink: "#3b2f1e",
  realmLine: "#7c1f14", // borders between realms: red ink (D-245)
  neutral: "#b9ae95", // minors and realms without a colour
  fog: "#332a20", // over provinces out of sight (D-211)
  fogShare: 0.46,
  tintShare: 0.68, // how much of the realm colour shows over the parchment
  select: "#c9a227",
  hover: "#fffaf0",
  builtRoad: "#54381c", // the edges of roads built in a province (D-207, D-255)…
  roadBed: "#f0dfb8", // …and the way between them
  star: "#f2c230", // capitals
});

const PATTERN_SIZE = 28;

/**
 * Sizes on screen (CSS px) that stay the same at every zoom: lines use non-scaling strokes;
 * markers and labels are rescaled by the map view when the zoom changes; terrain marks keep
 * their size on screen within the bounds below (terrainTile).
 */
export const SCREEN = Object.freeze({
  realmBorder: 1.8,
  internalBorder: 0.8,
  coast: 1.2,
  coastShade: 5,
  hover: 2.5,
  fogEdge: 5.5,
  select: 3,
  frame: 2,
  road: 1.8, // ways between seats (D-097): where armies march and can stop
  // roads built in a province (D-169, D-207), by level: their width in map units, so they shrink as the map does,
  // within these px, and the share of it that is the light way between two edges of ink (D-255)
  builtRoad: [null, { width: 1.5, min: 1.8, max: 2.5, bed: 0 }, { width: 2.4, min: 2.4, max: 4.6, bed: 0.52 }],
  capitalRadius: 8, // the points of a capital's star
  seatRadius: 2.6,
  labelHalo: 2.6,
  terrainTilePx: 22, // terrain hint tile size on screen, aimed at
  terrainTileMinPx: 14, // a tile size kept while it stays within these bounds…
  terrainTileMaxPx: 34,
  terrainTileGestureMinPx: 8, // …and these during a drag or pinch, so marks stay on the land
  terrainTileGestureMaxPx: 64,
});

/** Pixels per map unit assumed before the view knows its size (about a laptop screen at zoom 1). */
const DEFAULT_PPU = 0.65;

/**
 * Terrain tile size in map units at `ppu`: a power of two, so the marks are fixed to the land and
 * move and zoom with it. The size changes only when the tile on screen leaves its bounds; then
 * it halves or doubles (the glyph lattice nests, so the marks already there stay in place).
 * @param {number} ppu  screen px per map unit
 * @param {number|null} [current]  the tile size in use
 * @param {boolean} [gesture]  a drag or pinch is under way: wider bounds
 * @returns {number}
 */
export function terrainTile(ppu, current = null, gesture = false) {
  const min = gesture ? SCREEN.terrainTileGestureMinPx : SCREEN.terrainTileMinPx;
  const max = gesture ? SCREEN.terrainTileGestureMaxPx : SCREEN.terrainTileMaxPx;
  if (current && current * ppu >= min && current * ppu <= max) return current;
  return 2 ** Math.round(Math.log2(SCREEN.terrainTilePx / ppu));
}

/** patternTransform for a terrain tile of `tile` map units. */
export function patternTransform(tile) {
  return `scale(${tile / PATTERN_SIZE})`;
}

/** Radii in map units for seat markers at `ppu`. */
export function seatRadii(ppu) {
  return { capital: SCREEN.capitalRadius / ppu, seat: SCREEN.seatRadius / ppu };
}


/** Mix two #rrggbb colours: share of `a`, rest of `b`. */
export function mixColor(a, b, share) {
  const ch = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) * share + ch(b, i) * (1 - share)));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}


/**
 * Fill colour of a province owned by `owner`.
 * @param {import("../../engine/world.js").World} world
 * @param {string} owner
 * @param {boolean} [unseen]  as it looks under the fog, for a legend or the small map
 */
export function provinceFill(world, owner, unseen = false) {
  const c = world.realms[owner]?.color;
  const fill = mixColor(hexColor(c, PALETTE.neutral), PALETTE.parchment, PALETTE.tintShare);
  return unseen ? mixColor(PALETTE.fog, fill, PALETTE.fogShare) : fill;
}

/**
 * Everything about the map's shape that never changes during a match. Build once per map.
 * @param {any} mapData  parsed map.json (with polygons)
 */
export function createMapModel(mapData) {
  const proj = createProjection(frameOf(mapData));
  const provinces = mapData.provinces.filter((p) => p.polygon?.length);
  const unitsPerDeg2 = proj.kx * proj.unitsPerDegLat ** 2;
  const labels = {};
  for (const p of provinces) {
    const area = Math.max(...p.polygon.map((r) => Math.abs(ringArea(r)))) * unitsPerDeg2; // SVG units²
    labels[p.id] = { at: labelPoint(p), name: p.name, width: Math.sqrt(area) };
  }
  const seats = Object.fromEntries(mapData.provinces.map((p) => [p.id, proj.toXY(p.lon, p.lat)]));
  return { mapData, proj, ways: createWays(seats, { mapData, proj }), provinces, borders: bordersOf(mapData), hitTest: createHitTester(mapData), labels };
}

/**
 * What a border is for the current owners: "coast", "internal" between two provinces of one owner, else "realm".
 * @param {{a: string, b: string|null}} border
 * @param {(provinceId: string) => string|undefined} ownerOf
 */
export function borderKind({ a, b }, ownerOf) {
  if (b === null) return "coast";
  return !b.startsWith("offmap:") && ownerOf(a) === ownerOf(b) ? "internal" : "realm";
}

/**
 * Border path data for the current owners: realm borders (different owners, or a province against
 * off-map land) and internal province borders (same owner). Coasts never change and are drawn once.
 * @param {ReturnType<typeof createMapModel>} model
 * @param {(provinceId: string) => string|undefined} ownerOf
 */
export function ownerBorders(model, ownerOf) {
  const lines = { coast: [], realm: [], internal: [] };
  for (const border of model.borders) lines[borderKind(border, ownerOf)].push(...border.lines);
  return { realm: linesPath(lines.realm, model.proj), internal: linesPath(lines.internal, model.proj) };
}

function defs(model, ppu) {
  // The shapes carry the non-scaling stroke: the hover and selection outlines <use> them, and
  // vector-effect is not inherited through <use>.
  const shapes = model.provinces.map((p) => `<path id="shape-${esc(p.id)}" d="${ringsPath(p.polygon, model.proj)}" vector-effect="non-scaling-stroke"/>`);
  const h = PATTERN_SIZE;
  const hatch = `<pattern id="fog-hatch" class="terrain-pattern" patternUnits="userSpaceOnUse" width="${h}" height="${h}" patternTransform="${patternTransform(terrainTile(ppu))}"><path d="M0 ${h}L${h} 0M${-h / 4} ${h / 4}L${h / 4} ${-h / 4}M${h * 0.75} ${h * 1.25}L${h * 1.25} ${h * 0.75}M0 ${h / 2}L${h / 2} 0M${h / 2} ${h}L${h} ${h / 2}" stroke="#11141a" stroke-width="2.2" stroke-opacity="0.34"/></pattern>`;
  return `<defs>${hatch}
${shapes.join("\n")}</defs>`;
}

const u = (v) => v.toFixed(2);
const linePath = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

/**
 * Road lines between neighbouring seats, one path per kind: land solid, mountain passes dashed (D-097),
 * the stretch of a strait that lies on water as a ferry, dotted (D-204). Drawn once with the base map.
 */
export function roadPaths(model) {
  const d = { land: "", pass: "", ferry: "" };
  for (const { a, b, link } of roadLinks(model.mapData)) {
    if (!model.ways.line(a, b)) continue;
    let from = 0;
    for (const [f0, f1] of model.ways.wet(a, b)) {
      if (f0 > from) d[link === "pass" ? link : "land"] += linePath(model.ways.part(a, b, from, f0));
      d.ferry += linePath(model.ways.part(a, b, f0, f1));
      from = f1;
    }
    if (from < 1) d[link === "pass" ? link : "land"] += linePath(model.ways.part(a, b, from, 1));
  }
  for (const { a, b } of coastLinks(model.mapData)) d.land += linePath(model.ways.part(a, b, 0, 0.5)); // to the port icons
  return d;
}

function roadMarks(model) {
  const d = roadPaths(model);
  const dash = { land: "none", pass: "5 3", ferry: "1.5 4.5" };
  return Object.entries(d).filter(([, v]) => v)
    .map(([k, v]) => `<path class="road road-${k}" d="${v}" stroke-dasharray="${dash[k]}" vector-effect="non-scaling-stroke"/>`).join("");
}

/**
 * The roads built in provinces (D-169), one path per level: from the city to the border along
 * each land link and pass, the half that the engine speeds up. So a province with a road shows as a bold
 * black web that ends at its borders (D-207), and a bold line all the way means a road at both ends.
 * @param {ReturnType<typeof createMapModel>} model
 * @param {(provinceId: string) => number} levelOf  the Road building's level, 0 for none or unknown
 * @returns {string[]}  path data by level (index 0 unused)
 */
export function builtRoadPaths(model, levelOf) {
  const top = SCREEN.builtRoad.length - 1;
  const d = Array.from({ length: top + 1 }, () => "");
  for (const { a, b, link } of roadLinks(model.mapData)) {
    if (link === "strait") continue;
    if (!model.ways.line(a, b)) continue;
    for (const [id, from] of [[a, 0], [b, 1]]) {
      const level = Math.min(top, levelOf(id));
      if (level > 0) d[level] += linePath(model.ways.part(a, b, from, 0.5));
    }
  }
  for (const { a, b } of coastLinks(model.mapData)) if (levelOf(a) > 0) d[Math.min(top, levelOf(a))] += linePath(model.ways.part(a, b, 0, 0.5));
  return d;
}

/** The width of a built road on screen (px), and of the light way in its middle. */
export function builtRoadWidths(level, ppu) {
  const { width, min, max, bed } = SCREEN.builtRoad[level], px = Math.min(max, Math.max(min, width * ppu));
  return { edge: px, bed: px * bed };
}

/** Markup of the built roads as an old map draws them (D-255): a firm brown line, and a paved road as two lines with light between. */
export function builtRoadMarks(model, levelOf, ppu = DEFAULT_PPU) {
  return builtRoadPaths(model, levelOf).map((d, level) => {
    if (!d) return "";
    const px = builtRoadWidths(level, ppu), line = (part, color) => (px[part] ? `<path class="built-road" data-level="${level}" data-part="${part}" d="${d}" stroke="${color}" stroke-width="${px[part].toFixed(2)}" vector-effect="non-scaling-stroke"/>` : "");
    return line("edge", PALETTE.builtRoad) + line("bed", PALETTE.roadBed);
  }).join("");
}

/**
 * Realm names for the zoomed-out map, sized for a zoom (ui/map/realmNames.js).
 * @param {ReturnType<typeof import("./realmNames.js").placeRealmNames>} names
 * @param {number} ppu
 */
export function realmNameMarks(names, ppu) {
  return names.map(({ lines, px, x, y, angle }) => {
    const size = px / ppu;
    const rows = lines.map((l, i) => `<tspan x="${x.toFixed(1)}" y="${(y + size * (0.35 + (i - (lines.length - 1) / 2) * 1.05)).toFixed(1)}">${esc(l)}</tspan>`).join("");
    return `<text font-size="${u(size)}" stroke-width="${u((SCREEN.labelHalo + 1) / ppu)}"${angle ? ` transform="rotate(${angle} ${x.toFixed(1)} ${y.toFixed(1)})"` : ""}>${rows}</text>`;
  }).join("");
}

/**
 * The fog of war over the provinces out of sight (D-211): dark, hatched, and with a heavy edge where sight ends.
 * @param {ReturnType<typeof createMapModel>} model
 * @param {(provinceId: string) => boolean} isDark
 * @param {boolean} [thin]  only the hatching and the edge: in the map modes whose colours carry a meaning
 */
export function fogMarks(model, isDark, thin = false) {
  const dark = model.provinces.filter((p) => isDark(p.id));
  if (!dark.length) return "";
  const d = dark.map((p) => ringsPath(p.polygon, model.proj)).join("");
  const edge = linesPath(model.borders.filter(({ a, b }) => b !== null && !b.startsWith("offmap:") && isDark(a) !== isDark(b)).flatMap((x) => x.lines), model.proj);
  return (thin ? "" : `<path d="${d}" fill="${PALETTE.fog}" fill-opacity="${PALETTE.fogShare}"/>`)
    + `<path d="${d}" fill="url(#fog-hatch)"/>`
    + `<path d="${edge}" fill="none" stroke="#11141a" stroke-opacity="0.38" stroke-width="${SCREEN.fogEdge}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
}

/** A five-pointed star with points 1 from its centre at (0, 0). */
const STAR_PATH = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 0.45 : 1, t = (Math.PI * i) / 5;
  return `${i ? "L" : "M"}${(r * Math.sin(t)).toFixed(3)} ${(-r * Math.cos(t)).toFixed(3)}`;
}).join("") + "Z";

/** Transform of a capital's star at a seat for its radius in map units. */
export const starTransform = (x, y, r) => `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${r.toFixed(3)})`;

/** Seat dots, capitals as stars (redrawn when a capital moves, D-098, D-169). */
export function seatMarks(model, capitals, ppu) {
  const r = seatRadii(ppu);
  return model.provinces.map((p) => {
    const [x, y] = model.proj.toXY(p.lon, p.lat);
    const at = `cx="${x.toFixed(1)}" cy="${y.toFixed(1)}"`;
    return capitals.has(p.id)
      ? `<path class="capital" data-x="${x.toFixed(1)}" data-y="${y.toFixed(1)}" d="${STAR_PATH}" transform="${starTransform(x, y, r.capital)}" fill="${PALETTE.star}" stroke="${PALETTE.ink}" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
      : `<circle class="seat" ${at} r="${u(r.seat)}" fill="${PALETTE.ink}"/>`;
  }).join("");
}

function labelMarks(model, debug, ppu) {
  const layout = layoutLabels(model.labels, ppu);
  return model.provinces.map((p) => {
    const { at } = model.labels[p.id];
    const { visible, fontUnits } = layout[p.id];
    const [x, y] = model.proj.toXY(at[0], at[1]);
    const id = debug ? `<tspan x="${x.toFixed(1)}" dy="1.15em" font-size="0.75em" font-family="monospace">${esc(p.id)}</tspan>` : "";
    return `<text data-label="${esc(p.id)}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" dy="-0.45em" font-size="${u(fontUnits)}"` +
      `${visible ? "" : ` style="display:none"`}>${esc(p.name)}${id}</text>`;
  }).join("");
}

/**
 * The whole map as one <svg> element.
 * @param {ReturnType<typeof createMapModel>} model
 * @param {import("../../engine/world.js").World} world  realm colours and terrain
 * @param {{provinces: Record<string, {owner: string}>, realms: Record<string, {capital: string|null}>}} view
 * @param {{debug?: boolean, ppu?: number}} [opts]  debug: show province ids under the names;
 *   ppu: screen px per map unit to size markers and labels for (the view updates it on zoom)
 * @returns {string}
 */
export function buildMapSvg(model, world, view, { debug = false, ppu = DEFAULT_PPU } = {}) {
  const { proj } = model;
  const ownerOf = (id) => view.provinces[id]?.owner;
  const borders = ownerBorders(model, ownerOf);
  const coast = linesPath(model.borders.filter((b) => b.b === null).flatMap((b) => b.lines), proj);
  const offMap = Object.values(model.mapData.background?.offMap ?? {}).map((rings) => ringsPath(rings, proj)).join("");
  const capitals = new Set(Object.values(view.realms ?? {}).map((r) => r.capital).filter(Boolean));
  const provinces = model.provinces.map((p) => {
    return `<use href="#shape-${esc(p.id)}" class="province" data-province="${esc(p.id)}" fill="${provinceFill(world, ownerOf(p.id))}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" class="map" viewBox="0 0 ${proj.width} ${proj.height}" preserveAspectRatio="xMidYMid meet" font-family="Almendra, Georgia, serif" role="img" aria-label="${esc(world.scenario.name ?? "Map")}">
${defs(model, ppu)}
<rect width="${proj.width}" height="${proj.height}" fill="${PALETTE.sea}"/>
<path d="${offMap}" fill="${PALETTE.offMap}" fill-rule="evenodd"/>
<path class="coast-shade" d="${coast}" fill="none" stroke="${PALETTE.seaShade}" stroke-width="${SCREEN.coastShade}" stroke-opacity="0.45" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
<g class="sea" pointer-events="none">${seaMarks(model, ppu)}</g>
<g class="provinces" fill-rule="evenodd">${provinces.join("\n")}</g>
<g class="season" pointer-events="none"></g>
<g class="edges" pointer-events="none"></g>
<image class="land" href="ui/assets/maps/${encodeURIComponent(model.mapData.id)}/land.webp" width="${proj.width}" height="${proj.height}" preserveAspectRatio="none" pointer-events="none"/>
<g class="waters" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">${waterMarks(model, PALETTE.sea)}</g>
<g class="terrain" color="${PALETTE.ink}" pointer-events="none" stroke-linecap="round" stroke-linejoin="round"></g>
<g class="fog" fill-rule="evenodd" pointer-events="none"></g>
<g fill="none" stroke="${PALETTE.ink}" stroke-linejoin="round" stroke-linecap="round" pointer-events="none" vector-effect="non-scaling-stroke">
<path class="internal-borders" d="${borders.internal}" stroke-width="${SCREEN.internalBorder}" stroke-opacity="0.5" stroke-dasharray="3 2.5" vector-effect="non-scaling-stroke"/>
<path class="coast" d="${coast}" stroke-width="${SCREEN.coast}" vector-effect="non-scaling-stroke"/>
<path class="realm-borders" d="${borders.realm}" stroke="${PALETTE.realmLine}" stroke-width="${SCREEN.realmBorder}" vector-effect="non-scaling-stroke"/>
</g>
<g class="roads" fill="none" stroke="${PALETTE.ink}" stroke-opacity="0.58" stroke-width="${SCREEN.road}" stroke-linecap="round" pointer-events="none">${roadMarks(model)}</g>
<g class="built-roads" fill="none" stroke-linecap="butt" stroke-linejoin="round" pointer-events="none"></g>
<g class="bridges" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"></g>
<g class="border-forts" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"></g>
<g class="trade-ways" fill="none" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"></g>
<g class="water-names" fill="#2f5d62" text-anchor="middle" font-style="italic" pointer-events="none" stroke="${PALETTE.parchment}" stroke-width="1" stroke-opacity="0.55" paint-order="stroke" stroke-linejoin="round" visibility="hidden"></g>
<g class="sea-labels" pointer-events="none">${seaNameMarks(model, ppu)}</g>
<g class="ports" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"></g>
<g class="towns" stroke-linejoin="round" pointer-events="none"></g>
<g class="battlefields" stroke-linecap="round" pointer-events="none"></g>
<g class="seats" pointer-events="none">${seatMarks(model, capitals, ppu)}</g>
<g class="labels" fill="${PALETTE.ink}" text-anchor="middle" pointer-events="none" stroke="${PALETTE.parchment}" stroke-width="${u(SCREEN.labelHalo / ppu)}" stroke-opacity="0.85" paint-order="stroke" stroke-linejoin="round">${labelMarks(model, debug, ppu)}</g>
<g class="badges" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"></g>
<g class="realm-names" fill="${PALETTE.ink}" text-anchor="middle" font-weight="bold" pointer-events="none" stroke="${PALETTE.parchment}" stroke-opacity="0.65" paint-order="stroke" stroke-linejoin="round" visibility="hidden"></g>
<rect class="frame" width="${proj.width}" height="${proj.height}" fill="none" stroke="${PALETTE.ink}" stroke-width="${SCREEN.frame}" vector-effect="non-scaling-stroke" pointer-events="none"/>
</svg>`;
}

/**
 * The overlay layer (D-083): everything that moves or changes often, above the base map and with
 * the same viewBox. Hover and selection outlines (they reuse the base map's province shapes),
 * route lines and army markers (ui/map/armies.js). It holds few elements, so redrawing it every
 * frame is cheap, and changes in it never repaint the base map.
 * @param {ReturnType<typeof createMapModel>} model
 */
export function buildOverlaySvg(model) {
  const { proj } = model;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="map-overlay" viewBox="0 0 ${proj.width} ${proj.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" font-family="Almendra, Georgia, serif">
<g class="highlight" fill="none" stroke-linejoin="round">
<use class="hover-mark" visibility="hidden" stroke="${PALETTE.hover}" stroke-width="${SCREEN.hover}" vector-effect="non-scaling-stroke"/>
<use class="select-mark" visibility="hidden" stroke="${PALETTE.select}" stroke-width="${SCREEN.select}" vector-effect="non-scaling-stroke"/>
</g>
<g class="routes" fill="none" stroke="${PALETTE.ink}" stroke-linecap="round" stroke-linejoin="round"></g>
<g class="armies"></g>
<g class="battles"></g>
<path class="lasso" visibility="hidden" fill="${PALETTE.select}" fill-opacity="0.18" stroke="${PALETTE.select}" stroke-width="2.5" stroke-dasharray="6 4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
</svg>`;
}
