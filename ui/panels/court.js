// The court (M8, D-133): the player's ruler and who would follow him, the commanders, and the
// captives held. The window of the realm on a PC (ui/pc/realmWindow.js), the first page of the Realm
// tab on a phone (ui/mobile/tabBar.js). Pure; the numbers come from the engine.

import { commanderSlots, deathChance, heirOf, lordProvince, realmCharacters, realmVp, seafarer } from "../../engine/index.js";
import { esc } from "../html.js";
import { costHtml } from "../parts/cost.js";
import { icon } from "../parts/icons.js";
import { personHtml } from "../parts/people.js";
import { captiveHtml, captivesInfo, paymentHtml } from "./captives.js";
import { characterInfo, traitIcon } from "./characters.js";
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
    color: world.realms[realmId].color, taxes: taxesInfo(ctx), special: seafarer(rules, world, realmId)?.text ?? "",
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

const HEIR = { child: "a grown child", relative: "a relative" };

function lordHtml(c) {
  const wins = c.winsToGo ? `. Martial ${c.martial + 1} after ${c.winsToGo} more ${c.winsToGo === 1 ? "victory" : "victories"}` : "";
  const place = c.go ? `<button type="button" class="link" data-go="${esc(c.go)}">${esc(c.where)}</button>` : `<span class="blocked">${esc(c.where)}</span>`;
  return `<li class="courtier" data-key="${esc(c.id)}">${personHtml(c, { captive: Boolean(c.captive) })}<div><strong>${esc(c.name)}</strong>${c.age === null ? "" : ` <span class="muted">${Math.floor(c.age)}</span>`}
<p class="lord-facts"><span class="chip" data-hint="${esc(`${c.effect} when leading an army${wins}`)}">${icon("swords")}<span class="sr-only">Martial </span>${c.martial}<span class="sr-only">: ${esc(c.effect)} when leading an army${wins}</span></span>${
  c.traits.map((t) => `<span class="chip" data-hint="${esc(t.text)}">${traitIcon(t.id)}${esc(t.name)}<span class="sr-only">: ${esc(t.text)}</span></span>`).join("")}</p>${c.captive ? paymentHtml(c.captive) : ""}</div>${place}</li>`;
}

function rulerHtml(r) {
  if (!r) return `<p class="muted">Your realm has no ruler.</p>`;
  const share = Math.round(r.dying * 1000) / 10;
  return `<ul class="plain">${lordHtml(r)}</ul>
<p class="muted" data-hint="If your ruler dies, your realm falls into a succession crisis.">Heir: ${HEIR[r.heir] ?? esc(r.heir)}${share ? ` · <span class="warn">${share}% risk of death each season</span>` : ""}</p>`;
}

/**
 * The court's content, without a window head.
 * @param {ReturnType<typeof courtInfo>} c
 * @param {{asks?: Record<string, number>, executing?: string|null, captiveNotice?: string, courtNotice?: string, taxNotice?: string}} [v]
 */
export function courtHtml(c, v = {}) {
  const why = v.courtNotice || c.noAppoint;
  const refused = v.captiveNotice ? `<p class="blocked">${esc(v.captiveNotice)}</p>` : "";
  return `<div class="court" style="--realm:${esc(c.color)}">
${taxesHtml(c.taxes, v.taxNotice)}
${c.special ? `<section><h3>Your people</h3><p>${icon("ship")} ${esc(c.special)}</p></section>` : ""}
<section><h3>Ruler</h3>${rulerHtml(c.ruler)}</section>
<section><h3 data-hint="To give a commander an army, select the army and press Choose.">Commanders <span class="muted">${c.slots.used} of ${c.slots.limit}</span></h3>
${c.commanders.length ? `<ul class="plain">${c.commanders.map((x) => lordHtml(x)).join("")}</ul>` : `<p class="muted">Nobody yet.</p>`}
<div class="lord-option"><div class="build-text"><strong>New commander</strong> ${costHtml(c.cost, c.stock)}${why ? `<br><span class="blocked">${esc(why)}</span>` : `<br><span class="muted">Random skills</span>`}</div>
<button type="button" class="btn" data-court-appoint${c.noAppoint ? " disabled" : ""}>Appoint</button></div></section>
<section id="court-captives"><h3>Captives${c.held.length ? ` <span class="muted">${c.held.length}</span>` : ""}</h3>${refused}
${c.held.length ? `<ul class="plain">${c.held.map((x) => captiveHtml(x, v)).join("")}</ul>` : `<p class="muted">None. Beat an army and you may capture its commander.</p>`}</section>
</div>`;
}

/** The numbers under the PC window's head: icons with their names to read out, as in the province window. */
export function realmNumbersHtml(c) {
  const cell = (value, name, glyph) => `<div data-hint="${name}"><dt>${icon(glyph)}<span class="sr-only">${name}</span></dt><dd>${value}</dd></div>`;
  return `<dl class="key-numbers">${cell(c.provinces, "Provinces", "terrain")}${cell(c.armies, "Field armies", "flag")}${cell(c.commanders.length, "Commanders", "helm")}${cell(`${c.vp}/${c.vpTotal}`, "Victory points", "star")}</dl>`;
}
