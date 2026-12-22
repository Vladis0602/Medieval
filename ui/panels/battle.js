// A battle under way, for the province panel and tooltip (M5, D-096): the two sides, their armies,
// companies and strength left, the round and when the next one is fought. Strength is the share
// of hit points left of everything that has fought on that side; a side breaks and retreats
// below its retreat threshold (30%). Pure function of the state, tested in Node.

import { battlesIn } from "../../engine/battles.js";
import { wholeCompanies } from "../map/armies.js";

const COLOR_RE = /^#[0-9a-f]{6}$/i;

/**
 * @param {string} pid
 * @param {{world: any, rules: any, view: any}} ctx
 * @returns {null | {id: string, round: number, nextRoundAt: number, sides: {role: string, realm: string, realmName: string,
 *   color: string, armies: number, companies: number, strength: number, breaksAt: number}[]}}
 */
export function battleInfo(pid, { world, rules, view }) {
  // The city's battle first, else one on this province's side of a road (D-097).
  const all = battlesIn(view, pid).sort((x, y) => Number(Boolean(x.road)) - Number(Boolean(y.road)) || (x.id < y.id ? -1 : 1));
  const b = all[0];
  if (!b) return null;
  const roadTo = b.road ? (b.road.a === pid ? b.road.b : b.road.a) : null;
  const sides = ["a", "b"].map((k) => {
    const side = b.combat.sides[k];
    let hp = 0, whole = 0;
    for (const [uid, n] of Object.entries(side.units)) {
      hp += n * (rules.units[uid]?.hp ?? 0);
      whole += n > rules.combat.companyGoneBelow ? wholeCompanies(n) : 0;
    }
    const realm = world.realms[b.sides[k].realm];
    return {
      role: k === "a" ? "Attacker" : "Defender",
      realm: b.sides[k].realm,
      realmName: realm?.name ?? b.sides[k].realm,
      color: COLOR_RE.test(realm?.color ?? "") ? realm.color : "#888888",
      armies: b.sides[k].armies.length,
      companies: whole,
      strength: side.hp0 > 0 ? hp / side.hp0 : 0,
      breaksAt: side.retreatAt,
    };
  });
  return {
    id: b.id, assault: Boolean(b.assault), round: b.combat.round, nextRoundAt: b.startedAt + (b.combat.round + 1) * rules.time.combatRoundMs, sides,
    roadTo, roadToName: roadTo ? world.provinces[roadTo]?.name ?? roadTo : null,
  };
}
