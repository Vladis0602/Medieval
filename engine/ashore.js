// Coming ashore (D-202), and the seafaring cultures who are better at it (D-203). Pure reads.
// Numbers: ships.json `transport`.
//
//   An army that lands on an open shore is in disorder for ashoreHours (in the match's pace): in that
//   province it deals only ashoreDamage of its damage, whoever attacks. army.ashore = {provinceId,
//   until, damage}; absent for all others, and without meaning once it is over or the army elsewhere.

import { paceOf } from "./pace.js";
import { MS_PER_HOUR } from "./time.js";

/** What a seafaring culture does better (ships.json transport.seafarers), or null for any other realm. */
export function seafarer(rules, world, realm) {
  const S = rules.sea.transport.seafarers;
  return S?.cultures.includes(world.realms[realm]?.culture) ? S : null;
}

/** The state of an army that has just come off its ships onto an open shore. `heldUp`: ms before it can fight, in front of a coastal fort (D-222). */
export function comeAshore(rules, world, state, realm, provinceId, heldUp = 0) {
  const T = rules.sea.transport;
  return { provinceId, until: Math.ceil(state.time + heldUp + (T.ashoreHours / paceOf(rules, state).marchSpeed) * MS_PER_HOUR), damage: seafarer(rules, world, realm)?.ashoreDamage ?? T.ashoreDamage };
}

/** Is an army in a province still in disorder from its landing there? */
export const isAshore = (state, army, pid = army.location) => Boolean(army.ashore) && army.ashore.provinceId === pid && army.ashore.until > state.time;

/** What the landing costs a side in damage, as a share (−0.5 = half): by the strength of those just ashore. 0 for none. */
export function ashorePct(rules, state, armies, pid) {
  let all = 0, lost = 0;
  for (const a of armies) {
    const hp = Object.entries(a.units ?? {}).reduce((s, [u, n]) => s + n * rules.units[u].hp, 0);
    all += hp;
    if (isAshore(state, a, pid)) lost += hp * (1 - a.ashore.damage);
  }
  return all > 0 && lost > 0 ? -lost / all : 0;
}

/** Two armies become one: it is in disorder as long as either was, so merging doesn't cut it short. */
export function mergeAshore(state, into, from) {
  if (!isAshore(state, from)) return;
  into.ashore = isAshore(state, into) ? { ...into.ashore, until: Math.max(into.ashore.until, from.ashore.until), damage: Math.min(into.ashore.damage, from.ashore.damage) } : { ...from.ashore };
}
