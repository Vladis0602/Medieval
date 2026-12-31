// Province window: what the player can learn about one province. Pure (no DOM): provinceInfo()
// gathers the facts from the static world, the rules and the visible state; provincePanelHtml()
// turns them into the window's HTML: name, four key numbers, tabs and the open tab (D-107).
// ui/panels/provincePanel.js puts it on the page.
//
// Only what the engine already knows is shown: the window never estimates anything itself.

import { workAt, workLineHtml } from "./greatWork.js";
import { fortHp } from "../../engine/combat.js";
import { portShut, provinceSlots, unitsRecovering, usedSlots, wallHp } from "../../engine/index.js";
import { foodMaxDays } from "../../engine/forts.js";
import { provinceProductionNow, RESOURCES } from "../../engine/economy.js";
import { garrisonRecovery } from "../../engine/garrisons.js";
import { provinceSupply } from "../../engine/supply.js";
import { conquestMorale } from "../../engine/morale.js";
import { revoltRisk } from "../../engine/revolts.js";
import { guardText, riskText } from "./succession.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { armyName } from "../annals.js";
import { headCount } from "../map/armies.js";
import { battleInfo } from "./battle.js";
import { endName, seasName } from "../parts/roadNames.js";
import { borderFortName, crewOf } from "../parts/borderForts.js";
import { formatGameTime, plural, rounded, signed, townOrNone } from "../format.js";
import { esc, label } from "../html.js";
import { infoHtml } from "../parts/info.js";
import { characterHtml, characterInfo } from "./characters.js";
import { buildingIcon, buildingPicture, icon, realmShield, resourceIcon, unitIcon, unitPicture } from "../parts/icons.js";
import { roughHours } from "./routePreview.js";
import { lastSeenIn, roughArmy, sightHtml, sightInfo } from "./sight.js";
import { dayPct, fedText, fmtSupply } from "./losses.js";
import { landFacts, landIconsHtml } from "../parts/landIcons.js";
import { unitCardsHtml } from "../parts/unitCard.js";
import { foldHtml, tabsHtml, windowHead } from "../parts/window.js";

/**
 * @typedef {object} ProvinceInfo
 * @property {string} id
 * @property {string} name
 * @property {string|null} seat
 * @property {{id: string, name: string, color: string|null, minor: boolean}|null} owner
 * @property {boolean} capital
 * @property {boolean} stronghold
 * @property {number} vp   victory points for holding it (fixed by the scenario)
 * @property {string} terrain
 * @property {string} climate
 * @property {string} resource
 * @property {string[]} features
 * @property {string} culture
 * @property {number|null} morale    0–100
 * @property {Record<string, number>|null} production  per game hour now (morale, season, buildings, penalties), before upkeep
 * @property {ReturnType<typeof provinceSupply>|null} supply  for the player's armies, now (D-117)
 * @property {{level: number, name: string, hp: number, maxHp: number, food: number, foodMax: number}|null} fort  food in days
 * @property {{id: string, name: string, level: number}[]|null} buildings  null: unknown (fog of war, D-136), like the walls' and food's numbers
 * @property {ReturnType<typeof lastSeenIn>} lastSeen  armies the player lost sight of here (D-137)
 * @property {ReturnType<typeof sightInfo>} sight  what the player can't see here, or null
 * @property {{id: string, owner: string, ownerName: string, role: string, commander: string|null, units: {id: string, name: string, count: number}[]}[]} armies
 * @property {ReturnType<typeof characterInfo>[]} lords   characters here who lead no army
 * @property {null|{by: string, shut: boolean}} blockade  hostile ships close its Port (D-195)
 * @property {number|null} garrisonDue  own province without a garrison: hours until a new one comes (D-180)
 * @property {ReturnType<typeof garrisonRecovery>} garrison  how its garrison recovers, or null: full, gone, besieged or unpaid
 * @property {ReturnType<typeof battleInfo>} battle   the battle under way here, or null
 * @property {{name: string, level: number, fort: string}[]} borderForts  its forts towards neighbours and seas
 * @property {number|null} freeSlots  building slots not used; null: unknown
 * @property {{id: string, name: string, link: string, ownerName: string|null, ownerColor: string|null}[]} neighbors
 */

