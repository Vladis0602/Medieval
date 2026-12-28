// Little bridges where the roads cross the rivers (D-262). Only drawn: the rules know no rivers here. Where the
// crossings are never changes; which of them show depends on the zoom, because a bridge gives way to towns, names,
// marks and forts, and to another bridge close by. One left out appears further in, as the map gets roomier.
// Pure: no DOM.

import { coastLinks, roadLinks } from "./roads.js";
import { riverCourses } from "./waters.js";

/** @typedef {{x: number, y: number, angle: number, width: number}} Crossing  map units, degrees along the road; width: of the water along the road */

/** Bridges show from this zoom (px on screen per map unit). */
export const BRIDGES_PPU = 2.8;
/** On screen (px): the least length of a bridge, what it stands out over the water on each bank, its width and the room between two. */
const BRIDGE = { length: 13, bank: 3, wide: 6.5, apart: 24 };
/** Crossings closer than this (map units) are one: roads that share a stretch cross together. */
const SAME = 1.5;
/** Where a road runs along a river it has no bridge: the sine of the flattest angle that counts as crossing. */
const FLATTEST = 0.3;
/** Size of the squares the rivers are sorted into, to find the ones near a road (map units). */
const CELL = 20;

/** Where the stretches a–b and c–d cross, or null. */
function crossing([ax, ay], [bx, by], [cx, cy], [dx, dy]) {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, det = rx * sy - ry * sx;
  if (Math.abs(det) < 1e-9) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / det, u = ((cx - ax) * ry - (cy - ay) * rx) / det;
  return t < 0 || t > 1 || u < 0 || u > 1 ? null : { x: ax + rx * t, y: ay + ry * t, sin: Math.abs(det) / (Math.hypot(rx, ry) * Math.hypot(sx, sy)) };
}

/** Calls f with every square a stretch may touch (as a number). */
function eachCell([ax, ay], [bx, by], f) {
  const at = (v) => Math.floor(v / CELL), i1 = at(Math.max(ax, bx)), j0 = at(Math.min(ay, by)), j1 = at(Math.max(ay, by));
  for (let i = at(Math.min(ax, bx)); i <= i1; i++) for (let j = j0; j <= j1; j++) f(i * 100000 + j);
}

/**
 * Every place where a road crosses a river, the widest rivers first.
 * @param {any} model  mapSvg.js createMapModel()
 * @returns {Crossing[]}
 */
export function riverCrossings(model) {
  const water = new Map();
  for (const { width, points } of riverCourses(model)) {
    for (let i = 1; i < points.length; i++) {
      const stretch = [points[i - 1], points[i], width];
      eachCell(points[i - 1], points[i], (key) => { const there = water.get(key); if (there) there.push(stretch); else water.set(key, [stretch]); });
    }
  }
  const roads = [
    ...roadLinks(model.mapData).flatMap(({ a, b }) => {
      // Where a strait is crossed there is a ferry, not a road.
      const shares = [0, ...model.ways.wet(a, b).flat(), 1];
      return shares.flatMap((from, i) => (i % 2 || shares[i + 1] - from < 0.01 ? [] : [model.ways.part(a, b, from, shares[i + 1])]));
    }),
    ...coastLinks(model.mapData).map(({ a, b }) => model.ways.part(a, b, 0, 0.5)),
  ];
  const out = /** @type {Crossing[]} */ ([]);
  for (const line of roads) for (let i = 1; i < line.length; i++) {
    const near = new Set();
    eachCell(line[i - 1], line[i], (key) => { for (const s of water.get(key) ?? []) near.add(s); });
    for (const [c, d, width] of near) {
      const hit = crossing(line[i - 1], line[i], c, d);
      if (!hit || hit.sin < FLATTEST || out.some((o) => Math.hypot(o.x - hit.x, o.y - hit.y) < SAME)) continue;
      const angle = (Math.atan2(line[i][1] - line[i - 1][1], line[i][0] - line[i - 1][0]) * 180) / Math.PI;
      out.push({ x: hit.x, y: hit.y, angle: angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle, width: Math.min(2 * width, width / hit.sin) });
    }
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
