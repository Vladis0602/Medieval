// The sea on the map (D-185): the names of its zones, the lanes between them, and the ways the
// player's own trade goes. Pure markup and path data on the base map (D-083): lanes never change
// during a match, and the trade ways only when a contract starts, ends or finds another way.
// Every coast is joined to its seas by a dashed line from a point on the shore (D-220; ports.js draws the icon there).

import { overlap } from "./realmNames.js";
import { linesPath } from "./geometry.js";

export const SEA_INK = "#2f5f6b";
/** Sizes on screen (CSS px). */
export const SEA_SCREEN = Object.freeze({ lane: 1.9, shore: 1.3, node: 3.4, nameSize: 13, halo: 3, way: 4.6, wayCore: 2.4 });

const point = (z) => [z.lon, z.lat];

/** Every lane as polylines [lon, lat], from its zone `a` to its zone `b`. One that leaves the map comes in pieces. */
function laneLines(seas) {
  const zones = Object.fromEntries(seas.zones.map((z) => [z.id, z]));
  return seas.links.map((l) => ({ a: l.a, b: l.b, lines: l.stubs ?? [[point(zones[l.a]), ...(l.via ?? []), point(zones[l.b])]] }));
}

/** The lane between two neighbouring zones, from `a` to `b` [lon, lat]. */
export function laneBetween(seas, a, b) {
  const lane = laneLines(seas).find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  const line = lane?.lines.length === 1 ? lane.lines[0] : [a, b].map((id) => point(seas.zones.find((z) => z.id === id)));
  return lane?.a === b ? [...line].reverse() : line;
}

/**
 * The way from a town to the point of a sea zone, [lon, lat], in its two parts: over land to the shore, and over
 * water from there. For a map without `shores` (tools/build_shores.py) straight from the town.
 */
export function shoreParts(mapData, pid, zoneId) {
  const p = mapData.provinces.find((x) => x.id === pid), z = mapData.seas.zones.find((x) => x.id === zoneId);
  const shore = mapData.seas.shores?.[`${pid}|${zoneId}`];
  return shore ? { land: [point(p), ...(shore.land ?? []), shore.at], sea: [shore.at, ...(shore.via ?? []), point(z)] } : { land: [point(p)], sea: [point(p), point(z)] };
}
/** Both parts as one line. */
export const shoreLine = (mapData, pid, zoneId) => { const { land, sea } = shoreParts(mapData, pid, zoneId); return [...land, ...sea.slice(1)]; };

/** The dashed lines from every shore to its seas, as path data; "" without shores. */
const shoreWays = ({ mapData, proj }) => linesPath(mapData.seas.zones.flatMap((z) => (z.coasts ?? []).filter((pid) => mapData.seas.shores?.[`${pid}|${z.id}`]).map((pid) => shoreParts(mapData, pid, z.id).sea)), proj);

/** Where the first line of a name may go, in lines from its zone's point: above it, on it, below it (fleets lie there), further up, further down. */
const NAME_SPOTS = (n) => [-0.55 - (n - 1), 0.35 - (n - 1) / 2, 1.25, -1.6 - (n - 1), 2.3];
/** The rest only to get out of the way of port icons (clearSeaNames). */
const FIRST_SPOTS = 3;
/** The zooms (px per map unit) at which names should be clear of land, and the rough width of a letter (em). */
const NAME_ZOOMS = [0.9, 1.6], LETTER = 0.45;
/** The places for a name, the one where the least of it is over land first. */
function nameTops(model, x, y, lines) {
  const covered = (top) => NAME_ZOOMS.reduce((sum, ppu) => {
    const em = SEA_SCREEN.nameSize / ppu;
    return sum + lines.reduce((s, text, i) => s + [-0.5, -0.25, 0, 0.25, 0.5].filter((f) => model.hitTest(...model.proj.toLonLat(x + f * text.length * LETTER * em, y + (top + i - 0.3) * em))).length, 0);
  }, 0);
  const spots = NAME_SPOTS(lines.length).map((top, i) => ({ top, far: i >= FIRST_SPOTS, land: covered(top) }));
  return spots.sort((a, b) => Number(a.far) - Number(b.far) || a.land - b.land).map((s) => s.top);
}

