// Army markers on the overlay layer (M5, D-083, D-094): where each field army is drawn, how armies
// standing in the same province fan out, the route line of a moving army, and which marker is
// under a screen point. Pure functions (no DOM), so they are tested in Node; mapView.js draws them.
//
// An army stands on its province's seat (the city dot). A moving army is drawn on the line of the road
// between the two seats of the link it is crossing (ui/map/ways.js), at the fraction the engine's leg gives for the
// current game time, so it moves smoothly every frame between the engine's timestamps. An army
// halted on a road (D-097) stands at its point on that line; armies at the same point fan out.
// Garrisons have no marker: the fort and the province panel show them (developer's choice).

import { legFraction, canonPoint } from "../../engine/roads.js";
import { pointXY } from "./roads.js";
import { createWays, marchLine } from "./ways.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { TOWNS_PPU } from "./towns.js";

/** Figurines take the place of the shields from this zoom on (px per map unit). */
export const FIGURES_PPU = TOWNS_PPU;

/** Marker sizes in screen px; the shield keeps its size at every zoom. */
export const MARKER = {
  /** Shield width and height. */
  width: 26,
  height: 31,
  /** Space between armies fanned out in one province (centre to centre). */
  spacing: 31,
  /** Armies in a capital stand this much higher, so that its star shows (D-169). */
  capitalLift: 7,
  /** Hit radius around a marker's centre: mouse, and touch (larger, D-018: 44 px targets). */
  hitMouse: 17,
  hitTouch: 22,
};

/**
 * How armies are drawn at a zoom (`ppu`: px per map unit): shields from afar, figurines once the towns are drawn
 * (D-284), which grow a little as the map comes closer. All in px.
 * @returns {{figures: boolean, scale: number, height: number, spacing: number}}
 */
export function armyLook(ppu) {
  if (ppu < FIGURES_PPU) return { figures: false, scale: 1, height: MARKER.height, spacing: MARKER.spacing };
  const scale = Math.min(1, 0.68 + (ppu - FIGURES_PPU) * 0.13);
  return { figures: true, scale, height: 46 * scale, spacing: 46 * scale };
}

/** Seat points of every province, built once per map. */
export function seatPoints(model) {
  return Object.fromEntries(model.mapData.provinces.map((p) => [p.id, model.proj.toXY(p.lon, p.lat)]));
}

/**
 * Whole companies in a count: battles leave fractional strength (D-096), and a company at 40%
 * still counts as one company.
 */
export const wholeCompanies = (n) => Math.ceil(n - 1e-6);

/** Companies in an army, damaged ones included; null when it is too far away to count (M9). */
export const companies = (army) => army.units === null ? null : Object.values(army.units).reduce((s, n) => s + wholeCompanies(n), 0);

/** An army's strength as a share of full strength (1 = undamaged), counting all it can win back where that is known (D-179). */
export function strength(army) {
  const whole = Object.entries(army.units).reduce((s, [u, n]) => s + Math.max(wholeCompanies(n), wholeCompanies(n + (army.lost?.[u] ?? 0))), 0);
  return whole ? Object.values(army.units).reduce((s, n) => s + n, 0) / whole : 0;
}

/** What stands on an army's shield: its companies, or one to three dots for a small, medium or large army. */
const SIZE_DOTS = { small: "•", medium: "••", large: "•••" };
export const shieldText = (army) => (army.units === null ? SIZE_DOTS[army.size] ?? "?" : String(companies(army)));

/** "×3", or "×3 (64%)" for damaged companies. */
export function countText(n) {
  const whole = wholeCompanies(n);
  const share = whole ? n / whole : 0;
  return share >= 0.995 ? `×${whole}` : `×${whole} (${Math.round(share * 100)}%)`;
}

/** Ids of the armies fighting a battle. */
function fightingArmies(view) {
  const ids = new Set();
  for (const b of Object.values(view.battles ?? {})) for (const k of ["a", "b"]) for (const id of b.sides[k].armies) ids.add(id);
  return ids;
}

