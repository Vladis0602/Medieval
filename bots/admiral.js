// What a bot does at sea (stage 2 of the naval layer, D-193). At war it keeps a
// fleet, and a smaller one in peace while it trades by sea: a Shipyard in the Port that lies best, and the ship that does best
// against the hostile fleets it sees, tried out with the real combat code. The fleet guards the zones its own
// goods pass, hunts hostile fleets it can beat, blockades hostile Ports, or raids hostile coasts and where hostile goods pass or probably do, whichever is worth more; it goes home to repair, and
// when there is peace. A behaviour of bots/index.js.

import { buildersBusy, realmCost } from "../engine/greatWorks.js";
import { allied, alliesOf, atWar } from "../engine/diplomacy.js";
import { greatCircleKm } from "../engine/morale.js";
import { hulls } from "../engine/blockades.js";
import { workCost } from "../engine/buildings.js";
import { fleetsIn, fleetSpeed, isZone, nearestPort, placeName, portLain, sailingTimes, seaBattleOf, seaForecast, shipCount, shipsOf } from "../engine/fleets.js";
import { sameSpot } from "../engine/lanes.js";
import { veterans } from "../engine/veterans.js";
import { hasPort, missingForShip, shipCost, shipRoster } from "../engine/ships.js";
import { fleetUpkeep } from "../engine/upkeep.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { isMinor } from "./intel.js";
import { voyageZone } from "../engine/voyages.js";
import { incomeOf } from "./ledger.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function admiral(bot) {
  const { rules, world, state, realmId } = bot;
  const A = rules.data.bots.global.admiral;
  if (state.time < A.fromDay * MS_PER_DAY || Math.floor(state.time / MS_PER_HOUR) % A.everyHours !== 0) return [];
  const mine = Object.values(state.fleets).filter((f) => f.owner === realmId);
  const ports = Object.keys(world.seas.ofProvince).filter((pid) => state.provinces[pid].owner === realmId && hasPort(rules, state.provinces[pid]));
  if (!mine.length && !ports.length) return [];
  const foes = Object.keys(state.realms).filter((r) => !isMinor(r) && atWar(state, realmId, r));
  const coasts = Object.fromEntries(Object.values(world.seas.zones).map((z) => [z.id, z.coasts.filter((pid) => foes.includes(state.provinces[pid].owner)).length]));
  const reach = ports.length ? sailingTimes(rules, world, state, realmId, 12, ports[0]) : {};
  const lanes = likelyLanes(bot, foes);
  const war = Object.keys(coasts).some((z) => (coasts[z] || lanes[z]) && (reach[z] || mine.some((f) => f.at === z)));
  const share = war ? A.shareAtWar : Object.keys(tradeIn(bot)).length ? A.shareAtPeace : 0;
  const plunder = Object.keys(coasts).some((z) => coasts[z] && reach[z]);
  return [...(share && ports.length ? shipwrights(bot, mine, ports, reach, share, plunder) : []), ...command(bot, mine, war ? { coasts, lanes } : null)];
}

/**
 * Where the enemies' goods probably sail: from the sea nearest to an enemy's capital to those of its allies,
 * by the shortest lanes. Who is allied with whom and where the capitals are is known to all.
 * @returns {Record<string, number>}  zone: how many such trades cross it
 */
function likelyLanes({ world, state, realmId }, foes) {
  const n = {};
  const zones = Object.values(world.seas.zones);
  const seaOf = (r) => {
    const seat = world.provinces[state.realms[r].capital];
    return seat && [...zones].sort((a, b) => greatCircleKm(seat, a) - greatCircleKm(seat, b) || (a.id < b.id ? -1 : 1))[0]?.id;
  };
  for (const foe of foes) for (const mate of alliesOf(state, foe)) {
    if (mate === realmId || allied(state, mate, realmId) || (foes.includes(mate) && mate < foe)) continue;
    const [a, b] = [seaOf(foe), seaOf(mate)];
    if (a && b && a !== b) for (const z of laneWay(world, a, b)) n[z] = (n[z] ?? 0) + 1;
  }
  return n;
}

