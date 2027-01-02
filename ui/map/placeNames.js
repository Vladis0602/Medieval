// Where province names and the marks under them go (D-261), so that nothing written or drawn lies on something
// else. What comes first: towns with their walls, then province names, then coins and tiles (badges.js); names
// of rivers and lakes (waters.js) take what is left. A name that finds no free spot at a zoom waits for the next.
// Towns never move, and a name moves only with the zoom, never while the game runs. Pure: no DOM.

import { insideTest } from "./geometry.js";
import { layoutLabels, textWidth } from "./labels.js";
import { BADGE, layoutBadges } from "./badges.js";
import { PORT_MARK } from "./ports.js";
import { TOWN_BOX, TOWN_STAR, townScale, TOWNS_PPU } from "./towns.js";

/** @typedef {[number, number, number, number]} Box  x0 y0 x1 y1, in px */

const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const hitsAny = (box, others) => { for (const o of others) if (hits(box, o)) return true; return false; };
const area = (a) => (a[2] - a[0]) * (a[3] - a[1]);
const around = (x, y, [x0, y0, x1, y1]) => /** @type {Box} */ ([x + x0, y + y0, x + x1, y + y1]);

/** Size of the seat dots and of the stars of capitals from afar (px). */
const DOT = 3, STAR = 6.5;
/** An army stands above its town, so names had better not (px around the town). */
const ARMY = /** @type {Box} */ ([-15, -48, 15, -12]);
/** What a coin and a fort need under a name (px around the name's point): kept free if possible. */
const COIN_ROOM = /** @type {Box} */ ([-21, 2, 21, 24]);
/** Farthest things that can touch a name (px). */
const REACH = 170;
/** A name never meets the name or town of a province whose usual places for both are farther away than this (px). */
const APART = 360;
/** How bad it is to lie on something, as a share of the name covered; and to stand off from the middle (per px). */
const COST = { port: 3, army: 1, garrison: 3, coin: 0.6, out: 2, away: 0.006 };

/** The box of a name around its point: the text stands above it (mapSvg.js labelMarks). */
export const nameBox = (x, y, width, font) => /** @type {Box} */ ([x - width / 2 - 1, y - 1.2 * font, x + width / 2 + 1, y - 0.2 * font]);

/** Spots to try for a name, as steps from its usual one: rings around it. */
const RINGS = [[0, 0], ...[10, 20, 32, 46, 62].flatMap((r) => Array.from({ length: 12 }, (_, i) => [r * 1.3 * Math.cos((i * Math.PI) / 6), r * Math.sin((i * Math.PI) / 6)]))];

/**
 * What never moves: the towns, ports and shapes of a map.
 * @param {any} model  mapSvg.js createMapModel()
 * @param {any} chart  fleets.js seaChart(), null without seas
 */
export function namePlaces(model, chart) {
  const provinces = model.provinces.map((p) => {
    const inside = insideTest(p.polygon.map((r) => r.map(([lon, lat]) => model.proj.toXY(lon, lat))));
    return { id: p.id, town: model.proj.toXY(p.lon, p.lat), at: model.proj.toXY(...model.labels[p.id].at), name: p.name, width: model.labels[p.id].width, inside };
  }).sort((a, b) => a.width - b.width || (a.id < b.id ? -1 : 1)); // the smallest have the least choice
  /** For each province the others by how far their name or town is (map units), so that only the near ones are looked at. */
  const near = provinces.map((p) => provinces.map((q, i) => ({ i, far: Math.min(...[q.at, q.town].map(([x, y]) => Math.max(Math.abs(p.at[0] - x), Math.abs(p.at[1] - y)))) })).sort((a, b) => a.far - b.far));
  const ports = Object.entries(chart?.zoneOf ?? {}).flatMap(([pid, zones]) => zones.filter((z) => chart.port(pid, z) === z).map((z) => chart.shore(pid, z)).filter(Boolean));
  return { provinces, near, ports, labels: model.labels };
}

/** The provinces near one at a zoom, itself among them. */
function* nearOf(places, k, ppu) {
  for (const { i, far } of places.near[k]) {
    if (far * ppu > APART) return;
    yield i;
  }
}

/** The boxes of the towns at a zoom, in px. @returns {Map<string, Box>} */
function townBoxes(places, ppu, capitals) {
  const drawn = ppu >= TOWNS_PPU, s = townScale(ppu), star = STAR * 0.8;
  return new Map(places.provinces.map(({ id, town: [x, y] }) => {
    const r = capitals.has(id) ? STAR : DOT;
    const box = !drawn ? [-r, -r, r, r] : TOWN_BOX.map((v) => v * s);
    if (drawn && capitals.has(id)) { box[1] = Math.min(box[1], TOWN_STAR[1] - star); box[2] = Math.max(box[2], TOWN_STAR[0] + star); }
    return [id, around(x * ppu, y * ppu, /** @type {Box} */ (box))];
  }));
}

/**
 * The province names at a zoom.
 * @param {ReturnType<typeof namePlaces>} places
 * @param {number} ppu  screen px per map unit
 * @param {Set<string>} capitals
 * @returns {{towns: Map<string, Box>, ports: Box[], armies: Box[], names: Map<string, {x: number, y: number, font: number, box: Box}>}}  px; names left out find no room;
 *   armies: where the garrisons of the capitals stand
 */
