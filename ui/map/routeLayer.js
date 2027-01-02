// The ways on the overlay: those of the player's own armies and fleets under way, the marches and voyages
// proposed before he gives the order (D-095, D-193, D-296), and which way hostile armies in sight are
// walking. Called by unitLayer.js; wayDrawing.js draws one way.

import { linePath, textOn, waitingLine } from "./armies.js";
import { fleetLine, voyageLine } from "./fleets.js";
import { PALETTE } from "./mapSvg.js";
import { markerSet, newGroup, placeAt, setAttr, svgEl } from "./markerSet.js";
import { pointXY } from "./roads.js";
import { gripAt, stopXY, wayPieces } from "./bends.js";
import { drawLabel, drawWay as drawLine, flagHtml, newWay } from "./wayDrawing.js";
import { dayMarks, routeStretches, trimEnd, wayParts } from "./wayMarks.js";
import { atWar, enemyLand, revealed } from "../../engine/index.js";
import { legFraction } from "../../engine/roads.js";
import { formatGameTime } from "../format.js";
import { NO_COLOR, hexColor } from "../html.js";

const ON_SCREEN = { "vector-effect": "non-scaling-stroke" }; // the width is in px at every zoom
/** Px of the arrow before a hostile army. */
const FOE_ARROW = 64;

/** The selected one's line is stronger. */
function strength(el, selected) {
  setAttr(el, "stroke-width", selected ? "3" : "1.8");
  setAttr(el, "stroke-opacity", selected ? "0.9" : "0.55");
}

/**
 * What a way tells at its end, and when it comes to each city.
 * @typedef {{name?: string, eta?: number|null, startAt?: number|null, times?: number[], voyage?: {port: string, line: string[]}|null}} Told
 */
const keyOfTold = (p) => `${p?.name ?? ""}@${Math.round((p?.eta ?? 0) / 60000)}`;
const keyOfMarch = (p) => `${p.armyId}:${p.path.join()}:${p.back ?? ""}${p.line?.join() ?? ""}:${p.point ? `${p.point.a}|${p.point.b}|${p.point.f}` : ""}${JSON.stringify(p.via ?? "")}${keyOfTold(p)}`;
const keyOfVoyage = (v) => (v ? `${v.back}:${v.path.join()}${v.stop ? `${v.stop.at}|${v.stop.to}|${v.stop.f}` : ""}${keyOfTold(v)}` : "");
/** @param {Told|null|undefined} told */
const labelOf = (told) => (told?.name && told.eta ? { title: told.name, text: formatGameTime(told.eta) } : null);

/**
 * @param {SVGGElement} layer
 * @param {SVGGElement} labelLayer  over the armies, for the times of arrival
 * @param {{chart: any, seats: Record<string, [number, number]>, roadWays: any, world: any, playerRealm: string|null, crossings: any, marked: {armies: Set<string>, fleet: string|null}}} o
 */
