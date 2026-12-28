// The lines on the overlay: the ways of the player's own armies and fleets under way, and the
// marches and voyages proposed before he gives the order (D-095, D-193). Drawn by unitLayer.js.

import { linePath, routeLine, waitingLine } from "./armies.js";
import { fleetLine, voyageLine } from "./fleets.js";
import { PALETTE } from "./mapSvg.js";
import { markerSet, setAttr, svgEl } from "./markerSet.js";
import { pointXY } from "./roads.js";
import { marchLine } from "./ways.js";
import { legFraction } from "../../engine/roads.js";

const ON_SCREEN = { "vector-effect": "non-scaling-stroke" }; // the width is in px at every zoom
const PROPOSED = { class: "route-preview", stroke: PALETTE.select, "stroke-width": "3.5", "stroke-dasharray": "2 7" };

/** The selected one's line is stronger. */
function strength(el, selected) {
  setAttr(el, "stroke-width", selected ? "3" : "1.8");
  setAttr(el, "stroke-opacity", selected ? "0.9" : "0.55");
}

const keyOfMarch = (p) => `${p.armyId}:${p.path.join()}:${p.back ?? ""}${p.line?.join() ?? ""}:${p.point ? `${p.point.a}|${p.point.b}|${p.point.f}` : ""}`;
const keyOfVoyage = (v) => (v ? `${v.back}:${v.path.join()}` : "");

/**
 * @param {SVGGElement} layer
 * @param {{chart: any, seats: Record<string, [number, number]>, roadWays: any, playerRealm: string|null, crossings: any, marked: {armies: Set<string>, fleet: string|null}}} o
 */
export function createRouteLayer(layer, { chart, seats, roadWays, playerRealm, crossings, marked }) {
  const line = (attrs) => { const el = svgEl("path", { ...ON_SCREEN, ...attrs }); layer.append(el); return el; };
  const marches = markerSet(() => line({}));
  const voyages = markerSet((id) => line(id ? { class: "voyage", "stroke-dasharray": "7 5" } : PROPOSED));
  const rides = markerSet(() => line({ "stroke-dasharray": "2 6" }));
  /** Each proposed march: its line and end point, kept for the next one. @type {SVGElement[][]} */
  const pairs = [];
  /** @type {any[]} {armyId, path, point}; point: a road target (D-097), line: the seas it crosses */
  let proposed = [];
  /** @type {{path: string[], back: boolean}|null} */
  let voyage = null;
  // As last drawn, for proposals that come between two frames.
  let view = null, markers = [], ppu = 1;

  /** How long the last stretch of an army at sea goes over land, in ms. */
  const walk = (v) => (crossings && v.leg && !chart.zones[v.leg.to] ? crossings.ashoreMs(view, v) : 0);

  function drawMarches() {
    for (const a of Object.values(view.armies ?? {})) {
      if ((!a.move && !a.wait) || a.owner !== playerRealm) continue;
      const el = marches.get(a.id);
      const m = a.wait && markers.find((x) => x.id === a.id);
      setAttr(el, "stroke-dasharray", a.wait ? "2 6" : "7 5"); // dotted: it leaves later
      setAttr(el, "d", linePath(a.wait ? waitingLine(seats, a, m ? [m.x, m.y] : seats[a.location], roadWays) : routeLine(seats, a, view.time, roadWays)));
      strength(el, marked.armies.has(a.id));
    }
    marches.sweep();
  }

  /** The ways of the player's own fleets and armies at sea, and the voyage proposed (key ""). */
  function drawVoyages() {
    if (!chart || !view) return;
    const own = (list) => Object.values(list ?? {}).filter((x) => x.owner === playerRealm);
    const lines = [
      ...own(view.fleets).filter((f) => f.move).map((f) => [f.id, fleetLine(chart, f, view.time)]),
      ...own(view.voyages).map((v) => [v.id, voyageLine(chart, v, view.time, null, walk(v))]),
    ];
    const chosen = view.fleets?.[marked.fleet];
    if (chosen && voyage) lines.push(["", fleetLine(chart, chosen, view.time, voyage)]);
    for (const [id, points] of lines) {
      const el = voyages.get(id, id);
      setAttr(el, "d", linePath(points));
      if (id) strength(el, id === marked.fleet || marked.armies.has(id));
    }
    voyages.sweep();
  }

  function newPair() {
    const dot = svgEl("circle", { fill: PALETTE.select, stroke: PALETTE.ink, ...ON_SCREEN });
    const pair = [line(PROPOSED), dot];
    layer.append(dot);
    return pair;
  }

  /** The line of a proposed march: from the army's marker through every province, and by ship on through the seas. */
  function marchPoints(wish, m) {
    const army = view.armies?.[wish.armyId];
    // A standing army's route starts in its own province: start the line at the marker instead.
    const path = !army?.move && wish.path[0] === army?.location ? wish.path.slice(1) : wish.path;
    const leg = army?.move?.leg;
    const from = { seat: army?.location, road: leg ? { a: leg.a, b: leg.b, f: legFraction(leg, view.time) } : army?.road ?? null };
    const v = view.voyages?.[wish.armyId];
    let sea = [];
    if (wish.line && v) sea = voyageLine(chart, v, view.time, wish, walk(v)).slice(1);
    else if (wish.line) { // from its Port
      let last = wish.path.at(-1) ?? army.location;
      for (const p of wish.line) { sea.push(...chart.way(last, p).slice(1)); last = p; }
    }
    return [[m.x, m.y], ...marchLine(roadWays, seats, from, path, wish.point).slice(1), ...sea];
  }

  function drawProposal(i, wish) {
    const m = wish && markers.find((x) => x.id === wish.armyId);
    const endPoint = wish?.point ? pointXY(roadWays, wish.point) : null;
    if (!m || (wish.path.length < 2 && !endPoint && !wish.line)) {
      for (const el of pairs[i] ?? []) el.setAttribute("visibility", "hidden");
      return;
    }
    const [path, dot] = pairs[i] ??= newPair();
    setAttr(path, "d", linePath(marchPoints(wish, m)));
    const end = endPoint ?? seats[(wish.line ?? wish.path).at(-1)];
    setAttr(dot, "cx", end[0].toFixed(1));
    setAttr(dot, "cy", end[1].toFixed(1));
    setAttr(dot, "r", (5 / ppu).toFixed(2));
    for (const el of [path, dot]) setAttr(el, "visibility", "visible");
  }
  function drawProposals() {
    if (view) for (let i = 0; i < Math.max(proposed.length, pairs.length); i++) drawProposal(i, proposed[i]);
  }

  return {
    /** @param {any[]} [riders]  commanders on their way (riders.js) */
    draw(nextView, nextMarkers, nextPpu, riders = []) {
      [view, markers, ppu] = [nextView, nextMarkers, nextPpu];
      drawMarches();
      for (const r of riders) { const el = rides.get(r.id); setAttr(el, "d", linePath(r.line)); strength(el, marked.armies.has(r.armyId)); }
      rides.sweep();
      drawProposals();
      drawVoyages();
    },
    /** Show proposed marches: one, several, or none with null. Cheap when nothing changed. */
    propose(next) {
      const list = Array.isArray(next) ? next : next ? [next] : [];
      if (list.map(keyOfMarch).join(";") === proposed.map(keyOfMarch).join(";")) return;
      proposed = list;
      drawProposals();
    },
    /** Show a proposed voyage of the selected fleet; none with null. */
    proposeVoyage(next) {
      if (keyOfVoyage(next) === keyOfVoyage(voyage)) return;
      voyage = next;
      drawVoyages();
    },
  };
}
