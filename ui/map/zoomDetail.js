// What the land shows at each zoom (D-110): the names of realms far out, and closer in those of
// provinces, waters and seas, the roads, badges and capitals. Sizes are kept in screen px.

import { armyMarkers } from "./armies.js";
import { FORT_MARK } from "./borderForts.js";
import { patternTransform, realmNameMarks, SCREEN, terrainTile } from "./mapSvg.js";
import { placeNames } from "./placeNames.js";
import { PORT_MARK } from "./ports.js";
import { placeRealmNames, realmNameSpots } from "./realmNames.js";
import { clearSeaNames, hideSeaNames, SEA_NAMES_PPU, SEA_SCREEN } from "./seaLanes.js";
import { WATER_NAMES_PPU, waterNameSize } from "./waters.js";

/** Realms are named instead of provinces while most of the map is in view: up to this zoom (1 = the
 *  whole map), or this many screen px per map unit. Roads show from ROADS_PPU, or for a selected army (D-110). */
const REALM_NAMES_ZOOM = 1.4;
const REALM_NAMES_PPU = 0.5;
const ROADS_PPU = 0.9;

const show = (el, on) => { const v = on ? "visible" : "hidden"; if (el.getAttribute("visibility") !== v) el.setAttribute("visibility", v); };
/** Take a whole group out, or put it back. */
const display = (el, on) => { if ((el.style.display !== "none") !== on) el.style.display = on ? "" : "none"; };

/**
 * @param {SVGSVGElement} svg  the base map
 * @param {object} o
 * @param {any} o.model
 * @param {any} o.world
 * @param {any} o.seats
 * @param {any} o.places  placeNames.js
 * @param {any} o.badges  badgeLayer.js
 * @param {any} o.works  worksLayer.js
 * @param {any} o.inView  inView.js
 * @param {any} o.dots  seatDots.js
 * @param {any} o.camera  mapCamera.js
 * @param {(id: string) => string|undefined} o.owner
 * @param {() => any} o.state  the newest view
 * @param {() => boolean} o.armyChosen  is an army selected?
 * @param {string|null} o.playerRealm
 */
