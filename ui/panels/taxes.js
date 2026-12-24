// Taxes and the size of the realm (M12.7, D-176, D-178): the first section of the Court page. Pure: the
// engine says what each level brings and when it may be changed again.

import { easyProvinces, realmIncome, sizePenalty, taxLevel } from "../../engine/index.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { refusal } from "./refusal.js";

const signed = (n, digits = 0) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(digits)}`;

/** @param {{world: any, engine: any, state: any, playerId: string}} ctx */
export function taxesInfo(ctx) {
  const { world, engine: { rules }, state, playerId } = ctx;
  const { realmId } = state.players[playerId];
  const now = taxLevel(rules, state, realmId);
  const provinces = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).length;
  if (!now || !provinces) return null;
  const gold = (realmIncome(rules, world, state)[realmId]?.gold ?? 0) / now.gold;
  const chosen = state.realms[realmId].taxes.level;
  const levels = Object.entries(rules.data.economy.taxes.levels).map(([id, l]) => ({
    id, name: l.name, on: id === chosen, gold: gold * l.gold, morale: l.morale, blocked: id === chosen ? "" : refusal("SetTaxes", { level: id }, ctx)?.reason ?? "",
  }));
  return {
    levels, blocked: levels.find((l) => l.blocked)?.blocked ?? "", provinces, easy: easyProvinces(rules, world),
    penalty: sizePenalty(rules, world, provinces), perProvince: rules.data.economy.morale.size.penaltyPerProvince,
  };
}

/** The section. @param {ReturnType<typeof taxesInfo>} t */
export function taxesHtml(t, notice = "") {
  if (!t) return "";
  const level = (l) => `<button type="button" class="btn btn-secondary tax-level" data-tax="${esc(l.id)}" aria-pressed="${l.on}"${l.blocked ? " disabled" : ""}><strong>${esc(l.name)}</strong>
<span>${signed(l.gold)} gold/h</span><span>${l.morale ? `morale ${signed(l.morale)}` : "morale ±0"}</span></button>`;
  const why = notice || t.blocked;
  const size = t.penalty
    ? `<p class="warn">${icon("warning")} Too large to rule: you hold ${t.provinces} provinces and rule ${t.easy} with ease. Morale heads ${Math.abs(t.penalty)} lower everywhere.</p>`
    : `<p class="muted">You hold ${t.provinces} of the ${t.easy} provinces you can rule with ease. Each one more costs ${Math.abs(t.perProvince)} morale everywhere.</p>`;
  return `<section id="court-taxes"><h3>Taxes</h3><div class="tax-levels" role="group" aria-label="Taxes">${t.levels.map(level).join("")}</div>
${why ? `<p class="${notice ? "blocked" : "muted"}">${esc(why)}</p>` : ""}<p class="muted">Gold changes at once. Morale follows within hours, and with it everything your provinces make.</p>${size}</section>`;
}
