// Realm names over their lands when the map is zoomed out (M5.5, U8, D-110). A name lies inside its realm's
// borders, as large as fits, turned where the land is long and narrow (D-255). Pure: no DOM.
import { shortRealmName } from "../format.js";
import { MARKER } from "./armies.js";
import { CELL, createLandGrid, SEA } from "./landGrid.js";

/** On-screen size range (px) of a realm's name. */
export const REALM_NAME_PX = Object.freeze({ min: 9, max: 46 });
/** The player's own realm is named at this size at least, even where it needs more room than its land has. */
const OWN_MIN = 11;
/** Average glyph width as a share of the font size (Almendra bold), and the height of a line. */
const GLYPH_WIDTH = 0.52, LINE = 1.05;
/** The turns tried (degrees), and how much smaller than level a name turned upright may count. */
const TURNS = [0, -15, 15, -30, 30, -45, 45, -60, 60, -75, 75, -90], TURN_COST = 0.35;
/** How much of a name may lie on other land, and on water: across a strait, over a bay. Water counts less than land. */
const MOST_FOREIGN = 0.05, MOST_WATER = 0.4, WATER_COST = 0.7;
/** Middles tried: a grid over the realm of about so many points, but no finer than this step (map units). Sizes tried:
 *  up to this one (map units), and how exactly. */
const POINTS = 260, STEP = 9, LARGEST = 90, EXACT = 1.1;
/** Places kept for each realm: at least this share of the largest, and so many in every square of the map (its side in
 *  map units), so that there is one off the shields at every zoom. */
const KEEP_SHARE = 0.35, KEEP = 3, SQUARE = 24;

/** One line, and every way to break the name into two. */
function wordings(name) {
  const words = name.split(" ");
  return [[name], ...words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")])];
}
const wide = (lines) => Math.max(...lines.map((l) => l.length)) * GLYPH_WIDTH;

/** What a realm sees on the map: @typedef {{columns: number, rows: number, kinds: Uint8Array}} Ground  each cell 2 its own land, 1 water, 0 anything else */
const kindAt = ({ columns, rows, kinds }, x, y) => {
  const c = Math.floor(x / CELL), r = Math.floor(y / CELL);
  return c < 0 || r < 0 || c >= columns || r >= rows ? 0 : kinds[r * columns + c];
};

/** How a name of a size lies: the share on water, or -1 when too much of it is not on the realm's own land. */
function lies(ground, x, y, w, h, cos, sin) {
  const across = Math.max(4, Math.min(14, Math.ceil(w / CELL / 1.3))), down = Math.max(2, Math.min(4, Math.ceil(h / CELL / 1.3))), all = (across + 1) * (down + 1);
  const mostForeign = all * MOST_FOREIGN, mostWater = all * MOST_WATER;
  let foreign = 0, water = 0;
  for (let i = 0; i <= across; i++) {
    const side = i & 1 ? across - (i >> 1) : i >> 1, u = (side / across - 0.5) * w; // from both ends inwards: they are the first to stick out
    for (let j = 0; j <= down; j++) {
      const v = (j / down - 0.5) * h, k = kindAt(ground, x + u * cos - v * sin, y + u * sin + v * cos);
      if (k === 0) { if (++foreign > mostForeign) return -1; } else if (k === 1 && ++water > mostWater) return -1;
    }
  }
  return water / all;
}

/**
 * The places where a name fits, best first.
 * @param {string} name
 * @param {Ground} ground
 * @param {[number, number, number, number]} box  around the realm's land
 * @returns {{x: number, y: number, angle: number, lines: string[], size: number, worth: number}[]}  size: of the font, in map units
 */
export function namePlaces(name, ground, [x0, y0, x1, y1]) {
  const found = [], step = Math.max(STEP, Math.sqrt(((x1 - x0) * (y1 - y0)) / POINTS));
  let best = 0;
  for (const angle of TURNS) {
    const cos = Math.cos((angle * Math.PI) / 180), sin = Math.sin((angle * Math.PI) / 180), level = 1 - (TURN_COST * Math.abs(angle)) / 90;
    for (const lines of wordings(name)) {
      const w = wide(lines), h = lines.length * LINE;
      const fits = (x, y, size) => lies(ground, x, y, w * size, h * size, cos, sin);
      for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
        if (kindAt(ground, x, y) === 0) continue;
        let low = Math.max(4, (best * KEEP_SHARE) / level), water = fits(x, y, low), high = LARGEST;
        if (water < 0) continue;
        while (high / low > EXACT) {
          const mid = Math.sqrt(high * low), wet = fits(x, y, mid);
          if (wet < 0) high = mid; else { low = mid; water = wet; }
        }
        const worth = low * level * (1 - WATER_COST * water);
        best = Math.max(best, worth);
        if (worth >= best * KEEP_SHARE) found.push({ x, y, angle, lines, size: low, worth });
      }
    }
  }
  const kept = new Map();
  return found.filter((p) => p.worth >= best * KEEP_SHARE).sort((a, b) => b.worth - a.worth).filter((p) => {
    const square = `${Math.floor(p.x / SQUARE)}|${Math.floor(p.y / SQUARE)}`, n = kept.get(square) ?? 0;
    kept.set(square, n + 1);
    return n < KEEP;
  });
}