function ownerOf(world, realmId) {
  const r = realmId ? world.realms[realmId] : null;
  return r ? { id: r.id, name: r.name, color: r.color ?? null, minor: r.minor } : null;
}

/** The province at the far end of the road an army holds. */
const roadOther = (a) => (a.road.a === a.location ? a.road.b : a.road.a);

function armiesIn(id, { rules, view, world, realmId }) {
  return Object.values(view.armies ?? {})
    .filter((a) => a.location === id)
    .map((a) => ({
      id: a.id, mine: a.owner === realmId && a.role === "field",
      name: armyName(a, { world, state: view }),
      owner: a.owner,
      ownerName: world.realms[a.owner]?.name ?? a.owner,
      role: a.role,
      roadTo: a.road ? roadOther(a) : null,
      roadToName: a.road ? endName(world, roadOther(a)) : null,
      commander: a.commanderId ? (view.characters?.[a.commanderId]?.name ?? "Unnamed commander") : null,
      rough: roughArmy(a),
      units: Object.entries(a.units ?? {}).map(([uid, count]) => ({ id: uid, name: rules.units[uid]?.name ?? label(uid), count, lost: a.lost?.[uid] ?? 0, recovering: a.owner === realmId && unitsRecovering(rules, world, view, a).includes(uid), icon: unitIcon(rules, uid), picture: unitPicture(rules, uid), unique: Boolean(rules.units[uid]?.culture) })),
    }));
}

/**
 * Everything the panel shows about a province, or null for an unknown id.
 * @param {string} id
 * @param {{world: import("../../engine/world.js").World, rules: import("../../engine/rules.js").Rules, view: any, realmId?: string|null}} ctx
 *   `view` is the state the player may see (visibleState from M9); `realmId` the player's realm, for its supply.
 * @returns {ProvinceInfo|null}
 */
export function provinceInfo(id, { world, rules, view, realmId = null }) {
  const geo = world.provinces[id];
  if (!geo) return null;
  const dyn = view.provinces?.[id] ?? null;
  const owner = ownerOf(world, dyn?.owner);
  const level = dyn?.fortLevel ?? 0;
  const known = Boolean(dyn) && dyn.buildings !== null;
  const buildingDefs = rules.data.buildings.buildings;
  /** A fort of this province on the way to a neighbour or a sea, and whether anyone is seen in it (D-208). */
  const fortWords = (to, l) => {
    const crew = crewOf(world, view, id, to);
    return `${borderFortName(rules, l)}, ${crew.length ? `manned by ${crew.join(" and ")}` : known ? "empty" : "nobody seen in it"}`;
  };
  return {
    id,
    name: geo.name,
    seat: townOrNone(geo),
    owner,
    capital: !!owner && view.realms?.[owner.id]?.capital === id,
    stronghold: geo.stronghold,
    vp: geo.vp,
    terrain: geo.terrain,
    climate: geo.climate,
    resource: geo.resource,
    features: geo.features,
    culture: geo.culture,
    morale: dyn?.morale ?? null,
    work: dyn ? workAt(id, { world, rules, state: view }) : null,
    sight: sightInfo(id, { world, rules, view }),
    lastSeen: lastSeenIn(id, { world, view }),
    production: known ? provinceProductionNow(rules, world, view, id) : null,
    revolt: dyn && realmId && dyn.owner === realmId ? revoltRisk(rules, view, id) : null,
    conquest: dyn?.conquest && dyn.owner === realmId && dyn.conquest.until > view.time ? { morale: conquestMorale(dyn, view.time), hours: (dyn.conquest.until - view.time) / MS_PER_HOUR, ...rules.data.economy.morale.revolt } : null,
    time: view?.time ?? 0,
    supply: dyn && realmId ? provinceSupply(rules, world, view, id, realmId) : null,
    fort: level > 0
      ? {
        level, name: rules.fortLevels[level - 1]?.name ?? `Level ${level}`, hp: known ? dyn.fortHp ?? 0 : null, maxHp: dyn ? wallHp(rules, world, view, id) : fortHp(rules, level, geo.terrain),
        food: known ? dyn.food ?? 0 : null, foodMax: foodMaxDays(rules.buildings, level, dyn.buildings ?? {}),
      }
      : null,
    buildings: dyn && !known ? null : Object.entries(dyn?.buildings ?? {})
      .filter(([, lvl]) => lvl > 0)
      .map(([bid, lvl]) => ({ id: bid, name: buildingDefs[bid]?.name ?? label(bid), level: lvl })),
    freeSlots: known ? Math.max(0, provinceSlots(rules.buildings, geo, !!owner && view.realms?.[owner.id]?.capital === id) - usedSlots(rules.buildings, dyn)) : null,
    armies: armiesIn(id, { rules, view, world, realmId }),
    blockade: view?.blockades?.[id] ? { by: world.realms[view.blockades[id].by]?.name ?? view.blockades[id].by, shut: portShut(world, view, id) } : null,
    garrisonDue: dyn.garrisonDue && !dyn.occupation ? Math.max(0, dyn.garrisonDue - view.time) / MS_PER_HOUR : null,
    garrison: known && !dyn.occupation && !view.realms?.[dyn.owner]?.upkeepUnpaid ? garrisonRecovery(rules, world, view, id) : null,
    battle: battleInfo(id, { world, rules, view }),
    lords: Object.values(view.characters ?? {})
      .filter((c) => c.location === id && !c.armyId && !c.travel && c.status === "free")
      .map((c) => characterInfo(rules, c)),
    /** Its forts on the borders and the coast (D-208, D-222), and whether anyone is seen in them. */
    borderForts: Object.entries(dyn?.borderForts ?? {}).map(([to, { level }]) => ({ name: seasName(world, to, id), level, fort: fortWords(to, level) })),
    neighbors: geo.neighbors.map((n) => {
      const o = ownerOf(world, view.provinces?.[n.id]?.owner);
      return { id: n.id, name: world.provinces[n.id].name, link: n.link, ownerName: o?.name ?? null, ownerColor: o?.color ?? null };
    }),
  };
}

