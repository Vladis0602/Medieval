// Would the engine refuse an order now, and why (split from army.js, M8).

/** Why the engine would refuse this order now, or null. */
export function refusal(type, payload, { engine, state, playerId }) {
  return engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: state.time, type, payload }, state.time);
}
