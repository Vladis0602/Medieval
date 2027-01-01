// Border forts on the map (D-208): a watchtower, a blockhouse behind stakes and a stone keep, by level (D-265). They
// stand on the road beside the border, on the land of the province that built them. They
// lie on the base map: they change only when one is built, taken or razed (D-083). Aiming an army at one
// (mapView.js) sends it to exactly that point, where it mans the fort.

import { fortPoint } from "../../engine/borderForts.js";
import { pointXY } from "./roads.js";

const INK = "#3b2f1e", STONE = "#e2d6b8", WOOD = "#a87a45", ROOF = "#a5422c";
/** Sizes on screen (px). */
export const FORT_MARK = Object.freeze({ size: 20, hitMouse: 14, hitTouch: 24 });
/** The outline of the drawing around its point (px): all of it should lie in the fort's own province. */
const CORNERS = [[-10, -10], [0, -10], [10, -10], [-10, 0], [10, 0], [-10, 9], [0, 9], [10, 9]];
/** How far a drawing moves back along the road at a time (share of the road), and how near it comes to the town (px). */
const STEP = 0.01, OFF_TOWN = 30;
/** How far apart two forts, and a fort and a port icon, are kept (px): their drawings just don't touch. */
const APART = 20, OFF_PORT = 19;
/** Standing clear of others counts for more than any part of the drawing that sticks out of the province. */
const CLEAR = CORNERS.length + 1;

/** Spots round the fort's point (px), the nearest first, and how near they may come to the town (px). */
const BESIDE = [10, 16, 22, 28, 34, 40].flatMap((d) => Array.from({ length: 16 }, (_, i) => [d * Math.cos((i * Math.PI) / 8), d * Math.sin((i * Math.PI) / 8)]));
const BESIDE_TOWN = 24;

/** Stakes from x to x + 3n. */
const stakes = (x, n) => `<path d="${Array.from({ length: n }, (_, i) => `M${x + 3 * i} 8.500V3.500l1.500-1.800L${x + 3 * i + 3} 3.500V8.500Z`).join("")}" fill="${WOOD}" stroke="${INK}" stroke-width=".9"/>`;
/** A wooden watchtower on legs. */
const TOWER = `<path d="M-3.500 8.500L-2-2M3.500 8.500L2-2M-3 5L2.500 1M3 5L-2.500 1" fill="none" stroke="${INK}" stroke-width="1.300"/><path d="M-4-2V-6H4V-2Z" fill="${WOOD}" stroke="${INK}"/><path d="M-5.300-6L0-10 5.300-6Z" fill="${ROOF}" stroke="${INK}"/>`;
/** A blockhouse: a house of beams that juts out above, behind stakes. */
const BLOCKHOUSE = `<path d="M-4.500 6V-1H4.500V6Z" fill="${STONE}" stroke="${INK}"/><path d="M-6-1V-5.500H6V-1Z" fill="${WOOD}" stroke="${INK}"/><path d="M-3-3.300h1.800M1.200-3.300H3" stroke="${INK}" stroke-width="1.400"/><path d="M-7.300-5.500L0-10 7.300-5.500Z" fill="${ROOF}" stroke="${INK}"/>${stakes(-9, 6)}`;
/** A stone keep between two lower towers. */
const KEEP = `<path d="M-4 7V-6.500H-5V-10H-2.500v1.500h1.500V-10h2v1.500h1.500V-10H5v3.500H4V7Z" fill="${STONE}" stroke="${INK}"/><path d="M-9.500 8.500V-1H-7.500V.500h1V-1h2V8.500ZM4.500 8.500V-1h2V.500h1V-1h2V8.500Z" fill="${STONE}" stroke="${INK}"/>` +
  `<path d="M-4.500 8.500V3h9V8.500Z" fill="${STONE}" stroke="${INK}"/><path d="M-1.800 8.500V6.500a1.800 1.800 0 0 1 3.600 0V8.500Z" fill="${INK}"/><path d="M0-5.500v2.500" stroke="${INK}" stroke-width="1.400"/>`;
