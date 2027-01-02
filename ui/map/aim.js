// The selected armies or fleet, and what an order to them would mean at a point of the screen: a road,
// a province, a fort, a port, a sea (D-108). Also the part of their way that can be pulled there (D-299).

import { lanePoint } from "../../engine/lanes.js";
import { shorePoint } from "./roads.js";

/** @typedef {import("./mapView.js").Target} Target */

const keyOf = (t) => (t?.road ? `${t.road.a}|${t.road.b}|${t.road.f}` : t?.lane ? `${t.lane.at}|${t.lane.to}|${t.lane.f}` : t?.province ?? t?.place ?? "");

/**
 * @param {object} o
 * @param {SVGSVGElement} o.svg  the base map: its classes set the pointer's look
 * @param {any} o.world
 * @param {any} o.chart  the sea chart, or null
 * @param {any} o.pick  pick.js
 * @param {() => any} o.state  the newest view
 * @param {() => "plan"|"way"|null} o.bending
 * @param {(target: Target|null) => void} o.onAim
 * @param {(grip: any) => void} o.onGrip
 * @param {(armies: Set<string>, fleet: string|null) => void} o.onChosen  others are selected now
 */
export function createAim({ svg, world, chart, pick, state, bending, onAim, onGrip, onChosen }) {
  /** The selected armies. @type {Set<string>} */
  let chosen = new Set();
  /** The selected fleet. @type {string|null} */
  let fleet = null;
  /** @type {Target|null} */
  let aim = null;
  let grip = null;

  /** @returns {Target|null} */
  function fleetAimAt(x, y) {
    const other = state().fleets?.[pick.fleet(x, y)];
    if (other && other.id !== fleet && !other.move) return { place: other.at, ...(other.spot && { lane: { at: other.at, ...other.spot } }) };
    const on = pick.onLane(x, y), lane = on && lanePoint(world, { at: on.a, to: on.b, f: on.f });
    const at = lane?.at ?? pick.place(x, y);
    return at && { place: at, ...(lane && { lane }) };
  }
  /**
   * What the selected army is sent to from a screen point (D-108, D-249): the point of a road under the pointer
   * (`near`: the province there); the place of another army when its marker is under it; else the province there.
   * With Shift it is the next stop of a way the player draws (D-275): a province or a road between two, never the shore.
   * @param {number} x @param {number} y @param {boolean} [shift]
   * @returns {Target|null}
   */
  function at(x, y, shift = false) {
    if (fleet) return fleetAimAt(x, y);
    if (!chosen.size) return null;
    const view = state(), id = [...chosen][0], sails = Boolean(view.voyages?.[id]);
    const fort = shift || sails ? null : pick.fort(x, y);
    if (fort) return { road: fort.point };
    // The port icon of the province it stands in: down to the shore, to hold it (D-221), or into the fort there (D-222).
    const first = view.armies?.[id];
    const port = first && !shift && pick.port(x, y);
    if (port && port.province === first.location) return { road: shorePoint(view, port.province, port.zone) };
    const other = view.armies[pick.army(x, y)];
    if (other && !chosen.has(other.id)) return other.road ? { road: other.road } : { province: other.location };
    const near = pick.province(x, y);
    const line = sails ? null : pick.onRoad(x, y);
    const road = shift && chart?.zones[line?.b] ? null : line;
    return road ? { road, near: near ?? undefined } : near && { province: near };
  }

  /** @param {Target|null} next */
  function set(next) {
    if (keyOf(next) === keyOf(aim)) return;
    aim = next;
    svg.classList.toggle("over-road", Boolean(next?.road ?? next?.lane));
    onAim(next);
  }

  /** Mark these armies as selected; none with []. @param {string[]} ids */
  function selectArmies(ids) {
    fleet = null;
    chosen = new Set(ids);
    onChosen(chosen, fleet);
    if (!ids.length) set(null);
  }
  /** Mark this fleet as selected, in place of any army. @param {string} id */
  function selectFleet(id) {
    selectArmies([]);
    fleet = id;
    onChosen(chosen, fleet);
  }

  return {
    at, set, selectArmies, selectFleet,
    /** Is an army selected, or a fleet? */
    any: () => chosen.size > 0 || Boolean(fleet),
    armyChosen: () => chosen.size > 0,
    /** The selected army or fleet whose marker is at a point. @returns {{army: string|null, fleet: string|null}|null} */
    chosenAt(x, y) {
      const army = pick.army(x, y), ship = army ? null : pick.fleet(x, y);
      return (army ? chosen.has(army) : ship && ship === fleet) ? { army, fleet: ship } : null;
    },
    /** The line or a stop of the way under the pointer. A finger bends only a way being planned: else it moves the map.
     *  @returns {import("./bends.js").Grip|null} */
    gripAt(x, y, touch) {
      const plan = chosen.size && bending();
      return plan && (!touch || plan === "plan") && !pick.army(x, y) ? pick.grip(x, y, plan === "plan", touch) : null;
    },
    setGrip(next) {
      if (next?.index === grip?.index && next?.stop === grip?.stop) return;
      grip = next;
      svg.classList.toggle("over-way", Boolean(next));
      onGrip(next);
    },
  };
}
