// Registry of the order types the engine accepts. Each milestone adds its orders here
// (M4 Build, M5 Recruit/Move/…, M6 RaiseLevies/Disband, …).
//
// An order handler:
//   schema:   Record<string, FieldSpec> — payload fields, checked by checkPayload (strict)
//   validate: (state, order, ctx) => Rejection | null — game rules: ownership, cost, legality.
//             Must not change state.
//   apply:    (draft, order, ctx) => void — changes the private draft; may append events and
//             schedule future events through ctx.
//
// ctx = { rules, world, time, player, rng(label), emit(type, payload), schedule(at, type, payload),
//         cancel(id), nextId(prefix) }   (emit/schedule/cancel/nextId/rng only in apply)

import { victoryTick } from "../victory.js";
import { seasonTick } from "../seasons.js";
import { agingTick } from "../succession.js";
import { REVOLT_SCHEDULED, unrestTick } from "../revolts.js";
import { productionTick } from "../economy.js";
import { moraleTick } from "../morale.js";
import { levyTick } from "../levies.js";
import { upkeepTick } from "../upkeep.js";
import { fortTick } from "../forts.js";
import { captureTick } from "../capture.js";
import { raidTick } from "../raids.js";
import { CONSTRUCTION_ORDERS, CONSTRUCTION_SCHEDULED } from "./construction.js";
import { RECRUITMENT_ORDERS, RECRUITMENT_SCHEDULED } from "./recruitment.js";
import { ARMY_ORDERS } from "./armies.js";
import { MOVEMENT_ORDERS, MOVEMENT_SCHEDULED } from "./movement.js";
import { BATTLE_SCHEDULED } from "./battles.js";
import { CAPTURE_ORDERS } from "./capture.js";
import { RAID_ORDERS } from "./raids.js";
import { STANDING_ORDERS, lookoutTick } from "./standing.js";
import { supplyTick } from "./supply.js";
import { recoveryTick } from "../recovery.js";
import { SIEGE_ORDER_ORDERS, siegeOrderTick } from "./siegeorders.js";
import { SIEGE_ORDERS } from "./siege.js";
import { SIEGEWORK_ORDERS, SIEGEWORK_SCHEDULED } from "./siegeworks.js";
import { COMMANDER_ORDERS, COMMANDER_SCHEDULED } from "./commanders.js";
import { CAPTIVE_ORDERS } from "./captives.js";
import { LEVY_ORDERS, LEVY_SCHEDULED } from "./levies.js";
import { DIPLOMACY_ORDERS, DIPLOMACY_SCHEDULED } from "./diplomacy.js";
import { REALM_ORDERS, realmOrderTick } from "./realmorders.js";
import { STEWARD_ORDERS } from "./steward.js";
import { TAX_ORDERS } from "./taxes.js";
import { PACK_ORDERS, packTick } from "./packs.js";
import { VETERAN_ORDERS } from "./veterans.js";
import { GREAT_WORK_ORDERS, GREAT_WORK_SCHEDULED, greatWorkTick } from "./greatWorks.js";
import { ESPIONAGE_ORDERS, ESPIONAGE_SCHEDULED } from "./espionage.js";
import { FLEET_ORDERS, FLEET_SCHEDULED, fleetTick } from "./fleets.js";
import { closedLandTick } from "./march.js";
import { VOYAGE_ORDERS, VOYAGE_SCHEDULED, voyageTick } from "./voyages.js";
import { SEA_BATTLE_SCHEDULED } from "./seaBattles.js";
import { coastRaidTick, seaRaidTick } from "../seaRaids.js";
import { blockadeTick } from "../blockades.js";
import { TRADE_ORDERS, TRADE_SCHEDULED, tradeTick } from "./trade.js";

