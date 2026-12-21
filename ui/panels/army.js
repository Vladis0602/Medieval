// The selected army, shown at the top of the province panel (M5, D-094, D-097): who it belongs to,
// its companies, where it is (a city, or holding a road) or going and when it arrives, a Halt
// button while it marches, the Pillage / Stop raiding switch (D-099), the standing order "retreat to
// X if attacked by a stronger army" with Set / Cancel (D-102), and a "Move here" / "Redirect here"
// button for the province shown in the panel or the road point aimed at. Whether the order would be accepted, and why not, comes from
// engine.checkOrder, like the Build and Recruit sections. PC side panel and mobile sheet share it.
// The route preview (D-095) and the battle forecast (D-101) come from routePreview.js.

import { icon, unitIcon } from "../parts/icons.js";
import { planMove, canonPoint } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { formatGameTime } from "../format.js";
import { esc, label } from "../html.js";
import { armyName, companies, countText, strength } from "../map/armies.js";
import { battleOf } from "../../engine/battles.js";
import { routePreviewInfo, routeDetailsHtml } from "./routePreview.js";

/**
 * @param {string} armyId
 * @param {string|{province?: string, road?: {a: string, b: string, f: number}}|null} target
 *   the Move button's target: the province in the panel, or a road point aimed at
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function armyInfo(armyId, target, { world, engine, state, playerId }) {
  const a = state.armies?.[armyId];
  if (!a) return null;
  const rules = engine.rules;
  const realmId = state.players?.[playerId]?.realmId;
  const own = a.owner === realmId;
  const now = state.time;
  const owner = world.realms[a.owner];
  const units = Object.entries(a.units).filter(([, n]) => n > 0)
    .map(([id, n]) => ({ name: rules.units[id]?.name ?? label(id), count: n, icon: unitIcon(rules, id) }));
  const provName = (pid) => world.provinces[pid]?.name ?? pid;
  let status = a.road ? roadText(a.road, a.location, provName) : `In ${provName(a.location)}`;
  let etaAt = null;
  const battle = battleOf(state, armyId);
  if (battle) status = `Fighting a battle ${battle.road ? `on the road between ${provName(battle.road.a)} and ${provName(battle.road.b)}` : `in ${provName(battle.provinceId)}`}`;
  if (a.move) {
    const goal = marchGoal(a);
    const r = own ? planMove(rules, world, state, a, now, goal) : null;
    etaAt = r ? r.arriveAt : null;
    const where = goal.toward === undefined ? provName(goal.province) : `the road from ${provName(goal.province)} to ${provName(goal.toward)}`;
    status = `${a.move.retreat ? "Retreating" : "Marching"} to ${where}`;
  }
  const order = routePreviewInfo(armyId, target, { world, engine, state, playerId });
  const standing = a.standing ? { provinceId: a.standing.provinceId, name: provName(a.standing.provinceId) } : null;
  return {
    id: armyId, name: armyName(a), own, ownerName: owner?.name ?? a.owner, color: /^#[0-9a-fA-F]{6}$/.test(owner?.color ?? "") ? owner.color : "#888888",
    companies: companies(a), strength: strength(a), units, status, fighting: Boolean(battle), etaAt, hoursLeft: etaAt === null ? null : (etaAt - now) / MS_PER_HOUR, order,
    canHalt: own && Boolean(a.move) && !battle, onRoad: Boolean(a.road),
    canRaid: own && a.role === "field", raiding: Boolean(a.raiding), slowedPct: rules.buildings.raiding.raiderSlowedPct,
    standing, standHere: own && a.role === "field" ? standHereOption(a, target, standing, { world, engine, state, playerId }) : null,
  };
}

/**
 * The "Retreat here if attacked by a stronger army" option for the province in the panel (D-102):
 * only for a province of your own that isn't already the standing order's target. Whether it would
 * be accepted, and why not, comes from engine.checkOrder.
 */
function standHereOption(a, target, standing, { world, engine, state, playerId }) {
  const pid = typeof target === "string" ? target : null;
  if (!pid || !world.provinces[pid] || pid === standing?.provinceId) return null;
  if (state.provinces[pid]?.owner !== a.owner) return null;
  const problem = engine.checkOrder(state, { // null = accepted
    orderId: "ui_check", playerId, issuedAt: state.time, type: "SetStandingOrder",
    payload: { armyId: a.id, kind: "RetreatIfStronger", provinceId: pid },
  }, state.time);
  return { provinceId: pid, name: world.provinces[pid].name, blocked: problem ? problem.reason : "" };
}

/** "Holding the road to Greenwood, on Westmarch's side" for an army halted on a road. */
function roadText(road, side, provName) {
  const p = canonPoint(road);
  const other = p.a === side ? p.b : p.a;
  return `Holding the road to ${provName(other)}, on ${provName(side)}'s side`;
}

