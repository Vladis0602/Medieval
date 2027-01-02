// Battle forecast on screen (M5, GDD §23 X1, D-101): the expected result of marching into hostile
// troops, shown with the route preview: in the PC hover tooltip and in the army bar's
// confirm card (both layouts). The numbers come from engine/forecast.js, which runs the real
// combat code with randomness off; this file only words them.

import { icon } from "../parts/icons.js";
import { esc, label } from "../html.js";
import { EFFECTS } from "./characters.js";
import { borderFortName } from "../parts/borderForts.js";
import { roughHours } from "./routePreview.js";
import { fortLevelDef } from "../../engine/forts.js";
import { armyAnywhere, forecastBattle, battlesIn, companiesOf } from "../../engine/index.js";
import { percent, plural } from "../format.js";
import { companies, headCounts, wholeCompanies } from "../map/armies.js";

/**
 * forecastBattle, remembered while nothing it reads has changed: the panel and the tooltip are
 * refreshed on every state change (each frame at x5000), but the troops involved change rarely.
 * The key holds every army standing in, marching to or halted beside the target province, the
 * battles there, the province's owner and fort, and the realms' relations.
 */
const cache = new Map();
const CACHE_SIZE = 8;
export function cachedForecast(rules, world, state, armyId, place, withIds = []) {
  const pid = place.province;
  const near = Object.values(state.armies)
    .filter((a) => a.id === armyId || withIds.includes(a.id) || a.location === pid || a.move?.dest === pid || a.road?.a === pid || a.road?.b === pid || a.move?.point?.a === pid || a.move?.point?.b === pid)
    .map((a) => [a.id, a.owner, a.role, a.location, a.units, a.size, a.raiding, a.commanderId, state.characters[a.commanderId]?.martial, state.realms[a.owner]?.deeds?.length, a.road, a.move ? [a.move.dest, a.move.point] : null]);
  const battles = battlesIn(state, pid).map((b) => [b.id, b.combat?.round, b.sides]);
  const p = state.provinces[pid];
  const key = JSON.stringify([armyId, state.voyages?.[armyId]?.army.units, withIds, place, near, battles, p?.owner, p?.fortLevel, p?.borderForts, place.road && [state.provinces[place.road.a]?.borderForts, state.provinces[place.road.b]?.borderForts], state.sight?.[pid], state.relations]);
  const hit = cache.get(key);
  if (hit) return hit.value;
  const value = forecastBattle(rules, world, state, armyId, place, withIds);
  cache.set(key, { value });
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  return value;
}

/** Modifiers shown at most (the strongest effects come first). */
const MAX_MODIFIERS = 5;

const num = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));
const times = (x) => `×${x.toFixed(2)}`;

/**
 * The words of a forecast, or null when there is none.
 * @param {import("../../engine/forecast.js").Forecast|null} f
 * @param {{world: any, rules: any, state?: any, raiding?: boolean}} ctx  state: to count the companies as the army bar does, damaged ones included
 */