/** Days of food to one decimal, without a trailing ".0". */
const days = (d) => String(Math.round(d * 10) / 10);
const pct = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
const meter = (value, kind) => `<span class="meter ${kind}"><span style="width:${value.toFixed(1)}%"></span></span>`;

const perHour = (n) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(1)}`;

/** The four numbers that are always in view: morale, gold, fort and victory points. */
function keyNumbersHtml(p) {
  const walls = p.fort && p.fort.hp !== null ? pct(p.fort.hp, p.fort.maxHp) : null;
  const mood = p.morale === null ? "" : p.morale >= 60 ? "good" : p.morale >= 35 ? "warn" : "bad";
  const cell = (value, name, glyph, tip, cls = "") => `<div data-tip="${esc(tip)}"><dt>${icon(glyph)}<span class="sr-only">${name}</span></dt><dd${cls ? ` class="${cls}"` : ""}>${value}</dd></div>`;
  return `<dl class="key-numbers">${cell(p.morale === null ? "?" : `${rounded(p.morale)}%`, "Morale", "heart", `morale:${p.id}`, mood)}${
    cell(p.production ? `${perHour(p.production.gold)}/h` : "?", "Gold", "gold", `output:${p.id}:gold`)}${
    cell(p.fort ? `${p.fort.level}${walls !== null && walls < 99.5 ? ` · ${rounded(walls)}%` : ""}` : "–", "Fort level", "castle", `fort:${p.id}`, walls !== null && walls < 50 ? "bad" : "")}${
    cell(rounded(p.vp), "Victory points", "star", "vp:")}</dl>`;
}

/** What it makes, all six resources in one row; the main one is marked. Unknown under the fog of war. */
function productionSection(p) {
  return `<section><h3>Output <span class="muted">per hour</span></h3><ul class="plain yields">${RESOURCES.map((r) =>
    `<li${r === p.resource ? ` class="is-main"` : ""} data-tip="output:${esc(p.id)}:${r}">${resourceIcon(r)}<span class="sr-only">${esc(label(r))} </span>${p.production ? perHour(p.production[r] ?? 0) : "?"}</li>`).join("")}</ul></section>`;
}

/** How many of the player's companies the land feeds, how many are here, and what the weather does. */
function revoltSection(p) {
  const c = p.conquest;
  if (!p.revolt && !c) return "";
  const calm = c && `<p>Newly conquered: morale ${signed(c.morale)}, fading over ${roughHours(c.hours)}.${infoHtml(`Below ${c.belowMorale}% morale the province may break away, checked once a day. ${c.guardCompanies} companies in the city rule that out, fewer lower the chance. The garrison doesn't count: it would join the rebels.`)}</p>`;
  if (!p.revolt) return `<section><h3>Unrest</h3>${calm}</section>`;
  const text = riskText({ chance: p.revolt.chance, hours: (p.revolt.nextAt - p.time) / MS_PER_HOUR });
  if (p.revolt.cause === "conquest") return `<section><h3>Unrest</h3><p class="blocked">${text}. ${guardText(p.revolt, c.guardCompanies)}.</p>${calm}</section>`;
  return `<section><h3>Unrest</h3><p class="blocked">${text}</p><p class="muted">A field army in the city prevents a revolt.${infoHtml("Morale is low and your realm is in a succession crisis.")}</p></section>`;
}

function supplySection(p) {
  const s = p.supply;
  if (!s) return "";
  const lines = [
    s.over > 0 ? `<span class="warn">${icon("warning")} ${s.parts.forage < 1 ? "The land is being eaten bare" : "Too many"}: they lose strength</span>` : "",
    s.fedMs !== null ? `Their food here lasts ${fedText(s.fedMs)}` : "",
    !s.own && s.used === 0 && s.parts.forage < 1 ? "Eaten bare by your armies, recovering" : "",
    s.weatherMax > 0 ? `<span class="warn">${icon("warning")} ${s.weatherMin > 0 ? "Harsh weather" : "Summer heat"}: ${s.weatherMin > 0 ? "armies here lose" : "heavy units here lose"} ${dayPct(s.weatherMin || s.weatherMax)} strength a day</span>` : "",
  ].filter(Boolean).map((l) => `<br>${l}`).join("");
  return `<section><p data-tip="supply:${esc(p.id)}"><span class="fact">${icon("granary")}<span>${s.used > 0 ? `Supply <strong>${fmtSupply(s.used)}</strong> of ${fmtSupply(s.limit)}` : `Feeds <strong>${fmtSupply(s.limit)}</strong> companies`}</span>${
    s.used > 0 ? meter(pct(s.used, s.limit), s.over > 0 ? "strength" : "morale") : ""}</span>${lines}</p></section>`;
}

/** The fort: its name, walls and food, on two lines whatever it is. */
function fortSection(p) {
  const f = p.fort;
  const bar = (glyph, name, value, share, kind) => `<span class="fact">${icon(glyph)}<span><span class="sr-only">${name} </span>${value}</span>${share === null ? "" : meter(share, kind)}</span>`;
  const state = !f ? `<span class="fact muted">No walls: whoever arrives can occupy it</span>`
    : f.hp === null ? `<span class="fact muted">Walls, food and garrison unknown</span>`
      : `${bar("wall", "Walls", rounded(f.hp), pct(f.hp, f.maxHp), "walls")}${bar("grain", "Food", `${days(f.food)} / ${days(f.foodMax)} days`, null)}`;
  return `<section data-tip="fort:${esc(p.id)}"><h3>${f ? esc(f.name) : "No fort"}</h3><p class="facts">${state}</p></section>`;
}

/** What stands here as small tiles, free slots included, then its forts on the borders. */
function buildingsSection(p) {
  const tile = (tip, mark, level, name) => `<li class="mini-tile" ${tip}>${mark}<span class="tile-level">${level}</span><span class="sr-only">${esc(name)}</span></li>`;
  const here = (p.buildings ?? []).map((b) => tile(`data-tip="building:${esc(b.id)}:${b.level}"`, buildingPicture(b.id, b.level), b.level, b.name)).join("");
  const free = Array.from({ length: p.freeSlots ?? 0 }, () => `<li class="mini-tile is-free"></li>`).join("");
  const forts = p.borderForts.map((b) => tile(`data-hint="${esc(`${b.fort}, towards ${b.name}`)}"`, buildingPicture("borderFort", b.level), b.level, `${b.fort}, towards ${b.name}`)).join("");
  return `<section><h3>Buildings${p.freeSlots ? ` <span class="muted">${plural(p.freeSlots, "free slot", "free slots")}</span>` : ""}</h3>${
    p.buildings === null ? `<p class="muted">Unknown</p>` : here || free ? `<ul class="plain mini-tiles">${here}${free}</ul>` : `<p class="muted">None</p>`}${
    forts ? `<ul class="plain mini-tiles" aria-label="Border and coastal forts">${forts}</ul>` : ""}</section>`;
}

/** Armies that were here when the player last saw them. */
function lastSeenSection(p) {
  if (!p.lastSeen.length) return "";
  return `<section><h3>Last seen</h3><ul class="plain cards">${p.lastSeen.map((s) => `<li><strong>${esc(s.name)}</strong> · ${esc(s.ownerName)}<br>${icon("eye")} ${esc(s.size)} <span class="muted">· ${esc(s.place)}, ${esc(s.ago)}</span></li>`).join("")}</ul></section>`;
}

/** Hostile ships close its Port (D-195). */
const blockadeSection = (p) => (p.blockade ? `<section><p>${icon("anchor")} ${p.blockade.shut ? "Port closed" : "Port closed on one side"} by ${esc(p.blockade.by)}. <span class="muted">${p.blockade.shut ? "No goods pass, and it earns no dues." : "Goods still pass on the other side."}</span></p></section>` : "");

function troopsSection(p) {
  const due = p.garrisonDue === null ? "" : `<section><p>${icon("castle")} No garrison. <span class="muted">A new one in about ${roughHours(p.garrisonDue)}${infoHtml("If it stays quiet here. Then it grows.")}</span></p></section>`;
  if (!p.armies.length && !p.lords.length) return `${lastSeenSection(p)}${sightHtml(p.sight)}${due}<section><p class="muted">No troops seen here now.</p></section>`;
  const armies = p.armies.map((a) => `<li><div class="troop-head">${icon(a.role === "garrison" ? "castle" : "flag")}<span><strong>${a.role === "garrison" ? "Garrison" : esc(a.name)}</strong> <span class="muted">${esc(a.ownerName)}${
    a.roadTo ? `, on the road to ${esc(a.roadToName)}` : ""}${a.commander ? `, led by ${esc(a.commander)}` : ""}</span></span>${a.role === "garrison" ? "" : `<button type="button" class="btn btn-secondary" data-pick-army="${esc(a.id)}">Select</button>`}</div>${
    a.rough ? `<p>${icon("eye")} ${esc(a.rough)} <span class="muted">· too far away to count</span></p>` : unitCardsHtml(a.units)}${
    a.role === "garrison" && p.garrison ? `<p class="muted">Recovering: full strength in about ${roughHours(p.garrison.hours)}</p>` : ""}</li>`).join("");
  const lords = p.lords.map((c) => `<li>${characterHtml(c)}</li>`).join("");
  return `${lastSeenSection(p)}${sightHtml(p.sight)}${due}<section>${armies ? `<ul class="plain cards">${armies}</ul>` : ""}${
    lords ? `<h3>Lords here <span class="muted">without an army</span></h3><ul class="plain cards">${lords}</ul>` : ""}</section>`;
}

function battleSection(p) {
  const b = p.battle;
  if (!b) return "";
  const sides = b.sides.map((s) => `<li><strong>${realmShield(s.color)}${esc(s.realmName)}</strong> <span class="muted">(${s.role.toLowerCase()})</span>
