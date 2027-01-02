// What the player has selected and points at (split from main.js, M5.5). Interface state only: it
// never goes into the game state.

import { pointSide } from "../engine/index.js";
import { newDraft } from "./panels/trade.js";
import { newWorks } from "./panels/works.js";

/** @typedef {{a: string, b: string, f: number}} RoadPoint */
/** @typedef {import("../engine/stops.js").Stop} Stop */
/** @typedef {{province?: string, road?: RoadPoint, place?: string, lane?: import("../engine/lanes.js").LanePoint, via?: Stop[]}} Target  place: a sea zone or a Port, for a fleet; lane: that point of a way from it; via: the player draws the way himself, with these stops before it (D-275) */
/** @typedef {"move"|"retreat"|"split"|"merge"|"disband"|"assault"|"engines"|"orders"|"commander"|null} ArmyMode  what the army bar is busy with (D-108) */

export function createSelection() {
  return {
    /** The province shown in the province window. @type {string|null} */
    province: null,
    /** The selected army (D-094), own or not: the army bar shows it. @type {string|null} */
    army: null,
    /** The selected fleet (D-193), in place of any army. @type {string|null} */
    fleet: null,
    /** Several own armies selected together (D-170); `army` is null then. Empty or at least two. @type {string[]} */
    group: [],
    /** A group's armies wait for each other, to arrive at once (D-171). */
    together: true,
    /** @type {ArmyMode} "move" and "retreat" wait for a target, then for the confirm button */
    mode: null,
    /** The target picked in "move" or "retreat" mode. @type {Target|null} */
    target: null,
    /** The road beside the spot picked, for "Hold the road". @type {RoadPoint|null} */
    near: null,
    /** "Hold the road" is chosen instead of the province. */
    hold: false,
    /** By land or by sea, if the player chose (D-198). @type {"land"|"sea"|null} */
    by: null,
    /** Every click on the map sets a stop, until it is switched off ("Add stop", D-299). */
    adding: false,
    /** What of the army's way is under the mouse (ui/map/bends.js), and the target with the way pulled there now. @type {any} */
    grip: null,
    /** @type {(Target & {by?: "land"|"sea"|null})|null} */
    pulled: null,
    /** Companies picked for a new army, by unit. @type {Record<string, number>} */
    split: {},
    /** The province under the mouse (PC only). @type {string|null} */
    hovered: null,
    /** @type {string|null} the army marker under the mouse */
    hoveredArmy: null,
    /** The battlefield under the mouse: the event of its battle. */
    hoveredBattle: null,
    /** What a right-click would go to (PC only). @type {Target|null} */
    aim: null,
    /** The fleet, or the sea zone, under the mouse. @type {string|null} */
    hoveredSea: null,
    /** Ransoms being set, by captive. @type {Record<string, number>} */
    asks: {},
    /** The captive whose execution waits for a second press. @type {string|null} */
    executing: null,
    /** The realm unfolded on the Diplomacy page (D-145). @type {string|null} */
    realm: null,
    /** What waits for a second press there: "DeclareWar:<realm>". @type {string|null} */
    confirm: null,
    /** The offer being made on the Trade page. */
    trade: newDraft(),
    /** The standing order being written on the Orders page (D-167). @type {any} */
    rule: null,
    /** What the Build page of the realm shows (D-183). */
    works: newWorks(),

    /** Select an army, or none; what the bar was busy with is dropped. */
    pickArmy(id) { this.army = id; this.fleet = null; this.group = []; this.setMode(null); },
    /** Select these armies: as a group, or the only one by itself. @param {string[]} ids */
    pickArmies(ids) { this.pickArmy(ids.length === 1 ? ids[0] : null); if (ids.length > 1) this.group = [...ids]; },
    /** Select a fleet. */
    pickFleet(id) { this.pickArmy(null); this.fleet = id; },
    /** Is an army or a fleet selected? */
    any() { return Boolean(this.fleet) || this.armies().length > 0; },
    /** Every selected army. @returns {string[]} */
    armies() { return this.group.length ? this.group : this.army ? [this.army] : []; },
    /** @param {ArmyMode} mode */
    setMode(mode) { this.mode = mode; this.target = null; this.near = null; this.hold = false; this.by = null; this.adding = false; this.pulled = null; this.split = {}; },
    /** Aim the army: "move" unless the bar waits for a place to retreat to. */
    aimAt(target, near = null) {
      const { by, adding } = this;
      this.setMode(this.mode === "retreat" ? "retreat" : "move");
      Object.assign(this, { by, adding });
      this.target = target;
      this.near = near;
      this.hold = Boolean(near) && this.mode === "move";
    },
    /** Is the player setting the stops of a march (Shift + click, D-275)? */
    isRouting() { return Boolean(this.target?.via); },
    /** A target at the end of the way drawn so far; by itself if there is none. By ship the province is meant, not a road in it. @param {Target|null} target @returns {Target|null} */
    onRoute(target) {
      const { via, province, road } = this.target ?? {};
      if (!target || !(target.province || target.road)) return target;
      const { near, ...end } = this.by === "sea" && target.road ? { province: pointSide(target.road) } : target;
      if (!via) return this.by === "sea" ? end : target;
      return end.province && end.province === province ? this.target : { ...end, via: [...via, road ?? province] };
    },
    /** One more stop: the way ends there for now. A target picked before is the first one. @param {Target} place */
    addStop({ near, ...place }) {
      if (this.mode === "move" && this.target && !this.target.via) this.target = { ...this.target, via: [] };
      const target = this.isRouting() ? this.onRoute(place) : { ...place, via: [] };
      const { by, adding } = this;
      this.setMode("move");
      Object.assign(this, { target, by, adding });
    },
    /** Take the last stop away again. */
    dropStop() {
      const { via } = this.target;
      const last = via.at(-1);
      this.target = last === undefined ? null : { ...(typeof last === "string" ? { province: last } : { road: last }), via: via.slice(0, -1) };
    },
    /** Is the bar waiting for a click or tap on the map? */
    isAiming() { return this.mode === "move" || this.mode === "retreat"; },
    /** Put `n` more (or fewer) companies of a unit in the new army, between 0 and `max`. */
    splitBy(unit, n, max) {
      const count = Math.max(0, Math.min(max, (this.split[unit] ?? 0) + n));
      const { [unit]: _, ...rest } = this.split;
      this.split = count ? { ...rest, [unit]: count } : rest;
    },
  };
}
