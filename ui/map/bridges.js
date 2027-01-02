// Little bridges where the roads cross the rivers (D-262). Only drawn: the rules know no rivers here. Where the
// crossings are never changes; which of them show depends on the zoom, because a bridge gives way to towns, names,
// marks and forts, and to another bridge close by. One left out appears further in, as the map gets roomier.
// Pure: no DOM.

import { crossingFinder, dryRoads, headingAt } from "./crossRivers.js";
import { riverCourses } from "./waters.js";

/** @typedef {{x: number, y: number, angle: number, width: number}} Crossing  map units, degrees along the road; width: of the water along the road */

/** Bridges show from this zoom (px on screen per map unit). */
export const BRIDGES_PPU = 2.8;
/** On screen (px): the least length of a bridge, what it stands out over the water on each bank, its width and the room between two. */
const BRIDGE = { length: 13, bank: 3, wide: 6.5, apart: 24 };
/** Crossings closer than this (map units) are one: roads that share a stretch cross together. */
const SAME = 1.5;
/** Where a road runs along a river it has no bridge: the flattest angle between the two that counts as crossing (degrees). */
export const FLATTEST = 40;

/**
 * Every place where a road crosses a river, the widest rivers first.
 * @param {any} model  mapSvg.js createMapModel()
 * @returns {Crossing[]}
 */
export function riverCrossings(model) {
  const roads = dryRoads(model), find = crossingFinder(roads), out = /** @type {Crossing[]} */ ([]);
  for (const { width, points } of riverCourses(model)) for (const hit of find(points)) {
    if (hit.square < FLATTEST || out.some((o) => Math.hypot(o.x - hit.x, o.y - hit.y) < SAME)) continue;
    const angle = headingAt(roads[hit.line], hit.j, [hit.x, hit.y]);
    out.push({ x: hit.x, y: hit.y, angle: angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle, width: Math.min(2 * width, width / Math.sin((hit.square * Math.PI) / 180)) });
  }
  return out.sort((a, b) => b.width - a.width);
}

const f1 = (v) => v.toFixed(1);
/** A bridge seen from above, drawn along x around 0: the deck, and walls that open towards the banks. */
function bridgePaths(length) {
  const h = length / 2, w = BRIDGE.wide / 2, out = h + 2.2, open = w + 1.6;
  const wall = (s) => `M${f1(-out)} ${f1(s * open)}L${f1(-h)} ${f1(s * w)}H${f1(h)}L${f1(out)} ${f1(s * open)}`;
  return `<path class="deck" d="M${f1(-h)} ${f1(-w)}H${f1(h)}V${f1(w)}H${f1(-h)}Z"/><path class="joints" d="M${f1(-h / 3)} ${f1(-w)}V${f1(w)}M${f1(h / 3)} ${f1(-w)}V${f1(w)}"/><path class="walls" d="${wall(-1)}${wall(1)}"/>`;
}

/**
 * The bridges at a zoom.
 * @param {Crossing[]} crossings
 * @param {number} ppu  screen px per map unit
 * @param {number[][]} taken  what comes first: boxes x0 y0 x1 y1 in map units
 * @returns {{id: string, x: number, y: number, box: number[], svg: string}[]}  boxes in map units
 */
export function bridgeMarks(crossings, ppu, taken) {
  if (ppu < BRIDGES_PPU) return [];
  const out = [];
  for (const { x, y, angle, width } of crossings) {
    const length = Math.max(BRIDGE.length, width * ppu + 2 * BRIDGE.bank), turn = (angle * Math.PI) / 180;
    const half = length / 2 + 2, wide = BRIDGE.wide / 2 + 2;
    const w = (Math.abs(Math.cos(turn)) * half + Math.abs(Math.sin(turn)) * wide) / ppu, h = (Math.abs(Math.sin(turn)) * half + Math.abs(Math.cos(turn)) * wide) / ppu;
    const box = [x - w, y - h, x + w, y + h];
    if (taken.some((b) => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) * ppu < BRIDGE.apart)) continue;
    out.push({ id: `${f1(x)},${f1(y)}`, x, y, box, svg: `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(1 / ppu).toFixed(4)}) rotate(${angle.toFixed(0)})">${bridgePaths(length)}</g>` });
  }
  return out;
}
