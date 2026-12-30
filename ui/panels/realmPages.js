// The pages about the realm (M10, D-145): Court, Diplomacy, Trade, Agents (D-306), Orders (D-167) and Build (D-183). On a PC they are the tabs of
// the realm window (ui/pc/realmWindow.js), on a phone pages of the Realm tab (ui/mobile/tabBar.js).
// Here is what each one shows, and what its buttons do.

import { agentOrder, agentsHtml, agentsInfo } from "./agents.js";
import { pressCourt } from "./captives.js";
import { courtHtml, courtInfo } from "./court.js";
import { diplomacyHtml, diplomacyInfo } from "./diplomacy.js";
import { answersDue, waitingInfo } from "./offers.js";
import { pressRealmOrder, realmOrdersHtml, realmOrdersInfo } from "./realmOrders.js";
import { changeDraft, newDraft, offerOnTable, tradeHtml, tradeInfo } from "./trade.js";
import { pressWorks, worksHtml, worksInfo } from "./works.js";

export const REALM_PAGES = [{ id: "court", name: "Court" }, { id: "diplomacy", name: "Diplomacy" }, { id: "trade", name: "Trade" }, { id: "agents", name: "Agents" }, { id: "orders", name: "Orders" }, { id: "works", name: "Build" }];

/** The content of a page. @param {any} ctx @param {any} view  the selection and the notices (ui/windows.js courtView) */
export function realmPageHtml(page, ctx, view) {
  if (page === "diplomacy") return diplomacyHtml(diplomacyInfo(ctx), view);
  if (page === "trade") return tradeHtml(tradeInfo(ctx, view.trade), view);
  if (page === "agents") return agentsHtml(agentsInfo(ctx), view);
  if (page === "orders") return realmOrdersHtml(realmOrdersInfo(ctx, view.rule), view);
  if (page === "works") return worksHtml(worksInfo(ctx, view.works), view);
  return courtHtml(courtInfo(ctx), view);
}

/** The row of tabs, with the number of answers due at Diplomacy. */
export function pageTabsHtml(pages, page, ctx) {
  const due = answersDue(waitingInfo(ctx));
  return `<div class="tabs" role="tablist" aria-label="Your realm">${pages.map((p) =>
    `<button type="button" class="tab" role="tab" data-page="${p.id}" aria-selected="${p.id === page}">${p.name}${p.id === "diplomacy" && due ? ` <span class="tab-count" aria-label="${due} waiting">${due}</span>` : ""}</button>`).join("")}</div>`;
}

/** @returns {{type: string, payload: any}} the order of a data-dip button */
function diplomacyOrder(type, a, b) {
  if (["DeclareWar", "ProposeAlliance", "ExpelMember"].includes(type)) return { type, payload: { realmId: a } };
  if (type === "ProposePeace") return { type, payload: b === "all" ? { realmId: a, alliance: true } : { realmId: a } };
  if (type === "CallToArms") return { type, payload: { allyId: a, enemyId: b } };
  if (type === "AnswerCallToArms") return { type, payload: { callId: a, accept: b === "yes" } };
  if (type === "LeaveAlliance") return { type, payload: {} };
  return { type, payload: { proposalId: a } }; // AcceptPeace, AcceptAlliance, AcceptTrade, DeclineProposal
}

/**
 * Follow a press on one of the pages.
 * @param {HTMLElement} button
 * @param {{selection: any, orders: any, ctx: () => any, refresh: () => void, openPage: (page: string) => void}} o
 * @returns {boolean} it was one of these buttons
 */
export function pressRealm(button, o) {
  const { selection, orders, ctx, refresh, openPage } = o;
  if (button.dataset.dip) {
    const [what, a, b] = button.dataset.dip.split(":");
    const asked = selection.confirm;
    selection.confirm = null;
    if (what === "page") openPage(a);
    else if (what === "trade") { selection.trade = newDraft(a); openPage("trade"); }
    else if (what === "open") { selection.realm = selection.realm === a ? null : a; orders.clearNotice("diplomacy"); }
    else if (what === "ask") selection.confirm = [a, b].filter(Boolean).join(":");
    else if (what !== "cancel" && !(asked === null && ["DeclareWar", "LeaveAlliance", "ExpelMember"].includes(what))) orders.give({ ...diplomacyOrder(what, a, b), section: "diplomacy" });
    refresh();
    return true;
  }
  if (button.dataset.trade) {
    const [what, value] = button.dataset.trade.split(":");
    orders.clearNotice("trade");
    if (what === "CancelTrade") orders.give({ type: what, payload: { tradeId: value }, section: "trade" });
    else if (what === "send") {
      const table = offerOnTable(ctx(), selection.trade);
      if (table) orders.give({ type: "ProposeTrade", payload: table.payload, section: "trade" }).then((ok) => {
        if (ok) { selection.trade = { ...selection.trade, giveN: null, getN: null }; refresh(); }
      });
    } else selection.trade = changeDraft(ctx(), selection.trade, what, value);
    refresh();
    return true;
  }
  if (button.dataset.spy) { orders.give(agentOrder(button.dataset.spy)); return true; }
  if (button.dataset.tax) { orders.give({ type: "SetTaxes", payload: { level: button.dataset.tax }, section: "taxes" }); return true; }
  if (button.dataset.rule) { pressRealmOrder(button.dataset.rule, o); return true; }
  if (pressWorks(button, { selection, orders, refresh })) return true;
  return pressCourt(button, { selection, orders, refresh });
}
