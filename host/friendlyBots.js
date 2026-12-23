// A debug helper (?debug=1, D-145): bot realms that say yes to everything, to try out peace,
// alliances and trade at once. Their own answers (bots/diplomat.js) are left out meanwhile. Reads the real state; never on by itself.

const ACCEPT = { peace: "AcceptPeace", alliance: "AcceptAlliance", trade: "AcceptTrade" };

/** Is this an order that answers an offer or a call? */
export const isAnswer = (type) => type === "DeclineProposal" || type === "AnswerCallToArms" || Object.values(ACCEPT).includes(type);

const why = "Debug: bots accept every offer";

/** What one bot accepts now. @returns {import("../bots/index.js").Thought[]} */
export function friendlyOrders(state, playerId) {
  const { realmId } = state.players[playerId];
  return [
    ...Object.values(state.proposals).filter((o) => o.to === realmId).map((o) => ({ type: ACCEPT[o.kind], payload: { proposalId: o.id }, why })),
    ...Object.values(state.calls).filter((c) => c.to === realmId).map((c) => ({ type: "AnswerCallToArms", payload: { callId: c.id, accept: true }, why })),
  ];
}
