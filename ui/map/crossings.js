// Armies on their way through a port, on the map (D-221): while an army boards it walks from the town to the port
// icon, and after its ships have reached the shore it walks up to the town. The engine only knows how long
// boarding and landing take; where the army is meanwhile is worked out here, for the picture.

import { boardingMs, coastHours, heldShore, landingHours, planCrossing, MS_PER_HOUR } from "../../engine/index.js";

/**
 * @param {any} rules
 * @param {any} world
 */
export function crossingClock(rules, world) {
  /** The sea an army boards towards; it doesn't change while it boards. @type {Map<string, string|null>} */
  const seaOf = new Map();
  return {
    /** An own army that boards: the sea it leaves for, and the share of the boarding done. Null if it doesn't. */
    boarding(view, armyId) {
      const e = view.embarks?.[armyId], army = view.armies?.[armyId];
      if (!e?.boardedAt || !army || army.move || army.road) return null;
      const key = `${armyId}|${e.dest}|${e.boardedAt}`;
      if (!seaOf.has(key)) {
        seaOf.clear();
        seaOf.set(key, planCrossing(rules, world, view, army, e.dest)?.path[0] ?? null);
      }
      const zone = seaOf.get(key);
      return zone && { zone, share: Math.max(0, Math.min(1, 1 - (e.boardedAt - view.time) / boardingMs(rules, view))) };
    },
    /** How long the end of a voyage's last stretch takes on land, in ms; 0 if somebody holds the shore: then it goes no further. */
    ashoreMs(view, v) {
      const { from, to, startedAt, arriveAt } = v.leg;
      if (heldShore(world, view, v.owner, to, from)) return 0;
      if (v.army.units) return landingHours(rules, world, view, v.army, to, from, startedAt) * MS_PER_HOUR;
      return Math.max(0, arriveAt - startedAt - coastHours(rules, world, view, rules.sea.transport.speedKmh, from, to) * MS_PER_HOUR); // who marches there is hidden: what the sailing leaves
    },
  };
}

/** The standing armies of a view that are really on their way to their ships, or nobody. */
export const onTheirWay = (clock, view) => (clock ? Object.keys(view.embarks ?? {}).map((id) => ({ id, port: view.embarks[id].port, ...clock.boarding(view, id) })).filter((x) => x.zone) : []);

