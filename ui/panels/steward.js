// The steward (M11, D-158): the menu's part where the player leaves his realm to a bot, and the strip
// under the top bar while one rules. stewardInfo and stewardHtml are pure; mountSteward puts them on the page.

import { infoHtml } from "../parts/info.js";
import { patchHtml } from "../dom/patch.js";
import { formatGameTime } from "../format.js";
import { esc } from "../html.js";

/**
 * @param {{engine: any, state: any, playerId: string}} ctx
 * @returns {{kinds: {id: string, name: string, text: string, personality: string}[], rules: {name: string, since: string}|null, over: boolean}}
 */
export function stewardInfo({ engine, state, playerId }) {
  const player = state.players[playerId];
  const kinds = engine.rules.data.bots.stewards;
  const s = player.steward;
  return {
    kinds, over: Boolean(state.result) || state.realms[player.realmId].status !== "active",
    rules: s && { name: kinds.find((k) => k.personality === s.personality)?.name ?? s.personality, since: formatGameTime(s.since) },
  };
}

/** The menu's part. @param {{chosen: string, notice?: string}} o  chosen: a steward's id */
export function stewardHtml({ kinds, rules, over }, { chosen, notice = "" }) {
  const note = notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : "";
  if (rules) return `<h3>Your steward</h3><p>${esc(rules.name)}, since ${esc(rules.since)}. Your steward gives every order until then.</p><button type="button" class="btn" data-steward="back">Take back my realm</button>${note}`;
  const kind = kinds.find((k) => k.id === chosen) ?? kinds[0];
  return `<h3>Leave your realm to a steward${infoHtml("A bot rules in your place, at war and in diplomacy too, until you take your realm back.")}</h3>
<label class="menu-row"><span>Character</span> <select data-steward-kind>${kinds.map((k) => `<option value="${esc(k.id)}"${k === kind ? " selected" : ""}>${esc(k.name)}</option>`).join("")}</select></label>
<p>${esc(kind.text)}</p><button type="button" class="btn btn-secondary" data-steward="over"${over ? " disabled" : ""}>Hand over my realm</button>${note}`;
}

/** The strip under the top bar while a steward rules. */
export const stewardBarHtml = ({ rules }) => (rules ? `<span>Your steward (${esc(rules.name)}) rules the realm.</span><button type="button" class="btn btn-secondary" data-steward="back">Take back</button>` : "");

/**
 * @param {{menuEl: HTMLElement, barEl: HTMLElement, ctx: () => any, orders: any, onHandedOver?: () => void}} o
 * @returns {{refresh: () => void}}
 */
export function mountSteward({ menuEl, barEl, ctx, orders, onHandedOver = () => {} }) {
  let chosen = "";
  let shown = "";
  const refresh = () => {
    const info = stewardInfo(ctx());
    const [menu, bar] = [stewardHtml(info, { chosen, notice: orders.notice("steward") }), stewardBarHtml(info)];
    if (menu + bar === shown) return;
    shown = menu + bar;
    patchHtml(menuEl, menu);
    patchHtml(barEl, bar);
    barEl.hidden = !info.rules;
  };
  const press = async (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("[data-steward]");
    if (!b) return;
    const over = b.dataset.steward === "over";
    const { kinds } = stewardInfo(ctx());
    const kind = kinds.find((k) => k.id === chosen) ?? kinds[0];
    const ok = await orders.give(over ? { type: "HandOver", payload: { personality: kind.personality }, section: "steward" } : { type: "TakeBack", payload: {}, section: "steward" });
    refresh();
    if (ok && over) onHandedOver();
  };
  menuEl.addEventListener("click", press);
  barEl.addEventListener("click", press);
  menuEl.addEventListener("change", (e) => {
    const sel = /** @type {HTMLSelectElement} */ (e.target);
    if (sel.matches("[data-steward-kind]")) { chosen = sel.value; refresh(); }
  });
  refresh();
  return { refresh };
}