/**
 * Battles to draw: crossed swords above the province's seat, or above the road point of a battle
 * on a road (and its army markers).
 * @param {Record<string, [number, number]>} seats
 * @param {{battles?: Record<string, any>}} view
 * @returns {{id: string, provinceId: string, road: boolean, x: number, y: number}[]}
 */
export function battleMarkers(seats, view, ways = createWays(seats)) {
  const out = [];
  for (const id of Object.keys(view.battles ?? {}).sort()) {
    const b = view.battles[id];
    const at = b.road ? pointXY(ways, b.road) : seats[b.provinceId];
    if (at) out.push({ id, provinceId: b.provinceId, road: Boolean(b.road), x: at[0], y: at[1] });
  }
  return out;
}

/**
 * Occupations to draw (D-098): a tower above the seat of every province a hostile army holds,
 * except while a battle is fought in its city (the swords are shown then).
 * @param {Record<string, [number, number]>} seats
 * @param {{provinces?: Record<string, any>, battles?: Record<string, any>}} view
 * @param {(prov: any) => number} [foodMax]  a province's full food stock, in days
 * @returns {{id: string, realm: string, blockade: boolean, food: number|null, breached: boolean, x: number, y: number}[]}
 *   food: null when seen only from a distance; else what the garrison has left, in eighths of its stock (steps, so the marker rarely changes)
 */
export function siegeMarkers(seats, view, foodMax = () => 0) {
  const fought = new Set(Object.values(view.battles ?? {}).filter((b) => !b.road).map((b) => b.provinceId));
  const out = [];
  for (const id of Object.keys(view.provinces ?? {}).sort()) {
    const p = view.provinces[id];
    const o = p.occupation;
    if (!o || fought.has(id) || !seats[id]) continue;
    out.push({ id, realm: o.realm, blockade: o.holdSince === null || o.holdSince === undefined, food: p.food === null ? null : foodSteps(p.food ?? 0, foodMax(p)), breached: p.fortLevel > 0 && p.fortHp !== null && p.fortHp <= 0, x: seats[id][0], y: seats[id][1] });
  }
  return out;
}

/** Food left in eighths of the full stock: 0 only when nothing is left. */
const foodSteps = (food, max) => (food <= 0 ? 0 : max > 0 ? Math.min(8, Math.ceil((food / max) * 8 - 1e-9)) : 8);

/**
 * A flame over every raided province (D-099), at its city.
 * @param {Record<string, [number, number]>} seats
 * @param {{provinces?: Record<string, any>}} view
 * @returns {{id: string, realm: string, x: number, y: number}[]}
 */
export function raidMarkers(seats, view) {
  const out = [];
  for (const id of Object.keys(view.provinces ?? {}).sort()) {
    const r = view.provinces[id].raid;
    if (!r || !seats[id]) continue;
    out.push({ id, realm: r.realm, x: seats[id][0], y: seats[id][1] });
  }
  return out;
}

/** A small flame, centred on (0, 0), about 10 px across. */
export function flamePath() {
  return "M0 6C-3.6 6 -5 3.4 -4.4 0.6C-3.9 -1.6 -2 -2.6 -1.6 -5.6C0.2 -4 0.6 -2.4 0.4 -0.8C1.2 -1.6 1.8 -2.8 1.8 -4C3.8 -2 5 0.6 4.4 2.8C3.9 4.8 2.2 6 0 6Z";
}

/** A small crenellated tower, centred on (0, 0), about 12 px across. */
export function towerPath() {
  return "M-4.5 5V-2.5H-5.5V-6H-3V-4.2H-1.2V-6H1.2V-4.2H3V-6H5.5V-2.5H4.5V5Z";
}

/** A crack from the top of that tower to its foot: the walls are breached. */
export function crackPath() {
  return "M0.8 -7L-1.2 -2.6L1.4 -0.4L-0.8 6";
}

