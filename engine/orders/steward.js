// Vacation mode (M11, GDD §23 X4, D-058, D-158): a player leaves his realm to a steward, who is a bot
// with a personality of the player's choice, and takes it back later.
//
//   HandOver {personality}: from now on the host lets a bot (bots/index.js) give this player's
//         orders. Given again it only changes the personality.
//   TakeBack {}: the steward goes, and nothing he left acts without the player: his open offers are
//         withdrawn, armies get back the standing order and the raiding stance they had before him (new
//         armies have none). What is under way goes on, for the player to see and stop: marches,
//         sieges, battles, building, training, contracts.
//
// While a steward rules, only he gives orders: the host asks heldBySteward() about every order that
// comes from the player himself. The engine can't tell the two apart, they are the same player.

import { dropOffer } from "./diplomacy.js";
import { resumeTraining } from "./recruitment.js";
import { reject } from "./validate.js";

const KNOWN = (ctx, id) => id === "default" || Object.hasOwn(ctx.rules.data.bots.personalities, id);
const fieldArmies = (state, realmId) => Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field");

function validateHandOver(state, order, ctx) {
  const { player } = ctx;
  if (player.kind === "bot") return reject("BotPlayer", "This realm is run by a bot already");
  if (state.realms[player.realmId].status !== "active") return reject("RealmFallen", "Your realm has fallen");
  if (!KNOWN(ctx, order.payload.personality)) return reject("UnknownPersonality", `Unknown personality "${order.payload.personality}"`);
  return state.players[player.id].steward?.personality === order.payload.personality ? reject("AlreadySteward", "Such a steward rules already") : null;
}

function applyHandOver(draft, order, ctx) {
  const player = draft.players[ctx.player.id];
  const { personality } = order.payload;
  player.steward = player.steward ? { ...player.steward, personality } : {
    personality, since: draft.time,
    before: Object.fromEntries(fieldArmies(draft, player.realmId).map((a) => [a.id, { standing: structuredClone(a.standing), raiding: a.raiding }])),
    taxes: draft.realms[player.realmId].taxes?.level ?? null,
    offers: Object.values(draft.proposals).filter((o) => o.from === player.realmId).map((o) => o.id),
  };
  if (ctx.world) resumeTraining(draft, ctx, player.realmId); // the player's limit on upkeep rests (D-167)
  ctx.emit("RealmHandedOver", { realm: player.realmId, personality });
}

function validateTakeBack(state, _order, ctx) {
  return state.players[ctx.player.id].steward ? null : reject("NoSteward", "You rule your realm yourself");
}

function applyTakeBack(draft, _order, ctx) {
  const player = draft.players[ctx.player.id];
  const { before, offers, since, taxes } = player.steward;
  const withdrawn = Object.values(draft.proposals).filter((o) => o.from === player.realmId && !offers.includes(o.id));
  for (const o of withdrawn) {
    dropOffer(draft, ctx, o);
    ctx.emit("ProposalClosed", { proposalId: o.id, kind: o.kind, from: o.from, to: o.to, reason: "withdrawn" });
  }
  for (const a of fieldArmies(draft, player.realmId)) {
    a.standing = before[a.id]?.standing ?? null;
    a.raiding = before[a.id]?.raiding ?? false;
  }
  const realm = draft.realms[player.realmId];
  if (taxes && realm.taxes.level !== taxes) realm.taxes = { ...realm.taxes, level: taxes }; // his own taxes again
  player.steward = null;
  ctx.emit("RealmTakenBack", { realm: player.realmId, since, offersWithdrawn: withdrawn.length });
}

export const STEWARD_ORDERS = {
  HandOver: { schema: { personality: { type: "id" } }, validate: validateHandOver, apply: applyHandOver },
  TakeBack: { schema: {}, validate: validateTakeBack, apply: applyTakeBack },
};

/**
 * Must an order from the player himself wait, because his steward rules? For hosts.
 * @param {any} state
 * @param {any} order
 * @returns {import("./validate.js").Rejection|null}
 */
export function heldBySteward(state, order) {
  const player = Object.hasOwn(state.players, order?.playerId) ? state.players[order.playerId] : null;
  return player?.steward && !Object.hasOwn(STEWARD_ORDERS, order.type) ? reject("StewardRules", "Your steward rules the realm: take it back to give orders") : null;
}
