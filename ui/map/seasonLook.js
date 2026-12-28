// What the season does to the look of the land (D-256): snow in the north, golden fields and brown woods in
// autumn. Only for the eye: what a season does to marches and harvests comes from terrain.json. Pure, no DOM.

/** @typedef {{snow: number, marks: ""|"snow"|"rust"|"harvest"}} Look  snow: how white the land is (0 to 1); marks: how its drawings look */

/** How much snow lies in winter, by climate; the mountains keep more, and some of it into spring. */
const WINTER = { northern: 0.62, continental: 0.4, mediterranean: 0 };
const HEIGHTS = { northern: 0.68, continental: 0.6, mediterranean: 0.42 };

/**
 * @param {string|null} season
 * @param {{terrain: string, climate: string}} land
 * @returns {Look|null}  null: the land as it is drawn. The realms' colours stay: only snow lies over them
 */
export function seasonLook(season, { terrain, climate }) {
  const high = terrain === "mountains";
  if (season === "winter") {
    const share = (high ? HEIGHTS : WINTER)[climate] ?? 0;
    return share ? { snow: share, marks: "snow" } : null;
  }
  if (season === "spring" && high && climate !== "mediterranean") return { snow: 0.3, marks: "" };
  if (season === "autumn" && terrain === "plains") return { snow: 0, marks: "harvest" };
  if (season === "autumn" && terrain === "forest") return { snow: 0, marks: "rust" };
  return null;
}
