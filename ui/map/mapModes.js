// Map modes (M5.5, U8, D-110): what the province colours mean. Each mode gives every province a
// colour and explains its colours in a legend. Pure (no DOM). A mode only recolours the base map, a
// rare change (D-083). The colours are only for show: every fact comes from the engine and its data.

import { armyAnywhere, armyLosses, atWar, provinceProductionNow, provinceSupply, seasonAt } from "../../engine/index.js";
import { label } from "../html.js";
import { provinceFill } from "./mapSvg.js";
import { RESOURCE_COLORS, UNKNOWN_COLOR as UNKNOWN } from "./badges.js";

/** @typedef {{world: any, rules: any, state: any, realmId: string, armies?: string[]}} ModeContext  armies: those selected, for the supply mode */

export const MODES = [
  { id: "realms", name: "Realms", icon: "flag" },
  { id: "war", name: "War and peace", icon: "swords" },
  { id: "terrain", name: "Terrain", icon: "terrain" },
  { id: "resources", name: "Resources", icon: "horses" },
  { id: "economy", name: "Income", icon: "gold" },
  { id: "supply", name: "Supply", icon: "granary" },
  { id: "morale", name: "Morale", icon: "heart" },
];

const RELATION_COLORS = { own: "#4f74b0", war: "#b8402f", neutral: "#d9b765", peace: "#e4dcc6" };
const TERRAIN_COLORS = { plains: "#e2dcae", forest: "#7f9f6b", hills: "#a5774b", mountains: "#9b948c", marsh: "#86aeb0", steppe: "#dfae4f" }; // kept apart for colour-blind players too (D-320)
/** Light to dark, for less to more. */
const SCALE = ["#efe6cf", "#d6dcb4", "#a9c295", "#74a077", "#47795a"];
/** Steps of the supply scale (companies fed), the same all year so that the seasons show. */
const SUPPLY_STEPS = [2, 4, 6, 9];

/** Blue to red, not green to red, for colour-blind players (D-323), and where the colours change: strength an army would lose a day (%). */
const LOSS_SCALE = ["#4a7fb0", "#f0e2b0", "#de9a5c", "#a23c2a"];
const LOSS_STEPS = [0.5, 5, 15];
const LOSS_TEXTS = ["Feeds it: no losses", "Under 5% a day", "5 to 15% a day", "Starves: over 15% a day"];

/** Red to blue, for unrest to loyalty, and where the colours change (morale in %). */
const MORALE_SCALE = ["#a23c2a", "#de9a5c", "#f0e2b0", "#9fc0d4", "#4a7fb0"];
const MORALE_STEPS = [25, 40, 55, 70];

/** What another owner is to the player: own, war, neutral (an independent land) or peace. */
export function relationTo(owner, { world, state, realmId }) {
  if (owner === realmId) return "own";
  if (atWar(state, realmId, owner)) return "war";
  return world.realms[owner]?.minor ? "neutral" : "peace";
}

/**
 * What the selected armies would lose in every province if they stood there together now, in % of their strength a
 * day: hunger and weather, as the army bar counts it (D-268). Null without an own field army selected.
 * @param {ModeContext} ctx
 * @returns {Record<string, number>|null}
 */
export function lossesOfSelected({ world, rules, state, realmId, armies = [] }) {
  const mine = armies.map((id) => armyAnywhere(state, id)).filter((a) => a?.owner === realmId && a.role === "field" && a.units);
  if (!mine.length) return null;
  const units = {}, picked = new Set(mine.map((a) => a.id));
  for (const a of mine) for (const [id, n] of Object.entries(a.units)) units[id] = (units[id] ?? 0) + n;
  const others = { ...state, armies: Object.fromEntries(Object.entries(state.armies).filter(([id]) => !picked.has(id))) };
  // Several armies have several commanders: only that of a single one counts.
  const army = { ...mine[0], units, move: null, road: null, commanderId: mine.length > 1 ? null : mine[0].commanderId };
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  return Object.fromEntries(world.provinceIds.map((pid) => [pid, armyLosses(rules, world, others, army, pid, season).pctPerHour * 24]));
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
 * @returns {{fills: Record<string, string>, legend: {color: string, text: string}[], armies?: boolean}}  armies: the colours are about the selected armies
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
  const losses = mode === "supply" ? lossesOfSelected(ctx) : null;
  if (losses) {
    return { fills: each((pid) => LOSS_SCALE[LOSS_STEPS.filter((s) => losses[pid] >= s).length]), legend: LOSS_TEXTS.map((text, i) => ({ color: LOSS_SCALE[i], text })), armies: true };
  }
  if (mode === "economy" || mode === "supply" || mode === "morale") {
    const morale = mode === "morale", scale = morale ? MORALE_SCALE : SCALE, unit = morale ? "%" : "";
    const values = each((pid) => (morale ? state.provinces[pid].morale : mode === "supply" ? provinceSupply(ctx.rules, world, state, pid, ctx.realmId).limit : outputValue(pid, ctx)));
    const steps = morale ? MORALE_STEPS : mode === "supply" ? SUPPLY_STEPS : incomeSteps(Object.values(values).filter((v) => v !== null));
    const step = (v) => steps.filter((s) => v >= s).length;
    return {
      fills: each((pid) => (values[pid] === null ? UNKNOWN : scale[step(values[pid])])),
      legend: [
        ...[0, ...steps].map((from, i) => ({ color: scale[i], text: i < steps.length ? `${from} to ${steps[i]}${unit}` : `${from}${unit} and more` })),
        ...(Object.values(values).includes(null) ? [{ color: UNKNOWN, text: "Unknown until you scout it" }] : []),
      ],
    };
  }
  const dark = (pid) => state.sight?.[pid] === "none";
  return { fills: each((pid) => provinceFill(world, state.provinces[pid].owner)), legend: ids.some(dark) ? [{ color: provinceFill(world, null, true), text: "Dark and hatched: out of sight. Armies and ships there are hidden. Towns, armies, ships and your shores light up what they see" }] : [] };
}
