// The two arrows in the head of the province window and of the army bar (D-312): to the one before and
// the one after, in the order of the list at the right (ui/panels/outliner.js), round and round.
// Buttons carry data-step="<kind>:<id>"; kinds as in main.js follow(). Pure, but for keepStep().

import { allArmies } from "../../engine/index.js";
import { armyName } from "../annals.js";
import { fleetName } from "../map/fleets.js";
import { esc } from "../html.js";
import { icon } from "./icons.js";

/** The player's provinces: the capital first, then by name. @returns {string[]} */
export function ownProvinces({ world, state }, realmId) {
  const { capital } = state.realms[realmId];
  return world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId)
    .sort((a, b) => Number(b === capital) - Number(a === capital) || world.provinces[a].name.localeCompare(world.provinces[b].name));
}

/** The player's armies, those at sea too; no garrisons. */
export const ownArmies = (state, realmId) => allArmies(state).filter((a) => a.owner === realmId && a.role === "field");

const LISTS = {
  province: { what: "province", ids: ownProvinces, name: (id, { world }) => world.provinces[id].name },
  army: { what: "army", ids: ({ state }, realmId) => ownArmies(state, realmId).map((a) => a.id), name: (id, ctx) => armyName(ownArmies(ctx.state, ctx.state.players[ctx.playerId].realmId).find((a) => a.id === id), ctx) },
  fleet: { what: "fleet", ids: ({ state }, realmId) => Object.values(state.fleets ?? {}).filter((f) => f.owner === realmId).map((f) => f.id), name: (id) => fleetName(id) },
};

/**
 * Those before and after this one; null if it isn't the player's, or his only one.
 * @param {"province"|"army"|"fleet"} kind @param {string} id
 * @param {{world: any, state: any, playerId: string}} ctx
 */
export function stepsOf(kind, id, ctx) {
  const ids = LISTS[kind].ids(ctx, ctx.state.players[ctx.playerId].realmId);
  const i = ids.indexOf(id), n = ids.length;
  if (i < 0 || n < 2) return null;
  return { kind, prev: ids[(i + n - 1) % n], next: ids[(i + 1) % n] };
}

/** @param {ReturnType<typeof stepsOf>} s @param {{world: any, state: any, playerId: string}} ctx */
export function stepperHtml(s, ctx) {
  if (!s) return "";
  const { what, name } = LISTS[s.kind];
  const button = (way, id, word, key) => `<button type="button" class="btn btn-secondary btn-icon step-${way}" data-step="${s.kind}:${esc(id)}" aria-label="${word} ${what}: ${esc(name(id, ctx))}" data-hint="${word}: ${esc(name(id, ctx))} (${key})">${icon("chevron")}</button>`;
  const shift = s.kind === "province" ? "Shift + " : "";
  return `<span class="stepper-pair" role="group" aria-label="Switch ${what}">${button("prev", s.prev, "Previous", `${shift},`)}${button("next", s.next, "Next", `${shift}.`)}</span>`;
}

/** Fill a panel with another one's content; whoever stepped there with the keyboard stays on the same arrow. */
export function keepStep(el, fill) {
  const had = el.contains(document.activeElement) && document.activeElement?.closest("[data-step]");
  const way = had && (had.classList.contains("step-prev") ? "prev" : "next");
  fill();
  if (way) /** @type {HTMLElement|null} */ (el.querySelector(`.step-${way}`))?.focus({ preventScroll: true });
}
