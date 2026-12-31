// Taxes and the size of the realm (M12.7, D-176, D-178): the first section of the Court page. Pure: the
// engine says what each level brings once morale has settled (D-317) and when it may be changed again.

import { easyProvinces, settledIncome, sizePenalty, taxLevel } from "../../engine/index.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { infoHtml } from "../parts/info.js";
import { refusal } from "./refusal.js";
import { signed } from "../format.js";


/** @param {{world: any, engine: any, state: any, playerId: string}} ctx */
export function taxesInfo(ctx) {
  const { world, engine: { rules }, state, playerId } = ctx;
  const { realmId } = state.players[playerId];
  const now = taxLevel(rules, state, realmId);
  const provinces = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).length;
  if (!now || !provinces) return null;
  const chosen = state.realms[realmId].taxes.level;
  const T = rules.data.economy.taxes;
  const usual = settledIncome(rules, world, state, realmId, T.default);
  const levels = Object.entries(T.levels).map(([id, l]) => {
    const settled = id === T.default ? usual : settledIncome(rules, world, state, realmId, id);
    return {
      id, name: l.name, on: id === chosen, gold: settled.gold, others: usual.others ? Math.round((settled.others / usual.others - 1) * 100) : 0, morale: l.morale,
      blocked: id === chosen ? "" : refusal("SetTaxes", { level: id }, ctx)?.reason ?? "",
    };
  });
  const drift = rules.data.economy.morale.driftPerHour;
  return {
    settles: Math.max(...Object.values(T.levels).map((l) => Math.abs(l.morale) / (l.morale < 0 ? drift.down : drift.up))), normal: T.levels[T.default].name,
    levels, blocked: levels.find((l) => l.blocked)?.blocked ?? "", provinces, easy: easyProvinces(rules, world),
    penalty: sizePenalty(rules, world, provinces), perProvince: rules.data.economy.morale.size.penaltyPerProvince,
  };
}

/** The section. @param {ReturnType<typeof taxesInfo>} t */
export function taxesHtml(t, notice = "") {
  if (!t) return "";
  const level = (l) => `<button type="button" class="btn btn-secondary tax-level" data-tax="${esc(l.id)}" aria-pressed="${l.on}"${l.blocked ? " disabled" : ""}><strong>${esc(l.name)}</strong>
<span>${icon("gold")}<span class="sr-only">Gold </span>${signed(l.gold)}/h</span><span>${icon("sack")}<span class="sr-only">Other goods against ${esc(t.normal)} </span>${l.others ? `${signed(l.others)}%` : "±0"}</span><span>${icon("heart")}<span class="sr-only">Morale </span>${l.morale ? signed(l.morale) : "±0"}</span></button>`;
  const why = notice || t.blocked;
  const size = t.penalty
    ? `<p class="warn">${icon("warning")} ${t.provinces} of ${t.easy} provinces: morale −${Math.abs(t.penalty)} everywhere${infoHtml(`Your realm is too large to rule with ease. Each province above ${t.easy} costs ${Math.abs(t.perProvince)} morale everywhere.`)}</p>`
    : `<p class="muted" data-hint="Each province more costs ${Math.abs(t.perProvince)} morale everywhere.">You rule ${t.provinces} of ${t.easy} provinces with ease</p>`;
  return `<section id="court-taxes"><h3>Taxes <span class="muted">once morale has settled</span>${infoHtml(`Gold changes at once. Morale follows within about ${t.settles} h, and with it everything your provinces make. The buttons show what is left then: gold, all other goods against ${t.normal} taxes, and morale.`)}</h3><div class="tax-levels" role="group" aria-label="Taxes">${t.levels.map(level).join("")}</div>
${why ? `<p class="${notice ? "blocked" : "muted"}">${esc(why)}</p>` : ""}${size}</section>`;
}