export function createRouteLayer(layer, labelLayer, { chart, seats, roadWays, world, playerRealm, crossings, marked }) {
  const colorOf = (realm) => hexColor(world.realms[realm]?.color, NO_COLOR);
  const own = colorOf(playerRealm);
  const foes = markerSet(() => newWay(layer, "way foe-way"));
  const rides = markerSet(() => { const el = svgEl("path", { ...ON_SCREEN, "stroke-dasharray": "2 6" }); layer.append(el); return el; });
  const ways = markerSet(() => newWay(layer));
  const plans = markerSet(() => newWay(layer, "way route-preview"));
  const labels = markerSet(() => newGroup("way-label", "", labelLayer));
  const flags = markerSet(([n, color]) => newGroup("way-flag", flagHtml(n, color, textOn(color)), labelLayer));
  /** The ways the player can bend: those with their stops as last drawn. @type {{pieces: any[], flags: any[], plan: boolean, color: string}[]} */
  let bends = [];
  /** A way, and the box at its end if it tells something. */
  function drawWay(g, { label = null, stretches: _, ...way }, ppu, kind = "own") {
    const end = drawLine(g, way, ppu);
    if (end && label) drawLabel(labels.get(kind, kind), label, end, ppu);
  }
  /** A way whose stops the player may change. @param {any[]} stretches @param {any[]} via */
  const bendable = (stretches, via, plan) => bends.push({ plan, color: plan ? PALETTE.select : own, pieces: wayPieces(stretches, via, roadWays), flags: via.map((s) => stopXY(s, seats, roadWays)).filter(Boolean) });
  /** The flags of the stops: of the plan, if there is one. */
  function drawFlags() {
    const { color, flags: at } = bends.find((b) => b.plan) ?? bends[0] ?? { color: own, flags: [] };
    at.forEach(([x, y], i) => placeAt(flags.get(`${color}${i}`, [i + 1, color]), x, y, ppu));
    flags.sweep();
  }
  /** @type {any[]} {armyId, path, point} and Told; point: a road target (D-097), line: the seas it crosses */
  let proposed = [];
  /** @type {({path: string[], back: boolean, stop?: any} & Told)|null} */
  let voyage = null;
  /** What is known of the selected one's way, by army or fleet. @type {Record<string, Told>} */
  let told = {};
  // As last drawn, for proposals that come between two frames.
  let view = null, markers = [], ppu = 1;

  /** How long the last stretch of an army at sea goes over land, in ms. */
  const walk = (v) => (crossings && v.leg && !chart.zones[v.leg.to] ? crossings.ashoreMs(view, v) : 0);

  /** A march over land: its line, what of it is enemy land, and the days. */
  function overLand(army, from, path, point, clock) {
    const stretches = routeStretches(from, path, point, { now: view.time, ...clock });
    const parts = wayParts(stretches, roadWays);
    return { land: parts.flatMap((p, i) => (i ? p.points.slice(1) : p.points)), enemy: parts.filter((p) => enemyLand(view, army.owner, p.province)).map((p) => p.points), days: clock?.times?.length ? dayMarks(stretches, roadWays) : [], stretches };
  }
  /** Its times, one for each of the `n` places after the end of this stretch; that end is told too when it has only just left. */
  const clockOf = (t, n) => (t?.times?.length === n ? t : t?.times?.length === n + 1 ? { startAt: t.times[0], times: t.times.slice(1) } : null);
  const onLeg = (leg) => ({ road: { a: leg.a, b: leg.b, f: legFraction(leg, view.time) } });
  const lookOf = (id) => (id === marked.fleet || marked.armies.has(id) ? "chosen" : "other");

  function drawMarches() {
    for (const a of Object.values(view.armies ?? {})) {
      if (a.owner !== playerRealm) continue;
      const look = lookOf(a.id), t = look === "chosen" ? told[a.id] : null, sea = chart && t?.voyage ? seaLine(t.voyage.port, t.voyage.line) : [];
      if (!a.move?.leg && !a.wait && !sea.length) continue;
      const g = ways.get(a.id);
      if (!a.move?.leg && !a.wait) { drawWay(g, { land: [], sea, look, color: own, end: "town", label: labelOf(t) }, ppu); continue; } // it boards
      if (a.wait) { // dotted: it leaves later
        const m = markers.find((x) => x.id === a.id);
        drawWay(g, { land: waitingLine(seats, a, m ? [m.x, m.y] : seats[a.location], roadWays), look, color: own, dash: "2 8", end: t ? (a.wait.target.toward === undefined ? "town" : "spot") : null, label: labelOf(t) }, ppu);
        continue;
      }
      const { leg, path, point } = a.move;
      const city = leg.toFrac === 1 ? leg.b : leg.toFrac === 0 ? leg.a : null;
      const way = overLand(a, onLeg(leg), city ? [city, ...path] : [], city ? point : { a: leg.a, b: leg.b, f: leg.toFrac }, clockOf(t, city ? path.length + (point ? 1 : 0) : 1));
      if (look === "chosen" && !a.move.retreat && !a.move.passage) bendable(way.stretches, a.move.via ?? [], false);
      drawWay(g, { ...way, sea, look, color: own, end: t ? (city && !point ? "town" : "spot") : null, label: labelOf(t) }, ppu);
    }
  }

  /** Where hostile armies in sight are walking: only along the road they are on, more is not known unless an agent follows them (D-306). */
  function drawFoes() {
    const shadowed = revealed(view, playerRealm, "shadow");
    for (const a of Object.values(view.armies ?? {})) {
      if (!a.move?.leg || a.owner === playerRealm || (!atWar(view, playerRealm, a.owner) && !shadowed.has(a.id))) continue;
      const { leg } = a.move;
      if (shadowed.has(a.id) && a.move.path.length) {
        const city = leg.toFrac === 1 ? leg.b : leg.toFrac === 0 ? leg.a : null;
        if (city) { drawWay(foes.get(a.id), { ...overLand(a, onLeg(leg), [city, ...a.move.path], a.move.point ?? null, null), look: "foe", color: colorOf(a.owner), end: "town" }, ppu); continue; }
      }
      const ahead = roadWays.part(leg.a, leg.b, legFraction(leg, view.time), leg.toFrac);
      const kept = trimEnd([...ahead].reverse(), Math.max(0, lengthOf(ahead) - FOE_ARROW / ppu))?.points.reverse();
      if (kept?.length > 1) drawWay(foes.get(a.id), { land: kept, look: "foe", color: colorOf(a.owner) }, ppu);
    }
    foes.sweep();
  }

  /** The ways of the player's own fleets and armies at sea, and the voyage proposed. */
  function drawVoyages() {
    if (!chart) return;
    const mine = (list) => Object.values(list ?? {}).filter((x) => x.owner === playerRealm);
    for (const [id, sea, end = null] of [
      ...mine(view.fleets).filter((f) => f.move).map((f) => [f.id, fleetLine(chart, f, view.time), f.move.stop && "spot"]),
      ...mine(view.voyages).map((v) => [v.id, voyageLine(chart, v, view.time, null, walk(v))]),
    ]) drawWay(ways.get(id), { land: [], sea, look: lookOf(id), color: own, end, label: lookOf(id) === "chosen" ? labelOf(told[id]) : null }, ppu);
  }

  /** The line of ships from a Port through these seas to a coast. */
  const seaLine = (port, line) => line.flatMap((p, i) => { const s = chart.way(i ? line[i - 1] : port, p); return i ? s.slice(1) : s; });

  /** The line of a proposed march: from the army's marker through every province, and by ship on through the seas. */
  function marchPlan(wish, m) {
    const v = view.voyages?.[wish.armyId];
    if (v) return { land: [], sea: [[m.x, m.y], ...voyageLine(chart, v, view.time, wish, walk(v)).slice(1)] };
    const army = view.armies?.[wish.armyId];
    const leg = army?.move?.leg;
    const way = overLand(army, leg ? onLeg(leg) : { seat: army?.location, road: army?.road ?? null }, wish.path, wish.point, wish.line ? null : wish);
    return { ...way, sea: seaLine(wish.path.at(-1) ?? army.location, wish.line ?? []) };
  }

  function drawProposals() {
    if (!view) return;
    proposed.forEach((wish, i) => {
      const m = markers.find((x) => x.id === wish.armyId);
      if (!m || (wish.path.length < 2 && !wish.point && !wish.line)) return;
      const plan = marchPlan(wish, m);
      if (wish.via && plan.stretches) bendable(plan.stretches, wish.via, true);
      drawWay(plans.get(String(i)), { ...plan, look: "plan", color: PALETTE.select, end: wish.point && pointXY(roadWays, wish.point) ? "spot" : "town", label: labelOf(wish) }, ppu, "plan");
    });
    const ship = view.fleets?.[marked.fleet];
    if (chart && ship && voyage) drawWay(plans.get("sea"), { land: [], sea: fleetLine(chart, ship, view.time, voyage), look: "plan", color: PALETTE.select, end: voyage.stop ? "spot" : null, label: labelOf(voyage) }, ppu, "plan");
    plans.sweep();
  }

  /** Everything of the player's own. While he plans another way, only that one tells its arrival. */
  function drawOwn() {
    if (!view) return;
    bends = [];
    drawMarches();
    drawVoyages();
    ways.sweep();
    drawProposals();
    drawFlags();
    if (labels.peek("plan") && (proposed.some((p) => p.name) || voyage)) labels.drop("own");
    labels.sweep();
  }

  return {
    /** @param {any[]} [riders]  commanders on their way (riders.js) */
    draw(nextView, nextMarkers, nextPpu, riders = []) {
      [view, markers, ppu] = [nextView, nextMarkers, nextPpu];
      drawFoes();
      for (const r of riders) { const el = rides.get(r.id); setAttr(el, "d", linePath(r.line)); strength(el, marked.armies.has(r.armyId)); }
      rides.sweep();
      drawOwn();
    },
    /** Show proposed marches: one, several, or none with null. Cheap when nothing changed. */
    propose(next) {
      const list = Array.isArray(next) ? next : next ? [next] : [];
      if (list.map(keyOfMarch).join(";") === proposed.map(keyOfMarch).join(";")) return;
      proposed = list;
      drawOwn();
    },
    /** Show a proposed voyage of the selected fleet; none with null. */
    proposeVoyage(next) {
      if (keyOfVoyage(next) === keyOfVoyage(voyage)) return;
      voyage = next;
      drawOwn();
    },
    /** What of the ways the player may bend is under the pointer. @param {(x: number, y: number) => [number, number]} toScreen */
    gripAt(toScreen, sx, sy, touch, plan) {
      for (const b of bends) { const grip = b.plan === plan && gripAt(b, toScreen, sx, sy, touch); if (grip) return grip; }
      return null;
    },
    /** What to write at the end of the selected one's way, from the next drawing on. @param {Record<string, Told>} next */
    tell(next) { told = next; },
  };
}

/** The length of a line. */
const lengthOf = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