export function createZoomDetail(svg, { model, world, seats, places, badges, works, inView, dots, camera, owner, state, armyChosen, playerRealm }) {
  const labelEls = [.../** @type {any} */ (svg.querySelectorAll("text[data-label]"))];
  const labelGroup = svg.querySelector("g.labels"), badgeGroup = svg.querySelector("g.badges");
  const realmNames = svg.querySelector("g.realm-names"), waterNames = svg.querySelector("g.water-names"), seaNames = svg.querySelector("g.sea-names");
  const roads = svg.querySelector("g.roads");
  const patterns = [...svg.querySelectorAll(".terrain-pattern")];
  let tile = null; // terrain tile in map units (mapSvg.js terrainTile)
  /** @type {null|ReturnType<typeof placeNames>} */
  let placed = null;
  /** The coins and tiles the names of the waters were last placed around. */
  let clearFor = null;
  let nameSpots = null;

  /** Terrain marks are fixed to the land; only a new tile size rewrites the patterns. */
  function drawTerrain(ppu) {
    const next = terrainTile(ppu, tile, camera.gesturing());
    if (next === tile) return;
    tile = next;
    for (const el of patterns) el.setAttribute("patternTransform", patternTransform(tile));
  }

  /** The province names, each on free ground (placeNames.js). */
  function nameProvinces(ppu) {
    placed = placeNames(places, ppu, dots.capitals());
    badges.setNames(placed);
    for (const el of labelEls) {
      const n = placed.names.get(el.dataset.label);
      if (!n) continue;
      el.setAttribute("font-size", (n.font / ppu).toFixed(2));
      el.setAttribute("transform", `translate(${(n.x / ppu - Number(el.getAttribute("x"))).toFixed(2)} ${(n.y / ppu - Number(el.getAttribute("y"))).toFixed(2)})`);
    }
    inView.setNames(new Set(placed.names.keys()));
  }

  /** The coins and tiles, and then the names of the waters around them. */
  function drawBadges(ppu) {
    badges.draw(ppu);
    const spots = badges.spots();
    if (!spots) return;
    const covered = [...spots.values()].map((s) => s.box), r = FORT_MARK.size / 2 + 2;
    const forts = works.forts().map((m) => [m.x * ppu - r, m.y * ppu - r, m.x * ppu + r, m.y * ppu + r]);
    const boxes = () => [...placed.towns.values(), ...placed.ports, ...[...placed.names.values()].map((n) => n.box), ...covered, ...forts];
    works.placeFields(boxes);
    if (spots === clearFor) return;
    clearFor = spots;
    inView.clearWaters(() => boxes().map((b) => b.map((v) => v / ppu)), ppu);
  }

  function nameRealms(ppu) {
    const view = state();
    nameSpots ??= realmNameSpots(model, world, owner, (r) => view.realms?.[r]?.capital);
    const shields = armyMarkers(seats, view, view.time, model.ways).filter((m) => !m.moving).map((m) => [m.x + m.dx / ppu, m.y + m.dy / ppu]);
    const names = placeRealmNames(nameSpots, ppu, model.proj, { shields, first: playerRealm });
    realmNames.innerHTML = realmNameMarks(names, ppu);
    hideSeaNames(seaNames, names.flatMap((n) => n.boxes), ppu);
  }

  const showRoads = (ppu = camera.ppu()) => show(roads, ppu >= ROADS_PPU || armyChosen());

  function showDetail(ppu) {
    const far = camera.now().zoom < REALM_NAMES_ZOOM || ppu < REALM_NAMES_PPU;
    showRoads(ppu);
    show(realmNames, far);
    show(waterNames, ppu >= WATER_NAMES_PPU);
    if (ppu >= WATER_NAMES_PPU) {
      waterNames.setAttribute("font-size", waterNameSize(ppu).toFixed(2));
      waterNames.setAttribute("stroke-width", (2.6 / ppu).toFixed(2));
    }
    if (seaNames) show(seaNames, ppu >= SEA_NAMES_PPU);
    works.draw(ppu, !far);
    clearSeaNames(seaNames, works.ports(), PORT_MARK.radius, ppu); // no icons, no moves, when far out
    display(badgeGroup, !far);
    if (!far) drawBadges(ppu);
    display(labelGroup, !far); // names carry their own visibility, so the group is taken out as a whole
    if (far) nameRealms(ppu);
    else hideSeaNames(seaNames, [], ppu);
  }

  const badgesShown = () => /** @type {any} */ (badgeGroup).style.display !== "none";

  return {
    drawBadges, showRoads,
    /** Everything for a new zoom. @param {number} ppu */
    rescale(ppu) {
      dots.draw(ppu);
      drawTerrain(ppu);
      labelGroup.setAttribute("stroke-width", (SCREEN.labelHalo / ppu).toFixed(2));
      seaNames?.setAttribute("font-size", (SEA_SCREEN.nameSize / ppu).toFixed(2));
      seaNames?.setAttribute("stroke-width", (SEA_SCREEN.halo / ppu).toFixed(2));
      nameProvinces(ppu);
      showDetail(ppu);
    },
    /** The same zoom after a drag: other provinces are in view. @param {number} ppu */
    drawMoved(ppu) { if (badgesShown()) { drawBadges(ppu); works.draw(ppu); } },
    /** What was built: roads, forts, ports, and the badges with them. @param {any} next */
    drawWorks(next) {
      if (!works.update(next)) return;
      badges.setView(next);
      if (camera.ppu() && badgesShown()) drawBadges(camera.ppu());
    },
    /** Provinces changed hands: the names of the realms find new places. */
    ownersChanged() { nameSpots = null; showDetail(camera.ppu()); },
  };
}
