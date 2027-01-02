// Route editor (D-278): the routes of a map as parts that can be redrawn, and the edits. Pure functions, no DOM.
//
// A part is one line from place to place, as in tools/forks.py `Net`:
//   road:<a>|<b>         from town to town
//   coast:<prov>|<sea>   the coast road, from a town to its port; the sea is the first one the port serves
//   sea:<prov>|<sea>     from a port to the point of a sea
//   lane:<a>|<b>         between two seas
// Its first and last point stay where they are, except a port: that can move along the shore.

import { atKm, dist, KM_DEG, kmOf, nearest, round3, samePoint, sharedKm, thinned } from "./lines.js";

/** @typedef {import("./lines.js").Line} Line */
/** @typedef {{id: string, kind: "road"|"coast"|"sea"|"lane", key: string, a: string, b: string, line: Line}} Part  a, b: the places at its ends */
/** @typedef {Record<string, Line>} Edits  the lines drawn anew, by part id */

/** Nobody sees points nearer to the line than this; the program's lines have dozens of them. */
export const THIN_KM = 1;
/** A moved port takes the bends with it that are this much of its way from its old place. */
const OLD_WAY = 1.5;

/** Every part of a map with its line now. @param {any} mapData @param {Edits} [edits] @returns {Map<string, Part>} */
export function partsOf(mapData, edits = {}) {
  const towns = Object.fromEntries(mapData.provinces.map((p) => [p.id, [p.lon, p.lat]])), seas = mapData.seas ?? { zones: [], links: [], shores: {} };
  const zones = Object.fromEntries(seas.zones.map((z) => [z.id, [z.lon, z.lat]])), out = new Map(), ports = new Map();
  const add = (kind, key, a, b, line) => { const id = `${kind}:${key}`; out.set(id, { id, kind, key, a, b, line: edits[id] ?? line }); };
  for (const [key, w] of Object.entries(mapData.ways ?? {})) { const [a, b] = key.split("|"); add("road", key, a, b, [towns[a], ...(w.via ?? []), towns[b]]); }
  for (const [key, s] of Object.entries(seas.shores ?? {})) {
    const [pid, zone] = key.split("|"), spot = `${pid} ${s.at}`;
    if (!ports.has(spot)) { ports.set(spot, `port:${key}`); add("coast", key, pid, ports.get(spot), [towns[pid], ...(s.land ?? []), s.at]); }
    add("sea", key, ports.get(spot), zone, [s.at, ...(s.via ?? []), zones[zone]]);
  }
  for (const l of seas.links) if (!l.stubs) add("lane", `${l.a}|${l.b}`, l.a, l.b, [zones[l.a], ...(l.via ?? []), zones[l.b]]);
  return out;
}

/** The parts that end at a place. */
export const partsAt = (parts, place) => [...parts.values()].filter((p) => p.a === place || p.b === place);
/** A part's line read from one of its ends. @param {Part} part @param {string} place */
export const outOf = (part, place, line = part.line) => (part.a === place ? line : line.toReversed());

/**
 * A line taken up to be redrawn: with few points, and who runs along with it. `n` points from `place` on are shared with
 * another part, whose own way goes on with `rest`.
 * @typedef {{id: string, line: Line, along: {id: string, place: string, n: number, rest: Line}[]}} Draft
 */
/** @param {Map<string, Part>} parts @param {string} id @param {number} [thin] km @returns {Draft} */
export function takeUp(parts, id, thin = THIN_KM) {
  const part = parts.get(id), found = [];
  let line = part.line;
  for (const place of [part.a, part.b]) for (const other of partsAt(parts, place)) {
    if (other.id === id) continue;
    const mine = outOf(part, place, line), theirs = outOf(other, place), s = sharedKm(mine, theirs);
    if (!s) continue;
    const { at, i } = atKm(mine, s), near = mine.find((p) => dist(p, at) < 1), fork = near ?? round3(at);
    if (!near) line = outOf(part, place, [...mine.slice(0, i + 1), fork, ...mine.slice(i + 1)]);
    const on = nearest(fork, theirs), whole = kmOf(theirs) - on.along < 1;
    found.push({ id: other.id, place, fork, rest: whole ? [] : theirs.slice(on.i + 1).filter((p) => dist(p, fork) > 0.5) });
  }
  line = thinned(line, thin, found.map((f) => f.fork));
  const along = found.map(({ fork, ...f }) => ({ ...f, n: outOf(part, f.place, line).findIndex((p) => samePoint(p, fork)) + 1 }));
  return { id, line, along: along.filter((f) => f.n > 1) };
}

/** Where a shared stretch begins and ends in the draft's own line: [first, last] index. */
const stretch = (parts, draft, f) => (parts.get(draft.id).a === f.place ? [0, f.n - 1] : [draft.line.length - f.n, draft.line.length - 1]);

/** A bend moved. @param {Draft} draft @param {number} i @param {any} at @returns {Draft} */
export const moveBend = (draft, i, at) => ({ ...draft, line: draft.line.with(i, round3(at)) });

/** A new bend after point i. @returns {Draft} */
export function addBend(parts, draft, i, at) {
  const along = draft.along.map((f) => { const [s, e] = stretch(parts, draft, f); return i >= s && i < e ? { ...f, n: f.n + 1 } : f; });
  return { ...draft, line: draft.line.toSpliced(i + 1, 0, round3(at)), along };
}

/** A bend taken out; the ends stay. @returns {Draft} */
export function dropBend(parts, draft, i) {
  if (i <= 0 || i >= draft.line.length - 1) return draft;
  const along = draft.along.map((f) => { const [s, e] = stretch(parts, draft, f); return i >= s && i <= e ? { ...f, n: f.n - 1 } : f; }).filter((f) => f.n > 1);
  return { ...draft, line: draft.line.toSpliced(i, 1), along };
}

