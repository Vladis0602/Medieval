// Shapes editor: the edits to map/<id>/shapes_src.json, as pure functions on plain JSON.
// Every edit returns a new source object (the old one is left alone, so undo can keep it).
// tools/shapes_server.py checks the same rules (checkSrc) before it saves.
//
// A point is named by a reference:
//   {kind: "seed",   owner: "<province id>", i}  an extra seed of a province (extraSeeds)
//   {kind: "offmap", owner: "<group name>",  i}  a seed claiming off-map land (offMap)
//   {kind: "coast",  owner: "<land name>",   i}  a vertex of a coastline polygon (land)
// Province seats come from map.json and are not edited here.

/** Coordinates are stored to 0.01° (about 1 km): the source files use 2 decimals. */
const DECIMALS = 2;
/** A coastline polygon needs at least this many points; an off-map group at least one seed. */
const MIN_COAST_POINTS = 3;
const MIN_OFFMAP_SEEDS = 1;
/** Caps that keep a bad save from producing a huge file. */
const LIMITS = Object.freeze({ landPolygons: 200, coastPoints: 20000, seedsPerOwner: 50, offMapGroups: 50, notes: 2000, coastSource: 1000 });
/** Land polygon and off-map group names. */
const NAME_RE = /^[a-z0-9_]{1,40}$/;

const SECTION = { seed: "extraSeeds", offmap: "offMap", coast: "land" };
// coastSource: where the land polygons came from (written by tools/import_coast.py; the editor keeps it as is).
// channels: straits the coastline data has closed, as lines of water (D-250; optional, the editor keeps them as they are).
const TOP_KEYS = ["schemaVersion", "notes", "coastSource", "frame", "channels", "land", "extraSeeds", "offMap"];

/** Round to DECIMALS, without -0. @param {number} v */
export const round = (v) => Math.round(v * 10 ** DECIMALS) / 10 ** DECIMALS + 0;

/** @param {[number, number]} p @returns {[number, number]} */
const roundPt = ([lon, lat]) => [round(lon), round(lat)];

/** The point a reference names, or undefined. */
export function getPoint(src, ref) {
  return src[SECTION[ref.kind]]?.[ref.owner]?.[ref.i];
}

/** Copy only the list that changes; the rest of the source is shared with the old version. */
function withList(src, ref, edit) {
  const section = SECTION[ref.kind];
  const list = [...(src[section][ref.owner] ?? [])];
  edit(list);
  const next = { ...src, [section]: { ...src[section] } };
  if (list.length === 0 && ref.kind === "seed") delete next[section][ref.owner];
  else next[section][ref.owner] = list;
  return next;
}

/** Move a point. */
export function movePoint(src, ref, lonLat) {
  if (!getPoint(src, ref)) return src;
  return withList(src, ref, (list) => { list[ref.i] = roundPt(lonLat); });
}

/**
 * Add a seed: an extra seed of a province, or a seed of an off-map group.
 * @param {"seed"|"offmap"} kind
 * @returns {{src: any, ref: any}}
 */
export function addSeed(src, kind, owner, lonLat) {
  const section = SECTION[kind];
  const i = (src[section][owner] ?? []).length;
  const ref = { kind, owner, i };
  return { src: withList(src, ref, (list) => { list.push(roundPt(lonLat)); }), ref };
}

/** Insert a coastline point after vertex `after` of a land polygon. @returns {{src: any, ref: any}} */
export function insertCoastPoint(src, owner, after, lonLat) {
  const ref = { kind: "coast", owner, i: after + 1 };
  return { src: withList(src, ref, (list) => { list.splice(after + 1, 0, roundPt(lonLat)); }), ref };
}

/**
 * Delete a point. Coastlines keep at least 3 points and off-map groups one seed.
 * @returns {{src: any, error: string|null}}
 */
export function removePoint(src, ref) {
  const list = src[SECTION[ref.kind]]?.[ref.owner];
  if (!list?.[ref.i]) return { src, error: "No such point." };
  if (ref.kind === "coast" && list.length <= MIN_COAST_POINTS) return { src, error: `A coastline needs at least ${MIN_COAST_POINTS} points.` };
  if (ref.kind === "offmap" && list.length <= MIN_OFFMAP_SEEDS) return { src, error: "An off-map area needs at least one seed." };
  return { src: withList(src, ref, (l) => { l.splice(ref.i, 1); }), error: null };
}

/**
 * The coastline segment nearest to a point, measured on the equal-scale grid (longitude × kx),
 * with the closest point on it. Null if there is no coastline.
 * @param {number} kx  cos(middle latitude), as in the projection
 * @returns {{owner: string, after: number, at: [number, number], dist: number}|null}
 */
export function nearestCoastSegment(src, [lon, lat], kx) {
  let best = null;
  for (const [owner, ring] of Object.entries(src.land ?? {})) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ax = a[0] * kx, ay = a[1], bx = b[0] * kx, by = b[1], px = lon * kx, py = lat;
      const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / len2)) : 0;
      const qx = ax + t * (bx - ax), qy = ay + t * (by - ay);
      const dist = Math.hypot(px - qx, py - qy);
      if (!best || dist < best.dist) best = { owner, after: i, at: [qx / kx, qy], dist };
    }
  }
  return best;
}

