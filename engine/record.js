// The match looked back on (M12, GDD §20, D-165): victory points over time, and what a realm did.
// Both are read from the event log, so nothing extra is kept in the state. They work on a player's
// view too: changes of owner are public, and a realm's own events are all in its view.

import { realmVp } from "./victory.js";
import { companiesOf } from "./units.js";

/**
 * Every major realm's VP from the start until now, one step for each province that changed hands.
 * @param {import("./world.js").World} world
 * @param {any} state  the state, or a player's view of it
 * @returns {{time: number, vp: Record<string, number>}[]}  the first at time 0, the last now
 */
export function vpHistory(world, state) {
  const majors = world.realmIds.filter((id) => !world.realms[id].minor);
  const start = realmVp(world, { provinces: world.scenario.provinces });
  let vp = Object.fromEntries(majors.map((id) => [id, start[id]]));
  const steps = [{ time: 0, vp }];
  for (const e of state.events) {
    const { provinceId } = e.payload;
    const [from, to] = e.type === "ProvinceCaptured" ? [e.payload.from, e.payload.to] : e.type === "ProvinceRevolted" ? [e.payload.realm, e.payload.to] : [];
    if (from === undefined) continue;
    const worth = world.provinces[provinceId].vp;
    vp = { ...vp };
    if (from in vp) vp[from] -= worth;
    if (to in vp) vp[to] += worth;
    if (steps.at(-1).time === e.time) steps[steps.length - 1] = { time: e.time, vp }; else steps.push({ time: e.time, vp });
  }
  if (steps.at(-1).time < state.time) steps.push({ time: state.time, vp });
  return steps;
}

const isOn = (side, realmId) => side.realm === realmId || Boolean(side.realms?.includes(realmId));

/** The side a realm fought on, or null. What was lost there and beaten counts whole, allies included. */
function addLosses(r, p, realmId) {
  const mine = isOn(p.attacker, realmId) ? "a" : isOn(p.defender, realmId) ? "b" : null;
  if (!mine) return null;
  const other = mine === "a" ? "b" : "a";
  r.companiesLost += companiesOf(p.start[mine]) - companiesOf(p.end[mine]);
  r.companiesBeaten += companiesOf(p.start[other]) - companiesOf(p.end[other]);
  return mine;
}

function addBattle(r, p, realmId) {
  const mine = addLosses(r, p, realmId);
  if (!mine) return;
  const won = p.timedOut ? mine === "b" : p.winner === mine;
  if (won) r.battlesWon += 1; else r.battlesLost += 1;
  if (won && p.assault && mine === "a") r.castlesStormed += 1;
}

/**
 * What a realm did in the match.
 * @param {any} state
 * @param {string} realmId
 */
export function realmRecord(state, realmId) {
  const r = {
    provincesTaken: 0, provincesLost: 0, battlesWon: 0, battlesLost: 0, castlesStormed: 0, companiesBeaten: 0, companiesLost: 0,
    built: 0, trained: 0, levies: 0, lordsCaptured: 0, lordsLost: 0, trades: 0,
  };
  for (const { type, payload: p } of state.events) {
    if (type === "ProvinceCaptured") { if (p.to === realmId) r.provincesTaken += 1; else if (p.from === realmId) r.provincesLost += 1; }
    else if (type === "BattleResolved") addBattle(r, p, realmId);
    else if (type === "SallyFought") addLosses(r, p, realmId);
    else if (type === "TradeAgreed") { if (p.from === realmId || p.to === realmId) r.trades += 1; }
    else if (type === "CommanderCaptured") { if (p.by === realmId) r.lordsCaptured += 1; else if (p.realm === realmId) r.lordsLost += 1; }
    else if (p.realm !== realmId) continue;
    else if (type === "ProvinceRevolted") r.provincesLost += 1;
    else if (type === "BuildingCompleted") r.built += 1;
    else if (type === "UnitRecruited") r.trained += 1;
    else if (type === "LeviesMustered") r.levies += companiesOf(p.units);
    else if (type === "CommanderKilled") r.lordsLost += 1;
  }
  return { ...r, companiesLost: Math.round(r.companiesLost), companiesBeaten: Math.round(r.companiesBeaten) };
}
