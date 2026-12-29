// Route editor (D-278): does a redrawn line keep the rules of the map? The same numbers as tools/maplib.py and the tools
// that draw the routes; tools/apply_routes.py has the last word. Pure, no DOM.

import { cuts, closeness, dist, kmOf } from "./lines.js";
import { createLand } from "./land.js";
import { outOf, partsAt, partsOf } from "./routeModel.js";

const WET_KM = 3, OPEN_WATER_KM = 50, ASTRAY = 0.04, INLET_KM = 12, LAGOON_KM = 5, NARROW_KM = 30, FORK_OK = 12, PORTS_KM = 59;
/** A line at sea may touch land only this near to its port, in degrees (maplib.py validate_shores). */
const LEAVE_PORT = 0.1, LEAVE = 0.03, STEP = 0.02;
/** Routes that may meet: a ship and a crossing (untangle.py `ferry`, forks.py `crossing`). */
const MAY_CROSS = new Set(["road lane", "lane road", "road sea", "sea road", "coast lane", "lane coast"]);

/** @param {any} mapData */
export function createRules(mapData) {
  const land = createLand(mapData), base = partsOf(mapData);
  const links = new Map(mapData.provinces.flatMap((p) => p.neighbors.map((n) => [`${p.id}|${n.id}`, n])));
  const nameOf = new Map([...mapData.provinces.map((p) => [p.id, p.name]), ...(mapData.seas?.zones ?? []).map((z) => [z.id, z.name])]);
  /** "Flanders to Artois" */
  const title = ({ key }) => key.split("|").map((id) => nameOf.get(id) ?? id).join(" to ");
  const known = new Map(); // what a part of the map as it is does already

  /** Is a stretch at sea clear of land, but for its first `leave` degrees? */
  const clear = (a, b, leave) => {
    const d = Math.hypot((b[0] - a[0]) * land.kx, b[1] - a[1]), n = Math.max(1, Math.trunc(d / STEP));
    for (let i = 0; i <= n; i++) if (i / n * d >= leave && land.at(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) !== null) return false;
    return true;
  };
  const wetKm = (p) => land.judge(p.line, p.a, p.b).wet * kmOf(p.line);

  function onLand(part) {
    const out = [], link = links.get(part.key), j = land.judge(part.line, part.a, part.b), lake = land.inLake(part.line);
    if (link?.link === "strait") { if (j.wet * link.km > OPEN_WATER_KM) out.push(`${Math.round(j.wet * link.km)} km over open water: at most ${OPEN_WATER_KM}`); }
    else if (j.wet * kmOf(part.line) > wetKm(base.get(part.id)) + WET_KM) out.push("runs over water");
    if (lake) out.push(`runs through ${lake}`);
    if (j.astray > ASTRAY) out.push("leaves its two provinces, or crosses their border more than once");
    return out;
  }
  function toPort(part, parts) {
    const out = [], lake = land.inLake(part.line), at = part.line.at(-1);
    if (land.stray(part.line, part.a) * kmOf(part.line) > INLET_KM) out.push("leaves its province");
    if (lake) out.push(`runs through ${lake}`);
    for (const p of parts.values()) if (p.kind === "coast" && p.a === part.a && p.id !== part.id && dist(at, p.line.at(-1)) < PORTS_KM) out.push("two ports of a province must be 60 km apart");
    return out;
  }
  function atSea(part) {
    const port = part.kind === "sea", { on, close } = land.offences(part.line, port);
    const dry = port && part.line.slice(1).some((b, i) => !clear(part.line[i], b, i ? LEAVE : LEAVE_PORT));
    if (on > (port ? LAGOON_KM : 0) || dry) return ["runs over land"];
    return close > NARROW_KM ? [`${close} km too close to land: at most ${NARROW_KM}`] : [];
  }
  /** The other routes it cuts through, or that lie too close to it. */
  function others(part, parts) {
    const out = [], xs = part.line.map((p) => p[0]), ys = part.line.map((p) => p[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    for (const p of parts.values()) {
      if (p.id === part.id || MAY_CROSS.has(`${part.kind} ${p.kind}`)) continue;
      if (p.line.every(([x]) => x < box[0]) || p.line.every(([x]) => x > box[2]) || p.line.every(([, y]) => y < box[1]) || p.line.every(([, y]) => y > box[3])) continue;
      if (cuts(part.line, p.line).length) out.push(`cuts through ${title(p)}`);
    }
    for (const place of [part.a, part.b]) for (const p of partsAt(parts, place)) {
      if (p.id !== part.id && closeness(outOf(part, place), outOf(p, place)) > FORK_OK) out.push(`runs too close beside ${title(p)}`);
    }
    return out;
  }
  const check = (part, parts) => [...(part.kind === "road" ? onLand(part) : part.kind === "coast" ? toPort(part, parts) : atSea(part)), ...others(part, parts)];
  return {
    land, title,
    /** What is wrong with a part, in words; not what was so before it was redrawn. @returns {string[]} */
    problems(id, parts) {
      if (!known.has(id)) known.set(id, new Set(check(base.get(id), base)));
      return [...new Set(check(parts.get(id), parts))].filter((t) => !known.get(id).has(t));
    },
  };
}
