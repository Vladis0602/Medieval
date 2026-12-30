// What the tooltips say (M5.5, U9, D-111): units, buildings, morale, a province's output and armies,
// each with what its number is made of. Pure (no DOM); the numbers all come from the engine and its
// data. tipHtml() picks the text for an element's data-tip ("unit:knights", "morale:prov_x").
// Everything a player must know is also in the windows: tooltips only explain.

import { greatWorkEffect } from "../../engine/index.js";
import { warsOf, coastPlunder, PLUNDERED, harbourDues, lanesAt, baseProduction, buildingBonus, driftMorale, moraleTarget, taxLevel, outputFactor, provinceProductionNow, levyPenalty, isLevied, RESOURCES, seasonAt, seasonFactors, seasonInfo, provinceSupply } from "../../engine/index.js";
import { FORT_ID } from "../../engine/forts.js";
import { BORDER_FORT_ID } from "../../engine/borderForts.js";
import { countText } from "../map/armies.js";
import { esc, label } from "../html.js";
import { seasonText } from "../notifications/rules.js";
import { dayPct, fmtSupply } from "./losses.js";
import { roughHours } from "./routePreview.js";
import { yardOf } from "./ships.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { icon, unitIcon } from "../parts/icons.js";
import { plural, signed } from "../format.js";

