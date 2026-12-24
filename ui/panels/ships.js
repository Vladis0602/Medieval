// Building ships (stage 2 of the naval layer, D-189): the ship part of the Recruit tab and of the
// Build page. Whether an order would be accepted, and why not, comes from engine.checkOrder.

import { shipCost, shipHours, shipRoster } from "../../engine/index.js";
import { fleetUpkeep } from "../../engine/upkeep.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { costHtml } from "../parts/cost.js";
import { icon, resourceIcon } from "../parts/icons.js";
import { foldHtml } from "../parts/window.js";
import { hoursText } from "./build.js";

function blockedText(rej, cost, resources) {
  if (rej.code === "NotEnoughResources") return `Need ${Object.keys(cost).filter((r) => (resources[r] ?? 0) < cost[r]).map((r) => `${Math.ceil(cost[r] - (resources[r] ?? 0))} more ${r}`).join(", ")}`;
  if (rej.code === "BuildingRequired") { const m = /needs (.+) (\d+) in/.exec(rej.reason); return m ? `Needs ${m[1]} ${m[2]}` : rej.reason; }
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
    const cost = shipCost(rules, ship);
    const rej = engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: state.time, type: "BuildShip", payload: { provinceId: pid, ship } });
    return { ship, unit: ship, name: u.name, text: u.text, cost, hours: shipHours(rules, ship, prov.buildings), upkeep: fleetUpkeep(rules, { ships: { [ship]: 1 } }), unique: Boolean(u.culture),
      code: rej?.code ?? null, blocked: rej ? blockedText(rej, cost, state.realms[realmId].resources) : null, locked: rej?.code === "BuildingRequired" };
  });
}

/** The ship part of the Recruit tab, or null. */
export function shipsInfo(pid, ctx) {
  const options = shipOptions(pid, ctx);
  if (!options.length) return null;
  const { engine: { rules }, state } = ctx;
  const queue = state.provinces[pid].slipway.map((j) => {
    const active = j.startedAt !== null;
    return { jobId: j.id, name: rules.sea.units[j.ship]?.name ?? label(j.ship), active, progress: active ? Math.min(1, (state.time - j.startedAt) / Math.max(1, j.finishAt - j.startedAt)) : 0,
      hoursLeft: active ? Math.max(0, (j.finishAt - state.time) / MS_PER_HOUR) : null, refundPct: active ? rules.buildings.recruitment.cancelRefund : 1 };
  });
  return { options, queue, stock: state.realms[state.players[ctx.playerId].realmId].resources };
}

const upkeepText = (u) => Object.entries(u).filter(([, v]) => v > 0).map(([r, v]) => `${resourceIcon(r)}<span class="sr-only">${esc(label(r))} </span>${v.toFixed(1)}`).join(" ");

function optionHtml(o, stock) {
  return `<li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="ship:${esc(o.ship)}">${icon("ship", { cls: "icon-lg" })}<div class="build-text"><strong>${esc(o.name)}</strong>${o.unique ? ` <span class="badge">unique</span>` : ""}
<br>${costHtml(o.cost, stock)}
<br><span class="muted">${hoursText(o.hours)} · upkeep per h ${upkeepText(o.upkeep)}</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}<br><span class="muted">${esc(o.text)}</span></div>
<button type="button" class="btn" data-ship="${esc(o.ship)}"${o.blocked ? " disabled" : ""} aria-label="Build ${esc(o.name)}">Build</button></li>`;
}

/** @param {ReturnType<typeof shipsInfo>} s */
export function shipsHtml(s, folds = {}) {
  if (!s) return "";
  const list = `<ul class="plain cards build-list">${s.options.map((o) => optionHtml(o, s.stock)).join("")}</ul>`;
  const queue = s.queue.length ? `<ul class="plain cards build-list">${s.queue.map((q) => `<li class="build-option">${icon("ship", { cls: "icon-lg" })}<div class="build-text"><strong>${esc(q.name)}</strong><br><span class="muted">${
    q.active ? `${Math.floor(q.progress * 100)}% · ${hoursText(q.hoursLeft)} left<span class="meter build"><span style="width:${(q.progress * 100).toFixed(1)}%"></span></span>` : "waiting"}</span></div>
<button type="button" class="btn btn-secondary" data-cancel-ship="${esc(q.jobId)}" aria-label="Cancel ${esc(q.name)} (${Math.round(q.refundPct * 100)}% back)" data-hint="Cancel (${Math.round(q.refundPct * 100)}% back)">Cancel</button></li>`).join("")}</ul>` : "";
  const locked = s.options.every((o) => o.locked);
  return `${queue ? `<h3>On the slipway</h3>${queue}` : ""}${locked ? foldHtml("ships", "Ships need a Port and a Shipyard", folds.ships ?? false, list) : `<h3 id="ships">Ships</h3>${list}`}`;
}
