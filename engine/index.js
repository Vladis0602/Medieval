// Public entry point of the engine. Hosts, bots, tools and tests import from here.
export { createEngine } from "./engine.js";
export { buildRules, RULE_FILES } from "./rules.js";
export { SCHEMA_VERSION, isId } from "./state.js";
export { buildWorld, MINOR_PREFIX } from "./world.js";
export { climateZone } from "./terrain.js";
export { RESOURCES, baseProduction, seasonAt, seasonFactors, buildingBonus, provinceProduction, productionByProvince, realmIncome } from "./economy.js";
export { moraleTarget, driftMorale, distancePenalty, greatCircleKm } from "./morale.js";
export { slotExempt, provinceSlots, placementOk, levelCost, levelHours, winterTimeMultiplier, finishTime, paybackHours } from "./buildings.js";
export { usedSlots, enemyArmyIn } from "./orders/construction.js";
export { FORT_ID, fortLevelDef, maxFortLevel, fortLevelCost, fortLevelHours, foodMaxDays, raiseFort } from "./forts.js";
export { buildingUpkeep, fortUpkeep, armyUpkeep, realmUpkeep } from "./upkeep.js";
export { realmVp, vpShares } from "./victory.js";
export { realmRoster, rosterProblem, unitRequirement, missingBuilding, recruitHours, recruitCost } from "./recruitment.js";
export { createGame } from "./game.js";
export { pairKey, relationStatus, atWar } from "./diplomacy.js";
export { seed, hashString } from "./rng.js";
export { MS_PER_MINUTE, MS_PER_HOUR, MS_PER_DAY, minutes, hours, days, isGameTime } from "./time.js";