/** The drawings by level. */
const DRAWN = [TOWER, BLOCKHOUSE, KEEP];

/**
 * Every border fort with its place on the map.
 * @param {any} view  the player's view (the levels of forts are public)
 * @param {import("./ways.js").Ways} ways
 * @returns {{id: string, level: number, point: {a: string, b: string, f: number}, x: number, y: number}[]}
 */
export function fortMarks(view, ways) {
  return Object.values(view.provinces).flatMap((p) => Object.entries(p.borderForts ?? {}).flatMap(([to, { level }]) => {
    const point = fortPoint(view, p.id, to);
    const at = pointXY(ways, point);
    return at ? [{ id: `${p.id}|${to}`, level, point, x: at[0], y: at[1] }] : [];
  }));
}

/**
 * Where the drawings stand at a zoom: beside the border and wholly on the land of the province that built the fort
 * (D-265). The point of the fort lies just inside the border; the drawing has a fixed size on screen, so it moves
 * back along the road until it fits, but never into the town. It also keeps clear of port icons and of the fort on the
 * other side of the border, beside the road if it has to. Where it fits nowhere it takes the best of these spots.
 * @param {ReturnType<typeof fortMarks>} marks
 * @param {import("./ways.js").Ways} ways
 * @param {(pid: string) => (x: number, y: number) => boolean} insideOf  is a place in map units inside the province?
 * @param {number} ppu  screen px per map unit
 * @param {{x: number, y: number}[]} [ports]  the port icons
 */
export function placeForts(marks, ways, insideOf, ppu, ports = []) {
  const placed = [];
  const clear = ([x, y]) => !ports.some((p) => Math.hypot(p.x - x, p.y - y) * ppu < OFF_PORT) && !placed.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) * ppu < APART);
  const all = CORNERS.length + CLEAR;
  for (const m of marks) {
    const inside = insideOf(m.point.a), town = ways.at(m.point.a, m.point.b, 0);
    const offTown = ([x, y]) => (town ? Math.hypot(x - town[0], y - town[1]) * ppu : Infinity);
    let best = { x: m.x, y: m.y }, most = -1;
    /** Is this spot as good as any can be? @param {number[]} at */
    const tryAt = (at) => {
      const fits = CORNERS.reduce((n, [x, y]) => n + (inside(at[0] + x / ppu, at[1] + y / ppu) ? 1 : 0), clear(at) ? CLEAR : 0);
      if (fits > most) { most = fits; best = { x: at[0], y: at[1] }; }
      return fits === all;
    };
    for (let f = m.point.f; f > 0; f -= STEP) {
      const at = pointXY(ways, { ...m.point, f });
      if (!at || (most >= 0 && offTown(at) < OFF_TOWN) || tryAt(at)) break;
    }
    // A short road has no room for it: beside the road, the nearest spot first.
    if (most < all) BESIDE.some(([x, y]) => { const at = [m.x + x / ppu, m.y + y / ppu]; return offTown(at) >= BESIDE_TOWN && tryAt(at); });
    placed.push({ ...m, ...best });
  }
  return placed;
}

/** The marks as SVG, at a fixed size on screen: `ppu` screen px per map unit. */
export function fortMarksSvg(marks, ppu) {
  return marks.map((m) => `<g class="border-fort" transform="translate(${m.x.toFixed(2)} ${m.y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})">${DRAWN[Math.min(m.level, DRAWN.length) - 1]}</g>`).join("");
}

/** The fort within `radius` px of a screen point, or null. */
export function fortNear(marks, toScreen, sx, sy, radius) {
  let best = null, bestD = radius;
  for (const m of marks) {
    const [x, y] = toScreen(m.x, m.y);
    const d = Math.hypot(x - sx, y - sy);
    if (d <= bestD) { best = m; bestD = d; }
  }
  return best;
}