/** The zones from one to another by the shortest lanes, both included; none if there is no way. */
function laneWay(world, from, to) {
  const best = { [from]: { km: 0, prev: null } };
  const open = new Set([from]);
  while (open.size) {
    const cur = [...open].sort((a, b) => best[a].km - best[b].km || (a < b ? -1 : 1))[0];
    if (cur === to) break;
    open.delete(cur);
    for (const l of world.seas.zones[cur].lanes) {
      const km = best[cur].km + l.km;
      if (best[l.id] && best[l.id].km <= km) continue;
      best[l.id] = { km, prev: cur };
      open.add(l.id);
    }
  }
  const way = [];
  for (let z = best[to] ? to : null; z; z = best[z].prev) way.unshift(z);
  return way;
}

/** Hostile fleets the bot sees. */
const hostile = ({ state, realmId }) => Object.values(state.fleets).filter((f) => atWar(state, realmId, f.owner));

/** Own contracts that go through each zone. */
function tradeIn({ state }) {
  const n = {};
  for (const t of Object.values(state.trades)) if (t.suspended === null) for (const z of new Set(t.route?.lanes?.flat() ?? [])) n[z] = (n[z] ?? 0) + 1;
  return n;
}

/** Zones where raiders took its goods lately. */
const raidedZones = ({ rules, state, realmId }) => new Set(state.events.filter((e) => e.type === "GoodsRaided" && e.payload.realm === realmId
  && state.time - e.time < rules.data.bots.global.admiral.raidedDays * MS_PER_DAY).map((e) => e.payload.zoneId));

// ---- Ships

function shipwrights(bot, mine, ports, reach, share, plunder) {
  const { rules, world, state, realmId, purse, allowed } = bot;
  const A = rules.data.bots.global.admiral;
  if (state.realms[realmId].upkeepUnpaid) return [];
  const coming = ports.flatMap((pid) => state.provinces[pid].slipway.map((j) => ({ ships: { [j.ship]: 1 } })));
  const pays = [...mine, ...coming].reduce((s, f) => s + fleetUpkeep(rules, f).gold, 0);
  const use = plunder || Object.keys(tradeIn(bot)).length || state.cargoes.length || hostile(bot).length;
  if (!use && shipCount(shipsOf(mine)) >= A.idleShips) return []; // nothing to plunder, take, guard or fight
  if (coming.length || pays >= share * (incomeOf(bot).gold ?? 0)) return [];
  const yard = (pid) => state.provinces[pid].buildings.shipyard ?? 0;
  const [site] = [...ports].sort((a, b) => yard(b) - yard(a) || (reach[b] ? reach[b].hours : 0) - (reach[a] ? reach[a].hours : 0) || (a < b ? -1 : 1));
  const p = state.provinces[site];
  const roster = shipRoster(rules, world.realms[realmId].culture ?? null);
  const { ship, why } = choose(bot, roster, site, shipsOf(mine));
  const lacks = missingForShip(rules, ship, p);
  if (lacks) {
    const payload = { provinceId: site, building: lacks.building };
    const cost = realmCost(rules, world, state, realmId, "build", workCost(rules, world.provinces[site], p, lacks.building, (p.buildings[lacks.building] ?? 0) + 1));
    if (buildersBusy(world, state, site) || !purse.covers(cost, A.keepGold) || !allowed("Build", payload)) return [];
    purse.pay(cost);
    return [{ type: "Build", payload, why: `${rules.buildings.buildings[lacks.building].name} in ${world.provinces[site].name}: we want a ${rules.sea.units[ship].name}, ${why}` }];
  }
  const cost = realmCost(rules, world, state, realmId, "force", shipCost(rules, ship));
  const payload = { provinceId: site, ship };
  if (!purse.covers(cost, A.keepGold) || !allowed("BuildShip", payload)) return [];
  purse.pay(cost);
  return [{ type: "BuildShip", payload, why: `${rules.sea.units[ship].name}: ${why}` }];
}

