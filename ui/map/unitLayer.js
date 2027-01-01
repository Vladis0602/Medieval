// Everything on the overlay that moves or changes while the game runs (D-083): armies, fleets,
// battles, sieges, raids and closed Ports. Where things are comes from the pure functions in
// armies.js and fleets.js; this file only draws them. The lines of their ways: routeLayer.js.

import { figureKind, figureSvg } from "../parts/figures.js";
import { TOWN_LIFT, TOWNS_PPU } from "./towns.js";
import { armyLook, armyMarkers, battleMarkers, BATTLE_MARK_Y, crackPath, flamePath, MARKER, raidMarkers, armyShown, shieldPath, siegeMarkers, swordsPath, textOn, towerPath } from "./armies.js";
import { pileUp } from "./piles.js";
import { onTheirWay } from "./crossings.js";
import { blockadeMarkers, fleetMarkers, HULL, PENNANT, restOfLine, SAIL, seaBattleMarkers, voyageMarkers } from "./fleets.js";
import { RIDER } from "./riders.js";
import { ICONS } from "../parts/icons.js";
import { markerSet, newGroup, placeAt, setAttr } from "./markerSet.js";
import { createRouteLayer } from "./routeLayer.js";
import { hexColor, NO_COLOR } from "../html.js";
import { hasArms } from "../parts/arms.js";

const INK = "#2b2116", PAPER = "#f4ecd8", FIGHT = "#a3271f", CHOSEN = "#c9a227", WOOD = "#7a5532";
const RAID_DX = 15; // screen px right of the city dot, level with it: clear of the shields and towers above
const SHIELD = shieldPath(), SWORDS = swordsPath(), TOWER = towerPath(), CRACK = crackPath(), FLAME = flamePath();
const NUMBER = `text-anchor="middle" dominant-baseline="central" font-weight="bold"`;
const crossedSwords = (y) => `<circle${y ? ` cy="${y}"` : ""} r="11" fill="${PAPER}" stroke="${FIGHT}" stroke-width="2"/>` +
  `<path${y ? ` transform="translate(0 ${y})"` : ""} d="${SWORDS}" fill="none" stroke="${FIGHT}" stroke-width="2.2" stroke-linecap="round"/>`;

/** Width of the arms on an army's shield: what is left is a rim in the realm's colour (D-246). */
const ARMS_W = MARKER.width - 5;

const armsAt = (owner, x, y, width, more = "") => (hasArms(owner) ? `<use class="arms" href="#arms-${owner}" transform="translate(${x} ${y}) scale(${width / 100})"${more}/>` : "");
const ribbon = (d, fill) => `<path class="ribbon" d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`;
const countAt = (x, y, fill, size = 11) => `<text class="count" x="${x}" y="${y}" ${NUMBER} font-size="${size}" fill="${textOn(fill)}"></text>`;
/** "+1": other armies of the realm stand on the same spot (piles.js). Shown only then. */
const moreAt = (m, x, y) => (m.ship || m.age !== null ? "" : `<g class="more" visibility="hidden" transform="translate(${x} ${y})"><circle r="8.500" fill="${PAPER}" stroke="${INK}" stroke-width="1.200"/><text ${NUMBER} font-size="10.500" fill="${INK}"></text></g>`);
const ageAt = (m, y) => (m.age === null ? "" : `<text class="age" y="${y}" ${NUMBER} font-size="11" fill="${INK}" stroke="${PAPER}" stroke-width="3" paint-order="stroke"></text>`);
/** The outline shows whether an army is selected or fights (lookOfArmy); one only remembered is faded and dashed (D-137). */
const outline = (fill, seen) => `class="outline" fill="${fill}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"${seen ? ` fill-opacity="0.45" stroke-dasharray="3 2"` : ""}`;

