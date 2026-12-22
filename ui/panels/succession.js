// A succession crisis on screen (M8, D-132): what it does, how long it lasts and which provinces may
// break away. Pure.

import { crisisOf, revoltRisk } from "../../engine/index.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { roughHours } from "./routePreview.js";
import { MS_PER_HOUR } from "../../engine/time.js";

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @returns {{ruler: string, moraleAdd: number, hours: number, atRisk: {id: string, name: string, chance: number, hours: number}[]}|null}
 */
export function crisisInfo({ world, engine, state, playerId }) {
  const { realmId } = state.players[playerId];
  const crisis = crisisOf(state, realmId);
  if (!crisis) return null;
  const atRisk = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).flatMap((pid) => {
    const risk = revoltRisk(engine.rules, state, pid);
    return risk ? [{ id: pid, name: world.provinces[pid].name, chance: risk.chance, hours: (risk.nextAt - state.time) / MS_PER_HOUR }] : [];
  });
  return { ruler: state.characters[state.realms[realmId].rulerId]?.name ?? "", moraleAdd: crisis.moraleAdd, hours: (crisis.until - state.time) / MS_PER_HOUR, atRisk };
}

/** "20% chance of a revolt in 5 h" */
export const riskText = (r) => `${Math.round(r.chance * 100)}% chance of a revolt in ${roughHours(r.hours)}`;

/** Rows for the list of the realm. @param {NonNullable<ReturnType<typeof crisisInfo>>} c */
export function crisisRows(c) {
  return [`<li class="captive" data-key="crisis">${icon("crown")}<div><strong>${esc(c.ruler)}</strong> <span class="muted">is your new ruler</span>
<p>Morale in all your land heads ${Math.abs(c.moraleAdd)} lower for another ${roughHours(c.hours)}.</p>
<p class="muted">${c.atRisk.length ? "These provinces may break away. An army standing in the city prevents it:" : "No province could revolt now. Those whose morale falls too low will show here."}</p></div></li>`,
  ...c.atRisk.map((r) => `<li><button type="button" class="out-row danger" data-go="overview:${esc(r.id)}">${icon("warning")}<span class="out-text"><strong>${esc(r.name)}</strong><span class="muted">Revolt: ${Math.round(r.chance * 100)}% in ${roughHours(r.hours)}</span></span></button></li>`)];
}
