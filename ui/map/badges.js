// What stands under a province's name on the map (D-169): its main resource as a coloured coin, then
// its fort and buildings as small tiles with their level. Pure (no DOM); badgeLayer.js draws them.
//
// Semantic zoom, like names (labels.js): the coin appears once it fits the province on screen, the
// tiles once they all fit too, in at most two rows. The Road building has no tile: built roads are
// drawn on the map itself. Only what the player may see is shown: buildings out of sight are null
// (D-136), while forts are public.

import { FORT_ID } from "../../engine/forts.js";
import { mixColor, PALETTE } from "./mapSvg.js";

/** Colour of each resource, for its coin and the Resources map mode. */
export const RESOURCE_COLORS = Object.freeze({ gold: "#e0b83c", grain: "#d9cf93", timber: "#7f9f6b", iron: "#8b97a6", horses: "#b98a5e", manpower: "#c78f8f" });
/** A resource or terrain without its own colour. */
export const UNKNOWN_COLOR = mixColor(PALETTE.neutral, PALETTE.parchment, 0.5);

/** Sizes on screen (px). */
export const BADGE = Object.freeze({ coin: 20, tile: 18, gap: 3, row: 21, below: 13 });
/** The coin and the tiles need a province this wide on screen (px); the tiles take this share of it at most. */
const COIN_MIN_WIDTH = 46;
const TILES_MIN_WIDTH = 96;
const FIT_SHARE = 0.8;
const MAX_ROWS = 2;
/** Buildings drawn as something else than a tile. */
const NO_TILE = new Set(["road"]);

/** @typedef {{id: string, level: number}} Tile */

/**
 * Fort and buildings of a province in a fixed order (the order of buildings.json), fort first.
 * @param {any} prov  a province of the player's view
 * @param {string[]} order  building ids
 * @returns {Tile[]}
 */
export function buildingTiles(prov, order) {
  const built = prov?.buildings ?? {};
  return [
    ...(prov?.fortLevel > 0 ? [{ id: FORT_ID, level: prov.fortLevel }] : []),
    ...order.filter((id) => built[id] > 0 && !NO_TILE.has(id)).map((id) => ({ id, level: built[id] })),
  ];
}

/**
 * Where the coin and the tiles go, in screen px around the middle of the first row.
 * @param {number} count    tiles
 * @param {number} widthPx  the province's rough width on screen
 * @param {{resources: boolean, buildings: boolean}} shown  the player's switches
 * @returns {{coin: [number, number]|null, tiles: [number, number][]}}  no tiles: they don't fit, or are switched off
 */
export function layoutBadges(count, widthPx, shown) {
  const coin = shown.resources && widthPx >= COIN_MIN_WIDTH;
  const step = BADGE.tile + BADGE.gap;
  const total = (shown.buildings ? count : 0) + (coin ? 1 : 0);
  const perRow = Math.floor((widthPx * FIT_SHARE + BADGE.gap) / step);
  const fits = shown.buildings && widthPx >= TILES_MIN_WIDTH && count > 0 && total <= perRow * MAX_ROWS;
  const slots = fits ? total : coin ? 1 : 0;
  // One row if it fits, else two that are about as long.
  const first = slots <= perRow ? slots : Math.ceil(slots / 2);
  const at = Array.from({ length: slots }, (_, i) => {
    const row = i < first ? 0 : 1;
    const n = row ? slots - first : first;
    return /** @type {[number, number]} */ ([((row ? i - first : i) - (n - 1) / 2) * step, row * BADGE.row]);
  });
  return { coin: coin ? at[0] : null, tiles: fits ? at.slice(coin ? 1 : 0) : [] };
}

/**
 * How far under the name's point the first row goes (px): lower when the city would be behind it, so
 * that the city and the armies on it stay in view.
 * @param {number} dx  from the name's point to the city, px
 * @param {number} dy
 * @param {number} rows
 * @param {number} width  of the longest row
 */
export function rowOffset(dx, dy, rows, width) {
  const top = BADGE.below - BADGE.coin / 2, bottom = BADGE.below + (rows - 1) * BADGE.row + BADGE.coin / 2;
  const behind = Math.abs(dx) < width / 2 + 8 && dy > top - 8 && dy < bottom + 8;
  return behind ? dy + 8 + BADGE.coin / 2 : BADGE.below;
}
