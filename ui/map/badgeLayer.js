// Draws the resource coins and building tiles (ui/map/badges.js) on the base map. They change only
// when a building is finished, a province comes into sight, or the map is redrawn after a zoom or a
// drag: rare events (D-083). Only provinces in the part of the map being drawn have marks at all.

import { buildingIconName, ICONS, resourceIconName } from "../parts/icons.js";
import { FORT_ID } from "../../engine/forts.js";
import { BADGE, buildingTiles, layoutBadges, RESOURCE_COLORS, rowOffset, UNKNOWN_COLOR } from "./badges.js";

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
 * @param {{model: any, world: any, seats: Record<string, [number, number]>, order: string[], nameRows?: number}} o
 *   order: building ids in the order to show them; nameRows: lines of text at a name (2 with ids)
 */
export function createBadgeLayer(layer, { model, world, seats, order, nameRows = 1 }) {
  const shown = { resources: true, buildings: true };
  const spots = model.provinces.map((p) => ({ id: p.id, at: model.proj.toXY(...model.labels[p.id].at), width: model.labels[p.id].width }));
  /** @type {Map<string, {el: SVGGElement, key: string, tf: string}>} */
  const drawn = new Map();
  let view = null;

  /** @type {number[]} the part of the map being drawn: x, y, width, height in map units */
  let area = [0, 0, 0, 0];
  /** Marks reach this far from a name (px). */
  const REACH = 110;
  function draw(ppu) {
    if (!view || !ppu) return;
    const near = REACH / ppu;
    for (const { id, at, width } of spots) {
      if (at[0] < area[0] - near || at[0] > area[0] + area[2] + near || at[1] < area[1] - near || at[1] > area[1] + area[3] + near) {
        drawn.get(id)?.el.remove();
        drawn.delete(id);
        continue;
      }
      const tiles = buildingTiles(view.provinces[id], order);
      const { coin, tiles: spotsAt } = layoutBadges(tiles.length, width * ppu, shown);
      const all = [...(coin ? [coin] : []), ...spotsAt];
      let d = drawn.get(id);
      if (!all.length) { if (d) { d.el.remove(); drawn.delete(id); } continue; }
      if (!d) {
        const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
        el.dataset.badges = id;
        layer.append(el);
        d = { el, key: "", tf: "" };
        drawn.set(id, d);
      }
      const key = `${coin}|${spotsAt.map((xy, i) => `${tiles[i].id}${tiles[i].level}@${xy}`).join()}`;
      if (key !== d.key) {
        d.key = key;
        d.el.innerHTML = (coin ? coinMark(coin, world.provinces[id].resource) : "") + spotsAt.map((xy, i) => tileMark(xy, tiles[i])).join("");
      }
      const rows = all.at(-1)[1] ? 2 : 1;
      const longest = 2 * Math.max(...all.map(([x]) => Math.abs(x))) + BADGE.coin;
      const dy = rowOffset((seats[id][0] - at[0]) * ppu, (seats[id][1] - at[1]) * ppu, rows, longest) + (nameRows - 1) * 13;
      const tf = `translate(${at[0].toFixed(1)} ${(at[1] + dy / ppu).toFixed(2)}) scale(${(1 / ppu).toFixed(5)})`;
      if (tf !== d.tf) { d.tf = tf; d.el.setAttribute("transform", tf); }
    }
  }
  return {
    draw,
    /** @param {number[]} next  x, y, width, height */
    setArea(next) { area = next; },
    /** @param {any} next  the player's view */
    setView(next) { view = next; },
    /** @param {Partial<typeof shown>} next */
    setShown(next) { Object.assign(shown, next); },
  };
}