const percent = (share) => `${signed(share * 100)}%`;
const rows = (list) => `<dl class="tip-rows">${list.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
const note = (text) => (text ? `<p class="tip-note muted">${text}</p>` : "");
/** The tags units get bonuses against, in words. */
const AGAINST = { Cav: "cavalry", Inf: "infantry", Ranged: "ranged", Spear: "spearmen", Siege: "siege engines", Heavy: "heavy units", Levy: "levies", Fort: "forts", Building: "buildings" };

/** A ship: its fighting numbers, what it beats, the waters it likes and what it takes as a raider. */
function shipTipHtml(rules, id) {
  const u = rules.sea.units[id];
  if (!u) return "";
  const name = { Light: "raiders", Oared: "galleys", Tall: "Cogs" };
  const waters = Object.entries(rules.sea.terrain.combat[u.terrainClass]);
  const on = (test) => waters.filter(([, m]) => test(m)).map(([w, m]) => `${{ open: "open seas", sheltered: "sheltered seas", open_winter: "open seas in winter", sheltered_winter: "sheltered seas in winter" }[w]} ${percent(m - 1)}`).join(", ");
  const good = on((m) => m > 1), bad = on((m) => m < 1);
  return `<strong>${esc(u.name)}</strong>${rows([
    ["Health", u.hp], u.melee && ["Boarding", u.melee], u.pierce && ["Shooting", u.pierce], ["Speed", `${u.speedKmh} km/h`],
    ...Object.entries(u.bonus).filter(([, v]) => v > 0).map(([tag, v]) => ["Bonus against", `${esc(name[tag] ?? label(tag))} ${signed(v)}`]),
    ["Built in", esc(yardOf(rules, id))],
    ["Takes as a raider", `${Math.round(u.raidShare * 100)}% of a cargo, ${Math.round(u.raidShare * rules.sea.fleet.coastShare * 1000) / 10}% of a coast's output`],
  ])}${note([good && `Strong in ${good}.`, bad && `Weak in ${bad}.`].filter(Boolean).join("<br>"))}`;
}

/** A unit's fighting numbers, what it beats, and the ground it likes. */
export function unitTipHtml(rules, id) {
  const u = rules.units[id];
  if (!u) return "";
  const beats = Object.entries(u.bonus).filter(([, v]) => v > 0).map(([tag, v]) => `${esc(AGAINST[tag] ?? label(tag))} ${signed(v)}`);
  const ground = Object.entries(rules.terrain.combat[u.terrainClass] ?? {});
  const on = (test) => ground.filter(([, m]) => test(m)).map(([t, m]) => `${esc(label(t).toLowerCase())} ${percent(m - 1)}`).join(", ");
  const good = on((m) => m > 1), bad = on((m) => m < 1);
  return `<strong>${esc(u.name)}</strong><br><span class="muted">${esc(label(u.terrainClass))}</span>${rows([
    ["Health", u.hp], u.melee && ["Melee", u.melee], u.pierce && ["Shooting", u.pierce], ["Armour", `${u.meleeArmor} melee, ${u.pierceArmor} arrows`],
    u.charge && ["Charge", signed(u.charge)], ["Speed", `${u.speed} km/h`], beats.length && ["Bonus against", beats.join("<br>")],
    u.retreatShareMultiplier && ["Alone, retreats at", `${Math.round(rules.combat.retreatAtHpShare * u.retreatShareMultiplier * 100)}% strength, not ${Math.round(rules.combat.retreatAtHpShare * 100)}%`],
    u.borderFortArmorBonus && ["Holding a border fort", `${signed(u.borderFortArmorBonus)} armour`],
  ])}${note([good && `Strong in ${good}.`, bad && `Weak in ${bad}.`].filter(Boolean).join("<br>"))}`;
}

const EFFECTS = {
  productionPct: (v, l) => Object.entries(v).map(([r, share]) => [`${esc(label(r))} output`, percent(share * l)]),
  moraleAdd: (v, l) => [["Morale", signed(v * l)]],
  moraleLossSlowerPct: (v, l) => [["Morale loss", `${Math.round(v * l * 100)}% slower`]],
  supplyAdd: (v, l) => [["Supply limit", signed(v * l)]],
  levyPoolAdd: (v, l) => [["Levy pool", signed(v * l)]],
  fortFoodPct: (v, l) => [["Fort food", percent(v * l)]],
  winterGrainPenaltyReductionPct: (v, l) => [["Winter grain loss", `${Math.round(v * l * 100)}% less`]],
  movementPenaltyReductionPct: (v, l) => [["Slow terrain", `${Math.round(v * l * 100)}% less`]],
  routeLossReductionPct: (v, l) => [["Trade loss", `${Math.round(v * l * 100)}% less`]],
  realmCommanderSlotAtLevel: (v, l) => (l >= v ? [["Commander slots", "+1"]] : []),
  goldPerLane: (v, l) => [["For every ally you trade with through it", `${signed(v * l, 1)} gold/h`]],
  seaRouteLossReductionPct: (v, l) => (l > 1 ? [["Sea trade loss", `${Math.round(v * (l - 1) * 100)}% less`]] : []),
};

/** What a building gives, level by level, and which units need it. */
export function buildingTipHtml(rules, id, level = 0) {
  const B = rules.buildings;
  if (id === FORT_ID) {
    const levels = B.fortifications.levels;
    return `<strong>Fort</strong>${rows(levels.map((f) => [`${f.level === level ? "<b>" : ""}${f.level} ${esc(f.name)}${f.level === level ? "</b>" : ""}`,
      `defence ${percent(f.defenderBonus)}, garrison ${f.garrisonLevies}, food ${f.foodDays} d`]))}${note("The garrison costs nothing and fills up by itself.")}`;
  }
  if (id === BORDER_FORT_ID) {
    const now = (l, text) => (l === level ? `<b>${text}</b>` : text);
    return `<strong>Border or coastal fort</strong>${rows(B.borderForts.levels.map((f, i) => [now(i + 1, `${i + 1} ${esc(f.name)}`), `defence ${percent(f.defenderBonus)}, holds attackers up ${f.stormHours} h (at Classic pace)`]))}${
      note("Works only while your army, or an ally's, stands in it. Towards a sea it holds up those who land there. Then your province goes on building while the enemy is held up, and you see the land across the border, or the seas beyond. Empty, it does nothing. Taken by storm, it loses a level.")}`;
  }
  const b = B.buildings[id];
  if (!b) return "";
  const at = (l) => Object.entries(b.effects ?? {}).flatMap(([k, v]) => EFFECTS[k]?.(v, l) ?? []);
  const first = Math.max(1, level);
  const better = first < b.maxLevel && level > 0 ? at(first + 1) : [];
  const now = at(first);
  const lines = [...now.map(([name, value]) => {
    const next = better.find(([n]) => n === name)?.[1];
    return [name, next && next !== value ? `${value} <span class="muted">→ ${next}</span>` : value];
  }), ...better.filter(([name]) => !now.some(([n]) => n === name)).map(([name, value]) => [name, `<span class="muted">→ ${value}</span>`])]; // what only the next level gives
  const needs = Object.entries(B.unitRequirements ?? {}).filter(([, r]) => r && typeof r[id] === "number").map(([u, r]) => rules.units[u] && [`Level ${r[id]}`, esc(rules.units[u].name)]).filter(Boolean);
  if (b.effects?.unlocks === "ships") for (const [s, r] of Object.entries(rules.sea.yard.unitRequirements)) if (r[id] && !rules.sea.units[s].culture) needs.push([`Level ${r[id]}`, esc(rules.sea.units[s].name)]);
  const byLevel = [...new Set(needs.map(([l]) => l))].sort().map((l) => [`${l} ${b.effects?.unlocks === "ships" ? "builds" : "trains"}`, needs.filter(([x]) => x === l).map(([, u]) => u).join("<br>")]);
  return `<strong>${esc(b.name)}</strong>${level ? ` <span class="muted">level ${level} of ${b.maxLevel}</span>` : ""}${rows([...lines, ...byLevel])}${note(esc(b.description ?? ""))}`;
}

const DEEDS = { released: "Captive released", executed: "Captive executed", succession: "Succession crisis", oathBroken: "Oath broken" };
const deedRows = (state, owner) => (state.realms[owner]?.deeds ?? []).filter((d) => d.moraleAdd && d.until > state.time).map((d) => [DEEDS[d.deed] ?? label(d.deed), signed(d.moraleAdd)]);

/** For what the fog of war hides (D-136). */
const UNKNOWN_TIP = note("Unknown: it needs an army of yours in the province, or light cavalry next to it.");

/** Why a province's morale is what it is, and where it is heading. */
export function moraleTipHtml(pid, { world, engine, state }) {
  const p = state.provinces[pid];
  if (!p || p.morale === null) return p ? UNKNOWN_TIP : "";
  const { target, parts, loyal } = moraleTarget(engine.rules, world, state, pid);
  const perHour = driftMorale(engine.rules, p.morale, target, p.buildings, 1) - p.morale;
  const way = Math.abs(target - p.morale) < 0.5 ? "steady" : `${signed(perHour, 1)}/h`;
  return `<strong>Morale ${Math.round(p.morale)}%</strong> <span class="muted">${way}</span>${rows([
    [loyal ? "Loyal to this realm" : "Realm", signed(parts.base)], parts.culture && ["Foreign culture", signed(parts.culture)],
    parts.distance && ["Far from the capital", signed(parts.distance)], parts.buildings && ["Buildings", signed(parts.buildings)], parts.works && [esc(world.realms[p.owner].greatWork.name), signed(parts.works)], parts.levies && ["Levies raised", signed(parts.levies)], parts.ruler && ["Just ruler", signed(parts.ruler)], ...deedRows(state, p.owner),
    parts.taxes && [`${taxLevel(engine.rules, state, p.owner).name} taxes`, signed(parts.taxes)], parts.size && ["Realm too large to rule", signed(parts.size)],
    parts.wars && [`At war with ${plural(warsOf(state, p.owner).length, "realm", "realms")}`, signed(parts.wars)], parts.army && ["Army keeps order", signed(parts.army)], parts.conquest && ["Newly conquered", signed(parts.conquest)],
    ["<b>Heading for</b>", `<b>${Math.round(target)}%</b>`],
  ])}${note("Output rises and falls with morale.")}`;
}

/** How a province's output of a resource comes about. */
export function outputTipHtml(pid, resource, { world, engine, state }) {
  const p = state.provinces[pid], geo = world.provinces[pid];
  if (!p || !RESOURCES.includes(resource)) return "";
  if (p.buildings === null) return UNKNOWN_TIP;
  const { terrain, buildings } = engine.rules;
  const season = seasonAt(terrain, state.time, world.scenario.startSeason);
  const base = baseProduction(terrain, geo)[resource];
  const bonus = buildingBonus(buildings, p.buildings)[resource];
  const seasonal = seasonFactors(terrain, buildings, geo, season, p.buildings)[resource];
  const damage = outputFactor(p, state.time);
  const now = provinceProductionNow(engine.rules, world, state, pid)[resource];
  const plunder = PLUNDERED.includes(resource) ? coastPlunder(engine.rules, world, state, pid).share : 0;
  const taxes = resource === "gold" ? taxLevel(engine.rules, state, p.owner) : null;
  const dues = resource === "gold" ? harbourDues(engine.rules, world, state, pid) : 0;
  const work = resource === "gold" ? greatWorkEffect(engine.rules, world, state, p.owner, "goldPct") : 0;
  const levies = isLevied(state, pid) ? levyPenalty(engine.rules, season)[resource] ?? 0 : 0;
  return `<strong>${esc(label(resource))} ${signed(now, 1)}/h</strong>${rows([
    ["Land", signed(base, 1)], bonus && ["Buildings", percent(bonus)], Math.abs(seasonal - 1) > 0.001 && [esc(label(season)), percent(seasonal - 1)],
    [`Morale ${Math.round(p.morale)}%`, `× ${(p.morale / 100).toFixed(2)}`], levies && ["Levies raised", percent(-levies)], taxes && taxes.gold !== 1 && [`${taxes.name} taxes`, percent(taxes.gold - 1)], damage < 1 && ["Raided or pillaged", percent(damage - 1)], plunder > 0 && ["Plundered from the sea", `−${Math.round(plunder * 1000) / 10}%`],
    work && [esc(world.realms[p.owner].greatWork.name), percent(work)],
    dues && [`Harbour dues, ${lanesAt(engine.rules, world, state, pid).length} trade ${lanesAt(engine.rules, world, state, pid).length === 1 ? "lane" : "lanes"}`, signed(dues, 1)],
  ])}${note("Before upkeep.")}`;
}

/** How many of the player's companies a province feeds, and why. */
function supplyTipHtml(pid, { world, engine, state, playerId }) {
  const geo = world.provinces[pid], realmId = state.players?.[playerId]?.realmId;
  if (!geo || !realmId) return "";
  const F = engine.rules.terrain.supply.foraging;
  const { own, guest, taken, limit, used, season, parts, weatherMin, weatherMax } = provinceSupply(engine.rules, world, state, pid, realmId);
  return `<strong>Feeds ${fmtSupply(limit)} companies</strong>${rows([
    [esc(label(geo.terrain)), fmtSupply(parts.terrain)], parts.river && ["River", signed(parts.river)], parts.buildings && ["Buildings", signed(parts.buildings)],
    Math.abs(parts.season - 1) > 0.001 && [esc(label(season)), percent(parts.season - 1)], parts.owner !== 1 && ["Not your land", percent(parts.owner - 1)], parts.forage < 1 && ["Eaten by your armies", percent(parts.forage - 1)],
    guest && taken > 0.05 && ["Eaten by your allies' armies", `−${fmtSupply(taken)}`],
    used > 0 && ["<b>Your armies need</b>", `<b>${fmtSupply(used)}</b>`],
    weatherMin > 0 && ["Weather", `lose ${dayPct(weatherMin)} a day`], weatherMax > weatherMin && ["Heat, heavy units", `lose ${dayPct(weatherMax)} a day`],
  ])}${note("All your armies in a province share it; too many lose strength. Cavalry needs less where horses can graze, and more in winter.")}${state.provinces[pid].buildings === null ? note("Its buildings are unknown and may add to this.") : ""}${own ? "" : guest ? note("You are a guest here: the owner's armies eat first, you get what is left. The weather costs you half as much as in enemy land.") : note(`Others' land runs out: after ${F.fullDays} days it feeds less each day, after ${F.emptyDays} nothing. It recovers once you leave.`)}`;
}

/** The season: what it does, and what comes next. */
function seasonTipHtml({ world, engine, state }) {
  const s = seasonInfo(engine.rules.terrain, state.time, world.scenario.startSeason);
  return `<strong>${esc(label(s.season))}</strong> <span class="muted">${esc(label(s.next))} in ${roughHours((s.endsAt - state.time) / MS_PER_HOUR)}</span><br>${esc(seasonText(engine.rules, s.season))}`;
}

/** What one icon of a province's land stands for, with its numbers. @param {string} what  "terrain:plains", "capital" */
export function landTipHtml(rules, what) {
  const T = rules.terrain, [kind, id] = what.split(":");
  const head = (name, list, text = "") => `<strong>${esc(name)}</strong>${rows(list)}${note(text)}`;
  if (kind === "capital") return head("Capital", [], "The seat of the realm. If it falls, the realm needs a new one.");
  if (kind === "stronghold") return head("Stronghold", [], "One of the great fortresses: worth extra victory points.");
  if (kind === "terrain" && T.supply.base[id] !== undefined) {
    const more = Object.entries(T.production.multiplier[id]);
    const which = (test) => more.filter(([, m]) => test(m)).map(([r]) => r).join(", ");
    const good = which((m) => m > 1), bad = which((m) => m < 1), defence = T.defenderBonus[id];
    return head(label(id), [["Feeds", `${T.supply.base[id]} companies`], defence !== 1 && ["Defenders", percent(defence - 1)], ["Infantry pace", `${Math.round(T.movement.heavy_infantry[id] * 100)}%`], ["Heavy cavalry pace", `${Math.round(T.movement.heavy_cavalry[id] * 100)}%`]],
      [good && `Rich in ${good}.`, bad && `Poor in ${bad}.`].filter(Boolean).join("<br>"));
  }
  const f = kind === "feature" && T.features[id];
  if (f) return head(label(id), [f.goldAdd && ["Gold", `${signed(f.goldAdd)}/h`], f.grainAdd && ["Grain", `${signed(f.grainAdd)}/h`], f.grainMultiplier && ["Grain", percent(f.grainMultiplier - 1)], f.defenderBonusAdd && ["Defenders", percent(f.defenderBonusAdd)]], esc(f.description));
  if (kind === "resource") return head(`Main resource: ${label(id).toLowerCase()}`, [], "This land makes far more of it than of anything else.");
  const c = kind === "climate" && T.climate.effects[id];
  if (c) return head(`${label(id)} climate`, [["Winter", c.winterSeverity > 1 ? "harsher" : c.winterSeverity < 1 ? "milder" : "usual"], ["Grain", c.growingSeason === 1 ? "usual" : percent(c.growingSeason - 1)], c.summerHeat && ["Summer", "heat wears down heavy units abroad"]]);
  if (kind === "culture") return head(`${label(id)} culture`, [], "Under a ruler of another culture its morale is lower.");
  return "";
}

/** The fort's walls, food and what it is good for. */
function fortTipHtml(pid, { engine, state }) {
  return buildingTipHtml(engine.rules, FORT_ID, state.provinces[pid]?.fortLevel ?? 0);
}

/**
 * An army on the map, as the army bar would describe it.
 * @param {NonNullable<ReturnType<typeof import("./army.js").armyInfo>>|null} a
 * @param {any} rules
 * @param {any[]} [others]  armyInfo() of the armies on the same spot that it stands for (piles.js)
 */
export function armyTipHtml(a, rules, others = []) {
  if (!a) return "";
  return `<strong>${esc(a.name)}</strong> <span class="muted">${esc(a.ownerName)}</span>${a.honours ? `<br>${icon("crown")} ${esc(a.honours)}` : ""}<br>${esc(a.status)}${
    a.rough ? note(`${a.rough}. Too far away to count its companies.`) : rows(a.units.map((u) => [`${unitIcon(rules, u.id)} ${esc(u.name)}`, countText(u.count)]))}${
    a.strength < 0.995 ? `<p class="tip-note">Strength ${Math.round(a.strength * 100)}%</p>` : ""}${a.losing ? `<p class="tip-note warn">${esc(a.losing)}</p>` : ""}${
    others.length ? `<p class="tip-note">Also here, click to see them side by side:${others.map((o) => `<br>${esc(o.name)} · ${esc(o.rough || plural(o.companies, "company", "companies"))}`).join("")}</p>` : ""}`;
}

/**
 * The tooltip for a data-tip key, or "".
 * @param {string} key  "<kind>:<id>[:<more>]"
 * @param {{world: any, engine: any, state: any, playerId?: string}} ctx
 */
export function tipHtml(key, ctx) {
  const [kind, id, more] = key.split(":");
  if (kind === "land") return landTipHtml(ctx.engine.rules, key.slice("land:".length));
  const { rules } = ctx.engine;
  if (kind === "unit") return unitTipHtml(rules, id);
  if (kind === "ship") return shipTipHtml(rules, id);
  if (kind === "building") return buildingTipHtml(rules, id, Number(more ?? 0));
  if (kind === "morale") return moraleTipHtml(id, ctx);
  if (kind === "output") return outputTipHtml(id, more, ctx);
  if (kind === "supply") return supplyTipHtml(id, ctx);
  if (kind === "season") return seasonTipHtml(ctx);
  if (kind === "fort") return fortTipHtml(id, ctx);
  if (kind === "vp") return `<strong>Victory points</strong>${note("What this province is worth to whoever holds it. The top bar shows your total. Victory and ranking in the menu shows who is ahead and how the game is won.")}`;
  return "";
}