/** Where a moving army is going, as a planMove target: a city, or the road point it halts at. */
export function marchGoal(a) {
  const m = a.move;
  if (m.point) return { province: m.point.a, toward: m.point.b, frac: m.point.f };
  if (!m.path.length && m.leg && m.leg.toFrac > 0 && m.leg.toFrac < 1) return { province: m.leg.a, toward: m.leg.b, frac: m.leg.toFrac };
  return { province: m.dest };
}

/**
 * The army section's HTML. The Move button carries data-move="Move|Redirect" and data-target.
 * @param {NonNullable<ReturnType<typeof armyInfo>>} a
 * @param {string} [notice]  the last move order's problem, if any
 * @param {"pc"|"touch"} [input]
 */
export function armySectionHtml(a, notice = "", input = "pc") {
  const units = a.units.map((u) => `<span class="unit">${u.icon}${esc(u.name)} ${countText(u.count)}</span>`).join(" ");
  // Only numbers that change rarely, so the panel (and its buttons) isn't rebuilt every few frames
  // while the game runs: the arrival time of a march, and the length of a proposed one.
  const eta = a.etaAt === null ? "" : ` · arrives ${esc(formatGameTime(a.etaAt))}`;
  const o = a.order;
  const verb = o?.type === "Redirect" ? "Redirect here" : "Move here";
  const button = o ? `<li class="build-option${o.blocked ? " is-blocked" : ""}"><div class="build-text"><strong>${verb}: ${esc(o.provinceName)}</strong>
${routeDetailsHtml(o)}${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-move="${o.type}" data-target="${esc(o.target)}"${o.blocked ? " disabled" : ""} aria-label="${verb}: ${esc(o.provinceName)}">${icon("move")} ${o.type === "Redirect" ? "Redirect" : "Move"}</button></li>` : "";
  const hint = a.own && !o && !a.fighting
    ? `<p class="muted">${input === "touch" ? "Tap a province or a road, then Move." : "Right-click a province or a road to move there, or click it and press Move."}</p>`
    : "";
  const halt = a.canHalt
    ? `<button type="button" class="btn btn-secondary" data-halt aria-label="Halt ${esc(a.name)}" title="Stop where it is (H)">${icon("halt")} Halt</button>`
    : "";
  const raid = !a.canRaid ? ""
    : a.raiding
      ? `<button type="button" class="btn btn-secondary" data-raid="StopPillage" aria-label="Stop raiding with ${esc(a.name)}" title="Stop raiding (P)">${icon("flame")} Stop raiding</button>`
      : `<button type="button" class="btn btn-secondary" data-raid="Pillage" aria-label="Raid the countryside with ${esc(a.name)}" title="Raid the countryside (P)">${icon("flame")} Pillage</button>`;
  const raidNote = a.raiding
    ? `<p class="fight">${icon("flame")} Raiding: loots enemy provinces where it stands, doesn't besiege, marches ${Math.round(a.slowedPct * 100)}% slower.</p>`
    : "";
  const actions = [halt, raid].filter(Boolean).join("");
  const standing = a.standing
    ? `<div class="army-standing"><p>${icon("retreat")} Standing order: retreat to <strong>${esc(a.standing.name)}</strong> if attacked by a stronger army.</p>
<button type="button" class="btn btn-secondary" data-standing="clear" aria-label="Cancel the standing order of ${esc(a.name)}">Cancel</button></div>`
    : "";
  const sh = a.standHere;
  const standOption = sh ? `<li class="build-option${sh.blocked ? " is-blocked" : ""}"><div class="build-text"><strong>Retreat here if attacked by a stronger army</strong>
<br><span class="muted">${a.standing ? `Replaces the order to fall back to ${esc(a.standing.name)}. ` : ""}When an enemy army arrives that the battle forecast says would beat it, ${esc(a.name)} marches to ${esc(sh.name)} instead of fighting.</span>${sh.blocked ? `<br><span class="blocked">${esc(sh.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-standing="set" data-target="${esc(sh.provinceId)}"${sh.blocked ? " disabled" : ""} aria-label="Retreat to ${esc(sh.name)} if attacked by a stronger army">Set</button></li>` : "";
  return `<section class="army-section" id="army-section">
<div class="army-head"><h3><span class="swatch" style="background:${esc(a.color)}"></span>${esc(a.name)}</h3>
<button type="button" class="btn btn-secondary" data-deselect-army aria-label="Deselect ${esc(a.name)}" title="Deselect (Esc)">Deselect</button></div>
<p class="muted">${esc(a.ownerName)} · ${a.companies} ${a.companies === 1 ? "company" : "companies"}${a.strength < 0.995 ? ` · ${Math.round(a.strength * 100)}% strength` : ""}</p>
<p>${units}</p>
<p class="${a.fighting ? "fight" : "muted"}">${a.fighting ? `${icon("swords")} ` : ""}${esc(a.status)}${eta}</p>
${raidNote}${actions ? `<div class="army-actions">${actions}</div>` : ""}
${standing}
${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
${button || standOption ? `<ul class="plain cards build-list">${button}${standOption}</ul>` : ""}
${hint}
</section>`;
}