export function placeNames(places, ppu, capitals) {
  const towns = townBoxes(places, ppu, capitals), layout = layoutLabels(places.labels, ppu), names = new Map();
  const r = PORT_MARK.radius, armies = [], ports = ppu >= TOWNS_PPU ? places.ports.map(([x, y]) => around(x * ppu, y * ppu, [-r, -r, r, r])) : [];
  const towered = places.provinces.map(({ id, inside, town: [x, y] }) => ({ x: x * ppu, y: y * ppu, inside, box: towns.get(id), army: capitals.has(id) ? COST.garrison : COST.army }));
  for (const { x, y, army } of towered) if (army === COST.garrison) armies.push(around(x, y, ARMY));
  for (const [k, p] of places.provinces.entries()) {
    if (!layout[p.id].visible) continue;
    const font = layout[p.id].fontUnits * ppu, width = textWidth(p.name, font), ax = p.at[0] * ppu, ay = p.at[1] * ppu;
    const close = (b) => b[2] > ax - REACH && b[0] < ax + REACH && b[3] > ay - REACH && b[1] < ay + REACH;
    const near = [], blocks = [];
    for (const i of nearOf(places, k, ppu)) {
      if (close(towered[i].box)) { near.push(towered[i]); blocks.push(towered[i].box); }
      const other = names.get(places.provinces[i].id);
      if (other && close(other.box)) blocks.push(other.box);
    }
    const docks = ports.filter(close), size = width * font;
    const [tx, ty] = p.town.map((v) => v * ppu), own = towns.get(p.id);
    // Right under the town, right over it with its army, and beside it, besides the rings.
    const spots = [...RINGS.map(([dx, dy]) => [ax + dx, ay + dy]), [tx, own[3] + 1.2 * font + 1], [tx, own[1] - 2], [own[0] - width / 2 - 3, ty + 0.7 * font], [own[2] + width / 2 + 3, ty + 0.7 * font]];
    let best = null, least = Infinity;
    for (const [x, y] of spots) {
      let cost = Math.hypot(x - ax, y - ay) * COST.away;
      if (cost >= least) continue;
      const box = nameBox(x, y, width, font);
      if (hitsAny(box, blocks)) continue;
      const mid = (box[1] + box[3]) / 2, coin = around(x, y, COIN_ROOM);
      if (!p.inside(x / ppu, mid / ppu)) { // off its own land: only a small island's name, out at sea
        if (cost + COST.out >= least || near.some((t) => t.inside(x / ppu, mid / ppu))) continue;
        cost += COST.out;
      }
      for (const at of [box[0], box[2]]) if (!p.inside(at / ppu, mid / ppu)) cost += COST.out / 4;
      for (const b of docks) cost += (COST.port * overlap(box, b)) / size;
      for (const t of near) cost += (t.army * overlap(box, around(t.x, t.y, ARMY))) / size + (COST.coin * overlap(coin, t.box)) / area(coin);
      if (cost < least) { least = cost; best = { x, y, font, box }; }
    }
    if (best) names.set(p.id, best);
  }
  return { towns, ports, names, armies };
}

/** Spots for the row of a coin and tiles around a name's point, as [dx, dy] of its first row's middle. */
const rowSpots = (font, half, own, [x, y], down, tall) => [[0, down], [0, own[3] - y + BADGE.coin / 2 + 1], [half + 14, down], [-half - 14, down], [0, down + 10], [0, -1.2 * font - tall + BADGE.coin / 2 - 2],
  [own[2] - x + half + 2, (own[1] + own[3]) / 2 - y], [own[0] - x - half - 2, (own[1] + own[3]) / 2 - y], [0, down + 24], [half + 30, down], [-half - 30, down]];

/**
 * The coins and tiles at a zoom, clear of towns, names and each other: all of them, else the coin alone, else none.
 * @param {ReturnType<typeof namePlaces>} places
 * @param {ReturnType<typeof placeNames>} placed
 * @param {number} ppu
 * @param {(id: string) => number} tilesOf  how many tiles a province has
 * @param {{resources: boolean, buildings: boolean}} shown  the player's switches
 * @param {number} [nameRows]  lines of text at a name (2 with ids)
 * @returns {Map<string, {x: number, y: number, coin: [number, number]|null, tiles: [number, number][], box: Box}>}  px
 */
export function placeBadges(places, placed, ppu, tilesOf, shown, nameRows = 1) {
  const out = new Map();
  for (const [k, p] of places.provinces.entries()) {
    const name = placed.names.get(p.id), x = name?.x ?? p.at[0] * ppu, y = name?.y ?? p.at[1] * ppu, font = name?.font ?? 0;
    const close = (b) => b[2] > x - REACH && b[0] < x + REACH && b[3] > y - REACH && b[1] < y + REACH;
    const armies = placed.armies.filter(close);
    let blocks = null;
    for (const count of new Set([tilesOf(p.id), 0])) {
      const { coin, tiles } = layoutBadges(count, p.width * ppu, shown), marks = [...(coin ? [coin] : []), ...tiles];
      if (!marks.length) continue;
      blocks ??= [...nearOf(places, k, ppu)].flatMap((i) => {
        const { id } = places.provinces[i];
        return [placed.towns.get(id), placed.names.get(id)?.box, out.get(id)?.box].filter((b) => b && close(b));
      });
      const half = Math.max(...marks.map(([mx]) => Math.abs(mx))) + BADGE.coin / 2, tall = marks.at(-1)[1] + BADGE.coin;
      const free = rowSpots(font, half, placed.towns.get(p.id), [x, y], BADGE.below + (nameRows - 1) * 13, tall)
        .map(([dx, dy]) => ({ x: x + dx, y: y + dy, box: /** @type {Box} */ ([x + dx - half, y + dy - BADGE.coin / 2, x + dx + half, y + dy - BADGE.coin / 2 + tall]) }))
        .filter((s) => p.inside(s.x / ppu, s.y / ppu) && !hitsAny(s.box, blocks));
      const spot = free.find((s) => !hitsAny(s.box, armies)) ?? free[0]; // under a garrison only if need be
      if (!spot) continue;
      out.set(p.id, { ...spot, coin, tiles });
      break;
    }
  }
  return out;
}
