// Route editor (D-278): what lies under a line. The same rules as tools/build_ways.py (`judge`), tools/sea_ways.py
// (`Shore`) and tools/build_shores.py; tests/tools/routeEditor.test.js compares them. Pure, no DOM.

import { pointInRings } from "../../ui/map/geometry.js";
import { atKm, KM_DEG, kmOf } from "./lines.js";

const RAD = Math.PI / 180;
// Lines at sea (sea_ways.py)
const LANE_KM = 15, PORT_OFF_KM = 8, MIDDLE = 0.5, ROOM_KM = 9, PORT_KM = 22, CHECK_KM = 3, LAND_STEP_KM = 0.5, PORT_FREE_KM = 3;
/** Edges are kept in squares of a quarter degree. */
const SQUARE = 4;
/** The end of a coast road isn't counted: the shore is ragged (build_shores.py LEAVE). */
const LEAVE = 0.06;

const boxOf = (rings) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings) for (const [x, y] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
};
const inBox = ([x0, y0, x1, y1], x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

/** @param {any} mapData  parsed map.json */
export function createLand(mapData) {
  const { frame, offMap = {} } = mapData.background;
  const kx = Math.cos((frame.latMin + frame.latMax) / 2 * RAD); // lengths as the map draws them
  const areas = [...mapData.provinces.map((p) => [p.id, p.polygon]), ...Object.entries(offMap).map(([n, rings]) => [`offmap:${n}`, rings])].map(([name, rings]) => ({ name, rings, box: boxOf(rings) }));
  const lakes = (mapData.waters?.lakes ?? []).map((l) => ({ name: l.name, rings: [l.ring], box: boxOf([l.ring]) }));
  const find = (list, x, y) => list.find((a) => inBox(a.box, x, y) && pointInRings(a.rings, x, y))?.name ?? null;
  const lake = (x, y) => find(lakes, x, y);
  /** The land at a point; null for water, lakes included. */
  const at = (x, y) => (lake(x, y) ? null : find(areas, x, y));

  /** What a line runs over: [from, to, land or null] in shares of its length. */
  function walk(line, step = 0.01) {
    const lens = line.slice(1).map((b, i) => Math.hypot((b[0] - line[i][0]) * kx, b[1] - line[i][1])), total = lens.reduce((s, d) => s + d, 0) || 1, out = [];
    let done = 0;
    lens.forEach((d, k) => {
      const [a, b] = [line[k], line[k + 1]], n = Math.max(1, Math.trunc(d / step));
      for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; out.push([(done + d * i / n) / total, (done + d * (i + 1) / n) / total, at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)]); }
      done += d;
    });
    return { marks: out, total };
  }

  /** How a road from town a to town b lies: shares of it on water, and in a third land or back over the border. */
  function judge(line, a, b) {
    const { marks } = walk(line);
    let wet = 0, third = 0, wrong = 0;
    for (const [s, e, name] of marks) { if (name === null) wet += e - s; else if (name === a) wrong += e - s; else if (name !== b) third += e - s; }
    let best = wrong;
    for (const [s, e, name] of marks) { wrong += (e - s) * (Number(name === b) - Number(name === a)); best = Math.min(best, wrong); }
    return { wet, astray: third + best };
  }

  /** The share of a coast road outside its province; its last stretch isn't counted. */
  function stray(line, pid) {
    const { marks, total } = walk(line);
    return marks.reduce((sum, [s, e, name]) => sum + (name !== pid && (1 - e) * total > LEAVE ? e - s : 0), 0);
  }

  /** The lake a road runs through for more than `most` km, or null. */
  function inLake(line, most = 1.5) {
    const wet = new Map(), end = kmOf(line);
    for (let s = 0.25; s < end; s += 0.5) { const [x, y] = atKm(line, s).at, name = lake(x, y); if (name) wet.set(name, (wet.get(name) ?? 0) + 0.5); }
    return [...wet].find(([, km]) => km > most)?.[0] ?? null;
  }
  return { at, judge, stray, inLake, kx, ...createShore(areas, at) };
}

/** Distances from the shores. */
function createShore(areas, at) {
  const bins = new Map();
  for (const { rings } of areas) for (const r of rings) r.forEach((a, k) => {
    const b = r[(k + 1) % r.length], n = Math.max(1, Math.trunc(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / 0.2));
    let last = "";
    for (let i = 0; i <= n; i++) {
      const key = `${Math.floor((a[0] + (b[0] - a[0]) * i / n) * SQUARE)},${Math.floor((a[1] + (b[1] - a[1]) * i / n) * SQUARE)}`;
      if (key === last) continue;
      last = key;
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push([a, b]);
    }
  });
  /** Km from a point at sea to the nearest land: 0 on land, at most `far`. */
  function off(x, y, far = 30) {
    if (at(x, y) !== null) return 0;
    const kx = KM_DEG * Math.cos(y * RAD), cx = Math.floor(x * SQUARE), cy = Math.floor(y * SQUARE), rx = Math.ceil(far / kx * SQUARE), ry = Math.ceil(far / KM_DEG * SQUARE);
    let best = far;
    for (let i = cx - rx; i <= cx + rx; i++) for (let j = cy - ry; j <= cy + ry; j++) for (const [a, b] of bins.get(`${i},${j}`) ?? []) {
      const ax = (a[0] - x) * kx, ay = (a[1] - y) * KM_DEG, dx = (b[0] - x) * kx - ax, dy = (b[1] - y) * KM_DEG - ay, n = dx * dx + dy * dy;
      const t = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0;
      best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t));
    }
    return best;
  }
  /** The most distance from land there is close by. */
  function room(x, y) {
    const kx = KM_DEG * Math.cos(y * RAD);
    let best = 0;
    for (const r of [ROOM_KM / 2, ROOM_KM]) for (let i = 0; i < 12; i++) best = Math.max(best, off(x + r * Math.cos(i * Math.PI / 6) / kx, y + r * Math.sin(i * Math.PI / 6) / KM_DEG, LANE_KM * 1.5));
    return best;
  }
  /** Km over land, and km too close to it, of a line at sea; `port`: it starts at a port. */
  function offences(line, port = false) {
    const end = kmOf(line), keep = port ? PORT_OFF_KM : LANE_KM;
    let on = 0, close = 0;
    for (let s = 0; s <= end; s += LAND_STEP_KM) if (!port || s > PORT_FREE_KM) { const [x, y] = atKm(line, s).at; if (at(x, y) !== null) on += LAND_STEP_KM; }
    for (let s = port ? PORT_KM : 0; s <= end; s += CHECK_KM) { const [x, y] = atKm(line, s).at, d = off(x, y, keep); if (d < keep && d < MIDDLE * room(x, y)) close += CHECK_KM; }
    return { on, close };
  }
  return { off, offences };
}

/** The corners of each province's own shore, on the piece its town stands on (build_shores.py `shore_points`): where a port can lie. */
export function shoreCorners(mapData) {
  const seen = new Map(), lands = [...mapData.provinces.map((p) => [p.id, p.polygon]), ...Object.entries(mapData.background.offMap ?? {})];
  for (const [name, rings] of lands) for (const r of rings) for (const v of r) { const k = v.join(); if (!seen.has(k)) seen.set(k, new Set()); seen.get(k).add(name); }
  return (pid) => {
    const p = mapData.provinces.find((x) => x.id === pid), town = p.polygon.filter((r) => pointInRings([r], p.lon, p.lat));
    return (town.length ? town : p.polygon).flat().filter((v) => seen.get(v.join()).size === 1);
  };
}