/** The lines a draft changes: its own, and with `together` those that share a stretch with it. @returns {Edits} */
export function linesOf(parts, draft, together = true) {
  const out = { [draft.id]: draft.line };
  if (!together) return out;
  for (const f of draft.along) {
    const other = parts.get(f.id), mine = outOf(parts.get(draft.id), f.place, draft.line), line = [...mine.slice(0, f.n), ...f.rest];
    const tidy = line.filter((p, i) => !i || !samePoint(p, line[i - 1])), end = outOf(other, f.place).at(-1);
    if (!samePoint(tidy.at(-1), end)) tidy.push(end);
    out[f.id] = other.a === f.place ? tidy : tidy.toReversed();
  }
  return out;
}

/** The place in a draft's line where its port is, or -1. */
export function portIndex(part) { return part.a.startsWith("port:") ? 0 : part.b.startsWith("port:") ? part.line.length - 1 : -1; }

/** A port moved to a corner of the shore: every line that begins or ends there. Bends about as near to its old place as it
 * moved are left out: they led there. @returns {Edits} */
export function movePort(parts, place, at) {
  return Object.fromEntries(partsAt(parts, place).map((p) => {
    const [old, ...way] = outOf(p, place), end = way.pop(), near = OLD_WAY * dist(old, at);
    const line = [at, ...way.slice(way.findLastIndex((q) => dist(q, old) < near) + 1), end];
    return [p.id, p.a === place ? line : line.reverse()];
  }));
}

/** Only the edits that differ from the map. @returns {Edits} */
export function realEdits(mapData, edits) {
  const base = partsOf(mapData), same = (A, B) => A.length === B.length && A.every((p, i) => samePoint(p, B[i]));
  return Object.fromEntries(Object.entries(edits).filter(([id, line]) => base.has(id) && !same(base.get(id).line, line)));
}

/** Kept edits fit the map of today: known parts, ends where the towns and seas are. @returns {Edits} */
export function fitEdits(mapData, edits) {
  const base = partsOf(mapData), out = {};
  const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  for (const [id, line] of Object.entries(edits ?? {})) {
    const part = base.get(id);
    if (!part || !Array.isArray(line) || line.length < 2 || !line.every(point)) continue;
    out[id] = [part.a.startsWith("port:") ? line[0] : part.line[0], ...line.slice(1, -1), part.b.startsWith("port:") ? line.at(-1) : part.line.at(-1)];
  }
  return realEdits(mapData, out);
}

const bends = (line) => line.slice(1, -1);
const greatCircle = (a, b) => { // engine/geo.js counts lanes like this
  const r = Math.PI / 180, h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const lengthOf = (line) => line.slice(1).reduce((s, p, i) => s + greatCircle(line[i], p), 0);

/**
 * The edits as text for map/<id>/routes_src.json (tools/apply_routes.py). Lengths that count in the game stay as they
 * are; only a port that moved gets a coast road measured anew.
 */
export function exportEdits(mapData, edits) {
  const real = realEdits(mapData, edits), parts = partsOf(mapData, real), out = { map: mapData.id, roads: {}, lanes: {}, shores: {} };
  for (const id of Object.keys(real)) {
    const { kind, key, line } = parts.get(id);
    if (kind === "road") out.roads[key] = bends(line);
    if (kind === "lane") { const [a, b] = key.split("|"), l = mapData.seas.links.find((x) => x.a === a && x.b === b); out.lanes[key] = { via: bends(line), km: l.km ?? Math.round(lengthOf(partsOf(mapData).get(id).line) * 10) / 10 }; }
    if (kind === "coast" || kind === "sea") for (const k of Object.keys(mapData.seas.shores)) if (k.split("|")[0] === key.split("|")[0]) out.shores[k] ??= shoreOf(mapData, parts, k);
  }
  return out;
}

/** A shore as map.json has it. */
function shoreOf(mapData, parts, key) {
  const old = mapData.seas.shores[key], sea = parts.get(`sea:${key}`), coast = parts.get(sea.a.replace("port:", "coast:")), at = coast.line.at(-1);
  const land = bends(coast.line), via = bends(sea.line);
  const [town] = coast.line, kx = KM_DEG * Math.cos(town[1] * Math.PI / 180), km = coast.line.slice(1).reduce((s, p, i) => s + Math.hypot((p[0] - coast.line[i][0]) * kx, (p[1] - coast.line[i][1]) * KM_DEG), 0);
  return { at, km: samePoint(at, old.at) ? old.km : Math.max(1, Math.round(km)), ...(via.length && { via }), ...(land.length && { land }) };
}

/** The map with the edits drawn on it, to look at. */
export function mapWith(mapData, edits) {
  const { roads, lanes, shores } = exportEdits(mapData, edits);
  const ways = { ...mapData.ways };
  for (const [k, via] of Object.entries(roads)) { const { via: _, wet: __, ...way } = ways[k]; ways[k] = { ...way, ...(via.length && { via }) }; }
  return { ...mapData, ways, ...(mapData.seas && { seas: { ...mapData.seas, shores: { ...mapData.seas.shores, ...shores }, links: mapData.seas.links.map((l) => ({ ...l, ...lanes[`${l.a}|${l.b}`] })) } }) };
}

/** The part nearest to a place, within `reach` km. @returns {string|null} */
export function partNear(parts, at, reach) {
  let best = null, km = reach;
  for (const p of parts.values()) {
    const d = nearest(at, p.line).km;
    if (d < km) { km = d; best = p.id; }
  }
  return best;
}
