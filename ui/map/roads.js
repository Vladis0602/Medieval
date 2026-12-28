// Roads on the map (M5, D-097): the lines between the seats of neighbouring provinces (ui/map/ways.js),
// where armies march and can stop to hold a road. Pure functions (no DOM), tested in Node; the
// base map draws the lines once (mapSvg.js) and mapView.js uses roadAt to aim at a point on one.
//
// A road point is {a, b, f}: f is the share of the way from a's seat to b's seat. The engine
// measures f by marching time; both halves of it are drawn on their own side of the border
// (ui/map/ways.js), so a point always lies in the province it belongs to.

import { portsOf } from "../../engine/sea.js";

/** Ends of a road this close to a seat (share of the line) count as the city, not the road. */
const ROAD_END = 0.12;

/**
 * Every road once (a < b), with its kind of link (land, pass, strait).
 * @param {{provinces: {id: string, neighbors: {id: string, link: string}[]}[]}} mapData
 * @returns {{a: string, b: string, link: string}[]}
 */
export function roadLinks(mapData) {
  const out = [];
  for (const p of mapData.provinces) {
    for (const n of p.neighbors ?? []) if (p.id < n.id) out.push({ a: p.id, b: n.id, link: n.link });
  }
  return out;
}

/** The roads from the towns to their ports (D-221): a town and the sea zone the port is named by (D-253). Only their first half is land. */
export const coastLinks = (mapData) => (mapData.seas?.zones ?? []).flatMap((z) => (z.coasts ?? []).filter((pid) => portsOf(mapData.seas, pid)[z.id] === z.id).map((pid) => ({ a: pid, b: z.id, link: "coast" })));

/** Where an army stands that is sent to the port icon, just short of the water. */
const AT_SHORE = 0.46;

/** Where the port icon sends an army: into the fort on that shore, if there is one, else to the shore. */
export const shorePoint = (view, pid, zone) => ({ a: pid, b: zone, f: view.provinces?.[pid]?.borderForts?.[zone]?.f ?? AT_SHORE });

/**
 * Where a road point is on the map, in map units.
 * @param {import("./ways.js").Ways} ways
 * @param {{a: string, b: string, f: number}} p
 * @returns {[number, number]|null}
 */
export const pointXY = (ways, p) => ways.at(p.a, p.b, p.f);

/**
 * The road point under a screen point, or null: the nearest road within `radius` px, away from
 * its two cities (they are aimed at as provinces).
 * @param {{a: string, b: string}[]} links
 * @param {import("./ways.js").Ways} ways
 * @param {(x: number, y: number) => [number, number]} toScreen  map units → box px
 * @param {number} sx
 * @param {number} sy
 * @param {number} radius  px
 * @param {{minLine?: number, offTown?: number}} [plain]  for a click that may mean the province as well (D-249): roads
 *   shorter than minLine px on screen don't count, nor do places within offTown px of a town
 * @returns {{a: string, b: string, f: number}|null}
 */
export function roadAt(links, ways, toScreen, sx, sy, radius, { minLine = 1, offTown = 0 } = {}) {
  let best = null;
  let bestD = radius;
  for (const { a, b, link } of links) {
    const pts = ways.line(a, b)?.map(([x, y]) => toScreen(x, y));
    if (!pts) continue;
    const lens = pts.slice(1).map(([x, y], i) => Math.hypot(x - pts[i][0], y - pts[i][1]));
    const total = lens.reduce((s, l) => s + l, 0);
    if (total < minLine) continue;
    if (offTown && [pts[0], ...(link === "coast" ? [] : [pts.at(-1)])].some(([x, y]) => Math.hypot(x - sx, y - sy) < offTown)) continue;
    let done = 0;
    for (let i = 0; i < lens.length; i++) {
      const [ax, ay] = pts[i], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay;
      const g = lens[i] ? Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / lens[i] ** 2)) : 0;
      const f = (done + lens[i] * g) / total;
      done += lens[i];
      const share = ways.share(a, b, f);
      // A coast road's line goes on over the sea: its ends are those of the part on land (D-241).
      if (link === "coast" ? share < ROAD_END || share > AT_SHORE : f < ROAD_END || f > 1 - ROAD_END) continue;
      const d = Math.hypot(ax + dx * g - sx, ay + dy * g - sy);
      if (d <= bestD) { best = { a, b, f: Math.round(share * 1000) / 1000 }; bestD = d; }
    }
  }
  return best;
}

/** "prov_a|prov_b|0.42": a road point as a button's data value, and back. */
export const roadKey = (p) => `${p.a}|${p.b}|${p.f}`;
export function parseRoadKey(s) {
  const [a, b, f] = String(s).split("|");
  const n = Number(f);
  return a && b && Number.isFinite(n) ? { a, b, f: n } : null;
}

/** A march target for the engine's Move order: a province, or a road point, and the stops set on the way. */
export function targetPayload(target) {
  const via = target.via?.length ? { via: target.via } : {};
  return target.road ? { provinceId: target.road.a, toward: target.road.b, frac: target.road.f, ...via } : { provinceId: target.province, ...via };
}