<br>${s.armies} ${s.armies === 1 ? "army" : "armies"}${s.companies === null ? "</li>" : ` · ${s.companies} ${s.companies === 1 ? "company" : "companies"}
<br>Strength ${rounded(s.strength * 100)}%${meter(pct(s.strength, 1), "strength")}<span class="muted">Breaks below ${rounded(s.breaksAt * 100)}%</span></li>`}`).join("");
  const when = b.round === null ? "Too far away to see how it goes" : b.round ? `Round ${b.round} fought · next round ${esc(formatGameTime(b.nextRoundAt))}` : b.fort ? `The attackers prepare the storm: first round ${esc(formatGameTime(b.nextRoundAt))}` : `First round ${esc(formatGameTime(b.nextRoundAt))}`;
  const where = b.roadToName ? `<p class="muted">On the road to ${esc(b.roadToName)}</p>` : "";
  return `<section class="battle-section"><h3>${icon("swords")} ${b.assault ? "Storming the walls" : b.fort ? `Battle for the ${esc(b.fort.name)}` : "Battle"}</h3>${where}<p class="muted">${when}</p><ul class="plain cards">${sides}</ul></section>`;
}

/** The provinces around it, folded: the map shows them; the list is for the keyboard and screen readers. */
function neighboursHtml(p, open) {
  return foldHtml("neighbours", `Neighbours (${p.neighbors.length})`, open, `<ul class="plain neighbors">${p.neighbors.map((n) =>
    `<li><button type="button" class="link-btn" data-province="${esc(n.id)}">${realmShield(n.ownerColor)}${esc(n.name)}</button>${n.link === "land" ? "" : ` <span class="muted">${esc(label(n.link))}</span>`}</li>`).join("")}</ul>`);
}

/** Whole companies standing in the province. */
const companiesIn = (p) => p.armies.reduce((sum, a) => sum + a.units.reduce((n, u) => n + headCount(u.count, u.lost), 0), 0);

/**
 * The tabs of a province's window: Build and Recruit only for the player's own.
 * @param {ProvinceInfo} p
 * @param {boolean} own
 */
export function provinceTabs(p, own) {
  const n = companiesIn(p) || (p.armies.length ? "?" : 0);
  return [{ id: "overview", name: "Overview" }, ...(own ? [{ id: "build", name: "Build" }, { id: "recruit", name: "Recruit" }] : []),
    { id: "troops", name: n ? `Troops ${n}` : "Troops" }];
}

/**
 * The window's HTML. Neighbour buttons carry data-province, tabs data-tab, the close button data-close.
 * @param {ProvinceInfo} p
 * @param {object} [opts]
 * @param {boolean} [opts.debug]   show the province id
 * @param {boolean} [opts.own]     the player's own: Build and Recruit tabs
 * @param {string} [opts.tab]      the open tab
 * @param {string} [opts.content]  the Build or Recruit tab's HTML (ui/panels/build.js, recruit.js)
 * @param {Record<string, boolean>} [opts.folds]  what is unfolded
 * @param {string} [opts.capture]  the occupation and capture section (ui/panels/capture.js, D-098), in the Overview
 * @param {string} [opts.agents]   a scout to send, or counter-spies in an own province (ui/panels/agents.js, D-306), in the Overview
 * @param {string} [opts.stepper]  the arrows to the next own province (ui/parts/stepper.js)
 * @param {string} [opts.alert]    what the capture section is about, plain text, for the other tabs
 * @returns {string}
 */
export function provincePanelHtml(p, { debug = false, own = false, tab = "overview", content = "", capture = "", agents = "", alert = "", folds = {}, stepper = "" } = {}) {
  const owner = p.owner ? `${realmShield(p.owner.color)}${esc(p.owner.name)}${p.owner.minor ? " <span class=\"muted\">(independent)</span>" : ""}` : "Unclaimed";
  const seat = p.seat && p.seat !== p.name ? ` · ${esc(p.seat)}` : "";
  const talk = p.owner && !own && !p.owner.minor ? `<button type="button" class="btn btn-secondary btn-icon" data-go="realm:${esc(p.owner.id)}" aria-label="Diplomacy with ${esc(p.owner.name)}" data-hint="Diplomacy with ${esc(p.owner.name)}">${icon("talk")}</button>` : "";
  const army = p.armies.find((a) => a.mine);
  const toArmy = army ? `<button type="button" class="btn btn-secondary btn-icon" data-pick-army="${esc(army.id)}" aria-label="Select ${esc(army.name)}" data-hint="Select ${esc(army.name)}">${icon("flag")}</button>` : "";
  const below = `<p class="sub"${p.owner ? ` data-hint="${esc([p.owner.name, p.seat].filter(Boolean).join(" · "))}"` : ""}>${owner}${seat}</p>${debug ? `<p class="muted debug-id">${esc(p.id)}</p>` : ""}`;
  const urgent = p.battle ? "Battle here" : alert;
  const body = tab === "overview"
    ? `${battleSection(p)}${revoltSection(p)}${blockadeSection(p)}${capture}${sightHtml(p.sight)}${own ? "" : agents}${productionSection(p)}${supplySection(p)}${fortSection(p)}${buildingsSection(p)}${workLineHtml(p.work)}${own ? agents : ""}${neighboursHtml(p, Boolean(folds.neighbours))}`
    : tab === "troops" ? troopsSection(p) : content;
  return `<div class="province-head">${windowHead({ titleId: "panel-title", title: p.name, tools: talk + toArmy + stepper, closeLabel: "Close the province window" })}
