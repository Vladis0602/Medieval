// Building ships (stage 2 of the naval layer, D-189): the ship part of the Recruit tab and of the
// Build page. Whether an order would be accepted, and why not, comes from engine.checkOrder.

import { portSeas, realmCost, realmHours, shipCost, shipHours, shipRoster, unitRequirement } from "../../engine/index.js";
import { fleetUpkeep } from "../../engine/upkeep.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { costHtml, shortText, upkeepText } from "../parts/cost.js";
import { icon, shipPicture } from "../parts/icons.js";
import { hoursText } from "./build.js";

/** The yard a ship is built in: "Shipyard 2". */
export const yardOf = (rules, ship) => Object.entries(unitRequirement(rules.sea.yard, ship).needs).map(([id, level]) => `${rules.buildings.buildings[id].name} ${level}`).join(" and ");

function blockedText(rej, cost, resources, yard) {
  if (rej.code === "NotEnoughResources") return shortText(cost, resources);
  // A Shipyard stands only beside a Port, so without one the engine asks for the Port first. The yard is what the player looks for.
  if (rej.code === "BuildingRequired" && rej.needs) { const first = `${rej.needs.name} ${rej.needs.level}`; return `Needs ${yard}${yard.includes(first) ? "" : `, and a ${rej.needs.name} before it`}`; }
  if (rej.code === "QueueFull") return "Queue full";
  if (rej.code === "RecruitingStopped") return "Upkeep unpaid: the yards have stopped";
  if (rej.code === "Occupied") return "Under siege";
  return rej.reason;
}

/** Every ship of the realm as an order for one own province; [] where there is no coast. */
export function shipOptions(pid, { world, engine, state, playerId }) {
  const { rules } = engine;
  const { realmId } = state.players[playerId];
  const prov = state.provinces[pid];
  if (!world.seas?.ofProvince[pid]) return [];
  return shipRoster(rules, world.realms[realmId].culture).map((ship) => {
    const u = rules.sea.units[ship];
    const cost = realmCost(rules, world, state, realmId, "force", shipCost(rules, ship));
    const rej = engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: state.time, type: "BuildShip", payload: { provinceId: pid, ship } });
    return { ship, unit: ship, name: u.name, icon: shipPicture(rules, ship), text: u.text, cost, hours: realmHours(rules, world, state, realmId, "force", shipHours(rules, ship, prov.buildings)), upkeep: fleetUpkeep(rules, { ships: { [ship]: 1 } }), unique: Boolean(u.culture),
      code: rej?.code ?? null, blocked: rej ? blockedText(rej, cost, state.realms[realmId].resources, yardOf(rules, ship)) : null, locked: rej?.code === "BuildingRequired" };
  });
}

/** The ports of a province a new ship can lie in, the one nearest to the city first: [{id, name}]; [] if there is only one (D-294). */
export function portChoices(world, pid) {
  const geo = world.provinces[pid];
  const ids = [...new Set(Object.values(geo.ports))].sort((a, b) => Number(b === geo.homePort) - Number(a === geo.homePort));
  return ids.length < 2 ? [] : ids.map((id) => ({ id, name: portSeas(geo, id).map((z) => world.seas.zones[z].name).join(", ") }));
}

/** The ship part of the Recruit tab, or null. */
export function shipsInfo(pid, ctx) {
  const options = shipOptions(pid, ctx);
  if (!options.length) return null;
  const { engine: { rules }, state } = ctx;
  const ports = portChoices(ctx.world, pid);
  const queue = state.provinces[pid].slipway.map((j) => {
    const active = j.startedAt !== null;
    return { jobId: j.id, port: ports.find((x) => x.id === (j.port ?? ports[0].id))?.name ?? null, name: rules.sea.units[j.ship]?.name ?? label(j.ship), active, progress: active ? Math.min(1, (state.time - j.startedAt) / Math.max(1, j.finishAt - j.startedAt)) : 0,
      hoursLeft: active ? Math.max(0, (j.finishAt - state.time) / MS_PER_HOUR) : null, refundPct: active ? rules.buildings.recruitment.cancelRefund : 1 };
  });
  return { options, queue, ports, stock: state.realms[state.players[ctx.playerId].realmId].resources };
}

/** Which port the ship will lie in, where a province has several. @param {{id: string, name: string}[]} ports @param {(id: string) => string} [attr]  what its buttons carry */
export const portsHtml = (ports, port, attr = (id) => `data-port="${esc(id)}"`) => (ports.length ? `<p class="ship-port">Port it will lie in</p><div class="acts" role="group" aria-label="Port the ship will lie in">${ports.map((p, i) =>
  `<button type="button" class="btn btn-secondary" ${attr(p.id)} aria-pressed="${p.id === port}"${i ? "" : ` data-hint="Nearest to the city"`}>${icon("anchor")} ${esc(p.name)}</button>`).join("")}</div>` : "");

/** A picked ship with its price and the button that builds it. `port`: the player's choice, or null for the port nearest to the city. */
export function shipOptionHtml(o, stock, ports = [], port = null) {
  const at = ports.find((p) => p.id === port)?.id ?? ports[0]?.id;
  return `<ul class="plain cards build-list"><li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="ship:${esc(o.ship)}">${o.icon}<div class="build-text"><strong>${esc(o.name)}</strong>${o.unique ? ` <span class="badge">unique</span>` : ""}
<br>${costHtml(o.cost, stock)}
<br><span class="muted">${hoursText(o.hours)} · upkeep ${upkeepText(o.upkeep)}/h</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-ship="${esc(ports.length ? `${o.ship}:${at}` : o.ship)}"${o.blocked ? " disabled" : ""} aria-label="Build ${esc(o.name)}">Build</button></li></ul>${portsHtml(ports, at)}<p class="muted">${esc(o.text)}</p>`;
}
