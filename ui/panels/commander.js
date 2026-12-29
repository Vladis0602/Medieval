// The commander of the selected army (M8, D-129): the line in the army bar, and the card that gives
// the army to another lord or appoints a new one. Pure; army.js puts them in the bar.

import { commanderMultiplier } from "../../engine/combat.js";
import { commanderSlots, lordProvince, realmCharacters, rideTo } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc } from "../html.js";
import { armyName } from "../annals.js";
import { costHtml } from "../parts/cost.js";
import { icon } from "../parts/icons.js";
import { personHtml } from "../parts/people.js";
import { characterHtml, characterInfo } from "./characters.js";
import { roughHours } from "./routePreview.js";

/** "+16% damage" for a martial value, or for no commander (null). */
export function martialText(rules, martial) {
  const share = commanderMultiplier(rules.combat, martial) - 1;
  return `${share < 0 ? "−" : "+"}${Math.round(Math.abs(share) * 100)}% damage`;
}

/** Who leads an army, and who is riding to it. */
export function leaderInfo(a, { engine, state }) {
  const { rules } = engine;
  const c = a.commanderId ? state.characters[a.commanderId] : null;
  const rider = Object.values(state.characters).find((x) => x.travel?.armyId === a.id);
  return {
    leader: c ? { ...characterInfo(rules, c), effect: martialText(rules, c.martial) } : null,
    noLeader: martialText(rules, null),
    rider: rider ? { name: rider.name, hours: Math.max(0, (rider.travel.arriveAt - state.time) / MS_PER_HOUR) } : null,
  };
}

/** Where a lord is and what he does there: "Leads Army of Ghent in Flanders". */
export function whereabouts(c, { world, state }) {
  if (c.status === "captured") return `Held by ${world.realms[c.captivity.realm]?.name ?? c.captivity.realm}`;
  if (c.travel) return `Riding to ${armyName({ id: c.travel.armyId }, { world, state })}`;
  const pid = lordProvince(state, c);
  const place = world.provinces[pid]?.name ?? pid;
  return state.voyages?.[c.armyId] ? `Leads ${armyName({ id: c.armyId }, { world, state })} at sea` : c.armyId ? `Leads ${armyName({ id: c.armyId }, { world, state })} in ${place}` : `In ${place}`;
}

/** A commander on his way, under the pointer. */
export function riderTipHtml(c, ctx) {
  return c?.travel ? `<strong>${esc(c.name)}</strong><br>${esc(whereabouts(c, ctx))}<br><span class="muted">There in ${roughHours(Math.max(0, (c.travel.arriveAt - ctx.state.time) / MS_PER_HOUR))}</span>` : "";
}

/** Everyone who could lead the army, and what a new commander costs. */
export function commandInfo(a, ctx, refusal) {
  const { world, engine, state } = ctx;
  const { rules } = engine;
  const lords = realmCharacters(state, a.owner).map((c) => {
    const leads = c.armyId === a.id;
    const ride = leads || c.travel || c.status !== "free" ? null : rideTo(rules, world, state, c, a);
    return {
      ...characterInfo(rules, c), leads, effect: martialText(rules, c.martial),
      where: whereabouts(c, ctx),
      rideHours: ride && !ride.here ? (ride.arriveAt - state.time) / MS_PER_HOUR : null,
      blocked: refusal("AssignCommander", leads ? { characterId: c.id } : { characterId: c.id, armyId: a.id }, ctx)?.reason ?? "",
    };
  });
  const D = rules.data.traits.captivity.destroyed, share = (n) => `${Math.round(n * 100)}%`;
  return {
    risk: `If the army is destroyed, its commander may be captured (${share(D.captured)}) or killed (${share(D.killed)}); a mere defeat makes that rarer. Traits change it. If your ruler dies, your realm falls into a succession crisis.`,
    lords, slots: commanderSlots(rules, state, a.owner), cost: rules.data.traits.appointment.cost, stock: state.realms[a.owner].resources,
    blocked: refusal("AppointCommander", {}, ctx)?.reason ?? "",
  };
}

/** The line in the army bar: "Led by X · martial 7 (+10% damage)" with the button that changes it. */
export function leaderHtml(a, mode) {
  const { leader: l, rider } = a;
  if (!l && !a.commandable) return "";
  const text = l ? `Led by <strong>${esc(l.name)}</strong> <span class="muted">martial ${l.martial} (${l.effect})${l.traits.length ? ` · ${esc(l.traits.map((t) => t.name).join(", "))}` : ""}</span>`
    : `<strong>No commander</strong> <span class="muted">${a.noLeader}</span>`;
  const coming = rider ? `<br><span class="muted">${esc(rider.name)} takes command in ${roughHours(rider.hours)}</span>` : "";
  return `<div class="army-note army-leader"><p>${icon("crown")} ${text}${coming}</p>${a.commandable
    ? `<button type="button" class="btn btn-secondary" data-command="commander" aria-pressed="${mode === "commander"}">${l ? "Change commander" : "Choose commander"}</button>` : ""}</div>`;
}

/** The card's content: every lord with his button, and appointing a new one. */
export function commandCardHtml(name, c) {
  const row = (l) => {
    const why = l.blocked ? `<br><span class="blocked">${esc(l.blocked)}</span>` : "";
    const where = l.rideHours === null ? esc(l.where) : `${esc(l.where)} · ${roughHours(l.rideHours)} ride`;
    const btn = l.leads
      ? `<button type="button" class="btn btn-secondary" data-relieve="${esc(l.id)}"${l.blocked ? " disabled" : ""} aria-label="Relieve ${esc(l.name)}">Relieve</button>`
      : `<button type="button" class="btn" data-lead="${esc(l.id)}"${l.blocked ? " disabled" : ""} aria-label="${l.rideHours === null ? "Give command to" : "Send for"} ${esc(l.name)}">${l.rideHours === null ? "Give command" : "Send for"}</button>`;
    return `<li class="lord-option">${personHtml(l)}<div class="build-text">${characterHtml(l)}<br>${l.leads ? "<strong>Leads this army</strong>" : where} <span class="muted">· ${l.effect}${l.winsToGo ? ` · martial ${l.martial + 1} after ${l.winsToGo} more ${l.winsToGo === 1 ? "victory" : "victories"}` : ""}</span>${why}</div>${btn}</li>`;
  };
  return `<h3>Who leads ${esc(name)}?</h3><ul class="plain cards build-list">${c.lords.map(row).join("")}</ul>
<h3>New commander <span class="muted">${c.slots.used} of ${c.slots.limit}</span></h3>
<div class="lord-option"><div class="build-text">${costHtml(c.cost, c.stock)}<br><span class="muted">Someone new, with random skills, enters your service at your capital.</span>${c.blocked ? `<br><span class="blocked">${esc(c.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-appoint${c.blocked ? " disabled" : ""}>Appoint</button></div>
<p class="muted">In a battle the best commander there leads the whole side. ${esc(c.risk)}</p>`;
}
