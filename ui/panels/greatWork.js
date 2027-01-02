// The Great Work of a realm (GDD §7, D-310): its card in the Build tab of the city it stands in and on the
// realm's Build page, and the line in the Overview of anyone's city. Whether it can be ordered, and why
// not, comes from engine.checkOrder. Buttons carry data-great: "BuildGreatWork" or "CancelGreatWork".

import { greatWorkActive, greatWorkCost, greatWorkState, paceOf } from "../../engine/index.js";
import { finishTime, winterTimeMultiplier } from "../../engine/buildings.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { rounded, wholeNumber } from "../format.js";
import { esc } from "../html.js";
import { costHtml } from "../parts/cost.js";
import { infoHtml } from "../parts/info.js";
import { workPicture } from "../parts/workPictures.js";
import { hoursText } from "./build.js";

/** How far a work is, in words. */
const stageText = (w) => (w.stage >= w.stages ? w.active ? "finished" : "finished, but the city is lost" : `${w.stage} of ${w.stages} stages finished`);

/** The work that stands in this province, whoever's it is; null without one. */
export function workAt(pid, { world, rules, state }) {
  const realm = Object.values(world.realms).find((r) => r.greatWork?.provinceId === pid);
  if (!realm) return null;
  const { kind, name, text } = realm.greatWork, G = rules.data.greatWorks;
  return { realmId: realm.id, realm: realm.name, kind, name, history: text ?? "", kindName: G.kinds[kind].name, benefit: G.kinds[kind].benefit,
    stage: greatWorkState(state, realm.id).stage, stages: G.stages, active: greatWorkActive(rules, world, state, realm.id) };
}

/**
 * Everything the card shows, for the player's own work; null for a realm without one.
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function greatWorkInfo({ world, engine, state, playerId }) {
  const { realmId } = state.players[playerId];
  const work = world.realms[realmId].greatWork, { rules } = engine;
  if (!work) return null;
  const { job } = greatWorkState(state, realmId), G = rules.data.greatWorks, city = world.provinces[work.provinceId];
  const cost = greatWorkCost(rules, world, state, realmId), rej = engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: state.time, type: "BuildGreatWork", payload: {} });
  const { gold } = state.realms[realmId].resources;
  const lacks = [cost.short.includes("gold") && `${wholeNumber(Math.ceil(cost.gold - gold))} more gold`, cost.short.includes("goods") && `${wholeNumber(Math.ceil(cost.goods - G.goods.reduce((s, r) => s + Math.floor(cost.cost[r] ?? 0), 0)))} more goods`].filter(Boolean);
  const end = finishTime(rules.terrain, state.time, G.stageHours * paceOf(rules, state).buildTime, winterTimeMultiplier(rules.buildings, rules.terrain, city.climate), world.scenario.startSeason);
  return {
    ...workAt(work.provinceId, { world, rules, state }), provinceId: work.provinceId, city: city.name, cost, goods: G.goods, stock: state.realms[realmId].resources,
    hours: (end - state.time) / MS_PER_HOUR, held: Boolean(state.provinces[work.provinceId].occupation),
    blocked: !rej ? null : rej.code === "NotEnoughResources" ? `Need ${lacks.join(" and ")}` : rej.code === "ConstructionBlocked" ? "An enemy army holds the city" : rej.reason,
    job: job && { stage: job.stage, hoursLeft: Math.max(0, (job.finishAt - state.time) / MS_PER_HOUR), progress: Math.min(1, Math.max(0, (state.time - job.startedAt) / (job.finishAt - job.startedAt))), refundPct: rules.buildings.construction.cancelRefund },
  };
}

const RULES = "Built once in a match, in three stages. It needs no building slot, but it keeps the city's builders busy: other buildings there wait until the stage is finished. The price of a stage goes by how many provinces you hold when it begins, and the goods come from what you have most of: grain, timber or iron. The benefit starts when the last stage is finished. If you lose the city, the benefit and a stage under way are lost; finished stages stay, and the benefit returns with the city.";

/** @param {NonNullable<ReturnType<typeof greatWorkInfo>>} w @param {{notice?: string, away?: boolean}} [o]  away: shown outside its city, so it says where it stands */
export function greatWorkHtml(w, { notice = "", away = false } = {}) {
  const done = w.stage >= w.stages, { job } = w;
  const dots = `<span class="work-stages" aria-hidden="true">${Array.from({ length: w.stages }, (_, i) => `<i class="${i < w.stage ? "is-done" : job && i === w.stage ? "is-now" : ""}"></i>`).join("")}</span>`;
  // With too few goods there is no telling which would be taken: the price in words.
  const price = `${w.cost.short.includes("goods") ? `${rounded(w.cost.gold)} gold and ${rounded(w.cost.goods)} goods` : costHtml(w.cost.cost, w.stock)} <span class="muted">${hoursText(w.hours)}</span>`;
  const now = job ? `<span class="muted">Stage ${job.stage}: ${Math.floor(job.progress * 100)}% · ${w.held ? "at rest while an enemy holds the city" : `${hoursText(job.hoursLeft)} left`}<span class="meter build"><span style="width:${(job.progress * 100).toFixed(1)}%"></span></span></span>`
    : done ? "" : `${price}${w.blocked ? `<br><span class="blocked">${esc(w.blocked)}</span>` : ""}`;
  const refund = job ? ` (${Math.round(job.refundPct * 100)}% back)` : "";
  const button = job ? `<button type="button" class="btn btn-secondary" data-great="CancelGreatWork" aria-label="Cancel stage ${job.stage} of ${esc(w.name)}${refund}" data-hint="Cancel${refund}">Cancel</button>`
    : done ? "" : `<button type="button" class="btn" data-great="BuildGreatWork"${w.blocked ? " disabled" : ""} aria-label="Build stage ${w.stage + 1} of ${esc(w.name)}">Build</button>`;
  return `<div class="great-work"><h3>Great Work <span class="muted">${stageText(w)}</span>${dots}${infoHtml(RULES)}</h3>${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
<div class="build-option">${workPicture(w.realmId, w.kind)}<div class="build-text"><strong${w.history ? ` data-hint="${esc(w.history)}"` : ""}>${esc(w.name)}</strong>${away ? ` <span class="muted">${esc(w.city)}</span>` : ""}
<br><span class="${w.active ? "good" : ""}">${esc(w.benefit)}</span>${now ? `<br>${now}` : ""}</div>${button}</div></div>`;
}

/** @param {{stage: number, stages: number}} w */
export const isFinished = (w) => w.stage >= w.stages;

/** A finished work needs no more orders: one line at the end of the page (D-320). @param {NonNullable<ReturnType<typeof greatWorkInfo>>} w */
export const finishedLineHtml = (w) => `<p class="great-done"><strong${w.history ? ` data-hint="${esc(w.history)}"` : ""}>${esc(w.name)}</strong> in ${esc(w.city)}: <span class="${w.active ? "good" : "muted"}">${esc(w.benefit)}</span></p>`;

/** The line in a city's Overview: a work begun, or finished. @param {ReturnType<typeof workAt>} w */
export const workLineHtml = (w) => (!w?.stage ? "" : `<section><h3>Great Work</h3><div class="build-option great-line">${workPicture(w.realmId, w.kind)}<div class="build-text"><strong${w.history ? ` data-hint="${esc(w.history)}"` : ""}>${esc(w.name)}</strong> <span class="muted">${esc(stageText(w))}</span><br><span class="muted">${esc(w.benefit)}, for ${esc(w.realm)}</span></div></div></section>`);
