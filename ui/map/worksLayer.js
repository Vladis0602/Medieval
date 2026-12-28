// What players build outside their towns, on the base map: built roads, border forts (D-208), port
// icons (D-220) and the ways of the player's own trade. Drawn anew only when it changes (D-083).

import { fortMarks, fortMarksSvg } from "./borderForts.js";
import { builtRoadMarks, builtRoadWidths } from "./mapSvg.js";
import { portMarks, portMarksSvg } from "./ports.js";
import { tradeWayMarks, tradeWays } from "./seaLanes.js";
import { setAttr } from "./markerSet.js";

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
 * @param {{model: any, chart: any, playerRealm: string|null, isPort: (prov: any) => boolean}} o
 */
export function createWorksLayer(svg, { model, chart, playerRealm, isPort }) {
  const el = Object.fromEntries(["built-roads", "border-forts", "trade-ways", "ports"].map((c) => [c, svg.querySelector(`g.${c}`)]));
  const shoreWays = svg.querySelector(".shore-ways");
  let forts = [], ports = [];
  let area = [0, 0, 0, 0];
  let ppu = 0;
  let shown = false; // from the zoom where provinces have names

  /** What roads, forts and badges show. */
  const worksKey = (v) => model.provinces.map(({ id }) => { const p = v.provinces[id]; return `${p?.fortLevel}${Object.entries(p?.buildings ?? {})}${JSON.stringify(p?.borderForts ?? {})}`; }).join("|");
  let works = "", portsKey = "";
  const drawRoads = whenNew((v) => {
    el["built-roads"].innerHTML = builtRoadMarks(model, (id) => v.provinces[id]?.buildings?.road ?? 0, ppu || undefined);
    forts = fortMarks(v, model.ways);
  });
  /** Roads get thinner as the map gets smaller. */
  const fitRoads = whenNew(() => { for (const p of el["built-roads"].children) setAttr(p, "stroke-width", builtRoadWidths(Number(p.dataset.level), ppu)[p.dataset.part].toFixed(2)); });
  const drawForts = whenNew(() => { el["border-forts"].innerHTML = fortMarksSvg(forts, ppu); });
  const drawPorts = whenNew(() => { el.ports.innerHTML = portMarksSvg(ports, ppu, area); });
  const drawTrade = whenNew((ways) => { el["trade-ways"].innerHTML = tradeWayMarks(ways); });
  /** The marks with a fixed size on the screen: for this zoom, and the part of the map being drawn. */
  function drawMarks() {
    if (!ppu || !shown) return;
    fitRoads(`${ppu}|${works}`);
    drawForts(`${ppu}|${works}`);
    drawPorts(`${ppu}|${portsKey}|${area}`);
  }

  return {
    /** @param {any} v  the player's view @returns {boolean} did anything built change? */
    update(v) {
      const ways = tradeWays(model, v, playerRealm);
      drawTrade(ways, ways);
      works = worksKey(v);
      const changed = drawRoads(works, v);
      const next = portMarks(chart, v, isPort);
      const key = next.map((m) => Number(m.port)).join("");
      if (key !== portsKey) { portsKey = key; ports = next; }
      drawMarks();
      return changed;
    },
    /** @param {number[]} next  x, y, width, height in map units */
    setArea(next) { area = next; },
    /** @param {number} zoom  px per map unit @param {boolean} on  near enough for marks */
    draw(zoom, on = shown) {
      ppu = zoom;
      shown = on;
      for (const g of [el["built-roads"], el["border-forts"], el.ports, shoreWays]) if (g) setAttr(g, "visibility", on ? "visible" : "hidden");
      drawMarks();
    },
    /** The marks that can be clicked now. */
    forts: () => (shown ? forts : []),
    ports: () => (shown ? ports : []),
  };
}