/**
 * The file text for a source, exactly as tools/shapes_server.py writes it (Python json.dumps with
 * indent 1): coordinates and frame values as floats ("49.0", not "49"), no trailing newline.
 * Used by "Copy JSON" when the helper isn't running.
 * @param {any} src
 * @returns {string}
 */
export function formatSrc(src) {
  const float = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));
  const ordered = Object.fromEntries(TOP_KEYS.filter((k) => k in src).map((k) => [k, src[k]]));
  const write = (v, depth, asFloat) => {
    const pad = " ".repeat(depth + 1), end = " ".repeat(depth);
    if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => pad + write(x, depth + 1, asFloat)).join(",\n")}\n${end}]` : "[]";
    if (v !== null && typeof v === "object") {
      const keys = Object.keys(v);
      if (!keys.length) return "{}";
      return `{\n${keys.map((k) => `${pad}${JSON.stringify(k)}: ${write(v[k], depth + 1, asFloat || ["frame", "channels", "land", "extraSeeds", "offMap"].includes(k) && depth === 0)}`).join(",\n")}\n${end}}`;
    }
    if (typeof v === "number") return asFloat ? float(v) : String(v);
    return JSON.stringify(v);
  };
  return write(ordered, 0, false);
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function checkPoints(list, tag, frame, min, max, err) {
  if (!Array.isArray(list)) return err(`${tag}: must be a list of [lon, lat] points`);
  if (list.length < min) err(`${tag}: needs at least ${min} point(s)`);
  if (list.length > max) err(`${tag}: more than ${max} points`);
  list.forEach((p, i) => {
    if (!Array.isArray(p) || p.length !== 2 || !isNum(p[0]) || !isNum(p[1])) return err(`${tag}[${i}]: not a [lon, lat] pair`);
    if (p[0] < frame.lonMin || p[0] > frame.lonMax || p[1] < frame.latMin || p[1] > frame.latMax) err(`${tag}[${i}]: outside the map frame`);
  });
}

function checkGroups(obj, tag, nameOk, frame, min, max, err) {
  if (!isObj(obj)) return err(`${tag}: must be an object`);
  for (const [name, list] of Object.entries(obj)) {
    if (!nameOk(name)) err(`${tag}: bad name ${JSON.stringify(name)}`);
    checkPoints(list, `${tag}.${name}`, frame, min, max, err);
  }
}

/**
 * Check a shapes source before saving (tools/shapes_server.py applies the same rules).
 * @param {any} src
 * @param {{provinceIds: string[], frame: {lonMin: number, lonMax: number, latMin: number, latMax: number, pixelDeg: number}}} ctx
 *   `frame` is the saved file's frame: the editor never changes it.
 * @returns {string[]}  problems; empty when the source is fine
 */
export function checkSrc(src, { provinceIds, frame }) {
  const errors = [];
  const err = (m) => { errors.push(m); };
  if (!isObj(src)) return ["not an object"];
  for (const k of Object.keys(src)) if (!TOP_KEYS.includes(k)) err(`unknown key ${k}`);
  if (src.schemaVersion !== 1) err("schemaVersion must be 1");
  if (src.notes !== undefined && (typeof src.notes !== "string" || src.notes.length > LIMITS.notes)) err("notes must be a short text");
  const cs = src.coastSource;
  if (cs !== undefined && (!isObj(cs) || JSON.stringify(cs).length > LIMITS.coastSource
    || Object.values(cs).some((v) => typeof v !== "string" && !isNum(v)))) err("coastSource must be a short object of texts and numbers");
  const f = src.frame;
  if (!isObj(f) || ["lonMin", "lonMax", "latMin", "latMax", "pixelDeg"].some((k) => f[k] !== frame[k])) err("frame must not change");
  const ids = new Set(provinceIds);
  checkGroups(src.land, "land", (n) => NAME_RE.test(n), frame, MIN_COAST_POINTS, LIMITS.coastPoints, err);
  if (isObj(src.land) && Object.keys(src.land).length > LIMITS.landPolygons) err("land: too many polygons");
  if (src.channels !== undefined) checkGroups(src.channels, "channels", (n) => NAME_RE.test(n), frame, 2, LIMITS.seedsPerOwner, err);
  checkGroups(src.extraSeeds, "extraSeeds", (n) => ids.has(n), frame, 0, LIMITS.seedsPerOwner, err);
  checkGroups(src.offMap, "offMap", (n) => NAME_RE.test(n), frame, MIN_OFFMAP_SEEDS, LIMITS.seedsPerOwner, err);
  if (isObj(src.offMap) && Object.keys(src.offMap).length > LIMITS.offMapGroups) err("offMap: too many areas");
  return errors;
}
