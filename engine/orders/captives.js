// Orders about captives (M8, GDD §11, D-131).
//
//   Ransom {characterId, gold?}: the captor names a price (or, without gold, takes it back); the
//         captive's own realm pays exactly the price asked, and he is free at its capital at once.
//   Release {characterId}: the captor lets him go for nothing, which lifts morale in its land.
//   Execute {characterId}: the captor has him killed: morale falls in its land, and the victim's
//         realm fights harder for a while. Rulers can't be executed until a realm can get a new one
//         (succession, the next M8 task).
// Peace doesn't free captives by itself.

import { reject } from "./validate.js";
import { addDeed, defaultRansom, goHome } from "../captives.js";

/** The captive an order names, if the player's realm may decide about him; asOwner: his realm may too. */
function captive(state, order, ctx, asOwner = false) {
  const { characterId } = order.payload;
  if (!Object.hasOwn(state.characters, characterId)) return { error: reject("UnknownCharacter", `Unknown character "${characterId}"`) };
  const c = state.characters[characterId];
  const me = ctx.player.realmId;
  const mine = c.realmId === me;
  if (c.status !== "captured") return { error: reject("NotCaptive", `${c.name} is not a captive`) };
  if (c.captivity.realm !== me && !(asOwner && mine)) return { error: reject("NotCaptor", `Your realm does not hold ${c.name}`) };
  return { c, mine };
}

function validateRansom(state, order, ctx) {
  const { c, mine, error } = captive(state, order, ctx, true);
  if (error) return error;
  const { gold } = order.payload;
  const { ransom } = c.captivity;
  if (mine) {
    if (ransom === null) return reject("NoRansomAsked", `${c.name}'s captor asks no ransom`);
    if (gold !== ransom) return reject("WrongPrice", `The ransom for ${c.name} is ${ransom} gold`);
    if (!state.realms[c.realmId].capital) return reject("NoCapital", "Your realm has no capital");
    return state.realms[c.realmId].resources.gold < ransom ? reject("NotEnoughResources", `Not enough gold: the ransom is ${ransom}`) : null;
  }
  if ((gold ?? null) === ransom) return reject("SamePrice", ransom === null ? "No ransom is asked" : "That is the ransom you ask already");
  const most = defaultRansom(ctx.rules, c) * ctx.rules.data.traits.captivity.maxRansomMultiple;
  return gold > most ? reject("TooMuch", `You can ask at most ${most} gold for ${c.name}`) : null;
}

const facts = (c) => ({ realm: c.realmId, by: c.captivity.realm, characterId: c.id, name: c.name });

function applyRansom(draft, order, ctx) {
  const c = draft.characters[order.payload.characterId];
  const about = facts(c);
  if (c.realmId !== ctx.player.realmId) {
    c.captivity.ransom = order.payload.gold ?? null;
    ctx.emit("RansomAsked", { ...about, gold: c.captivity.ransom });
    return;
  }
  const gold = c.captivity.ransom;
  const captor = draft.realms[c.captivity.realm];
  draft.realms[c.realmId].resources.gold -= gold;
  if (!ctx.world.realms[captor.id].minor) captor.resources.gold += gold; // an independent province has no treasury
  goHome(draft, c);
  ctx.emit("CommanderRansomed", { ...about, gold, provinceId: c.location });
}

const validateHeld = (state, order, ctx) => captive(state, order, ctx).error ?? null;

function applyRelease(draft, order, ctx) {
  const c = draft.characters[order.payload.characterId];
  const about = facts(c);
  goHome(draft, c);
  addDeed(draft, ctx.rules, about.by, "released");
  ctx.emit("CommanderReleased", { ...about, provinceId: c.location });
}

function validateExecute(state, order, ctx) {
  const { c, error } = captive(state, order, ctx);
  if (error) return error;
  return c.role === "ruler" ? reject("RulerProtected", `${c.name} is a ruler: ransom or release him`) : null;
}

function applyExecute(draft, order, ctx) {
  const c = draft.characters[order.payload.characterId];
  const about = facts(c);
  Object.assign(c, { status: "dead", captivity: null });
  addDeed(draft, ctx.rules, about.by, "executed");
  addDeed(draft, ctx.rules, about.realm, "vengeance");
  ctx.emit("CommanderExecuted", about);
}

const ONE = { characterId: { type: "id" } };
export const CAPTIVE_ORDERS = {
  Ransom: { schema: { ...ONE, gold: { type: "integer", min: 1, optional: true } }, validate: validateRansom, apply: applyRansom },
  Release: { schema: ONE, validate: validateHeld, apply: applyRelease },
  Execute: { schema: ONE, validate: validateExecute, apply: applyExecute },
};