export function forecastInfo(f, { world, rules, state = null, raiding = false }) {
  if (!f) return null;
  const realm = (id) => world.realms[id]?.name ?? id;
  const unit = (id) => rules.units[id]?.name ?? label(id);
  const warnings = f.approaching.length
    ? [`${f.approaching.length === 1 ? "1 enemy army is" : `${f.approaching.length} enemy armies are`} marching there (${[...new Set(f.approaching.map((a) => realm(a.realm)))].join(", ")}), not counted`]
    : [];
  if (f.kind === "busy") {
    return { kind: "busy", headline: `Battle under way there: ${f.busyRealms.map(realm).join(" against ")}`, lines: ["Your army won't take part."], warnings, outcome: "none" };
  }
  if (f.hidden) warnings.unshift("You can't see that province: an army may be waiting there");
  if (f.kind === "unknown") {
    const seen = f.seen.map((a) => `${label(a.size)} army of ${realm(a.realm)}`);
    return {
      kind: "unknown", outcome: "none", warnings,
      headline: seen.length ? "Battle: their strength is unknown" : "You don't know who waits there",
      lines: [...(seen.length ? [`${seen.join(", ")}.`] : []), "Scout it for a forecast: bring light cavalry within sight of it."],
    };
  }
  if (f.kind === "walls") {
    const fort = fortLevelDef(rules.buildings, f.walls.fortLevel)?.name ?? `fort ${f.walls.fortLevel}`;
    return {
      kind: "walls", outcome: "none", warnings,
      headline: "No battle: the garrison stays behind its walls",
      lines: [f.walls.companies === null ? `${realm(f.walls.realm)}: ${fort}, garrison unknown until you scout it.` : `${realm(f.walls.realm)}: ${plural(wholeCompanies(f.walls.companies), "company", "companies")} in the ${fort}.`,
        raiding ? "Your army is raiding: it won't blockade." : "Your army will besiege it: starve it out, bombard it or storm it."],
    };
  }
  const storm = f.kind === "assault";
  const sally = f.kind === "sally";
  const mine = f.mine;
  const theirs = mine === "attacker" ? "defender" : "attacker";
  const won = f.winner === mine;
  const lostAll = sally && companiesOf(f.attacker.end) < rules.combat.companyGoneBelow;
  const outcome = sally ? (lostAll ? "loss" : f.besiegersBroke || f.defender.lostValue > f.attacker.lostValue ? "win" : "loss") : f.winner === null ? "draw" : won ? "win" : "loss";
  const time = roughHours(Math.max(1, f.hours));
  const headline = sally
    ? (lostAll ? "Your garrison would be destroyed" : f.besiegersBroke ? "The besiegers break: the siege is over" : "One hour of fighting, then back behind the walls")
    : f.timedOut
    ? `No side breaks in ${time}: ${mine === "attacker" ? "you fall back" : "they fall back"}`
    : outcome === "draw" ? `Both sides break after ${time}`
      : won ? `You win in about ${time}` : `You lose in about ${time}`;
  const sideLine = (key, who) => {
    const s = f[key];
    const armies = s.armies.map((id) => state && armyAnywhere(state, id)), known = armies.every((a) => a?.units);
    const count = Math.max(headCounts(s.start), known ? armies.reduce((n, a) => n + companies(a), 0) : 0);
    return `${who} ${s.realms.map(realm).join(" and ")}: ${plural(count, "company", "companies")}, ${percent(s.strengthEnd)} strength left`;
  };
  const losses = (key) => Object.entries(f[key].start)
    .map(([id, n]) => ({ id, lost: n - (f[key].end[id] ?? 0) }))
    .filter((u) => u.lost >= 0.05)
    .map((u) => `${unit(u.id)} −${num(u.lost)}`).join(" · ");
  return {
    kind: f.kind, outcome, headline, warnings,
    lines: [sideLine(mine, "You,"), sideLine(theirs, "Them,")],
    losses: { mine: losses(mine), theirs: losses(theirs) },
    modifiers: modifierTexts(f, { mine, unit, rules }).slice(0, MAX_MODIFIERS),
    join: f.kind === "join",
    note: f.fort ? `${f.fort.hours > 0 ? `${roughHours(f.fort.hours)} to prepare the storm of the ${borderFortName(rules, f.fort.level)} included` : `The battle is for the ${borderFortName(rules, f.fort.level)}`}` : storm && f.breachedAfter > 0 ? `Your engines breach the walls after ${roughHours(f.breachedAfter)}` : "",
  };
}

/** Who stands behind the melee line: "archers", "siege engines" or both. */
function backLine(rules, units) {
  const has = (test) => Object.entries(units).some(([id, n]) => n > 0 && test(rules.units[id].tags));
  const engines = has((t) => t.includes("Siege"));
  const archers = has((t) => t.includes("Ranged") && !t.includes("Siege"));
  return engines ? (archers ? "archers and siege engines" : "siege engines") : "archers";
}

/** One line per commander, always among the first: what he adds and the traits that matter here. */
const LEADER_WEIGHT = 9.5;
function commanderText(f, m, your) {
  const traits = f.modifiers.filter((o) => o.kind === "trait" && o.side === m.side).map((o) => EFFECTS[o.text](o.value));
  return `${your} commander: ${[m.value !== 1 && `${times(m.value)} damage`, ...traits].filter(Boolean).join(", ") || "average skill"}`;
}

/**
 * The modifiers in words, from the player's side; strongest effects first. The defender's terrain
 * bonus always leads; an effect that hits both sides alike (same unit and multiplier, no
 * commander on either side) is said once.
 */
