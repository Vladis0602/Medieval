// A battle under way, for the province panel and tooltip (M5, D-096): the two sides, their armies,
// companies and strength left, the round and when the next one is fought. Strength is the share
// of hit points left of everything that has fought on that side; a side breaks and retreats
// below its retreat threshold (30%). Pure function of the state, tested in Node.

import { retreatShare } from "../../engine/combat.js";
import { battlesIn, sideRealms } from "../../engine/battles.js";
import { endName } from "../parts/roadNames.js";
import { borderFortName } from "../parts/borderForts.js";
import { wholeCompanies } from "../map/armies.js";

const COLOR_RE = /^#[0-9a-f]{6}$/i;

/** Who fights on a side. */
function sideHead(b, k, { world, view }) {
  const realm = world.realms[b.sides[k].realm];
  return {
    role: k === "a" ? "Attacker" : "Defender",
    realm: b.sides[k].realm,
    realmName: sideRealms(view, b.sides[k]).map((id) => world.realms[id]?.name ?? id).join(" and "),
    color: COLOR_RE.test(realm?.color ?? "") ? realm.color : "#888888",
    armies: b.sides[k].armies.length,
  };
}

/** The road a battle is fought on, or nulls for one in the city. */
function onRoad(b, pid, { world, rules }) {
  const roadTo = b.road ? (b.road.a === pid ? b.road.b : b.road.a) : null;
  return { roadTo, roadToName: roadTo ? endName(world, roadTo) : null, fort: b.fort ? { name: borderFortName(rules, b.fort.level), stormAt: b.fort.stormAt } : null };
}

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
  if (!b.combat) return { id: b.id, assault: Boolean(b.assault), round: null, nextRoundAt: null, sides: ["a", "b"].map((k) => ({ ...sideHead(b, k, { world, view }), companies: null, strength: null, breaksAt: null })), ...onRoad(b, pid, { world, rules }) }; // seen from a distance
  const sides = ["a", "b"].map((k) => {
    const side = b.combat.sides[k];
    let hp = 0, whole = 0;
    for (const [uid, n] of Object.entries(side.units)) {
      hp += n * (rules.units[uid]?.hp ?? 0);
      whole += n > rules.combat.companyGoneBelow ? wholeCompanies(n) : 0;
    }
    return {
      ...sideHead(b, k, { world, view }),
      companies: whole,
      strength: side.hp0 > 0 ? hp / side.hp0 : 0,
      breaksAt: retreatShare(rules, side),
    };
  });
  return {
    id: b.id, assault: Boolean(b.assault), round: b.combat.round, nextRoundAt: (b.fort?.stormAt ?? b.startedAt) + (b.combat.round + 1) * rules.time.combatRoundMs, sides,
    ...onRoad(b, pid, { world, rules }),
  };
}
