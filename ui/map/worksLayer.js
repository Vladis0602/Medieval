// What players leave on the land, on the base map: towns as they grow and the fields of big battles (D-256),
// built roads, border forts (D-208), port icons (D-220) and the ways of the player's own trade. Drawn anew only when it changes (D-083).

import { battlefieldMarks, battlefieldMarksSvg, placeBattlefields } from "./battlefields.js";
import { fortMarks, fortMarksSvg, placeForts } from "./borderForts.js";
import { insideTest } from "./geometry.js";
import { builtRoadMarks, builtRoadWidths } from "./mapSvg.js";
import { portMarks, portMarksSvg } from "./ports.js";
import { tradeWayMarks, tradeWays } from "./seaLanes.js";
import { setAttr } from "./markerSet.js";
import { townMarksSvg, townOf, TOWNS_PPU } from "./towns.js";

/** Calls `draw` only when the key is not the one of the last time. @returns {(key: string, ...rest: any[]) => boolean} */
function whenNew(draw) {
  let last = null;
  return (key, ...rest) => {
    if (key === last) return false;
    last = key;
    draw(...rest);
    return true;
  };
}

/**
 * @param {SVGSVGElement} svg  the base map
 * @param {{model: any, chart: any, seats: Record<string, [number, number]>, battlesOf: (view: any) => import("../annals.js").Battle[], playerRealm: string|null, isPort: (prov: any) => boolean}} o
 */
export function createWorksLayer(svg, { model, chart, seats, battlesOf, playerRealm, isPort }) {
  const el = Object.fromEntries(["built-roads", "border-forts", "trade-ways", "ports", "towns", "battlefields"].map((c) => [c, svg.querySelector(`g.${c}`)]));
  const shoreWays = svg.querySelector(".shore-ways");
  let built = [], forts = [], ports = [], towns = [], fought = [], fields = [], fieldsKey = "";
  let area = [0, 0, 0, 0];
  let ppu = 0;
  let fieldsOn = true;
  let shown = false; // from the zoom where provinces have names

  /** What roads, forts and badges show. */
  const worksKey = (v) => model.provinces.map(({ id }) => { const p = v.provinces[id]; return `${p?.fortLevel}${Object.entries(p?.buildings ?? {})}${JSON.stringify(p?.borderForts ?? {})}`; }).join("|");
  let works = "", portsKey = "";
  const drawRoads = whenNew((v) => {
    el["built-roads"].innerHTML = builtRoadMarks(model, (id) => v.provinces[id]?.buildings?.road ?? 0, ppu || undefined);
    built = fortMarks(v, model.ways);
  });
  /** Roads get thinner as the map gets smaller. */
  const fitRoads = whenNew(() => { for (const p of el["built-roads"].children) setAttr(p, "stroke-width", builtRoadWidths(Number(p.dataset.level), ppu)[p.dataset.part].toFixed(2)); });
  const drawTowns = whenNew((on) => { el.towns.innerHTML = on ? townMarksSvg(towns, ppu, area) : ""; });
  const drawFields = whenNew((on) => { el.battlefields.innerHTML = on ? battlefieldMarksSvg(fields, ppu) : ""; });
  const tests = new Map();
  const insideOf = (pid) => tests.get(pid) ?? tests.set(pid, insideTest(model.provinces.find((p) => p.id === pid).polygon.map((r) => r.map(([lon, lat]) => model.proj.toXY(lon, lat))))).get(pid);
  const drawForts = whenNew(() => { forts = placeForts(built, model.ways, insideOf, ppu, ports); el["border-forts"].innerHTML = fortMarksSvg(forts, ppu); });
  const drawPorts = whenNew(() => { el.ports.innerHTML = portMarksSvg(ports, ppu, area); });
  const drawTrade = whenNew((ways) => { el["trade-ways"].innerHTML = tradeWayMarks(ways); });
  /** The marks with a fixed size on the screen: for this zoom, and the part of the map being drawn. */
  function drawMarks() {
    if (!ppu || !shown) return;
    fitRoads(`${ppu}|${works}`);
    drawForts(`${ppu}|${works}|${ports.length}`);
    drawPorts(`${ppu}|${portsKey}|${area}`);
    const near = ppu >= TOWNS_PPU;
    if (!near) drawFields("", false);
    drawTowns(near ? `${ppu}|${works}|${area}` : "", near);
  }

  return {
    /** @param {any} v  the player's view @returns {boolean} did anything built change? */
    update(v) {
      const ways = tradeWays(model, v, playerRealm);
      drawTrade(ways, ways);
      works = worksKey(v);
      const changed = drawRoads(works, v);
      if (changed) towns = model.provinces.map((p) => ({ x: seats[p.id][0], y: seats[p.id][1], town: townOf(v.provinces[p.id]) }));
      fought = battlefieldMarks(battlesOf(v), seats, model.ways);
      fieldsKey = fought.map((m) => m.id).join();
      const next = portMarks(chart, v, isPort);
      const key = next.map((m) => Number(m.port)).join("");
      if (key !== portsKey) { portsKey = key; ports = next; }
      drawMarks();
      return changed;
    },
    /** @param {number[]} next  x, y, width, height in map units */
    setArea(next) { area = next; },
    /** Are the marks of battles wanted? They change with the next placeFields. @param {boolean} on */
    setFields(on) { fieldsOn = on; },
    /** The marks of battles, last of all, clear of what `boxes` tells (px at this zoom). @param {() => number[][]} boxes */
    placeFields(boxes) {
      if (!shown || ppu < TOWNS_PPU || (!fought.length && !fields.length)) return;
      const marks = fieldsOn ? fought : [];
      fields = placeBattlefields(marks, marks.length ? boxes() : [], ppu);
      drawFields(fields.map((m) => `${m.id}:${m.dx},${m.dy}`).join() + `|${ppu}`, true);
    },
    /** @param {number} zoom  px per map unit @param {boolean} on  near enough for marks */
    draw(zoom, on = shown) {
      ppu = zoom;
      shown = on;
      for (const g of [el["built-roads"], el["border-forts"], el.ports, el.towns, el.battlefields, shoreWays]) if (g) setAttr(g, "visibility", on ? "visible" : "hidden");
      drawMarks();
    },
    /** The marks that can be clicked now. */
    forts: () => (shown ? forts : []),
    ports: () => (shown ? ports : []),
    /** Where big battles were fought, as drawn: their place in map units. */
    battlefields: () => (shown && ppu >= TOWNS_PPU ? fields.map((m) => ({ ...m, x: m.x + m.dx / ppu, y: m.y + m.dy / ppu })) : []),
  };
}
