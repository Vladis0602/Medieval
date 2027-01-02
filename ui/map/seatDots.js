// The dots of the towns and the stars of the capitals: their size on screen, and a capital that moves (D-098).

import { seatMarks, seatRadii, starTransform } from "./mapSvg.js";
import { TOWN_STAR, TOWNS_PPU } from "./towns.js";

const keyOf = (view) => Object.values(view.realms ?? {}).map((r) => r.capital).filter(Boolean).sort().join(",");

/**
 * @param {SVGSVGElement} svg  the base map
 * @param {{model: any, view: any}} o
 */
export function createSeatDots(svg, { model, view }) {
  let key = keyOf(view);
  let stars = [], dots = [];
  const find = () => {
    stars = [...svg.querySelectorAll("path.capital")];
    dots = [...svg.querySelectorAll("circle.seat")];
  };
  find();
  /** The provinces with a capital. */
  const capitals = () => new Set(key.split(",").filter(Boolean));
  return {
    capitals,
    /** @param {number} ppu */
    draw(ppu) {
      const r = seatRadii(ppu);
      const towns = ppu >= TOWNS_PPU, [dx, dy] = towns ? TOWN_STAR.map((v) => v / ppu) : [0, 0]; // drawn towns take the place of the dots
      svg.classList.toggle("has-towns", towns);
      if (!towns) for (const el of dots) el.setAttribute("r", r.seat.toFixed(2));
      for (const el of stars) el.setAttribute("transform", starTransform(Number(el.dataset.x) + dx, Number(el.dataset.y) + dy, r.capital * (towns ? 0.8 : 1)));
    },
    /** Did a capital move? Rare, so all of them are simply made anew; `draw` gives them their size. @param {any} next @param {number} ppu */
    update(next, ppu) {
      const now = keyOf(next);
      if (now === key) return false;
      key = now;
      svg.querySelector("g.seats").innerHTML = seatMarks(model, capitals(), ppu);
      find();
      return true;
    },
  };
}
