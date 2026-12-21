// Positions on roads (M5, GDD §9, §10, D-097): an army can stop anywhere on the road between two
// neighbouring provinces and hold it, Supremacy-style. A road point is {a, b, f}: the link from
// province a to province b, f the share of the way from a (0 < f < 1, by marching time). The
// point belongs to the province on its side of the border (f < 0.5 → a, else b). Hostile armies
// on the same road fight where they meet: head-on, overtaking, or one standing in the other's way.
// Pure reads of the state; the orders that use them are in engine/orders/movement.js.

import { hostile } from "./battles.js";

/** Positions closer than this to a city count as the city (shares of the road). */
export const ROAD_EPS = 1e-6;

/**
 * The same point written with the lower province id first, so two armies' points compare.
 * @param {{a: string, b: string, f: number}} p
 */
export function canonPoint(p) {
  return p.a < p.b ? { a: p.a, b: p.b, f: p.f } : { a: p.b, b: p.a, f: 1 - p.f };
}

/** Are two road points the same spot? */
export function samePoint(p, q) {
  if (!p || !q) return false;
  const x = canonPoint(p);
  const y = canonPoint(q);
  return x.a === y.a && x.b === y.b && Math.abs(x.f - y.f) < ROAD_EPS;
}

/**
 * The province a road point belongs to: the one on its side of the border (the halfway point
 * goes to the higher province id, whichever way the point is written).
 */
export function pointSide(p) {
  const c = canonPoint(p);
  return c.f < 0.5 ? c.a : c.b;
}

/** Where a moving army is on its leg at `time`, as a share from a (0) to b (1). */
export function legFraction(leg, time) {
  const span = leg.endAt - leg.startAt;
  const k = span > 0 ? Math.min(1, Math.max(0, (time - leg.startAt) / span)) : 1;
  return leg.fromFrac + (leg.toFrac - leg.fromFrac) * k;
}

/**
 * How an army moves along the road between provinces lo < hi from `time` on: position x (share
 * from lo), speed v (share per ms) and the time `until` which this holds. Null when it isn't on
 * that road.
 * @param {any} army
 * @param {string} lo
 * @param {string} hi
 * @param {number} time
 * @returns {{x: number, v: number, until: number}|null}
 */
export function trackOn(army, lo, hi, time) {
  if (army.road) {
    const p = canonPoint(army.road);
    return p.a === lo && p.b === hi ? { x: p.f, v: 0, until: Infinity } : null;
  }
  const leg = army.move?.leg;
  if (!leg) return null;
  const forward = leg.a === lo && leg.b === hi;
  if (!forward && !(leg.a === hi && leg.b === lo)) return null;
  const span = leg.endAt - leg.startAt;
  const f = legFraction(leg, time);
  const v = span > 0 && time < leg.endAt ? (leg.toFrac - leg.fromFrac) / span : 0;
  return { x: forward ? f : 1 - f, v: forward ? v : -v, until: leg.endAt };
}

/**
 * A token that changes whenever an army's motion changes, so a planned meeting can tell it is
 * out of date: the leg's schedule id while moving, the point while halted.
 * @param {any} army
 */
export function motionSig(army) {
  if (army.move) return army.move.scheduleId ?? "moving";
  if (army.road) {
    const p = canonPoint(army.road);
    return `road:${p.a}:${p.b}:${p.f}`;
  }
  return `city:${army.location}`;
}

/**
 * The next time two armies on the same road meet strictly between the cities, and where.
 * Armies already together (a battle, or the loser of one walking away) don't meet again.
 * @param {{x: number, v: number, until: number}} s
 * @param {{x: number, v: number, until: number}} t
 * @param {number} time
 * @returns {{at: number, x: number}|null}
 */
export function meeting(s, t, time) {
  const dv = s.v - t.v;
  if (dv === 0) return null;
  const dt = (t.x - s.x) / dv;
  if (!(dt > 0)) return null;
  const at = time + dt;
  if (at > Math.min(s.until, t.until)) return null;
  const x = s.x + s.v * dt;
  if (x <= ROAD_EPS || x >= 1 - ROAD_EPS) return null; // at a city: city contact handles it
  return { at, x };
}

/**
 * Hostile armies an army will meet on its road, soonest first (ties by army id).
 * @param {any} state
 * @param {any} army
 * @param {number} time
 * @returns {{other: any, at: number, point: {a: string, b: string, f: number}}[]}
 */
export function meetingsOf(state, army, time) {
  const where = army.road ?? army.move?.leg;
  if (!where) return [];
  const [lo, hi] = where.a < where.b ? [where.a, where.b] : [where.b, where.a];
  const mine = trackOn(army, lo, hi, time);
  const out = [];
  for (const other of Object.values(state.armies)) {
    if (other.id === army.id || other.role !== "field" || !hostile(state, army.owner, other.owner)) continue;
    const theirs = trackOn(other, lo, hi, time);
    if (!theirs) continue;
    const m = meeting(mine, theirs, time);
    if (m) out.push({ other, at: m.at, point: { a: lo, b: hi, f: m.x } });
  }
  return out.sort((p, q) => p.at - q.at || (p.other.id < q.other.id ? -1 : 1));
}