/** @type {Record<string, {schema: object, validate?: Function, apply: Function}>} */
export const CORE_ORDERS = { ...CONSTRUCTION_ORDERS, ...RECRUITMENT_ORDERS, ...ARMY_ORDERS, ...MOVEMENT_ORDERS, ...CAPTURE_ORDERS, ...RAID_ORDERS, ...STANDING_ORDERS, ...LEVY_ORDERS, ...SIEGE_ORDERS, ...SIEGEWORK_ORDERS, ...SIEGE_ORDER_ORDERS, ...COMMANDER_ORDERS, ...CAPTIVE_ORDERS, ...DIPLOMACY_ORDERS, ...TRADE_ORDERS, ...GREAT_WORK_ORDERS, ...FLEET_ORDERS, ...VOYAGE_ORDERS, ...STEWARD_ORDERS, ...REALM_ORDERS, ...TAX_ORDERS, ...PACK_ORDERS, ...VETERAN_ORDERS, ...ESPIONAGE_ORDERS };

/**
 * Handlers for scheduled events, keyed by scheduled type: (draft, item, ctx) => void.
 * @type {Record<string, Function>}
 */
export const CORE_SCHEDULED = { ...CONSTRUCTION_SCHEDULED, ...RECRUITMENT_SCHEDULED, ...MOVEMENT_SCHEDULED, ...BATTLE_SCHEDULED, ...LEVY_SCHEDULED, ...SIEGEWORK_SCHEDULED, ...COMMANDER_SCHEDULED, ...REVOLT_SCHEDULED, ...DIPLOMACY_SCHEDULED, ...TRADE_SCHEDULED, ...GREAT_WORK_SCHEDULED, ...FLEET_SCHEDULED, ...SEA_BATTLE_SCHEDULED, ...VOYAGE_SCHEDULED, ...ESPIONAGE_SCHEDULED };

/**
 * Systems run on every economy tick, in this order: (draft, ctx) => void.
 * M4: production with the morale at the start of the tick, then morale drift, then upkeep, then
 * fort repair (or unpaid decay) and food refill;
 * right after production, raiders at sea get what the coasts they plunder lost (engine/seaRaids.js, D-206);
 * before the upkeep, realms without horses left send their pack horses away (engine/orders/packs.js, D-298);
 * M5: occupations, blockades and captures (engine/capture.js) before the forts, so a blockaded
 * fort neither repairs nor refills; M7: then standing siege orders (engine/orders/siegeorders.js, D-126); then raids (engine/raids.js, D-099);
 * D-310: a Great Work in an occupied city rests, once the occupations are settled (engine/orders/greatWorks.js);
 * M6: levy pools regrow after morale, which sets their limit (engine/levies.js, D-114);
 * M8: birthdays and rulers who die of age come right after the season (engine/succession.js, D-132);
 * M12: then the realms' standing orders, for the levies of the new season (engine/orders/realmorders.js, D-167);
 * supply and weather losses come after them (engine/orders/supply.js, D-117);
 * D-273: armies in land that is closed to them now go home (engine/orders/march.js);
 * M12.8: then damaged companies recover (engine/recovery.js, D-179);
 * the naval layer: then fleets repair and meet, and raiders take from what passes (engine/orders/fleets.js, engine/seaRaids.js, D-190, D-192), and armies at sea wait or go on (engine/orders/voyages.js, D-198);
 * M10: trade contracts last, once it is known which provinces are besieged or lost (engine/orders/trade.js, D-142); then whether somebody has won (engine/victory.js, D-144).
 * @type {Function[]}
 */
export const CORE_TICK_SYSTEMS = [seasonTick, agingTick, realmOrderTick, productionTick, coastRaidTick, moraleTick, levyTick, packTick, upkeepTick, captureTick, greatWorkTick, unrestTick, closedLandTick, siegeOrderTick, raidTick, fortTick, supplyTick, recoveryTick, lookoutTick, fleetTick, voyageTick, blockadeTick, seaRaidTick, tradeTick, victoryTick];
