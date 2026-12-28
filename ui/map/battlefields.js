// Where the player fought his big battles (D-256): crossed swords on the map that open the report. One mark for
// each place, for the latest battle there. On the base map: they change only after a battle (D-083).

import { pointXY } from "./roads.js";

const INK = "#3b2f1e", PAPER = "#e9d9b0";
/** Sizes on screen (px). A mark is small, so on touch a tap counts from further away. */
export const FIELD_MARK = Object.freeze({ radius: 8, hitMouse: 10, hitTouch: 18 });
/** In a town the mark stands beside it (px): the usual spot, and others when a name or a coin lies there. */
const BESIDE_TOWN = [[-22, 3], [22, 3], [-20, 16], [20, 16], [-20, -12], [20, -12], [0, 20], [-36, 3], [36, 3], [-34, 18], [34, 18], [0, 34]];
/** On a road: at the spot itself, or a little off it. */
const ON_ROAD = [[0, 0], [0, 12], [0, -12], [12, 0], [-12, 0], [0, 22], [0, -22], [22, 0], [-22, 0]];

/**
 * @param {import("../annals.js").Battle[]} battles  oldest first
 * @param {Record<string, [number, number]>} seats
 * @param {import("./ways.js").Ways} ways
 * @returns {{id: string, x: number, y: number, dx: number, dy: number, spots: number[][]}[]}  id: the event of the latest battle there; dx, dy and spots in px
 */
export function battlefieldMarks(battles, seats, ways) {
  const at = new Map();
  for (const b of battles) {
    const xy = b.road ? pointXY(ways, b.road) : seats[b.provinceId];
    if (!xy) continue;
    const spots = b.road ? ON_ROAD : BESIDE_TOWN, [dx, dy] = spots[0];
    at.set(placeOf(b), { id: b.id, x: xy[0], y: xy[1], dx, dy, spots });
  }
  return [...at.values()];
}

/**
 * The marks where they cover nothing: each takes the first of its spots that is free, or else the least covered.
 * @param {ReturnType<typeof battlefieldMarks>} marks
 * @param {number[][]} boxes  what is there already: names, towns, ports, coins, forts (x0 y0 x1 y1 in px at this zoom)
 * @param {number} ppu  screen px per map unit
 */
export function placeBattlefields(marks, boxes, ppu) {
  const taken = [...boxes], r = FIELD_MARK.radius + 1;
  return marks.map((m) => {
    let best = m, least = Infinity;
    for (const [dx, dy] of m.spots) {
      const x = m.x * ppu + dx, y = m.y * ppu + dy;
      let covered = 0;
      for (const b of taken) covered += Math.max(0, Math.min(x + r, b[2]) - Math.max(x - r, b[0])) * Math.max(0, Math.min(y + r, b[3]) - Math.max(y - r, b[1]));
      if (covered < least) { least = covered; best = { ...m, dx, dy }; }
      if (!covered) break;
    }
    const x = best.x * ppu + best.dx, y = best.y * ppu + best.dy;
    taken.push([x - r, y - r, x + r, y + r]);
    return best;
  });
}

/** The same for battles at the same place: a town, or a spot on a road. */
export const placeOf = (b) => (b.road ? `${b.road.a}|${b.road.b}|${b.road.f.toFixed(2)}` : b.provinceId);

/** The marks as SVG: `ppu` screen px per map unit. */
export const battlefieldMarksSvg = (marks, ppu) => marks.map((m) =>
  `<g class="battlefield" transform="translate(${(m.x + m.dx / ppu).toFixed(2)} ${(m.y + m.dy / ppu).toFixed(2)}) scale(${(1 / ppu).toFixed(5)})">` +
  `<circle r="${FIELD_MARK.radius}" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>` +
  `<path d="M-4-4.500L3 2.500M4-4.500L-3 2.500M1 4L4.500.5M-1 4L-4.500.5M3 2.500L4.800 4.800M-3 2.500L-4.800 4.800" fill="none" stroke="${INK}" stroke-width="1.500"/></g>`).join("");