/** The exact point of an army or fleet on its road or sea route (D-341): over its drawing, which pales or rises there (ui/manuscript.css). */
const spotAt = () => `<circle class="spot" r="3.6" fill="var(--seal)" stroke="${PAPER}" stroke-width="1.6"/>`;
/** Is it on its way? Then the dot stands where its shift on screen is taken back. */
function markSpot(g, m) {
  if (g.classList.contains("on-way") !== m.onWay) g.classList.toggle("on-way", m.onWay);
  if (m.onWay) setAttr(g.getElementsByClassName("spot")[0], "transform", `translate(${(-m.dx).toFixed(1)} ${(-m.dy).toFixed(1)})`);
}

/** An army's shield with its realm's arms and a ribbon with its companies, with a ship under it at sea. */
function shieldSvg(m, fill) {
  const seen = m.age !== null;
  return `<g class="as-shield"><path d="${SHIELD}" ${outline(fill, seen)}/>${armsAt(m.owner, -ARMS_W / 2, -MARKER.height + (MARKER.width - ARMS_W) / 2, ARMS_W, seen ? ` opacity="0.5"` : "")}` +
    ribbon("M-10-11.5H10L8.5-5.5 10 .5H-10L-8.5-5.5Z", fill) + countAt(0, -5.2, fill) +
    (m.ship ? `<path d="${HULL}" transform="translate(0 2)" fill="${WOOD}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>` : "") + `${ageAt(m, 7)}${moreAt(m, 13, -29)}</g>`;
}

/** The same army as a figurine on a base in its realm's colour (D-284); the arms stand before it, or hang from its commander's banner. */
function figureSvgOf(m, fill) {
  const seen = m.age !== null, base = `cy="-2" rx="18" ry="7"`;
  const arms = m.kind === "commander" ? armsAt(m.owner, -29, -56, 19) : armsAt(m.owner, -23, -18, 16);
  return `<g class="as-figure"><g class="size"><g class="base"><ellipse ${base} fill="none" stroke="${PAPER}" stroke-width="4.5"/><ellipse ${base} ${outline(fill, seen)}/></g>` +
    `<g${seen ? ` opacity="0.5"` : ""}><g class="body">${figureSvg(m.kind, fill)}</g><g class="tag">${arms}</g></g><g class="tag">${ribbon("M0-9H22L20.500-2 22 5H0L1.500-2Z", fill)}${countAt(11, -1.6, fill, 13)}</g>${ageAt(m, 11)}${moreAt(m, 22, -17)}</g></g>`;
}

/** An army both ways; which one shows is up to the zoom (.is-near, ui/manuscript.css), so that one fades into the other. */
function armyMark(m, fill, layer) {
  const g = newGroup(`army${m.ship ? " at-sea" : ""}${m.age === null ? "" : " last-seen"}`, shieldSvg(m, fill) + (m.ship ? "" : figureSvgOf(m, fill)) + spotAt(), layer);
  g.dataset.army = m.id;
  g.dataset.kind = m.kind;
  return g;
}

function fleetMark(m, fill, layer) {
  const g = newGroup("fleet", `<g stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"><path d="M0 -20V4" fill="none"/><path class="pennant" d="${PENNANT}" fill="${INK}" stroke="none"/><path d="${HULL}" fill="${WOOD}"/><path d="${SAIL}" fill="${fill}"/></g>` +
    `<text class="count" x="1.500" y="-5" ${NUMBER} font-size="12" fill="${textOn(fill)}"></text>${spotAt()}`, layer);
  g.dataset.fleet = m.id;
  return g;
}

/** A commander riding to an army (D-274): round, with a rider in place of arms and companies, so that nobody takes him for one. */
function riderMark(m, fill, layer) {
  const ink = textOn(fill);
  return newGroup("rider", `<circle r="${RIDER.radius}" fill="${fill}" stroke="${CHOSEN}" stroke-width="2.5"/><circle r="${RIDER.radius + 1.5}" fill="none" stroke="${INK}" stroke-width="1"/>` +
    `<g transform="translate(-8.5 -8.5) scale(.71)" color="${ink}" stroke="${ink}" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS.rider}</g>`, layer);
}

/** A tower in the occupier's colour over an occupied city (D-098). At a siege its ring is the garrison's
 *  food: it empties, then turns red while they starve; a cracked tower means breached walls (D-127).
 *  Dashed while the city is held with no garrison left. */