function modifierTexts(f, { mine, unit, rules }) {
  const twinBack = () => { const a = backLine(rules, f.attacker.start), d = backLine(rules, f.defender.start); return a === d ? a : "archers and siege engines"; };
  const own = (side) => side === mine;
  const strength = (x) => Math.abs(Math.log(x || 1e-3));
  const where = (t) => label(t).toLowerCase();
  const both = (m) => f.modifiers.some((o) => o !== m && o.kind === m.kind && o.side !== m.side && o.unit === m.unit && o.value === m.value);
  const out = [];
  for (const m of f.modifiers) {
    const your = own(m.side) ? "Your" : "Their";
    const twin = both(m);
    if (twin && m.side !== mine) continue; // said once, from the player's side
    if (m.kind === "walls") out.push({ w: 12, text: `The walls cut your damage to ${percent(m.value)}` });
    else if (m.kind === "fort") out.push({ w: 11, text: `${own(m.side) ? "You take" : "They take"} ${percent(1 - 1 / m.value)} less damage behind the walls` });
    else if (m.kind === "borderFort") out.push({ w: 11, text: `${own(m.side) ? "You take" : "They take"} ${percent(1 - 1 / m.value)} less damage in the border fort` });
    else if (m.kind === "fortUnit") out.push({ w: 9.7, text: `${your} ${unit(m.unit)}: +${m.value} armour in the border fort` });
    else if (m.kind === "holdsOut") out.push({ w: 9.6, text: `${own(m.side) ? "You hold" : "They hold"} out until ${percent(m.value)} strength` });
    else if (m.kind === "terrainUnit") out.push({ w: strength(m.value), text: `${twin ? "" : `${your} `}${unit(m.unit)} fight at ${times(m.value)} in ${where(m.text)}${twin ? " (both sides)" : ""}` });
    else if (m.kind === "terrainDefense") out.push({ w: 10, text: `${own(m.side) ? "You defend" : "They defend"} in ${where(m.text)}${m.river ? " behind a river" : ""}: ${Math.round((1 - 1 / m.value) * 100)}% less damage taken` });
    else if (m.kind === "landing") out.push({ w: 9.8, text: `Just off the ships: ${own(m.side) ? "you deal" : "they deal"} ${percent(1 - m.value)} less damage` });
    else if (m.kind === "charge") out.push({ w: m.value > 0 ? 0.5 : 0.3, text: m.value > 0 ? `${your} cavalry charge hits in the first round${m.left < 0.995 ? `; spearmen take ${percent(1 - m.left)} off it` : ""}` : `${your} cavalry can't charge in ${where(m.text)}` });
    else if (m.kind === "chargeNegated") out.push({ w: 0.4, text: m.value > 0 ? `${own(m.side) ? "Their" : "Your"} spears stop ${own(m.side) ? "your" : "their"} cavalry charge` : `${your} cavalry can't charge in ${where(m.text)}` });
    else if (m.kind === "screened") out.push({ w: 0.15, text: twin ? `Both sides' ${twinBack()} shelter behind their lines` : `${your} ${backLine(rules, f[m.side].start)} shelter behind ${own(m.side) ? "your" : "their"} line` });
    else if (m.kind === "exposed") out.push({ w: 0.35, text: twin ? `Both sides' ${twinBack()} are exposed in melee` : `${your} ${backLine(rules, f[m.side].start)} are exposed in melee (too few melee troops)` });
    else if (m.kind === "vengeance") out.push({ w: 9.4, text: `${own(m.side) ? "You avenge" : "They avenge"} an executed commander: +${percent(m.value)} damage` });
    else if (m.kind === "noCommander") out.push({ w: twin ? 0.01 : strength(m.value), text: twin ? "Neither side has a commander" : `${own(m.side) ? "You have" : "They have"} no commander: ${times(m.value)} damage` });
    else if (m.kind === "commander") out.push({ w: LEADER_WEIGHT, text: commanderText(f, m, your) });
  }
  return out.sort((a, b) => b.w - a.w).map((x) => x.text);
}

/**
 * The forecast block for the tooltip (short) or the army bar (with losses by unit).
 * @param {ReturnType<typeof forecastInfo>} info
 * @param {{full?: boolean}} [opts]
 */
export function forecastHtml(info, { full = false } = {}) {
  if (!info) return "";
  const mark = icon({ walls: "castle", unknown: "eye" }[info.kind] ?? "swords");
  const lines = info.lines.map((l) => `<br>${esc(l)}`).join("");
  const losses = full && info.losses
    ? [info.losses.mine && `<br><span class="muted">Your losses: ${esc(info.losses.mine)}</span>`, info.losses.theirs && `<br><span class="muted">Their losses: ${esc(info.losses.theirs)}</span>`].filter(Boolean).join("")
    : "";
  const mods = info.modifiers?.length ? `<br><span class="muted">${info.modifiers.map(esc).join(" · ")}</span>` : "";
  const warn = info.warnings.map((w) => `<br><span class="warn">${icon("warning")} ${esc(w)}</span>`).join("");
  const note = ["battle", "join", "assault", "sally"].includes(info.kind)
    ? `<br><span class="muted forecast-note">${info.join ? `Joining the battle under way. ${info.note ? `${esc(info.note)}. ` : ""}` : info.note ? `${esc(info.note)}. ` : ""}Expected result with no luck either way.</span>`
    : "";
  return `<div class="forecast ${info.outcome}"><strong>${mark} ${esc(info.headline)}</strong>${lines}${losses}${mods}${warn}${note}</div>`;
}
