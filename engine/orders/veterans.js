// Passing strength on between two companies of an army, or two ships of a fleet, of the same kind (D-302):
//   PassStrength {armyId or fleetId, unit, from, to}   from, to: ids of engine/veterans.js cards

import { battleOf } from "../battles.js";
import { seaBattleOf } from "../fleets.js";
import { cards, passStrength } from "../veterans.js";
import { reject } from "./validate.js";

const forceOf = (state, { armyId, fleetId }) => (armyId !== undefined ? state.armies[armyId] : state.fleets[fleetId]);

function validatePass(state, order, ctx) {
  const { armyId, fleetId, unit, from, to } = order.payload;
  if ((armyId === undefined) === (fleetId === undefined)) return reject("BadPayload", "Name an army or a fleet");
  if (armyId !== undefined && Object.hasOwn(state.voyages ?? {}, armyId)) return reject("AtSea", "This army is at sea");
  if (!Object.hasOwn(armyId !== undefined ? state.armies : state.fleets, armyId ?? fleetId)) return reject(armyId !== undefined ? "UnknownArmy" : "UnknownFleet", `Unknown "${armyId ?? fleetId}"`);
  const force = forceOf(state, order.payload);
  if (force.owner !== ctx.player.realmId) return reject("NotOwner", `${force.id} is not yours`);
  if (armyId !== undefined && force.role !== "field") return reject("NotFieldArmy", `${armyId} is a garrison`);
  if (armyId !== undefined ? battleOf(state, armyId) : seaBattleOf(state, fleetId)) return reject("InBattle", "Not while they fight");
  if (!Object.hasOwn(force.units ?? force.ships, unit)) return reject("UnknownUnit", `There is no ${unit} there`);
  const all = cards(force, unit), give = all.find((c) => c.id === from), take = all.find((c) => c.id === to);
  if (!give || !take || from === to) return reject("UnknownCompany", "Choose two companies of the same kind");
  return take.hp > 1 - 1e-6 ? reject("FullStrength", "It is at full strength already") : null;
}

function applyPass(draft, order, ctx) {
  const { unit, from, to } = order.payload;
  const force = forceOf(draft, order.payload);
  const gone = passStrength(force, unit, from, to);
  ctx.emit("StrengthPassed", { realm: force.owner, forceId: force.id, unit, gone });
}

const ID = { type: "id" };
const OPTIONAL = { type: "id", optional: true };
export const VETERAN_ORDERS = { PassStrength: { schema: { armyId: OPTIONAL, fleetId: OPTIONAL, unit: ID, from: ID, to: ID }, validate: validatePass, apply: applyPass } };