/** The ship to build next: Raiders first where nobody hunts them, else what does best against the ships seen. */
function choose(bot, roster, site, have) {
  const { rules, world, state } = bot;
  const { units } = rules.sea;
  const seen = shipsOf(hostile(bot));
  const [zone] = world.seas.ofProvince[site];
  if (!shipCount(seen)) {
    const light = roster.find((id) => units[id].tags.includes("Light"));
    // More raiders than can take a full share are no use; and raided goods want a guard.
    const raiders = Object.entries(have).reduce((s, [id, n]) => s + (units[id].tags.includes("Light") ? n : 0), 0);
    const enough = raiders * units[light].raidShare >= rules.sea.fleet.raidShareMax - 1e-9;
    if (!enough && !raidedZones(bot).size) return { ship: light, why: "to raid their coasts and trade" };
    const ship = roster.find((id) => units[id].tags.includes(world.seas.zones[zone].waters === "open" ? "Tall" : "Oared"));
    return { ship, why: "the best fighter on these waters" };
  }
  const worth = (ships) => Object.entries(ships).reduce((s, [id, n]) => s + units[id].value * n, 0);
  const tried = roster.map((id) => {
    const f = seaForecast(rules, world, state, zone, { [id]: worth(seen) / units[id].value }, seen);
    return { ship: id, score: f.left.own - f.left.enemy, why: "it does best against the ships we have seen" };
  });
  return tried.sort((a, b) => b.score - a.score || (a.ship < b.ship ? -1 : 1))[0];
}

// ---- Fleets

function command(bot, mine, targets) {
  const { rules, world, state, allowed } = bot;
  const A = rules.data.bots.global.admiral;
  const out = [];
  const give = (type, payload, why) => { if (allowed(type, payload)) out.push({ type, payload, why }); };
  const joined = new Set();
  const taken = new Set();
  for (const f of mine) {
    if (f.move || joined.has(f.id) || seaBattleOf(state, f.id)) continue;
    const mate = mine.find((x) => x.id !== f.id && sameSpot(x, f) && portLain(world, x) === portLain(world, f) && !joined.has(x.id) && !seaBattleOf(state, x.id));
    if (mate) {
      joined.add(f.id).add(mate.id);
      give("MergeFleets", { fleetId: mate.id, intoFleetId: f.id }, "One strong fleet is better than two weak ones");
      continue;
    }
    const atSea = isZone(world, f.at);
    const damage = shipCount(f.lost) / (shipCount(f.lost) + shipCount(f.ships));
    if (!targets || damage > (atSea ? A.lostToRepair : A.lostToRepair / 4)) {
      const port = atSea ? nearestPort(rules, world, state, f) : null;
      if (port) give("MoveFleet", { fleetId: f.id, to: port.place }, targets ? `Home to ${placeName(world, port.place)} for repairs` : "No enemy at sea: home");
      continue;
    }
    if (!atSea && shipCount(f.ships) < A.minShips) continue;
    const convoy = targets && escortFor(bot, f, taken);
    if (convoy) {
      taken.add(convoy.id);
      if (convoy.place !== f.at) give("MoveFleet", { fleetId: f.id, to: convoy.place, task: "escort" }, `Meet our army in ${placeName(world, convoy.place)} and see it across`);
      else if (f.task !== "escort") give("SetFleetTask", { fleetId: f.id, task: "escort" }, "See our army across the sea");
      continue;
    }
    const plan = bestPlan(bot, f, targets, taken);
    if (!plan) continue;
    taken.add(`${plan.zone}/${plan.task}`);
    if (plan.zone !== f.at) give("MoveFleet", { fleetId: f.id, to: plan.zone, task: plan.task }, plan.why);
    else if (plan.task !== f.task) give("SetFleetTask", { fleetId: f.id, task: plan.task }, plan.why);
  }
  return out;
}

/** An own army that boards, marches to its Port or is at sea near enough to go with: {id, place}, or null. */
function escortFor({ rules, world, state, realmId }, f, taken) {
  const { escortHours } = rules.data.bots.global.admiral;
  const times = sailingTimes(rules, world, state, realmId, fleetSpeed(rules, f.ships), f.at, f.move ? null : portLain(world, f));
  const trips = [...Object.entries(state.embarks).map(([id, e]) => ({ id, place: e.port })),
    ...Object.values(state.voyages).filter((v) => v.owner === realmId && !v.retreat).map((v) => ({ id: v.id, place: voyageZone(world, v, state.time) }))];
  return trips.filter((t) => !taken.has(t.id) && times[t.place]?.hours <= escortHours).sort((a, b) => times[a.place].hours - times[b.place].hours || (a.id < b.id ? -1 : 1))[0] ?? null;
}

