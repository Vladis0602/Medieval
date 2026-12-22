// Map modes (M5.5, U8, D-110): what the province colours mean. Each mode gives every province a
// colour and explains its colours in a legend. Pure (no DOM). A mode only recolours the base map, a
// rare change (D-083). The colours are only for show: every fact comes from the engine and its data.

import { atWar, provinceProductionNow, provinceSupply } from "../../engine/index.js";
import { label } from "../html.js";
import { mixColor, PALETTE, provinceFill } from "./mapSvg.js";

/** @typedef {{world: any, rules: any, state: any, realmId: string}} ModeContext */

export const MODES = [
  { id: "realms", name: "Realms", icon: "flag" },
  { id: "war", name: "War and peace", icon: "swords" },
  { id: "terrain", name: "Terrain", icon: "terrain" },
  { id: "resources", name: "Resources", icon: "horses" },
  { id: "economy", name: "Income", icon: "gold" },
  { id: "supply", name: "Supply", icon: "granary" },
];

const RELATION_COLORS = { own: "#4f74b0", war: "#b8402f", neutral: "#d9b765", peace: "#e4dcc6" };
const TERRAIN_COLORS = { plains: "#d9cf93", forest: "#7f9f6b", hills: "#c2a274", mountains: "#9b948c", marsh: "#86aeb0", steppe: "#ddb978" };
const RESOURCE_COLORS = { gold: "#e0b83c", grain: "#d9cf93", timber: "#7f9f6b", iron: "#8b97a6", horses: "#b98a5e", manpower: "#c78f8f" };
/** Light to dark, for less to more. */
const SCALE = ["#efe6cf", "#d6dcb4", "#a9c295", "#74a077", "#47795a"];
/** Steps of the supply scale (companies fed), the same all year so that the seasons show. */
const SUPPLY_STEPS = [2, 4, 6, 9];
/** A terrain or resource without its own colour. */
const UNKNOWN = mixColor(PALETTE.neutral, PALETTE.parchment, 0.5);

/** What another owner is to the player: own, war, neutral (an independent land) or peace. */
export function relationTo(owner, { world, state, realmId }) {
  if (owner === realmId) return "own";
  if (atWar(state, realmId, owner)) return "war";
  return world.realms[owner]?.minor ? "neutral" : "peace";
}

/** What a province produces per hour now, everything counted in gold (economy.json resourceValue); null when out of sight. */
export function outputValue(pid, { world, rules, state }) {
  const out = state.provinces[pid].buildings === null ? null : provinceProductionNow(rules, world, state, pid);
  const value = rules.data.economy.resourceValue;
  return !out ? null : Object.entries(out).reduce((sum, [r, n]) => sum + n * (value[r] ?? 0), 0);
}

/** Steps of the income scale: fixed for the map, from what its provinces produce now, rounded to 1. */
function incomeSteps(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0);
  return [...new Set([0.2, 0.4, 0.6, 0.8].map(at))].filter((n) => n > 0);
}

/**
 * Colours and legend of a mode.
 * @param {string} mode
 * @param {ModeContext} ctx
 * @returns {{fills: Record<string, string>, legend: {color: string, text: string}[]}}
 */
export function mapMode(mode, ctx) {
  const { world, state } = ctx;
  const ids = world.provinceIds;
  const each = (f) => Object.fromEntries(ids.map((pid) => [pid, f(pid)]));
  if (mode === "war") {
    const text = { own: "Your land", war: "At war with you", neutral: "Independent, free to take", peace: "At peace, closed to your armies" };
    const kinds = each((pid) => relationTo(state.provinces[pid].owner, ctx));
    return { fills: each((pid) => RELATION_COLORS[kinds[pid]]), legend: Object.keys(text).filter((k) => Object.values(kinds).includes(k)).map((k) => ({ color: RELATION_COLORS[k], text: text[k] })) };
  }
  if (mode === "terrain" || mode === "resources") {
    const [key, colors] = mode === "terrain" ? ["terrain", TERRAIN_COLORS] : ["resource", RESOURCE_COLORS];
    const color = (k) => colors[k] ?? UNKNOWN;
    const used = [...new Set(ids.map((pid) => world.provinces[pid][key]))].sort();
    return { fills: each((pid) => color(world.provinces[pid][key])), legend: used.map((k) => ({ color: color(k), text: label(k) })) };
  }
  if (mode === "economy" || mode === "supply") {
    const values = each((pid) => (mode === "supply" ? provinceSupply(ctx.rules, world, state, pid, ctx.realmId).limit : outputValue(pid, ctx)));
    const steps = mode === "supply" ? SUPPLY_STEPS : incomeSteps(Object.values(values).filter((v) => v !== null));
    const step = (v) => steps.filter((s) => v >= s).length;
    return {
      fills: each((pid) => (values[pid] === null ? UNKNOWN : SCALE[step(values[pid])])),
      legend: [
        ...[0, ...steps].map((from, i) => ({ color: SCALE[i], text: i < steps.length ? `${from} to ${steps[i]}` : `${from} and more` })),
        ...(Object.values(values).includes(null) ? [{ color: UNKNOWN, text: "Unknown until you scout it" }] : []),
      ],
    };
  }
  const dark = (pid) => state.sight?.[pid] === "none";
  return { fills: each((pid) => provinceFill(world, state.provinces[pid].owner, dark(pid))), legend: ids.some(dark) ? [{ color: provinceFill(world, null, true), text: "Darker: out of sight, armies there are hidden" }] : [] };
}
