// A debug helper (?debug=1, D-145): bot realms that say yes to everything, to try out peace,
// alliances and trade before real bots answer offers (M11). Reads the real state; never on by itself.

const ACCEPT = { peace: "AcceptPeace", alliance: "AcceptAlliance", trade: "AcceptTrade" };

/** @returns {{playerId: string, type: string, payload: any}[]} */
export function friendlyOrders(state) {
  const bot = Object.fromEntries(Object.values(state.players).filter((p) => p.kind === "bot").map((p) => [p.realmId, p.id]));
  return [
    ...Object.values(state.proposals).filter((o) => bot[o.to]).map((o) => ({ playerId: bot[o.to], type: ACCEPT[o.kind], payload: { proposalId: o.id } })),
    ...Object.values(state.calls).filter((c) => bot[c.to]).map((c) => ({ playerId: bot[c.to], type: "AnswerCallToArms", payload: { callId: c.id, accept: true } })),
  ];
}