function siegeMark(s, fill, layer) {
  const y = BATTLE_MARK_Y, eating = s.blockade && s.food;
  const ring = !s.blockade || s.food === null ? fill : s.food ? "#b8a888" : FIGHT;
  const crack = (color, width) => `<path transform="translate(0 ${y})" d="${CRACK}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const g = newGroup("siege", `<circle cy="${y}" r="10" fill="${PAPER}" stroke="${ring}" stroke-width="${eating ? 3.5 : 2.5}"${s.blockade ? "" : ` stroke-dasharray="4 3"`}/>` +
    (eating ? `<circle cy="${y}" r="10" fill="none" stroke="${fill}" stroke-width="3.5" pathLength="8" stroke-dasharray="${s.food} 8" transform="rotate(-90 0 ${y})"/>` : "") +
    `<path transform="translate(0 ${y})" d="${TOWER}" fill="${fill}" stroke="${INK}" stroke-width="1"/>` +
    (s.breached ? crack(INK, 3.6) + crack(PAPER, 2) : ""), layer);
  g.dataset.siege = s.id;
  return g;
}

/** A flame in the raider's colour beside a raided city (D-099), just right of its dot, so that a
 *  shield, siege tower or battle above it stays visible. */
function raidMark(r, fill, layer) {
  const g = newGroup("raid", `<g transform="translate(${RAID_DX} 0)"><circle r="8" fill="${PAPER}" stroke="#b5401c" stroke-width="2"/>` +
    `<path d="${FLAME}" fill="${fill}" stroke="#7a2a10" stroke-width="1"/></g>`, layer);
  g.dataset.raid = r.id;
  return g;
}

/** A no-entry mark on the way from a closed Port to the sea (D-195). */
const closedMark = (layer) => newGroup("blockade", `<circle r="7.500" fill="${PAPER}" stroke="${FIGHT}" stroke-width="2"/><path d="M-4.500 4.500L4.500 -4.500" stroke="${FIGHT}" stroke-width="2.200" stroke-linecap="round"/>`, layer);

/** Outline: gold when selected, red while fighting, ink otherwise; a retreating army is dashed. */
function lookOfArmy(g, m, selected, layer) {
  const look = selected ? "sel" : m.fighting ? "fight" : m.retreating ? "retreat" : "";
  if (g.dataset.look === look) return;
  g.dataset.look = look;
  g.classList.toggle("selected", selected);
  for (const line of g.querySelectorAll(".outline")) {
    line.setAttribute("stroke", selected ? CHOSEN : m.fighting ? FIGHT : INK);
    line.setAttribute("stroke-width", selected ? "3" : m.fighting ? "2.5" : "1.5");
    line.setAttribute("stroke-dasharray", look === "retreat" ? "3 2" : "none");
  }
  if (selected) layer.append(g); // on top of the others
}

/** How many more armies this mark stands for. */
function showMore(g, n) {
  if ((g.dataset.more ?? "0") === String(n)) return;
  g.dataset.more = String(n);
  for (const el of g.getElementsByClassName("more")) {
    el.setAttribute("visibility", n ? "inherit" : "hidden");
    setText(el.lastElementChild, `+${n}`);
  }
}

/** The same for a fleet; one that raids flies a black pennant. */
function lookOfFleet(g, m, selected, layer) {
  const look = `${selected ? "sel" : m.fighting ? "fight" : ""}|${m.raiding}`;
  if (g.dataset.look === look) return;
  g.dataset.look = look;
  g.classList.toggle("selected", selected);
  g.firstElementChild.setAttribute("stroke", selected ? CHOSEN : m.fighting ? FIGHT : INK);
  g.firstElementChild.setAttribute("stroke-width", selected ? "2.5" : "1.5");
  g.querySelector(".pennant").setAttribute("visibility", m.raiding ? "inherit" : "hidden");
  if (selected) layer.append(g);
}

/** @param {number} ppu */
const liftAt = (ppu) => (ppu >= TOWNS_PPU ? TOWN_LIFT : 0);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
/** As long as the fade in ui/manuscript.css, or a little more. */
const FADE_MS = 220;
const setTexts = (g, cls, text) => { for (const el of g.getElementsByClassName(cls)) setText(el, text); };

/**
 * @param {SVGSVGElement} overlay
 * @param {object} o
 * @param {import("../../engine/world.js").World} o.world
 * @param {any} o.view  the state the player may see
 * @param {any} o.chart  the sea chart (fleets.js), or null
 * @param {Record<string, [number, number]>} o.seats
 * @param {any} o.roadWays  the lines of the roads (ways.js)
 * @param {string|null} o.playerRealm
 * @param {Record<string, any>} [o.unitTypes]  the engine's units, for the figurines
 * @param {any} o.crossings  the clock of armies boarding and landing (crossings.js), or null
 * @param {((view: any) => any[])|null} [o.ridersOf]  the commanders on their way to an army (riders.js)
 * @param {(prov: any) => number} [o.foodMax]
 */
export function createUnitLayer(overlay, { world, view, chart, seats, roadWays, playerRealm, crossings, ridersOf = null, foodMax, unitTypes = {} }) {
  const armyLayer = overlay.querySelector("g.armies"), battleLayer = overlay.querySelector("g.battles");
  const fillOf = (realm) => hexColor(world.realms[realm]?.color, NO_COLOR);
  const armies = markerSet((m) => armyMark(m, fillOf(m.owner), armyLayer));
  const fleets = markerSet((m) => fleetMark(m, fillOf(m.owner), armyLayer));
  const onRide = markerSet((m) => riderMark(m, fillOf(m.owner), armyLayer));
  const sieges = markerSet((s) => siegeMark(s, fillOf(s.realm), battleLayer));
  const raids = markerSet((r) => raidMark(r, fillOf(r.realm), battleLayer));
  const closed = markerSet(() => closedMark(battleLayer));
  const seaFights = markerSet(() => newGroup("battle", crossedSwords(0), battleLayer));
  const battles = markerSet((b) => {
    const g = newGroup("battle", crossedSwords(BATTLE_MARK_Y), battleLayer);
    g.dataset.battle = b.id;
    return g;
  });
  /** What is drawn, for finding what is under the pointer. */
  let markers = [], ships = [], riders = [];
  let ppu = 0, look = armyLook(0);
  /** Figurines shown? null before the first drawing. @type {boolean|null} */
  let near = null;
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let fading;
  /** What is marked as selected: armies, those inside the loop being drawn, or a fleet. */
  const marked = { armies: new Set(), caught: new Set(), fleet: /** @type {string|null} */ (null) };
  const routes = createRouteLayer(overlay.querySelector("g.routes"), newGroup("way-labels", "", overlay), { chart, seats, roadWays, world, playerRealm, crossings, marked });

  function placeArmies() {
    markers = [...armyMarkers(seats, view, view.time, roadWays, liftAt(ppu), look.spacing), ...voyageMarkers(chart, view, crossings)];
    for (const m of markers) {
      m.kind = m.ship ? "ship" : figureKind(unitTypes, armyShown(view, m.id));
      if (!m.ship) m.height = look.height;
    }
    // Those who board walk down to their ships.
    for (const w of chart ? onTheirWay(crossings, view) : []) {
      const m = markers.find((x) => x.id === w.id);
      if (m && !m.fighting) { [m.x, m.y] = restOfLine(chart.land(w.port, w.zone), w.share)[0]; m.dx = m.dy = 0; m.boarding = true; m.spot = undefined; }
    }
    pileUp(markers, { ppu, height: look.height, spacing: look.spacing, isOpen: (id) => marked.armies.has(id) });
  }
  /** Shields become figurines or the other way round: both are on the page only while the one fades into the other. */
  function changeOver() {
    if (look.figures === near) return;
    if (near !== null) {
      armyLayer.classList.add("is-changing");
      clearTimeout(fading);
      fading = setTimeout(() => armyLayer.classList.remove("is-changing"), FADE_MS);
    }
    near = look.figures;
    armyLayer.classList.toggle("is-near", near);
  }
  function drawArmies() {
    look = armyLook(ppu);
    changeOver();
    placeArmies();
    for (const m of markers) {
      if (m.hidden) continue; // taken off the page by the sweep
      const old = armies.peek(m.id);
      if (old && old.dataset.kind !== m.kind) armies.drop(m.id); // it went on board or ashore, or another figure stands for it
      const g = armies.get(m.id, m);
      placeAt(g, m.x + m.dx / ppu, m.y + m.dy / ppu, ppu);
      if (look.figures && !m.ship) setAttr(g.querySelector(".size"), "transform", `scale(${look.scale.toFixed(2)})`);
      markSpot(g, m);
      setTexts(g, "count", m.text);
      if (m.age !== null) setTexts(g, "age", m.age);
      else {
        showMore(g, m.others.length);
        lookOfArmy(g, m, marked.armies.has(m.id) || [m.id, ...m.others].some((id) => marked.caught.has(id)), armyLayer);
      }
    }
    armies.sweep();
  }
  function drawRiders() {
    riders = ridersOf?.(view).map((r) => ({ ...r, dx: 0, dy: 0 })) ?? [];
    for (const r of riders) placeAt(onRide.get(r.id, r), r.x, r.y, ppu);
    onRide.sweep();
  }
  /** Fights, sieges and raids on land. */
  function drawWar() {
    const above = look.height - MARKER.height; // swords and towers stand over the heads of the figurines
    for (const b of battleMarkers(seats, view, roadWays)) placeAt(battles.get(b.id, b), b.x, b.y - ((b.road ? 0 : liftAt(ppu)) + above) / ppu, ppu);
    battles.sweep();
    for (const s of siegeMarkers(seats, view, foodMax)) placeAt(sieges.get(`${s.id}|${s.realm}|${s.blockade ? `b${s.food}` : "h"}|${s.breached}`, s), s.x, s.y - (liftAt(ppu) + above) / ppu, ppu);
    sieges.sweep();
    for (const r of raidMarkers(seats, view)) placeAt(raids.get(`${r.id}|${r.realm}`, r), r.x, r.y, ppu);
    raids.sweep();
  }
  /** Fleets, closed Ports and battles at sea (D-193). */
  function drawFleets() {
    if (!chart) return;
    ships = fleetMarkers(chart, view);
    for (const m of ships) {
      const g = fleets.get(m.id, m);
      placeAt(g, m.x + m.dx / ppu, m.y + m.dy / ppu, ppu);
      markSpot(g, m);
      setTexts(g, "count", m.text);
      lookOfFleet(g, m, m.id === marked.fleet, armyLayer);
    }
    fleets.sweep();
    for (const b of blockadeMarkers(chart, view)) placeAt(closed.get(b.id, b), b.x + b.dx / ppu, b.y + b.dy / ppu, ppu);
    closed.sweep();
    for (const b of seaBattleMarkers(chart, view)) placeAt(seaFights.get(b.id, b), b.x, b.y, ppu);
    seaFights.sweep();
  }
  /** Everything, for the current zoom and game time. Once per frame at most. @param {number} [zoom]  px per map unit */
  function draw(zoom = ppu) {
    if (!zoom) return;
    ppu = zoom;
    drawArmies();
    drawRiders();
    drawWar();
    drawFleets();
    routes.draw(view, markers, ppu, riders);
  }

  return {
    draw,
    /** Army shields and ships as drawn: their place and their shift in px. */
    markers: () => markers,
    /** The armies a mark stands for besides its own (piles.js). @param {string} id */
    othersAt: (id) => markers.find((m) => m.id === id)?.others ?? [],
    ships: () => ships,
    riders: () => riders,
    /** The state to draw from now on. */
    update(next) { view = next; draw(); },
    /** Mark armies (and those inside a loop) or a fleet as selected. @param {Partial<typeof marked>} next */
    mark(next) { Object.assign(marked, next); draw(); },
    /** Proposed marches, one, several or none with null; and a proposed voyage of the selected fleet. */
    propose: routes.propose,
    gripAt: routes.gripAt,
    proposeVoyage: routes.proposeVoyage,
    tell: routes.tell,
  };
}