${below}
${landIconsHtml(p)}${keyNumbersHtml(p)}</div>
${tabsHtml(provinceTabs(p, own), tab, "Province")}
<div class="tab-body" id="tab-body" role="tabpanel" aria-labelledby="tab-${esc(tab)}">
${urgent && tab !== "overview" ? `<button type="button" class="alert-strip" data-tab="overview">${icon("warning")} ${esc(urgent)}</button>` : ""}
${body}</div>`;
}

/** "Supply: feeds 9.9, your armies need 4.5", red when that is too many. */
function supplyLine(s) {
  const text = `Supply: feeds ${fmtSupply(s.limit)}${s.used > 0 ? `, your armies need ${fmtSupply(s.used)}` : ""}`;
  return s.over > 0 ? `<span class="warn">${text}</span>` : text;
}

/**
 * Short summary for the PC hover tooltip (GDD §21). Everything in it is also in the panel, so
 * touch screens, which have no hover, lose nothing.
 * @param {ProvinceInfo} p
 * @returns {string}
 */
/** One line under the way of a march (D-296): whose land, and its fort. */
export const provinceLineHtml = (p) => `<span class="unit">${p.owner ? `${realmShield(p.owner.color)}${esc(p.owner.name)}` : "Unclaimed"}</span> <span class="unit">${icon("castle")}${p.fort ? esc(p.fort.name) : "No fort"}</span>`;

export function provinceTooltipHtml(p, { hover = true } = {}) {
  const owner = p.owner ? `${realmShield(p.owner.color)}${esc(p.owner.name)}` : "Unclaimed";
  const land = landFacts(p).filter((f) => !/^(climate|culture)/.test(f.key)).map((f) => `<span class="unit">${icon(f.glyph)}${esc(f.key.startsWith("resource") ? label(p.resource) : f.name)}</span>`).join("");
  const hold = [p.morale === null ? null : `${icon("heart")}<span class="sr-only">Morale </span>${rounded(p.morale)}%`, `${icon("castle")}${p.fort ? esc(p.fort.name) : "No fort"}`]
    .filter(Boolean).map((x) => `<span class="unit">${x}</span>`).join("");
  const units = companiesIn(p);
  const far = p.armies.map((a) => a.rough).filter(Boolean);
  const troops = far.length ? `Troops: ${far.map((t, i) => (i ? t.toLowerCase() : t)).map(esc).join(", ")}` : p.sight?.blind ? `<span class="muted">${p.sight.level === "none" ? "Out of sight: armies there are hidden" : "Armies there would be hidden"}</span>` : units ? `Troops: ${rounded(units)} ${units === 1 ? "company" : "companies"}` : "No troops seen";
  const battle = p.battle ? `<br><strong class="fight">${icon("swords")} Battle: ${p.battle.sides.map((s) => esc(s.realmName)).join(" vs ")}</strong>` : "";
  return `<strong>${esc(p.name)}</strong>
<br>${owner}
<br>${land}
<br>${hold}${p.buildings?.length ? `
<br><span class="tip-buildings">${p.buildings.map((b) => `<span class="unit">${buildingIcon(b.id)}<span class="sr-only">${esc(b.name)} </span>${b.level}</span>`).join(" ")}</span>` : ""}${p.supply ? `
<br>${supplyLine(p.supply)}` : ""}
<br>${troops}${p.lastSeen.map((s) => `<br><span class="muted">Last seen ${esc(s.ago)}:</span> ${esc(s.size)} of ${esc(s.ownerName)}`).join("")}${battle}${hover ? `
<br><span class="muted">Click for details</span>` : ""}`;
}
