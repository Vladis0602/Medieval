// Builds the map as SVG markup: parchment style, realm colours, province and realm borders,
// coasts and terrain hints. Pure (returns strings), so it is tested in Node; ui/map/mapView.js
// puts it on the page and handles input.
//
// The map reads ownership from a *view* of the game state. Today that is the full state; from M9
// it will be visibleState(state, playerId), and nothing here needs to change.

import { createProjection, frameOf } from "./projection.js";
import { bordersOf, createHitTester, labelPoint, linesPath, ringArea, ringsPath } from "./geometry.js";

/** Parchment palette (docs/wireframes/). Visual only: no game numbers live here. */
export const PALETTE = Object.freeze({
  parchment: "#efe3c8",
  sea: "#b8c9c2",
  seaShade: "#8fa9a3",
  offMap: "#e0d4b6",
  ink: "#3b2f1e",
  neutral: "#b9ae95", // minors and realms without a colour
  tintShare: 0.5, // how much of the realm colour shows over the parchment
  select: "#c9a227",
  hover: "#fffaf0",
});

/**
 * Terrain hint patterns: light ink marks over the realm colour. Unknown terrains get none, so a
 * new terrain type still renders (CLAUDE.md: new terrains need tables, not code).
 */
const TERRAIN_PATTERNS = {
  forest: `<circle cx="7" cy="7" r="3"/><path d="M7 10v4"/><circle cx="21" cy="20" r="3"/><path d="M21 23v4"/>`,
  hills: `<path d="M3 11q5-6 10 0"/><path d="M16 24q5-6 10 0"/>`,
  mountains: `<path d="M2 13l5-8 5 8"/><path d="M15 26l5-8 5 8"/>`,
  marsh: `<path d="M3 8h8M5 11h5"/><path d="M17 21h8M19 24h5"/>`,
  steppe: `<path d="M5 9l1-3 1 3M19 22l1-3 1 3"/>`,
};
const PATTERN_SIZE = 28;

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Mix two #rrggbb colours: share of `a`, rest of `b`. */
export function mixColor(a, b, share) {
  const ch = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) * share + ch(b, i) * (1 - share)));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Fill colour of a province owned by `owner`.
 * @param {import("../../engine/world.js").World} world
 * @param {string} owner
 */
export function provinceFill(world, owner) {
  const c = world.realms[owner]?.color;
  return mixColor(HEX.test(c ?? "") ? c : PALETTE.neutral, PALETTE.parchment, PALETTE.tintShare);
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
    labels[p.id] = { at: labelPoint(p), size: Math.min(13, Math.max(7.5, Math.sqrt(area) / 9)) };
  }
  return { mapData, proj, provinces, borders: bordersOf(mapData), hitTest: createHitTester(mapData), labels };
}

/**
 * Border path data for the current owners: realm borders (different owners, or a province against
 * off-map land) and internal province borders (same owner). Coasts never change and are drawn once.
 * @param {ReturnType<typeof createMapModel>} model
 * @param {(provinceId: string) => string|undefined} ownerOf
 */
export function ownerBorders(model, ownerOf) {
  const realm = [];
  const internal = [];
  for (const { a, b, lines } of model.borders) {
    if (b === null) continue;
    const same = !b.startsWith("offmap:") && ownerOf(a) === ownerOf(b);
    (same ? internal : realm).push(...lines);
  }
  return { realm: linesPath(realm, model.proj), internal: linesPath(internal, model.proj) };
}

function defs(model) {
  const pats = Object.entries(TERRAIN_PATTERNS).map(([t, marks]) =>
    `<pattern id="terrain-${t}" patternUnits="userSpaceOnUse" width="${PATTERN_SIZE}" height="${PATTERN_SIZE}">` +
    `<g fill="none" stroke="${PALETTE.ink}" stroke-opacity="0.32" stroke-width="0.9" stroke-linecap="round">${marks}</g></pattern>`);
  const shapes = model.provinces.map((p) => `<path id="shape-${esc(p.id)}" d="${ringsPath(p.polygon, model.proj)}"/>`);
  return `<defs>${pats.join("")}
<filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9 0.6" numOctaves="2" seed="7"/>` +
    `<feColorMatrix values="0 0 0 0 0.23  0 0 0 0 0.18  0 0 0 0 0.12  0 0 0 0.22 -0.06"/></filter>
${shapes.join("\n")}</defs>`;
}

