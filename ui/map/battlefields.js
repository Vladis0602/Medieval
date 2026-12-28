// Where the player fought his big battles (D-256): crossed swords on the map that open the report. One mark for
// each place, for the latest battle there. On the base map: they change only after a battle (D-083).

import { pointXY } from "./roads.js";

const INK = "#3b2f1e", PAPER = "#e9d9b0";
/** Sizes on screen (px). A mark is small, so on touch a tap counts from further away. */
export const FIELD_MARK = Object.freeze({ radius: 8, hitMouse: 10, hitTouch: 18 });
/** In a town the mark stands beside it (px). */
const BESIDE_TOWN = [-22, 3];

/**
 * @param {import("../annals.js").Battle[]} battles  oldest first
 * @param {Record<string, [number, number]>} seats
 * @param {import("./ways.js").Ways} ways
 * @returns {{id: string, x: number, y: number, dx: number, dy: number}[]}  id: the event of the latest battle there; dx, dy in px
 */
export function battlefieldMarks(battles, seats, ways) {
  const at = new Map();
  for (const b of battles) {
    const xy = b.road ? pointXY(ways, b.road) : seats[b.provinceId];
    if (!xy) continue;
    const [dx, dy] = b.road ? [0, 0] : BESIDE_TOWN;
    at.set(placeOf(b), { id: b.id, x: xy[0], y: xy[1], dx, dy });
  }
  return [...at.values()];
}

/** The same for battles at the same place: a town, or a spot on a road. */
export const placeOf = (b) => (b.road ? `${b.road.a}|${b.road.b}|${b.road.f.toFixed(2)}` : b.provinceId);

/** The marks as SVG: `ppu` screen px per map unit. */
export const battlefieldMarksSvg = (marks, ppu) => marks.map((m) =>
  `<g class="battlefield" transform="translate(${(m.x + m.dx / ppu).toFixed(2)} ${(m.y + m.dy / ppu).toFixed(2)}) scale(${(1 / ppu).toFixed(5)})">` +
  `<circle r="${FIELD_MARK.radius}" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>` +
  `<path d="M-4-4.500L3 2.500M4-4.500L-3 2.500M1 4L4.500.5M-1 4L-4.500.5M3 2.500L4.800 4.800M-3 2.500L-4.800 4.800" fill="none" stroke="${INK}" stroke-width="1.500"/></g>`).join("");