/** Lanes, shore lines and points of the sea zones; "" for a map without any. */
export function seaMarks(model, ppu) {
  const { seas } = model.mapData;
  if (!seas) return "";
  const d = linesPath(laneLines(seas).flatMap((l) => l.lines), model.proj);
  const line = (cls, path, width, extra) => `<path class="${cls}" d="${path}" fill="none" stroke="${SEA_INK}" stroke-width="${width}" ${extra} stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  // The points where the lanes meet: a line of no length with round ends is a dot that keeps its size.
  const nodes = seas.zones.map((z) => { const [x, y] = model.proj.toXY(z.lon, z.lat); return `M${x.toFixed(1)} ${y.toFixed(1)}h0`; }).join("");
  return line("shore-ways", shoreWays(model), SEA_SCREEN.shore, 'stroke-opacity="0.6" stroke-dasharray="5 4"') + line("lanes", d, SEA_SCREEN.lane, 'stroke-opacity="0.7" stroke-linecap="round"') +
    line("sea-nodes", nodes, SEA_SCREEN.node * 2, 'stroke-linecap="round"');
}

/** The names of the sea zones; they lie above the land, for most seas are narrow (D-220). */
export function seaNameMarks(model, ppu) {
  const { seas } = model.mapData;
  if (!seas) return "";
  const names = seas.zones.map((z) => {
    const [x, y] = model.proj.toXY(z.lon, z.lat);
    // In two lines where there are two words: most seas are narrow.
    const words = z.name.replace(/&/g, "&amp;").replace(/</g, "&lt;").split(" ");
    const lines = words.length > 1 ? [words.slice(0, -1).join(" "), words.at(-1)] : words;
    const tops = nameTops(model, x, y, lines), top = tops[0];
    return `<text data-tops="${tops}" data-dx="0" data-box="${[x.toFixed(1), y.toFixed(1), top, Math.max(...lines.map((l) => l.length)), lines.length]}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${lines.map((t, i) => `<tspan x="0" dy="${i ? 1 : top}em">${t}</tspan>`).join("")}</text>`;
  }).join("");
  return `<g class="sea-names" fill="${SEA_INK}" font-style="italic" text-anchor="middle" stroke="#b8c9c2" stroke-opacity="0.9" paint-order="stroke" stroke-linejoin="round" ${seaNameSize(ppu)}>${names}</g>`;
}

/** The room a sea name takes at `ppu`, from its data-box, moved `dx` em to the side: [x0, y0, x1, y1] in map units. */
function seaNameBox(data, ppu, dx = 0) {
  const [x, y, top, letters, lines] = data.split(",").map(Number);
  const em = SEA_SCREEN.nameSize / ppu, half = letters * LETTER * em / 2;
  return [x + dx * em - half, y + (top - 0.8) * em, x + dx * em + half, y + (top + lines - 0.8) * em];
}

/** Places beside a zone's point, in lines up or down from the middle: for a strait with no room above or below. */
const BESIDE = [0, -1.2, 1.2, -2.4, 2.4], BESIDE_GAP = 0.8;

/**
 * Moves the names of the seas out from under the port icons (D-226): each to the first of its places where no
 * icon lies on it at this zoom, or where the fewest do.
 * @param {Element|null} group  g.sea-names
 * @param {{x: number, y: number}[]} marks  the icons on the map now
 * @param {number} radius  of an icon, px on screen
 */
export function clearSeaNames(group, marks, radius, ppu) {
  for (const el of /** @type {Iterable<any>} */ (group?.children ?? [])) {
    const [x, y, now, letters, lines] = el.dataset.box.split(",").map(Number);
    const side = letters * LETTER / 2 + BESIDE_GAP, middle = NAME_SPOTS(lines)[1];
    const spots = [...el.dataset.tops.split(",").map((t) => [Number(t), 0]), ...BESIDE.flatMap((d) => [[middle + d, side], [middle + d, -side]])];
    const [top, dx] = clearSpot(spots, ([t, d]) => seaNameBox([x, y, t, letters, lines].join(), ppu, d), marks, radius / ppu);
    if (top === now && dx === Number(el.dataset.dx)) continue;
    el.dataset.box = [x, y, top, letters, lines].join();
    el.dataset.dx = dx;
    el.firstElementChild.setAttribute("dy", `${top}em`);
    for (const row of el.children) row.setAttribute("x", dx ? `${dx}em` : "0");
  }
}

