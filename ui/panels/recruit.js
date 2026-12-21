// Recruit menu (M5, GDD §7, §9, D-092): the "Recruit" section of the province panel for the
// player's own provinces: the recruitment queue and every unit of the realm's roster with its
// cost, manpower, training time and upkeep. Whether an order would be accepted, and why not,
// comes from engine.checkOrder. PC side panel and mobile bottom sheet share this content.

import { unitIcon } from "../parts/icons.js";
import { costHtml } from "../parts/cost.js";
import { realmRoster, recruitCost, recruitHours, armyUpkeep } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { hoursText } from "./build.js";

/** Short, player-facing text for an engine rejection. */
function blockedText(rej, cost, resources) {
  switch (rej.code) {
    case "NotEnoughResources": {
      const short = Object.keys(cost).filter((r) => (resources[r] ?? 0) < cost[r]);
      return `Need ${short.map((r) => `${Math.ceil(cost[r] - (resources[r] ?? 0))} more ${r}`).join(", ")}`;
    }
    case "BuildingRequired": {
      const m = /needs (.+) (\d+) in/.exec(rej.reason);
      return m ? `Needs ${m[1]} ${m[2]}` : rej.reason;
    }
    case "CapitalOnly": return "Only in your capital";
    case "QueueFull": return "Queue full";
    case "RecruitingStopped": return "Upkeep unpaid: recruiting stopped";
    default: return rej.reason;
  }
}

/**
 * Everything the recruit menu shows for one province, or null if it isn't the player's.
 * @param {string} id
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function recruitInfo(id, { world, engine, state, playerId }) {
  const player = state.players[playerId];
  const prov = state.provinces[id];
  if (!player || !prov || prov.owner !== player.realmId) return null;
  const { rules } = engine;
  const resources = state.realms[player.realmId].resources;
  const now = state.time;
  const check = (payload) => engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: now, type: "Recruit", payload });
  const options = realmRoster(rules.units, world.realms[player.realmId].culture).map((unit) => {
    const u = rules.units[unit];
    const cost = recruitCost(rules.units, unit);
    const rej = check({ provinceId: id, unit });
    return {
      unit, name: u.name, cost, icon: unitIcon(rules, unit, { cls: "icon-lg" }),
      hours: recruitHours(rules.units, rules.buildings, unit, prov.buildings),
      upkeep: armyUpkeep(rules, { units: { [unit]: 1 } }),
      unique: Boolean(u.culture),
      blocked: rej ? blockedText(rej, cost, resources) : null,
    };
  });
  // Units this province can train first, then the rest; roster order otherwise.
  options.sort((a, b) => Number(Boolean(a.blocked && /^Needs|^Only/.test(a.blocked))) - Number(Boolean(b.blocked && /^Needs|^Only/.test(b.blocked))));
  const queue = prov.recruitment.map((j) => {
    const active = j.startedAt !== null;
    const span = active ? j.finishAt - j.startedAt : 0;
    return {
      jobId: j.id, name: rules.units[j.unit]?.name ?? label(j.unit), icon: unitIcon(rules, j.unit, { cls: "icon-lg" }), active,
      progress: active && span > 0 ? Math.min(1, (now - j.startedAt) / span) : 0,
      hoursLeft: active ? Math.max(0, (j.finishAt - now) / MS_PER_HOUR) : null,
      refundPct: active ? rules.buildings.recruitment.cancelRefund : 1,
    };
  });
  return { provinceId: id, stock: resources, queue, options, max: rules.buildings.recruitment.activePerProvince + rules.buildings.recruitment.queuePerProvince };
}

const upkeepText = (u) => Object.entries(u).filter(([, v]) => v > 0).map(([r, v]) => `${v.toFixed(1)} ${esc(r)}`).join(" + ");

function optionHtml(o, stock) {
  return `<li class="build-option${o.blocked ? " is-blocked" : ""}">
${o.icon}<div class="build-text"><strong>${esc(o.name)}</strong>${o.unique ? ` <span class="badge">unique</span>` : ""}
<br>${costHtml(o.cost, stock)}
<br><span class="muted">${hoursText(o.hours)} · upkeep ${upkeepText(o.upkeep)}/h</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-recruit="${esc(o.unit)}"${o.blocked ? " disabled" : ""} aria-label="Recruit ${esc(o.name)}">Recruit</button>
</li>`;
}

function queueHtml(r) {
  if (!r.queue.length) return `<p class="muted">No companies in training.</p>`;
  return `<ul class="plain cards build-list">${r.queue.map((q) => {
    const state = q.active
      ? `${Math.floor(q.progress * 100)}% · ${hoursText(q.hoursLeft)} left<span class="meter build"><span style="width:${(q.progress * 100).toFixed(1)}%"></span></span>`
      : "waiting";
    const refund = ` (${Math.round(q.refundPct * 100)}% back)`;
    return `<li class="build-option">${q.icon}<div class="build-text"><strong>${esc(q.name)}</strong><br><span class="muted">${state}</span></div>
<button type="button" class="btn btn-secondary" data-cancel-recruit="${esc(q.jobId)}" aria-label="Cancel ${esc(q.name)}${refund}" title="Cancel${refund}">Cancel</button></li>`;
  }).join("")}</ul>`;
}

/**
 * The Recruit section's HTML. Buttons carry data-recruit or data-cancel-recruit.
 * @param {NonNullable<ReturnType<typeof recruitInfo>>} r
 * @param {string} [notice]  the last recruit order's problem, if any
 */
export function recruitSectionHtml(r, notice = "") {
  return `<section class="build" id="recruit-section"><h3>Recruit <span class="muted">· ${r.queue.length} / ${r.max} queued</span></h3>
${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
<h4>In training</h4>
${queueHtml(r)}
<h4>Companies</h4>
<ul class="plain cards build-list">${r.options.map((o) => optionHtml(o, r.stock)).join("")}</ul>
</section>`;
}