function seatMarks(model, capitals) {
  return model.provinces.map((p) => {
    const [x, y] = model.proj.toXY(p.lon, p.lat);
    const at = `cx="${x.toFixed(1)}" cy="${y.toFixed(1)}"`;
    return capitals.has(p.id)
      ? `<circle ${at} r="4.2" fill="${PALETTE.parchment}" stroke="${PALETTE.ink}" stroke-width="1.4"/><circle ${at} r="1.6" fill="${PALETTE.ink}"/>`
      : `<circle ${at} r="2" fill="${PALETTE.ink}"/>`;
  }).join("");
}

function labelMarks(model, debug) {
  return model.provinces.map((p) => {
    const { at, size } = model.labels[p.id];
    const [x, y] = model.proj.toXY(at[0], at[1]);
    const pos = `x="${x.toFixed(1)}" y="${(y - 5).toFixed(1)}"`;
    const id = debug ? `<tspan x="${x.toFixed(1)}" dy="${(size * 1.1).toFixed(1)}" font-size="${(size * 0.75).toFixed(1)}" font-family="monospace">${esc(p.id)}</tspan>` : "";
    return `<text ${pos} font-size="${size.toFixed(1)}">${esc(p.name)}${id}</text>`;
  }).join("");
}

/**
 * The whole map as one <svg> element.
 * @param {ReturnType<typeof createMapModel>} model
 * @param {import("../../engine/world.js").World} world  realm colours and terrain
 * @param {{provinces: Record<string, {owner: string}>, realms: Record<string, {capital: string|null}>}} view
 * @param {{debug?: boolean}} [opts]  debug: show province ids under the names
 * @returns {string}
 */
export function buildMapSvg(model, world, view, { debug = false } = {}) {
  const { proj } = model;
  const ownerOf = (id) => view.provinces[id]?.owner;
  const borders = ownerBorders(model, ownerOf);
  const coast = linesPath(model.borders.filter((b) => b.b === null).flatMap((b) => b.lines), proj);
  const offMap = Object.values(model.mapData.background?.offMap ?? {}).map((rings) => ringsPath(rings, proj)).join("");
  const capitals = new Set(Object.values(view.realms ?? {}).map((r) => r.capital).filter(Boolean));
  const provinces = model.provinces.map((p) => {
    const terrain = world.provinces[p.id]?.terrain;
    const hint = TERRAIN_PATTERNS[terrain] ? `<use href="#shape-${esc(p.id)}" class="terrain" fill="url(#terrain-${terrain})"/>` : "";
    return `<use href="#shape-${esc(p.id)}" class="province" data-province="${esc(p.id)}" fill="${provinceFill(world, ownerOf(p.id))}"/>${hint}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" class="map" viewBox="0 0 ${proj.width} ${proj.height}" preserveAspectRatio="xMidYMid meet" font-family="Georgia, 'Times New Roman', serif" role="img" aria-label="${esc(world.scenario.name ?? "Map")}">
${defs(model)}
<rect width="${proj.width}" height="${proj.height}" fill="${PALETTE.sea}"/>
<path d="${offMap}" fill="${PALETTE.offMap}" fill-rule="evenodd"/>
<path class="coast-shade" d="${coast}" fill="none" stroke="${PALETTE.seaShade}" stroke-width="7" stroke-opacity="0.45" stroke-linejoin="round"/>
<g class="provinces" fill-rule="evenodd">${provinces.join("\n")}</g>
<g fill="none" stroke="${PALETTE.ink}" stroke-linejoin="round" stroke-linecap="round" pointer-events="none">
<path class="internal-borders" d="${borders.internal}" stroke-width="0.7" stroke-opacity="0.45" stroke-dasharray="3 2.5"/>
<path class="coast" d="${coast}" stroke-width="1.2"/>
<path class="realm-borders" d="${borders.realm}" stroke-width="1.9"/>
</g>
<g class="highlight" fill="none" pointer-events="none" stroke-linejoin="round">
<use class="hover-mark" visibility="hidden" stroke="${PALETTE.hover}" stroke-width="2.5"/>
<use class="select-mark" visibility="hidden" stroke="${PALETTE.select}" stroke-width="3"/>
</g>
<g class="seats" pointer-events="none">${seatMarks(model, capitals)}</g>
<g class="labels" fill="${PALETTE.ink}" text-anchor="middle" pointer-events="none" stroke="${PALETTE.parchment}" stroke-width="2.6" stroke-opacity="0.75" paint-order="stroke" stroke-linejoin="round">${labelMarks(model, debug)}</g>
<rect class="paper" width="${proj.width}" height="${proj.height}" filter="url(#paper)" pointer-events="none"/>
<rect width="${proj.width}" height="${proj.height}" fill="none" stroke="${PALETTE.ink}" stroke-width="3" pointer-events="none"/>
</svg>`;
}