/** By map data (the start screen and the match draw the same one): its grid, and the places found for each realm with the land it had, so only a realm that won or lost land is worked out anew. */
const known = new WeakMap();
const memoryOf = (model) => { const { mapData } = model; if (!known.has(mapData)) known.set(mapData, { grid: createLandGrid(model), places: new Map() }); return known.get(mapData); };

/**
 * Where each major realm's name can go, whatever the zoom.
 * @param {ReturnType<typeof import("./mapSvg.js").createMapModel>} model
 * @param {any} world
 * @param {(pid: string) => string|undefined} ownerOf
 * @param {(realm: string) => string|null|undefined} [capitalOf]  its star stands there: the name keeps clear of it
 * @returns {{realm: string, name: string, capital: [number, number]|null, places: ReturnType<typeof namePlaces>}[]}
 */
export function realmNameSpots(model, world, ownerOf, capitalOf = () => null) {
  const { grid, places } = memoryOf(model), lands = new Map();
  model.provinces.forEach((p, i) => {
    const owner = ownerOf(p.id);
    if (!owner || !world.realms[owner] || world.realms[owner].minor) return;
    if (!lands.has(owner)) lands.set(owner, { own: new Set(), box: [Infinity, Infinity, -Infinity, -Infinity] });
    const { own, box } = lands.get(owner);
    own.add(i);
    for (const [lon, lat] of p.polygon.flat()) {
      const [x, y] = model.proj.toXY(lon, lat);
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
  });
  return [...lands].map(([realm, { own, box }]) => {
    const name = shortRealmName(world.realms[realm].name), seat = world.provinces[capitalOf(realm)];
    const key = `${name}|${[...own]}`;
    if (places.get(realm)?.key !== key) {
      const kinds = Uint8Array.from(grid.cells, (c) => (own.has(c) ? 2 : c === SEA ? 1 : 0));
      places.set(realm, { key, found: namePlaces(name, { ...grid, kinds }, box) });
    }
    return { realm, name, capital: seat ? model.proj.toXY(seat.lon, seat.lat) : null, places: places.get(realm).found };
  });
}

/** Room on screen (px): half the width of a shield, and half that of a capital's star. */
const SHIELD_SIDE = MARKER.width / 2 + 2, STAR_ROOM = 9;
/** A name hidden more than this is left out: the shield over it tells whose land it is. */
const MOST_HIDDEN = 0.15;
/** What a name loses for each share of it that is hidden, against one of the same size in the clear. */
const HIDDEN_COST = 4;

/** Do two boxes on the map touch? Each is [x0, y0, x1, y1]. */
export const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** The area two boxes share. */
const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** The boxes a name covers: a row of squares, also when it is turned. */
export function boxesOf({ x, y, angle, lines }, size) {
  const w = wide(lines) * size, h = lines.length * LINE * size, n = Math.max(1, Math.round(w / h)), side = w / n;
  const cos = Math.cos((angle * Math.PI) / 180), sin = Math.sin((angle * Math.PI) / 180);
  const a = Math.abs(cos) * side + Math.abs(sin) * h, b = Math.abs(sin) * side + Math.abs(cos) * h, trim = angle % 90 ? 0.8 : 1; // the corners of turned squares are empty
  return Array.from({ length: n }, (_, i) => {
    const d = ((i + 0.5) / n - 0.5) * w, cx = x + d * cos, cy = y + d * sin;
    return [cx - (a * trim) / 2, cy - (b * trim) / 2, cx + (a * trim) / 2, cy + (b * trim) / 2];
  });
}

/**
 * The names at a zoom: each at its best place, none on another (the player's first, then the largest), and clear of
 * the shields, which lie over them (D-246). A realm whose name could not be read inside its borders goes without.
 * @param {ReturnType<typeof realmNameSpots>} spots
 * @param {number} ppu  screen px per map unit
 * @param {{width: number, height: number}} [frame]  the map: names stay inside
 * @param {{shields?: [number, number][], first?: string|null}} [o]  shields: the tips of the shields in sight; first: the player's realm
 * @returns {{realm: string, lines: string[], px: number, x: number, y: number, angle: number, boxes: number[][]}[]}  x, y and boxes in map units
 */
export function placeRealmNames(spots, ppu, frame, { shields = [], first = null } = {}) {
  const marks = [
    ...shields.map(([x, y]) => [x - SHIELD_SIDE / ppu, y - (MARKER.height + 2) / ppu, x + SHIELD_SIDE / ppu, y]),
    ...spots.filter((s) => s.capital).map(({ capital: [x, y] }) => [x - STAR_ROOM / ppu, y - STAR_ROOM / ppu, x + STAR_ROOM / ppu, y + STAR_ROOM / ppu]),
  ];
  const worth = (s) => s.places[0]?.worth ?? 0, placed = [];
  const order = spots.filter((s) => s.places.length).sort((a, b) => Number(b.realm === first) - Number(a.realm === first) || worth(b) - worth(a) || (a.realm < b.realm ? -1 : 1));
  for (const s of order) {
    const taken = placed.flatMap((p) => p.boxes), found = bestPlace(s.places, s.realm === first ? OWN_MIN : REALM_NAME_PX.min, s.realm === first, ppu, frame, taken, marks);
    if (found) placed.push({ realm: s.realm, ...found });
  }
  return placed;
}

/** The place that counts most at this zoom, whole or a little smaller; null when there is none. */
function bestPlace(places, min, always, ppu, frame, taken, marks) {
  let best = null, most = 0;
  for (const p of places) for (const share of [1, 0.75]) {
    const fit = Math.min(REALM_NAME_PX.max, p.size * ppu) * share;
    if (fit < min && !(always && share === 1)) continue;
    const px = Math.max(min, fit), value = px * (p.worth / p.size);
    if (value <= most) continue;
    const boxes = boxesOf(p, px / ppu);
    if (frame && boxes.some((b) => b[0] < 0 || b[1] < 0 || b[2] > frame.width || b[3] > frame.height)) continue;
    if (boxes.some((b) => taken.some((t) => overlap(t, b)))) continue;
    const area = boxes.reduce((sum, b) => sum + shared(b, b), 0), hidden = boxes.reduce((sum, b) => sum + marks.reduce((t, m) => t + shared(m, b), 0), 0) / area;
    if (hidden > MOST_HIDDEN || value * (1 - HIDDEN_COST * hidden) <= most) continue;
    most = value * (1 - HIDDEN_COST * hidden);
    best = { lines: p.lines, px, x: p.x, y: p.y, angle: p.angle, boxes };
  }
  return best;
}
