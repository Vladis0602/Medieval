// Pack horses (D-298): an army that takes some along (army.pack) marches faster and eats less from the land,
// for a horse per company a day. Numbers: terrain.json packHorses. The orders are in engine/orders/packs.js.

import { companiesOf } from "./units.js";

/** Multiplier on an army's speed. */
export const packSpeed = (rules, army) => (army.pack ? rules.terrain.packHorses.speed : 1);

/** The share of its usual supply an army needs from the land. */
export const packSupply = (rules, army) => (army.pack ? rules.terrain.packHorses.supplyShare : 1);

/** Horses a day for these companies, if they take pack horses along. */
export const packHorsesPerDay = (rules, units) => companiesOf(units) * rules.terrain.packHorses.horsesPerCompanyPerDay;
