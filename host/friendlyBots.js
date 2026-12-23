// A debug helper (?debug=1, D-145): bot realms that say yes to everything, to try out peace,
// alliances and trade before real bots answer offers (M11). Reads the real state; never on by itself.

const ACCEPT = { peace: "AcceptPeace", alliance: "AcceptAlliance", trade: "AcceptTrade" };

const why = "Debug: bots accept every offer";

/** What one bot accepts now. @returns {import("../bots/index.js").Thought[]} */
export function friendlyOrders(state, playerId) {
  const { realmId } = state.players[playerId];
  return [
    ...Object.values(state.proposals).filter((o) => o.to === realmId).map((o) => ({ type: ACCEPT[o.kind], payload: { proposalId: o.id }, why })),
    ...Object.values(state.calls).filter((c) => c.to === realmId).map((c) => ({ type: "AnswerCallToArms", payload: { callId: c.id, accept: true }, why })),
  ];
}