/** Where a fleet is worth most, and what it does there; null to stay as it is. */
function bestPlan(bot, f, { coasts, lanes }, taken) {
  const { rules, world, state, realmId, weights } = bot;
  const A = rules.data.bots.global.admiral;
  const times = sailingTimes(rules, world, state, realmId, fleetSpeed(rules, f.ships), f.at, f.move ? null : portLain(world, f));
  const trade = tradeIn(bot);
  const cargo = {};
  for (const c of state.cargoes) if (atWar(state, realmId, c.from) || atWar(state, realmId, c.to)) cargo[c.zone] = (cargo[c.zone] ?? 0) + 1;
  const raided = raidedZones(bot);
  const prey = {};
  for (const v of Object.values(state.voyages)) if (atWar(state, realmId, v.owner)) { const z = voyageZone(world, v, state.time); prey[z] = (prey[z] ?? 0) + 1; }
  const [strong, friends] = [hulls(f.ships) >= rules.sea.fleet.holdShips, new Set([realmId, ...alliesOf(state, realmId)])];
  /** What closing the hostile Ports of a zone is worth: most where we besiege one. Whether an unseen town has a Port is a guess. */
  const closing = (zone) => (!strong ? 0 : world.seas.zones[zone].coasts.reduce((s, pid) => {
    const p = state.provinces[pid];
    if (isMinor(p.owner) || !atWar(state, realmId, p.owner)) return s;
    const port = state.seaSeen.includes(zone) ? Number(state.portsSeen.includes(pid)) : A.unseenPort;
    return s + port * (A.blockadePort + (friends.has(p.occupation?.realm) ? A.blockadeSiege : 0));
  }, 0));
  /** Ports of ours or our allies that are closed on this side. */
  const closed = (zone) => world.seas.zones[zone].coasts.filter((pid) => friends.has(state.provinces[pid].owner) && state.blockades[pid]?.zones.includes(zone)).length;
  const plans = [];
  for (const zone of Object.keys(world.seas.zones)) {
    if (!times[zone]) continue;
    const there = fleetsIn(state, zone).filter((x) => atWar(state, realmId, x.owner)), foes = shipsOf(there);
    if (shipCount(foes) && seaForecast(rules, world, state, zone, f.ships, foes, { own: veterans(rules.sea, [f]), enemy: veterans(rules.sea, there) }).winner !== "a") continue;
    const far = times[zone].hours / A.hoursPerPoint;
    const { name } = world.seas.zones[zone];
    const guard = (trade[zone] ?? 0) * A.guardTrade + (raided.has(zone) || (shipCount(foes) && trade[zone]) ? A.guardRaided : 0) + (shipCount(foes) ? A.hunt + closed(zone) * A.relief : 0) + (prey[zone] ?? 0) * A.intercept;
    const raid = (coasts[zone] * A.raidCoast + (lanes[zone] ?? 0) * A.raidLane + (cargo[zone] ?? 0) * A.raidCargo) * (0.5 + weights.aggression);
    const block = closing(zone);
    if (block) plans.push({ zone, task: "blockade", score: block - far, why: `Blockade ${name}: close the enemy Ports there` });
    if (guard) plans.push({ zone, task: "guard", score: guard - far, why: shipCount(foes) ? `Hunt the hostile ships in ${name}: we are stronger` : prey[zone] ? `Catch the hostile army in ${name}` : `Guard ${name}: our goods pass there` });
    if (raid) plans.push({ zone, task: "raid", score: raid - far, why: coasts[zone] ? `Raid ${name}: plunder the enemy coast` : `Raid ${name}: our enemies trade there` });
  }
  const free = plans.filter((p) => !taken.has(`${p.zone}/${p.task}`)).sort((a, b) => b.score - a.score || (a.zone < b.zone ? -1 : 1));
  const now = free.find((p) => p.zone === f.at && p.task === f.task);
  const [best] = free;
  return !best || best.score <= 0 || (now && best.score - now.score < A.change) ? now ?? null : best;
}