/** The first of `spots` whose box is touched by the fewest marks with radius `r` (map units). */
export function clearSpot(spots, boxAt, marks, r) {
  let best = spots[0], fewest = Infinity;
  for (const spot of spots) {
    const [x0, y0, x1, y1] = boxAt(spot);
    const n = marks.filter((m) => m.x > x0 - r && m.x < x1 + r && m.y > y0 - r && m.y < y1 + r).length;
    if (n < fewest) { best = spot; fewest = n; }
    if (!n) break;
  }
  return best;
}

/** Below this zoom (px per map unit) there is no room for the names of the seas. */
export const SEA_NAMES_PPU = 0.5;

/** A sea's name gives way to a realm's (D-224): hide those under one of the `boxes`, show the rest. */
export function hideSeaNames(group, boxes, ppu) {
  for (const el of group?.children ?? []) {
    const display = boxes.length && boxes.some((b) => overlap(b, seaNameBox(el.dataset.box, ppu, Number(el.dataset.dx)))) ? "none" : "";
    if (el.style.display !== display) el.style.display = display;
  }
}

/** Font size and halo of the sea names at `ppu`, by attribute. */
export const seaNameSizes = (ppu) => ({ "font-size": (SEA_SCREEN.nameSize / ppu).toFixed(2), "stroke-width": (SEA_SCREEN.halo / ppu).toFixed(2) });
/** The same as markup. */
const seaNameSize = (ppu) => `font-size="${(SEA_SCREEN.nameSize / ppu).toFixed(2)}" stroke-width="${(SEA_SCREEN.halo / ppu).toFixed(2)}"`;

/**
 * The ways one realm's contracts go now, as path data: along the roads on land (D-204), along the lanes at sea.
 * Each stretch is drawn once, however many contracts use it. A straight road has a `ways` entry without `via`.
 * @param {ReturnType<typeof import("./mapSvg.js").createMapModel>} model
 * @param {any} state  the player's view
 * @param {string|null} realmId
 */
export function tradeWays(model, state, realmId) {
  const { seas, provinces, ways = {} } = model.mapData;
  const seat = Object.fromEntries(provinces.map((p) => [p.id, point(p)]));
  const lanes = seas ? laneLines(seas) : [];
  const drawn = new Map();
  const add = (a, b, lines) => { const key = a < b ? `${a}|${b}` : `${b}|${a}`; if (!drawn.has(key)) drawn.set(key, lines); };
  for (const t of Object.values(state.trades ?? {})) {
    if (!t.route?.lanes || t.suspended !== null || (t.from !== realmId && t.to !== realmId)) continue;
    const { path, sea, lanes: zonesOf } = t.route;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const leg = sea.findIndex(([x, y]) => x === a && y === b);
      if (leg < 0) { add(a, b, [[seat[a], ...(ways[`${a}|${b}`]?.via ?? ways[`${b}|${a}`]?.via?.toReversed() ?? []), seat[b]]]); continue; }
      const zs = zonesOf[leg];
      add(a, zs[0], [shoreLine(model.mapData, a, zs[0])]);
      for (let k = 1; k < zs.length; k++) add(zs[k - 1], zs[k], lanes.find((l) => (l.a === zs[k - 1] && l.b === zs[k]) || (l.b === zs[k - 1] && l.a === zs[k]))?.lines ?? []);
      add(zs.at(-1), b, [shoreLine(model.mapData, b, zs.at(-1))]);
    }
  }
  return linesPath([...drawn.values()].flat(), model.proj);
}

/** Markup of the trade ways: a dark edge and a bright core. */
export function tradeWayMarks(d) {
  if (!d) return "";
  const line = (color, width, dash) => `<path d="${d}" stroke="${color}" stroke-width="${width}"${dash} vector-effect="non-scaling-stroke"/>`;
  return line("#3b2f1e", SEA_SCREEN.way, "") + line("#f2c230", SEA_SCREEN.wayCore, "");
}
