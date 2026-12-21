// The selected army, shown at the top of the province panel (M5, D-094): who it belongs to, its
// companies, where it is going and when it arrives, and a "Move here" / "Redirect here" button for
// the province shown in the panel. Whether the order would be accepted, and why not, comes from
// engine.checkOrder, like the Build and Recruit sections. PC side panel and mobile sheet share it.
// The full route preview (attrition, supply) and the battle forecast come with the next M5 items.

import { findRoute, routeStarts } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { formatGameTime } from "../format.js";
import { esc, label } from "./provinceInfo.js";
import { hoursText } from "./build.js";
import { armyName, companies } from "../map/armies.js";

/**
 * @param {string} armyId
 * @param {string|null} provinceId  the province in the panel: the Move button's target
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function armyInfo(armyId, provinceId, { world, engine, state, playerId }) {
  const a = state.armies?.[armyId];
  if (!a) return null;
  const rules = engine.rules;
  const realmId = state.players?.[playerId]?.realmId;
  const own = a.owner === realmId;
  const now = state.time;
  const owner = world.realms[a.owner];
  const units = Object.entries(a.units).filter(([, n]) => n > 0)
    .map(([id, n]) => ({ name: rules.units[id]?.name ?? label(id), count: n }));
  const provName = (pid) => world.provinces[pid]?.name ?? pid;
  let status = `In ${provName(a.location)}`;
  let etaAt = null;
  if (a.move) {
    const r = own ? findRoute(rules, world, state, a, routeStarts(a, now), a.move.dest) : null;
    etaAt = r ? r.arriveAt : null;
    status = `Marching to ${provName(a.move.dest)}`;
  }
  let order = null;
  const target = a.move ? a.move.dest : a.location;
  if (own && provinceId && provinceId !== target) {
    const type = a.move ? "Redirect" : "Move";
    const payload = { armyId, provinceId };
    const problem = engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: now, type, payload }); // null = accepted
    const r = problem ? null : findRoute(rules, world, state, a, routeStarts(a, now), provinceId);
    order = {
      type, provinceId, provinceName: provName(provinceId),
      blocked: problem ? problem.reason : null,
      hours: r ? (r.arriveAt - now) / MS_PER_HOUR : null,
      etaAt: r ? r.arriveAt : null,
    };
  }
  return {
    id: armyId, name: armyName(a), own, ownerName: owner?.name ?? a.owner, color: /^#[0-9a-fA-F]{6}$/.test(owner?.color ?? "") ? owner.color : "#888888",
    companies: companies(a), units, status, etaAt, hoursLeft: etaAt === null ? null : (etaAt - now) / MS_PER_HOUR, order,
  };
}

/**
 * The army section's HTML. The Move button carries data-move="Move|Redirect" and data-target.
 * @param {NonNullable<ReturnType<typeof armyInfo>>} a
 * @param {string} [notice]  the last move order's problem, if any
 * @param {"pc"|"touch"} [input]
 */
export function armySectionHtml(a, notice = "", input = "pc") {
  const units = a.units.map((u) => `${esc(u.name)} ×${u.count}`).join(" · ");
  // Only numbers that change rarely, so the panel (and its buttons) isn't rebuilt every few frames
  // while the game runs: the arrival time of a march, and the length of a proposed one.
  const eta = a.etaAt === null ? "" : ` · arrives ${esc(formatGameTime(a.etaAt))}`;
  const o = a.order;
  const verb = o?.type === "Redirect" ? "Redirect here" : "Move here";
  const button = o ? `<li class="build-option${o.blocked ? " is-blocked" : ""}"><div class="build-text"><strong>${verb}: ${esc(o.provinceName)}</strong>
${o.hours !== null ? `<br><span class="muted">about ${hoursText(o.hours)}</span>` : ""}${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="act-btn" data-move="${o.type}" data-target="${esc(o.provinceId)}"${o.blocked ? " disabled" : ""} aria-label="${verb}: ${esc(o.provinceName)}">${o.type === "Redirect" ? "Redirect" : "Move"}</button></li>` : "";
  const hint = a.own && !o
    ? `<p class="muted">${input === "touch" ? "Tap a province, then Move." : "Right-click a province to move there, or click it and press Move."}</p>`
    : "";
  return `<section class="army-section" id="army-section">
<div class="army-head"><h3><span class="swatch" style="background:${esc(a.color)}"></span>${esc(a.name)}</h3>
<button type="button" class="act-btn secondary" data-deselect-army aria-label="Deselect ${esc(a.name)}" title="Deselect (Esc)">Deselect</button></div>
<p class="muted">${esc(a.ownerName)} · ${a.companies} ${a.companies === 1 ? "company" : "companies"}</p>
<p>${units}</p>
<p class="muted">${esc(a.status)}${eta}</p>
${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
${button ? `<ul class="plain cards build-list">${button}</ul>` : ""}
${hint}
</section>`;
}
