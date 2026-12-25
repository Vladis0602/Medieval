// Commander orders (M8, GDD §11, D-129).
//
//   AppointCommander {}: a new commander, made up by engine/characters.js, enters the realm's
//         service at its capital for gold, if it has a place free.
//   AssignCommander {characterId, armyId?}: a commander or the ruler takes command of one of the
//         realm's field armies. In the same province at once; elsewhere he rides there (CommanderRides)
//         and takes command on arrival. He leaves the army he led, and whoever led the new one is
//         free in its province. Without armyId he gives up his command and stays where he is.
// Armies that march or fight can't change commanders. A lord on the way can't be sent elsewhere.

import { reject } from "./validate.js";
import { ownArmy } from "./armies.js";
import { battleOf } from "../battles.js";
import { addCharacter } from "../characters.js";
import { commanderSlots, lordProvince, rideTo } from "../commanders.js";
import { MS_PER_HOUR } from "../time.js";

const ASSIGN_SCHEMA = { characterId: { type: "id" }, armyId: { type: "id", optional: true } };

function validateAppoint(state, order, ctx) {
  const realm = state.realms[ctx.player.realmId];
  const { cost } = ctx.rules.data.traits.appointment;
  if (!realm?.capital) return reject("NoCapital", "Your realm has no capital");
  const { used, limit, max } = commanderSlots(ctx.rules, state, realm.id);
  if (used >= limit) {
    return reject("NoCommanderSlot", limit < max ? `Your realm can have ${limit} commanders now: a Training Grounds 3 allows one more` : `Your realm can't have more than ${max} commanders`);
  }
  const short = Object.keys(cost).filter((r) => (realm.resources[r] ?? 0) < cost[r]);
  return short.length ? reject("NotEnoughResources", `Not enough ${short.join(", ")} to appoint a commander`) : null;
}

function applyAppoint(draft, order, ctx) {
  const realm = draft.realms[ctx.player.realmId];
  const { cost } = ctx.rules.data.traits.appointment;
  for (const [r, n] of Object.entries(cost)) realm.resources[r] -= n;
  const id = addCharacter(ctx.rules, ctx.world, draft, realm.id, "commander", { generated: true });
  const c = draft.characters[id];
  ctx.emit("CommanderAppointed", { realm: realm.id, characterId: id, provinceId: c.location, name: c.name, martial: c.martial, traits: [...c.traits], cost: { ...cost } });
}

function validateAssign(state, order, ctx) {
  const { characterId, armyId } = order.payload;
  if (!Object.hasOwn(state.characters, characterId)) return reject("UnknownCharacter", `Unknown character "${characterId}"`);
  const c = state.characters[characterId];
  if (c.realmId !== ctx.player.realmId) return reject("NotOwner", `${characterId} does not serve your realm`);
  if (c.status !== "free") return reject("NotFree", `${c.name} is ${c.status}`);
  if (c.travel) return reject("OnTheWay", `${c.name} is already riding to an army`);
  if (c.armyId) {
    const old = state.armies[c.armyId];
    if (state.voyages?.[c.armyId]) return reject("AtSea", `${c.name} is at sea with an army`);
    if (old?.move) return reject("ArmyMoving", `${c.name}'s army is marching: halt it first`);
    if (battleOf(state, c.armyId)) return reject("InBattle", `${c.name} is fighting a battle`);
  }
  if (armyId === undefined) return c.armyId ? null : reject("NoCommand", `${c.name} leads no army`);
  const { army, error } = ownArmy(state, ctx, armyId);
  if (error) return error;
  if (c.armyId === armyId) return reject("SameArmy", `${c.name} already leads this army`);
  return rideTo(ctx.rules, ctx.world, state, c, army) ? null : reject("NoRoute", `${c.name} can't reach this army`);
}

/** The lord leaves the army he leads and is free where it stands. */
function leaveArmy(draft, c) {
  const army = c.armyId ? draft.armies[c.armyId] : null;
  c.location = lordProvince(draft, c);
  if (army) army.commanderId = null;
  c.armyId = null;
}

function takeCommand(draft, ctx, c, army) {
  const before = army.commanderId ? draft.characters[army.commanderId] : null;
  if (before) leaveArmy(draft, before);
  army.commanderId = c.id;
  Object.assign(c, { armyId: army.id, location: army.location, travel: null });
  ctx.emit("CommanderAssigned", { realm: c.realmId, characterId: c.id, name: c.name, armyId: army.id, provinceId: army.location, freedCommander: before?.id ?? null });
}

function applyAssign(draft, order, ctx) {
  const c = draft.characters[order.payload.characterId];
  const army = draft.armies[order.payload.armyId];
  const from = c.armyId;
  const ride = army ? rideTo(ctx.rules, ctx.world, draft, c, army) : null;
  if (from) leaveArmy(draft, c);
  if (!army) {
    ctx.emit("CommanderRelieved", { realm: c.realmId, characterId: c.id, name: c.name, armyId: from, provinceId: c.location });
    return;
  }
  if (ride.here) return takeCommand(draft, ctx, c, army);
  const scheduleId = ctx.schedule(ride.arriveAt, "CommanderRides", { characterId: c.id });
  c.travel = { armyId: army.id, to: ride.to, arriveAt: ride.arriveAt, scheduleId };
  ctx.emit("CommanderSetOut", { realm: c.realmId, characterId: c.id, name: c.name, armyId: army.id, from: c.location, provinceId: ride.to, etaAt: ride.arriveAt });
}

/** A lord reaches the army he rode to. It may have marched on: he catches up; or be gone. */
function commanderRides(draft, item, ctx) {
  const c = draft.characters[item.payload.characterId];
  if (!c?.travel) return;
  const army = draft.armies[c.travel.armyId];
  if (army && army.owner === c.realmId) {
    if (!battleOf(draft, army.id)) return takeCommand(draft, ctx, c, army);
    c.travel.arriveAt = draft.time + MS_PER_HOUR; // he waits for the end of the battle
    c.travel.scheduleId = ctx.schedule(c.travel.arriveAt, "CommanderRides", { characterId: c.id });
    return;
  }
  const { to, armyId } = c.travel;
  c.location = draft.provinces[to].owner === c.realmId ? to : draft.realms[c.realmId].capital ?? to;
  c.travel = null;
  ctx.emit("CommanderFoundNoArmy", { realm: c.realmId, characterId: c.id, name: c.name, armyId, provinceId: c.location });
}

/** Lords riding to an army follow it when it joins another. */
export function followMerge(draft, armyId, intoArmyId) {
  for (const c of Object.values(draft.characters)) if (c.travel?.armyId === armyId) c.travel.armyId = intoArmyId;
}

export const COMMANDER_ORDERS = {
  AppointCommander: { schema: {}, validate: validateAppoint, apply: applyAppoint },
  AssignCommander: { schema: ASSIGN_SCHEMA, validate: validateAssign, apply: applyAssign },
};

export const COMMANDER_SCHEDULED = { CommanderRides: commanderRides };
