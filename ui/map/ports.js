// The port icons (D-220): one where the sea routes meet the land, dark with a Port, light without one.
// They lie on the base map and change only when a Port is built, taken away or seen (D-083). A closed
// Port gets its red mark on the overlay (fleets.js blockadeMarkers). A click on one is a click on its province.

import { ICONS } from "../parts/icons.js";
import { SEA_INK } from "./seaLanes.js";

const PAPER = "#f4ecd8";
/** Sizes on screen (px). */
export const PORT_MARK = Object.freeze({ radius: 8, hitMouse: 11, hitTouch: 20 });

/**
 * Every port with its place on the map; one that serves several seas has the name of the first (D-253).
 * @param {any} chart  ui/map/fleets.js seaChart(); null for a map without seas
 * @param {any} view   the player's view
 * @param {(prov: any) => boolean} isPort  has a province whose buildings are known a Port?
 * @returns {{id: string, province: string, zone: string, x: number, y: number, port: boolean}[]}
 */
export function portMarks(chart, view, isPort) {
  if (!chart) return [];
  return Object.entries(chart.zoneOf).flatMap(([pid, zones]) => zones.filter((zone) => chart.port(pid, zone) === zone).flatMap((zone) => {
    const at = chart.shore(pid, zone), p = view.provinces[pid];
    if (!at || !p) return [];
    const port = p.buildings ? isPort(p) : Boolean(view.portsSeen?.includes(pid));
    return [{ id: `${pid}|${zone}`, province: pid, zone, x: at[0], y: at[1], port }];
  }));
}

/** The icons inside an area ([x, y, width, height] in map units), at a fixed size: `ppu` screen px per map unit. */
export function portMarksSvg(marks, ppu, [ax, ay, aw, ah]) {
  const r = PORT_MARK.radius, near = r / ppu;
  return marks.filter((m) => m.x > ax - near && m.x < ax + aw + near && m.y > ay - near && m.y < ay + ah + near).map((m) =>
    `<g class="port-mark${m.port ? " is-port" : ""}" transform="translate(${m.x.toFixed(2)} ${m.y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})">` +
    `<circle r="${r}" fill="${m.port ? SEA_INK : PAPER}" stroke="${m.port ? PAPER : SEA_INK}" stroke-width="1.3"/>` +
    `<g transform="translate(-5.500 -5.500) scale(0.458)" stroke="${m.port ? PAPER : SEA_INK}">${ICONS.anchor}</g></g>`).join("");
}
