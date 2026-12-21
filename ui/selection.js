// What the player has selected and points at (split from main.js, M5.5). Interface state only: it
// never goes into the game state.

/** @typedef {{a: string, b: string, f: number}} RoadPoint */

/**
 * @returns {{province: string|null, army: string|null, roadTarget: RoadPoint|null, hovered: string|null,
 *   hoveredRoad: RoadPoint|null, armyTarget: () => any, hoverTarget: () => any, dropArmy: () => void}}
 */
export function createSelection() {
  return {
    /** The province shown in the panel. */
    province: null,
    /** The selected army (D-094), own or not. */
    army: null,
    /** A road point tapped as the selected army's target (D-097). */
    roadTarget: null,
    /** Under the mouse (PC only). */
    hovered: null,
    hoveredRoad: null,
    /** Where the army section's Move button goes: the road point tapped, or the province shown. */
    armyTarget() { return this.roadTarget ? { road: this.roadTarget } : this.province; },
    /** What the mouse aims at, or null. */
    hoverTarget() { return this.hoveredRoad ? { road: this.hoveredRoad } : this.hovered; },
    dropArmy() { this.army = null; this.roadTarget = null; },
  };
}
