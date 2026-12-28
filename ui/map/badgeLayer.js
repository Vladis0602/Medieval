// Draws the resource coins and building tiles (ui/map/badges.js) on the base map. They change only
// when a building is finished, a province comes into sight, or the map is redrawn after a zoom or a
// drag: rare events (D-083). Only provinces in the part of the map being drawn have marks at all.

import { buildingIconName, ICONS, resourceIconName } from "../parts/icons.js";
import { FORT_ID } from "../../engine/forts.js";
import { BADGE, buildingTiles, RESOURCE_COLORS, UNKNOWN_COLOR } from "./badges.js";
import { placeBadges } from "./placeNames.js";

const INK = "#3b2f1e", PAPER = "#f6f1e6";

/** An icon drawn in place: hundreds of <use> copies made every sharp redraw much slower. */
const glyph = (name, x, y, size, color) =>
  `<g transform="translate(${(x - size / 2).toFixed(1)} ${(y - size / 2).toFixed(1)}) scale(${(size / 24).toFixed(4)})" color="${color}" stroke="${color}">${ICONS[name]}</g>`;

function coinMark([x, y], resource) {
  return `<circle class="resource-coin" cx="${x}" cy="${y}" r="${BADGE.coin / 2}" fill="${RESOURCE_COLORS[resource] ?? UNKNOWN_COLOR}" stroke="${INK}" stroke-width="1.2"/>${glyph(resourceIconName(resource), x, y, 14, INK)}`;
}

/** A tile: forts dark, buildings light; the level from 2 on at its corner. */
function tileMark([x, y], { id, level }) {
  const fort = id === FORT_ID, s = BADGE.tile;
  return `<rect class="building-tile" x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="3" fill="${fort ? INK : PAPER}" stroke="${INK}" stroke-width="1"/>` +
    glyph(buildingIconName(id), x, y, 13, fort ? PAPER : INK) +
    (level > 1 ? `<text x="${x + s / 2 - 0.5}" y="${y + s / 2 + 2}" text-anchor="middle" font-size="10" font-weight="bold" fill="${INK}" stroke="${PAPER}" stroke-width="2.6" paint-order="stroke">${level}</text>` : "");
}

/**
 * @param {SVGGElement} layer
 * @param {{world: any, places: ReturnType<typeof import("./placeNames.js").namePlaces>, order: string[], nameRows?: number}} o
 *   order: building ids in the order to show them; nameRows: lines of text at a name (2 with ids)
 */
export function createBadgeLayer(layer, { world, places, order, nameRows = 1 }) {
  const shown = { resources: true, buildings: true };
  /** @type {Map<string, {el: SVGGElement, key: string, tf: string}>} */
  const drawn = new Map();
  let view = null, placed = null;
  /** Where all of them go: worked out anew after a zoom, and when something is built. @type {null|ReturnType<typeof placeBadges>} */
  let spots = null, spotsKey = "";
  /** @type {null|Map<string, import("./badges.js").Tile[]>} */
  let tiles = null;
  /** @type {number[]} the part of the map being drawn: x, y, width, height in map units */
  let area = [0, 0, 0, 0];
  /** Marks reach this far from their middle (px). */
  const REACH = 110;

  function place(ppu) {
    tiles ??= new Map(places.provinces.map(({ id }) => [id, buildingTiles(view.provinces[id], order)]));
    const key = `${ppu}|${shown.resources}${shown.buildings}|${[...tiles.values()].map((t) => t.length).join()}`;
    if (key !== spotsKey || !spots) { spotsKey = key; spots = placeBadges(places, placed, ppu, (id) => tiles.get(id).length, shown, nameRows); }
    return { spots, tiles };
  }
  function draw(ppu) {
    if (!view || !ppu || !placed) return;
    const { spots: at, tiles: all } = place(ppu), near = REACH / ppu;
    for (const { id } of places.provinces) {
      const s = at.get(id), x = s && s.x / ppu, y = s && s.y / ppu;
      let d = drawn.get(id);
      if (!s || x < area[0] - near || x > area[0] + area[2] + near || y < area[1] - near || y > area[1] + area[3] + near) {
        if (d) { d.el.remove(); drawn.delete(id); }
        continue;
      }
      if (!d) {
        const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
        el.dataset.badges = id;
        layer.append(el);
        d = { el, key: "", tf: "" };
        drawn.set(id, d);
      }
      const tiles = all.get(id), key = `${s.coin}|${s.tiles.map((xy, i) => `${tiles[i].id}${tiles[i].level}@${xy}`).join()}`;
      if (key !== d.key) {
        d.key = key;
        d.el.innerHTML = (s.coin ? coinMark(s.coin, world.provinces[id].resource) : "") + s.tiles.map((xy, i) => tileMark(xy, tiles[i])).join("");
      }
      const tf = `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})`;
      if (tf !== d.tf) { d.tf = tf; d.el.setAttribute("transform", tf); }
    }
  }
  return {
    draw,
    /** The towns and names at a new zoom. @param {ReturnType<typeof import("./placeNames.js").placeNames>} next */
    setNames(next) { placed = next; spots = null; },
    /** Where the coins and tiles are now; the same object until one of them moves. */
    spots: () => spots,
    /** @param {number[]} next  x, y, width, height */
    setArea(next) { area = next; },
    /** @param {any} next  the player's view */
    setView(next) { view = next; tiles = null; },
    /** @param {Partial<typeof shown>} next */
    setShown(next) { Object.assign(shown, next); },
  };
}
