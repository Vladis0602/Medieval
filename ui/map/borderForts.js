// Border forts on the map (D-208): a small dark tower at the fort's point on the road, with its level. They
// lie on the base map: they change only when one is built, taken or razed (D-083). Aiming an army at one
// (mapView.js) sends it to exactly that point, where it mans the fort.

import { fortPoint } from "../../engine/borderForts.js";
import { ICONS } from "../parts/icons.js";
import { pointXY } from "./roads.js";

const INK = "#17110a", PAPER = "#f6f1e6";
/** Sizes on screen (px). */
export const FORT_MARK = Object.freeze({ size: 16, hitMouse: 13, hitTouch: 24 });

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

/** The marks as SVG, at a fixed size on screen: `ppu` screen px per map unit. */
export function fortMarksSvg(marks, ppu) {
  const s = FORT_MARK.size;
  return marks.map((m) => `<g class="border-fort" transform="translate(${m.x.toFixed(2)} ${m.y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})">` +
    `<rect x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="3" fill="${INK}" stroke="${PAPER}" stroke-width="1.2"/>` +
    `<g transform="translate(-6 -6) scale(0.5)" stroke="${PAPER}">${ICONS.tower}</g>` +
    (m.level > 1 ? `<text x="${s / 2}" y="${s / 2 + 2}" text-anchor="middle" font-size="10" font-weight="bold" fill="${INK}" stroke="${PAPER}" stroke-width="2.6" paint-order="stroke">${m.level}</text>` : "") + "</g>").join("");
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
