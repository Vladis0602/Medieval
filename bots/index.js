// The bots (M11, GDD §18, D-146): what one bot player orders now, and why. Every bot sees only
// visibleState and answers with orders like a player's; the host sends them (host/localHost.js).
// Pure: no clock, no dice of its own, nothing remembered between two thinks.
//
// A behaviour is a function (bot) => Thought[]. To add one, write it in its own file and list it in
// BEHAVIOURS: the first come first, so what matters most gets the gold.

import { seed } from "../engine/rng.js";
import { hasPort } from "../engine/ships.js";
import { provinceSlots, slotExempt } from "../engine/buildings.js";
import { FORT_ID } from "../engine/forts.js";
import { usedSlots } from "../engine/orders/construction.js";
import { admiral } from "./admiral.js";
import { withDrive } from "./ambition.js";
import { barracks } from "./barracks.js";
import { builder } from "./builder.js";
import { diplomat } from "./diplomat.js";
import { merchant } from "./merchant.js";
import { coalition } from "./coalition.js";
import { castles } from "./castles.js";
import { outposts } from "./outposts.js";
import { general } from "./general.js";
import { greatWork } from "./greatWork.js";
import { levies } from "./levies.js";
import { spoils } from "./spoils.js";
import { spymaster } from "./spymaster.js";
import { works } from "./works.js";
import { sieges } from "./sieges.js";
import { lords } from "./lords.js";
import { packs } from "./packs.js";
import { peace } from "./peace.js";
import { treasurer } from "./treasurer.js";
import { personalityOf } from "./personality.js";
import { selfProfile } from "./self.js";

/**
 * @typedef {object} Bot  what a behaviour gets
 * @property {any} engine
 * @property {import("../engine/rules.js").Rules} rules
 * @property {import("../engine/world.js").World} world
 * @property {any} state      what the bot may see (visibleState)
 * @property {string} playerId
 * @property {string} realmId
 * @property {Record<string, number>} weights  its personality, its aggression raised by the drive to win (bots/ambition.js)
 * @property {ReturnType<typeof selfProfile>} self  its realm's strengths and needs (bots/self.js), worked out when first asked for
 * @property {(id: string) => number} chance  a number from 0 to 1, the same for this id all match long (D-161)
 * @property {(type: string, payload: any) => boolean} allowed  would the engine accept this order now?
 * @property {Set<string>} busy  armies that got an order in this think: no other behaviour gives them one
 * @property {ReturnType<typeof createPurse>} purse  what is left to spend in this think
 */
/** @typedef {{type: string, payload: any, why: string}} Thought  an order, and the reason in plain words */

/** What a bot can still spend in this think: its behaviours pay from the same purse, so none counts on gold another has used. */
function createPurse(resources) {
  const left = { ...resources };
  let saved = {};
  return {
    left: (r) => (left[r] ?? 0) - (saved[r] ?? 0),
    covers: (cost, keepGold = 0) => Object.entries(cost).every(([r, v]) => v + (r === "gold" ? keepGold : 0) <= (left[r] ?? 0)),
    pay(cost) { for (const [r, v] of Object.entries(cost)) left[r] = (left[r] ?? 0) - v; },
    /** Put this aside: `left` doesn't count it any more. */
    saveFor(cost) { saved = cost; },
  };
}

/** Where a realm without a Shipyard would have one, and which of the two buildings are missing there: a Port's town, else a capital on the coast. */
function yardSite(rules, world, view, realmId) {
  const has = (pid, effect) => Object.keys(view.provinces[pid].buildings).some((b) => effect(rules.buildings.buildings[b]?.effects ?? {}));
  const coast = Object.keys(world.seas.ofProvince).filter((pid) => view.provinces[pid].owner === realmId).sort();
  if (coast.some((pid) => has(pid, (e) => e.unlocks === "ships"))) return null;
  const { capital } = view.realms[realmId];
  const ports = coast.filter((pid) => hasPort(rules, view.provinces[pid]));
  const pid = ports.includes(capital) ? capital : ports[0] ?? coast.find((x) => x === capital);
  if (!pid) return null;
  const ids = Object.keys(rules.buildings.buildings);
  return { pid, needs: ids.filter((b) => { const e = rules.buildings.buildings[b].effects ?? {}; return (e.unlocks === "ships" || e.enablesSeaTrade) && !view.provinces[pid].buildings[b]; }) };
}

/** @type {((bot: Bot) => Thought[])[]} */
const BEHAVIOURS = [spoils, peace, diplomat, coalition, merchant, treasurer, lords, levies, sieges, general, packs, greatWork, barracks, admiral, spymaster, outposts, castles, works, builder];

/**
 * @param {ReturnType<typeof import("../engine/engine.js").createEngine>} engine  with a world
 * @param {{behaviours?: typeof BEHAVIOURS}} [o]
 */
export function createBots(engine, { behaviours = BEHAVIOURS } = {}) {
  const { rules, world } = engine;
  return {
    /** The players run by bots, fallen ones too: their turns keep their place in the hour. And those whose steward rules (D-158). */
    ids: (state) => Object.values(state.players).filter((p) => p.kind === "bot" || p.steward).map((p) => p.id),
    /**
     * @param {any} state  the real state; only the bot's view of it goes further
     * @param {string} playerId
     * @returns {Thought[]}
     */
    think(state, playerId) {
      const { realmId } = state.players[playerId];
      if (state.realms[realmId].status !== "active") return [];
      const view = engine.visibleState(state, playerId);
      // An earlier behaviour may have taken a province's last free slot in this think: another new building there waits.
      const sites = {};
      const freeSlots = (pid) => provinceSlots(rules.buildings, world.provinces[pid], view.realms[realmId].capital === pid) - usedSlots(rules.buildings, view.provinces[pid]);
      const newBuilding = (type, p) => type === "Build" && p.building !== FORT_ID && !slotExempt(rules.buildings, p.building) && !view.provinces[p.provinceId]?.buildings?.[p.building];
      // One harbour town keeps room for a Shipyard, and for its Port, until they stand (D-194).
      const yard = yardSite(rules, world, view, realmId);
      const kept = ({ provinceId: pid, building }) => (pid !== yard?.pid || yard.needs.includes(building) ? 0 : yard.needs.length);
      const allowed = (type, payload) => !(newBuilding(type, payload) && (sites[payload.provinceId] ?? 0) + kept(payload) >= freeSlots(payload.provinceId)) && !engine.checkOrder(view, { orderId: "bot_check", playerId, issuedAt: view.time, type, payload });
      let self;
      // The match's seed is secret, so a behaviour gets only what is drawn from it.
      const chance = (id) => seed(state.gameSeed, `bots/${id}`).next();
      const nature = personalityOf(rules, world, realmId, state.players[playerId]).weights;
      const weights = state.players[playerId].steward ? nature : withDrive({ rules, world, state: view, realmId }, nature);
      const bot = { chance, get self() { return (self ??= selfProfile(rules, world, view, realmId)); }, engine, rules, world, state: view, playerId, realmId, weights, allowed, purse: createPurse(view.realms[realmId].resources), busy: new Set() };
      return behaviours.flatMap((b) => {
        const out = b(bot);
        for (const t of out) if (newBuilding(t.type, t.payload)) sites[t.payload.provinceId] = (sites[t.payload.provinceId] ?? 0) + 1;
        return out;
      });
    },
  };
}