/** Marker ids of armies out of sight start with this. */
const SEEN = "seen:";
/** The army behind a marker: on land, just landed (still a voyage, D-291) or last seen. */
export const armyShown = (view, id) => view.armies?.[id] ?? view.voyages?.[id]?.army ?? view.lastSeen?.[seenArmy(id)];
/** The army a marker of that kind stands for, or null for an army in sight. */
export const seenArmy = (id) => (id?.startsWith(SEEN) ? id.slice(SEEN.length) : null);

/** Age on a marker: "3 h", or "2 d" from two days on. */
export const ageText = (ms) => { const h = Math.floor(ms / MS_PER_HOUR); return h < 1 ? "<1 h" : h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`; };

/**
 * Field armies to draw and where: standing armies at their seat, fanned out side by side (slot
 * offsets in px, applied by the view at the current zoom); moving armies on their link.
 * @param {Record<string, [number, number]>} seats  seatPoints(model)
 * Armies lost from sight (view.lastSeen, D-137) stand where they were last seen, with `age`.
 * @param {{armies: Record<string, any>, lastSeen?: Record<string, any>}} view
 * @param {number} time  game ms
 * @param {number} [lift]  px armies in a town stand higher, so that the town under them shows (towns.js)
 * @param {number} [spacing]  px between armies side by side
 * @returns {{id: string, owner: string, age: string|null, x: number, y: number, dx: number, dy: number, spot?: string, size?: string, moving: boolean, count: number|null, text: string, fighting: boolean, retreating: boolean}[]}
 *   x, y in map units; dx, dy = offset in screen px; spot: the town or road point it stands at
 */
export function armyMarkers(seats, view, time, ways = createWays(seats), lift = 0, spacing = MARKER.spacing) {
  const out = [];
  const capitals = new Set(Object.values(view.realms ?? {}).map((r) => r.capital));
  const standing = new Map();
  const ids = Object.keys(view.armies ?? {}).sort();
  const ghosts = Object.values(view.lastSeen ?? {}).map((s) => ({ ...s, id: SEEN + s.id, role: "field", move: s.leg && { leg: s.leg } })).sort((x, y) => (x.id < y.id ? -1 : 1));
  const inBattle = fightingArmies(view);
  for (const a of [...ids.map((i) => view.armies[i]), ...ghosts]) {
    const { id } = a;
    const age = a.at === undefined ? null : ageText(time - a.at);
    if (a.role !== "field") continue;
    const count = companies(a), text = shieldText(a);
    const fighting = inBattle.has(id);
    const retreating = Boolean(a.move?.retreat);
    if (a.move?.leg) {
      const { leg } = a.move;
      const at = ways.at(leg.a, leg.b, legFraction(leg, a.at ?? time));
      if (!at) continue;
      out.push({ id, owner: a.owner, age, x: at[0], y: at[1], dx: 0, dy: 0, moving: true, count, size: a.size, text, fighting, retreating });
      continue;
    }
    const road = a.road ? canonPoint(a.road) : null;
    const at = road ? pointXY(ways, road) : seats[a.location];
    if (!at) continue;
    const m = { id, owner: a.owner, age, x: at[0], y: at[1], dx: 0, dy: road ? 0 : -Math.max(lift, capitals.has(a.location) ? MARKER.capitalLift : 0), moving: false, count, size: a.size, text, fighting, retreating };
    out.push(m);
    const key = road ? `${road.a}|${road.b}|${road.f.toFixed(6)}` : a.location;
    m.spot = key;
    if (!standing.has(key)) standing.set(key, []);
    standing.get(key).push(m);
  }
  for (const group of standing.values()) {
    group.forEach((m, i) => { m.dx = (i - (group.length - 1) / 2) * spacing; });
  }
  return out;
}

/**
 * Route line of a moving army in map units: its current position, the end of the leg it is on
 * (a city, or a road point it will halt at), every province still on its path, then the road
 * point at the end if it marches to one.
 * @param {Record<string, [number, number]>} seats
 * @param {any} army
 * @param {number} time
 * @returns {[number, number][]}
 */
export function routeLine(seats, army, time, ways = createWays(seats)) {
  if (!army.move?.leg) return [];
  const { leg, path } = army.move;
  const f = legFraction(leg, time);
  const city = leg.toFrac === 1 ? leg.b : leg.toFrac === 0 ? leg.a : null;
  if (!city) return ways.part(leg.a, leg.b, f, leg.toFrac); // it halts on this road
  return marchLine(ways, seats, { road: { a: leg.a, b: leg.b, f } }, [city, ...path], army.move.point);
}

/**
 * Where a waiting army will march (army.wait, D-171): from its marker through its planned route.
 * @param {Record<string, [number, number]>} seats
 * @param {any} army
 * @param {[number, number]} from
 * @returns {[number, number][]}
 */
export function waitingLine(seats, army, from, ways = createWays(seats)) {
  const { route, target } = army.wait;
  const rest = !army.road && route[0] === army.location ? route.slice(1) : route;
  const point = target.toward === undefined ? null : { a: target.province, b: target.toward, f: target.frac };
  return [from, ...marchLine(ways, seats, { seat: army.location, road: army.road }, rest, point).slice(1)];
}

/** SVG path data for a polyline. */
export function linePath(points) {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
}

/**
 * The marker under a screen point, or null: the nearest centre within the hit radius.
 * @param {{id: string, x: number, y: number, dx: number, dy?: number, height?: number, hidden?: boolean}[]} markers  height: px, if not a shield's
 * @param {(x: number, y: number) => [number, number]} toScreen  map units → box px
 * @param {number} sx
 * @param {number} sy
 * @param {number} radius  px
 */
export function markerAt(markers, toScreen, sx, sy, radius) {
  let best = null;
  let bestD = radius;
  for (const m of markers) {
    if (m.hidden) continue; // another one stands for it (piles.js)
    const [x, y] = markerCentre(m, toScreen);
    const taller = Math.max(0, ((m.height ?? 0) - MARKER.height) / 2); // a figurine is caught by its head and feet too
    const d = Math.hypot(x - sx, Math.max(0, Math.abs(y - sy) - taller));
    if (d <= bestD) { best = m.id; bestD = d; }
  }
  return best;
}

/** The middle of a marker on screen, in box px. */
export function markerCentre(m, toScreen) {
  const [x, y] = toScreen(m.x, m.y);
  return /** @type {[number, number]} */ ([x + m.dx, y + (m.dy ?? 0) - (m.height ?? MARKER.height) / 2]);
}

/** Ink or white text on a realm colour, whichever reads better. */
export function textOn(hex) {
  const c = (i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
  const lum = 0.2126 * c(0) + 0.7152 * c(1) + 0.0722 * c(2);
  return lum > 0.5 ? "#2b2116" : "#ffffff";
}

/** Shield outline in px, its tip at (0, 0) so the shield stands on the seat. */
export function shieldPath() {
  const w = MARKER.width / 2, h = MARKER.height;
  return `M${-w} ${-h}H${w}V${-h * 0.45}C${w} ${-h * 0.15} ${w * 0.4} ${-h * 0.05} 0 0C${-w * 0.4} ${-h * 0.05} ${-w} ${-h * 0.15} ${-w} ${-h * 0.45}Z`;
}

/** Crossed swords in px, centred on (0, 0): two blades, guards and pommels. */
export function swordsPath() {
  const blade = (s) => `M${-7 * s} -7L${3 * s} 3M${s} 5L${5 * s} 1M${3 * s} 3L${6.5 * s} 6.5`;
  return blade(1) + blade(-1);
}

/** Where the swords stand: above the shields on the seat, in px. */
export const BATTLE_MARK_Y = -(MARKER.height + 13);
