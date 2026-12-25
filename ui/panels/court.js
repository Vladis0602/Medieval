// The court (M8, D-133): the player's ruler and who would follow him, the commanders, and the
// captives held. The window of the realm on a PC (ui/pc/realmWindow.js), the first page of the Realm
// tab on a phone (ui/mobile/tabBar.js). Pure; the numbers come from the engine.

import { commanderSlots, deathChance, heirOf, lordProvince, realmCharacters, realmVp, seafarer } from "../../engine/index.js";
import { esc } from "../html.js";
import { costHtml } from "../parts/cost.js";
import { icon } from "../parts/icons.js";
import { captiveHtml, captivesInfo, paymentHtml } from "./captives.js";
import { characterHtml, characterInfo } from "./characters.js";
import { martialText, whereabouts } from "./commander.js";
import { refusal } from "./refusal.js";
import { taxesHtml, taxesInfo } from "./taxes.js";

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function courtInfo(ctx) {
  const { world, engine, state, playerId } = ctx;
  const { rules } = engine;
  const { realmId } = state.players[playerId];
  const realm = state.realms[realmId];
  const captives = captivesInfo(ctx);
  const lord = (c) => ({
    ...characterInfo(rules, c), effect: martialText(rules, c.martial), where: whereabouts(c, ctx),
    go: c.status === "captured" ? "" : c.armyId ? `army:${c.armyId}` : c.travel ? `army:${c.travel.armyId}` : `province:${lordProvince(state, c)}`,
    captive: captives.find((x) => x.id === c.id) ?? null,
  });
  const people = realmCharacters(state, realmId);
  const ruler = state.characters[realm.rulerId];
  const heir = ruler && heirOf(rules, state, ruler);
  return {
    taxes: taxesInfo(ctx), special: seafarer(rules, world, realmId)?.text ?? "",
    provinces: world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).length,
    armies: Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field").length,
    vp: realmVp(world, state)[realmId] ?? 0, vpTotal: world.vpTotal,
    ruler: ruler && ruler.status !== "dead" ? { ...lord(ruler), dying: deathChance(rules, ruler.age), heir: heir.was === "commander" ? heir.character.name : heir.was } : null,
    commanders: people.filter((c) => c.role === "commander").map(lord),
    held: captives.filter((c) => c.held),
    slots: commanderSlots(rules, state, realmId),
    cost: rules.data.traits.appointment.cost, stock: realm.resources,
    noAppoint: refusal("AppointCommander", {}, ctx)?.reason ?? "",
  };
}

const HEIR = { child: "his grown child would follow him", relative: "a relative would follow him" };

function lordHtml(c, glyph) {
  const wins = c.winsToGo ? ` · martial ${c.martial + 1} after ${c.winsToGo} more ${c.winsToGo === 1 ? "victory" : "victories"}` : "";
  const place = c.go ? `<button type="button" class="link" data-go="${esc(c.go)}">${esc(c.where)}</button>` : `<span class="blocked">${esc(c.where)}</span>`;
  return `<li class="courtier" data-key="${esc(c.id)}">${icon(glyph)}<div>${characterHtml(c)}
<p class="muted">${c.effect} when he leads${wins}</p><p>${place}</p>${c.captive ? paymentHtml(c.captive) : ""}</div></li>`;
}

function rulerHtml(r) {
  if (!r) return `<p class="muted">Your realm has no ruler.</p>`;
  const share = Math.round(r.dying * 1000) / 10;
  const age = share ? ` At his age he has a ${share}% chance to die at the start of each season.` : "";
  return `<ul class="plain">${lordHtml(r, "crown")}</ul>
<p class="muted">If he dies, ${HEIR[r.heir] ?? `${esc(r.heir)} would follow him`}, and your realm falls into a succession crisis.${age}</p>`;
}

/**
 * The court's content, without a window head.
 * @param {ReturnType<typeof courtInfo>} c
 * @param {{asks?: Record<string, number>, executing?: string|null, captiveNotice?: string, courtNotice?: string, taxNotice?: string}} [v]
 */
export function courtHtml(c, v = {}) {
  const why = v.courtNotice || c.noAppoint;
  const refused = v.captiveNotice ? `<p class="blocked">${esc(v.captiveNotice)}</p>` : "";
  return `<div class="court">
${taxesHtml(c.taxes, v.taxNotice)}
${c.special ? `<section><h3>Your people</h3><p>${icon("ship")} ${esc(c.special)}</p></section>` : ""}
<section><h3>Ruler</h3>${rulerHtml(c.ruler)}</section>
<section><h3>Commanders <span class="muted">${c.slots.used} of ${c.slots.limit}</span></h3>
${c.commanders.length ? `<ul class="plain">${c.commanders.map((x) => lordHtml(x, "helm")).join("")}</ul>` : `<p class="muted">Nobody serves you as a commander.</p>`}
<div class="lord-option"><div class="build-text"><strong>New commander</strong> ${costHtml(c.cost, c.stock)}${why ? `<br><span class="blocked">${esc(why)}</span>` : `<br><span class="muted">Random skills; he arrives at your capital.</span>`}</div>
<button type="button" class="btn" data-court-appoint${c.noAppoint ? " disabled" : ""}>Appoint</button></div>
<p class="muted">To give a commander an army, select the army and press Choose.</p></section>
<section id="court-captives"><h3>Captives${c.held.length ? ` <span class="muted">${c.held.length}</span>` : ""}</h3>${refused}
${c.held.length ? `<ul class="plain">${c.held.map((x) => captiveHtml(x, v)).join("")}</ul>` : `<p class="muted">You hold nobody. Enemy commanders can be captured when you beat their army.</p>`}</section>
</div>`;
}

/** The numbers under the PC window's head. */
export function realmNumbersHtml(c) {
  const cell = (value, name) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
  return `<dl class="key-numbers">${cell(c.provinces, "Provinces")}${cell(c.armies, "Field armies")}${cell(c.commanders.length, "Commanders")}${cell(`${c.vp} / ${c.vpTotal}`, "VP")}</dl>`;
}
