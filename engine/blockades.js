// Blockades and closed straits (stage 3 of the naval layer, D-195 to D-197).
//
//   A fleet with the task "blockade" closes every Port of its enemies on its sea zone, if it and others
//   at war with the Port's realm have fleet.holdShips ships there for it. No goods pass between a
//   closed Port and that zone (engine/trade.js), so its lanes pay no dues either. A Port on two seas stays open on
//   the other one. Goods that only cross the zone are for raiders.
//   A castle under siege gets food by sea while its Port is open on some side: it eats its stock at
//   fleet.openPortFood of the speed.
//   As many ships, on guard or blockading, close the straits on their zone to hostile armies.
//
// state.blockades is brought up to date on every economy tick: {provinceId: {zones, by, since}}.
// A fleet that fights still holds a blockade that stood before, but can't begin one.

import { atWar } from "./diplomacy.js";
import { fleetsIn, seaBattleOf } from "./fleets.js";
import { hasPort } from "./ships.js";
import { MINOR_PREFIX } from "./world.js";

/** Ships, damaged ones included. */
export const hulls = (ships) => Object.values(ships ?? {}).reduce((s, n) => s + Math.ceil(n - 1e-9), 0);

/** The fleets that hold a zone against a realm with one of these tasks; none if they are too few. */
function holders(rules, state, zone, realm, tasks, fighting = false) {
  const fleets = fleetsIn(state, zone).filter((f) => tasks.includes(f.task) && atWar(state, f.owner, realm) && (fighting || !seaBattleOf(state, f.id)));
  return fleets.reduce((s, f) => s + hulls(f.ships), 0) >= rules.sea.fleet.holdShips ? fleets : [];
}

/** Is a province's Port closed toward this zone? */
export const portClosed = (state, pid, zone) => Boolean(state.blockades?.[pid]?.zones.includes(zone));

/** Is it closed on every side? */
export const portShut = (world, state, pid) => (world.seas.ofProvince[pid] ?? []).every((z) => portClosed(state, pid, z));

/** How fast a besieged garrison eats its food: slower while ships still bring some. */
export function siegeHunger(rules, world, state, pid) {
  return world.seas.ofProvince[pid] && hasPort(rules, state.provinces[pid]) && !portShut(world, state, pid) ? rules.sea.fleet.openPortFood : 1;
}

/** Is the way between two provinces a strait that hostile ships close to this realm's armies? */
export function straitClosed(rules, world, state, realm, a, b) {
  if (world.provinces[a]?.neighbors.find((n) => n.id === b)?.link !== "strait") return false;
  const { ofProvince } = world.seas;
  return (ofProvince[a] ?? []).some((z) => ofProvince[b]?.includes(z) && holders(rules, state, z, realm, ["guard", "blockade"]).length > 0);
}

/** The Ports a fleet of this realm would close in a zone, as far as a view knows (`portsSeen`). */
export const portsToClose = (rules, world, state, realm, zone) => world.seas.zones[zone].coasts.filter((pid) => atWar(state, realm, state.provinces[pid].owner) && (state.portsSeen ? state.portsSeen.includes(pid) : hasPort(rules, state.provinces[pid])));

/** Economy-tick system: which Ports are closed now. */
export function blockadeTick(draft, ctx) {
  const { rules, world } = ctx;
  if (!world) return;
  for (const pid of Object.keys(world.seas.ofProvince).sort()) {
    const p = draft.provinces[pid];
    const old = draft.blockades[pid];
    const by = {};
    const open = p.owner.startsWith(MINOR_PREFIX) || !hasPort(rules, p);
    const zones = open ? [] : world.seas.ofProvince[pid].filter((z) => {
      const fleets = holders(rules, draft, z, p.owner, ["blockade"], Boolean(old?.zones.includes(z)));
      for (const f of fleets) by[f.owner] = (by[f.owner] ?? 0) + hulls(f.ships);
      return fleets.length > 0;
    });
    if (!zones.length) {
      if (!old) continue;
      delete draft.blockades[pid];
      ctx.emit("BlockadeLifted", { provinceId: pid, realm: p.owner, by: old.by });
      continue;
    }
    const leader = by[old?.by] ? old.by : Object.keys(by).sort((a, b) => by[b] - by[a] || (a < b ? -1 : 1))[0];
    draft.blockades[pid] = { zones, by: leader, since: old?.since ?? draft.time };
    if (!old) ctx.emit("BlockadeBegan", { provinceId: pid, realm: p.owner, by: leader, zoneId: zones[0], shut: portShut(world, draft, pid) });
  }
}
