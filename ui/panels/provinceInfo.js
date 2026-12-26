// Province window: what the player can learn about one province. Pure (no DOM): provinceInfo()
// gathers the facts from the static world, the rules and the visible state; provincePanelHtml()
// turns them into the window's HTML: name, four key numbers, tabs and the open tab (D-107).
// ui/panels/provincePanel.js puts it on the page.
//
// Only what the engine already knows is shown: the window never estimates anything itself.

import { fortHp } from "../../engine/combat.js";
import { isSea, placeName, portShut } from "../../engine/index.js";
import { foodMaxDays } from "../../engine/forts.js";
import { provinceProductionNow, RESOURCES } from "../../engine/economy.js";
import { garrisonRecovery } from "../../engine/garrisons.js";
import { provinceSupply } from "../../engine/supply.js";
import { revoltRisk } from "../../engine/revolts.js";
import { riskText } from "./succession.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { armyName, countText, wholeCompanies } from "../map/armies.js";
import { battleInfo } from "./battle.js";
import { endName } from "../parts/roadNames.js";
import { borderFortName, crewOf } from "../parts/borderForts.js";
import { formatGameTime, wholeNumber } from "../format.js";
import { esc, label } from "../html.js";
import { characterHtml, characterInfo } from "./characters.js";
import { buildingIcon, icon, resourceIcon, unitIcon } from "../parts/icons.js";
import { roughHours } from "./routePreview.js";
import { lastSeenIn, roughArmy, sightHtml, sightInfo } from "./sight.js";
import { dayPct, fedText, fmtSupply } from "./losses.js";
import { tabsHtml, windowHead } from "../parts/window.js";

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
 * @property {{name: string, fort: string}[]} shores  the seas it has a fort towards
 * @property {{id: string, name: string, fort: string, link: string, km: number, ownerName: string|null, ownerColor: string|null}[]} neighbors
 */

function ownerOf(world, realmId) {
  const r = realmId ? world.realms[realmId] : null;
  return r ? { id: r.id, name: r.name, color: r.color ?? null, minor: r.minor } : null;
}

/** The province at the far end of the road an army holds. */
const roadOther = (a) => (a.road.a === a.location ? a.road.b : a.road.a);

function armiesIn(id, { rules, view, world }) {
  return Object.values(view.armies ?? {})
    .filter((a) => a.location === id)
    .map((a) => ({
      id: a.id,
      owner: a.owner,
      ownerName: world.realms[a.owner]?.name ?? a.owner,
      role: a.role,
      roadTo: a.road ? roadOther(a) : null,
      roadToName: a.road ? endName(world, roadOther(a)) : null,
      commander: a.commanderId ? (view.characters?.[a.commanderId]?.name ?? "Unnamed commander") : null,
      rough: roughArmy(a),
      units: Object.entries(a.units ?? {}).map(([uid, count]) => ({ id: uid, name: rules.units[uid]?.name ?? label(uid), count, icon: unitIcon(rules, uid) })),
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
    seat: geo.seat,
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
    sight: sightInfo(id, { world, rules, view }),
    lastSeen: lastSeenIn(id, { world, view }),
    production: known ? provinceProductionNow(rules, world, view, id) : null,
    revolt: dyn && realmId && dyn.owner === realmId ? revoltRisk(rules, view, id) : null,
    time: view?.time ?? 0,
    supply: dyn && realmId ? provinceSupply(rules, world, view, id, realmId) : null,
    fort: level > 0
      ? {
        level, name: rules.fortLevels[level - 1]?.name ?? `Level ${level}`, hp: known ? dyn.fortHp ?? 0 : null, maxHp: fortHp(rules, level, geo.terrain),
        food: known ? dyn.food ?? 0 : null, foodMax: foodMaxDays(rules.buildings, level, dyn.buildings ?? {}),
      }
      : null,
    buildings: dyn && !known ? null : Object.entries(dyn?.buildings ?? {})
      .filter(([, lvl]) => lvl > 0)
      .map(([bid, lvl]) => ({ id: bid, name: buildingDefs[bid]?.name ?? label(bid), level: lvl })),
    armies: armiesIn(id, { rules, view, world }),
    blockade: view?.blockades?.[id] ? { by: world.realms[view.blockades[id].by]?.name ?? view.blockades[id].by, shut: portShut(world, view, id) } : null,
    garrisonDue: dyn.garrisonDue && !dyn.occupation ? Math.max(0, dyn.garrisonDue - view.time) / MS_PER_HOUR : null,
    garrison: known && !dyn.occupation && !view.realms?.[dyn.owner]?.upkeepUnpaid ? garrisonRecovery(rules, world, view, id) : null,
    battle: battleInfo(id, { world, rules, view }),
    lords: Object.values(view.characters ?? {})
      .filter((c) => c.location === id && !c.armyId && !c.travel && c.status === "free")
      .map((c) => characterInfo(rules, c)),
    // Its forts on the coast (D-222).
    shores: Object.entries(view.provinces?.[id]?.borderForts ?? {}).filter(([to]) => isSea(world, to)).map(([to, { level }]) => ({ name: placeName(world, to), fort: fortWords(to, level) })),
    neighbors: geo.neighbors.map((n) => {
      const o = ownerOf(world, view.provinces?.[n.id]?.owner);
      // Its own fort towards that neighbour, and whether anyone is seen in it (D-208).
      const level = view.provinces?.[id]?.borderForts?.[n.id]?.level ?? 0;
      const fort = level ? fortWords(n.id, level) : "";
      return { id: n.id, fort, name: world.provinces[n.id].name, link: n.link, km: n.km, ownerName: o?.name ?? null, ownerColor: o?.color ?? null };
    }),
  };
}

const num = (n) => wholeNumber(Math.round(n));
/** Days of food to one decimal, without a trailing ".0". */
const days = (d) => String(Math.round(d * 10) / 10);
const pct = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const swatch = (color) => `<span class="swatch"${COLOR_RE.test(color ?? "") ? ` style="background:${color}"` : ""}></span>`;
const meter = (value, kind) => `<span class="meter ${kind}"><span style="width:${value.toFixed(1)}%"></span></span>`;
const row = (name, value) => `<dt>${esc(name)}</dt><dd>${value}</dd>`;

const perHour = (n) => `${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(1)}`;

/** The four numbers that are always in view: morale, gold, fort and victory points. */
function keyNumbersHtml(p) {
  const walls = p.fort && p.fort.hp !== null ? pct(p.fort.hp, p.fort.maxHp) : null;
  const mood = p.morale === null ? "" : p.morale >= 60 ? "good" : p.morale >= 35 ? "warn" : "bad";
  const cell = (value, name, tip, cls = "") => `<div data-tip="${esc(tip)}"><dt>${name}</dt><dd${cls ? ` class="${cls}"` : ""}>${value}</dd></div>`;
  return `<dl class="key-numbers">${cell(p.morale === null ? "?" : `${num(p.morale)}%`, "Morale", `morale:${p.id}`, mood)}${
    cell(p.production ? perHour(p.production.gold) : "?", "Gold / h", `output:${p.id}:gold`)}${
    cell(p.fort ? `Level ${p.fort.level}` : "None", walls === null ? "Fort" : `Fort · ${num(walls)}%`, `fort:${p.id}`, walls !== null && walls < 50 ? "bad" : "")}${
    cell(num(p.vp), "VP", "vp:")}</dl>`;
}

function productionSection(p) {
  if (!p.production) return "";
  return `<section><h3>Produces per hour</h3><ul class="plain yields">${RESOURCES.map((r) =>
    `<li data-tip="output:${esc(p.id)}:${r}">${resourceIcon(r)}<span class="sr-only">${esc(label(r))} </span>${perHour(p.production[r] ?? 0)}</li>`).join("")}</ul></section>`;
}

/** How many of the player's companies the land feeds, how many are here, and what the weather does. */
function revoltSection(p) {
  if (!p.revolt) return "";
  const text = riskText({ chance: p.revolt.chance, hours: (p.revolt.nextAt - p.time) / MS_PER_HOUR });
  return `<section><h3>Unrest</h3><p class="blocked">${text}</p><p class="muted">Morale is low and your realm is in a succession crisis. A field army standing in the city prevents a revolt.</p></section>`;
}

function supplySection(p) {
  const s = p.supply;
  if (!s) return "";
  const lines = [
    s.used > 0 ? `Your armies here need ${fmtSupply(s.used)}${meter(pct(s.used, s.limit), s.over > 0 ? "strength" : "morale")}` : "",
    s.over > 0 ? `<span class="warn">${icon("warning")} ${s.parts.forage < 1 ? "The land is being eaten bare" : "Too many"}: they lose strength</span>` : "",
    s.fedMs !== null ? `Their food here lasts ${fedText(s.fedMs)}` : "",
    !s.own && s.used === 0 && s.parts.forage < 1 ? "Eaten bare by your armies, recovering" : "",
    s.weatherMax > 0 ? `<span class="warn">${icon("warning")} ${s.weatherMin > 0 ? "Harsh weather" : "Summer heat"}: ${s.weatherMin > 0 ? "armies here lose" : "heavy units here lose"} ${dayPct(s.weatherMin || s.weatherMax)} strength a day</span>` : "",
  ].filter(Boolean).map((l) => `<br>${l}`).join("");
  return `<section><h3>Supply</h3><p data-tip="supply:${esc(p.id)}">Feeds <strong>${fmtSupply(s.limit)}</strong> of your companies${lines}</p></section>`;
}

function holdSection(p) {
  const fort = p.fort
    ? p.fort.hp === null ? `${esc(p.fort.name)}<br><span class="muted">Walls, food and garrison unknown</span>` : `${esc(p.fort.name)}<br>Walls ${num(p.fort.hp)} / ${num(p.fort.maxHp)}${meter(pct(p.fort.hp, p.fort.maxHp), "walls")}Food ${days(p.fort.food)} / ${days(p.fort.foodMax)} days`
    : "None";
  const buildings = p.buildings === null ? `<span class="muted">Unknown</span>` : p.buildings.length
    ? p.buildings.map((b) => `<span class="unit" data-tip="building:${esc(b.id)}:${b.level}">${buildingIcon(b.id)}${esc(b.name)} ${b.level}</span>`).join(" ")
    : "None";
  return `<section><h3>Holding</h3><dl>
${row("Fort", fort)}
${row("Buildings", buildings)}
</dl></section>`;
}

function landSection(p) {
  return `<section><h3>Land</h3><dl>
${p.seat ? row("Seat", esc(p.seat)) : ""}
${row("Terrain", esc([p.terrain, ...p.features].map(label).join(", ")))}
${row("Climate", esc(label(p.climate)))}
${row("Main resource", `${resourceIcon(p.resource)} ${esc(label(p.resource))}`)}
${row("Culture", esc(label(p.culture)))}
</dl></section>`;
}

/** Armies that were here when the player last saw them. */
function lastSeenSection(p) {
  if (!p.lastSeen.length) return "";
  return `<section><h3>Last seen</h3><ul class="plain cards">${p.lastSeen.map((s) => `<li><strong>${esc(s.name)}</strong> · ${esc(s.ownerName)}<br>${icon("eye")} ${esc(s.size)} <span class="muted">· ${esc(s.place)}, ${esc(s.ago)}</span></li>`).join("")}</ul></section>`;
}

/** Hostile ships close its Port (D-195). */
const blockadeSection = (p) => (p.blockade ? `<section><p>${icon("anchor")} ${p.blockade.shut ? "Port closed" : "Port closed on one side"} by ${esc(p.blockade.by)}. <span class="muted">${p.blockade.shut ? "No goods pass, and it earns no dues." : "Goods still pass on the other side."}</span></p></section>` : "");

function troopsSection(p) {
  const due = p.garrisonDue === null ? "" : `<section><p>${icon("castle")} No garrison. <span class="muted">A new one comes in about ${roughHours(p.garrisonDue)}, if it stays quiet here, and then grows.</span></p></section>`;
  if (!p.armies.length && !p.lords.length) return `${lastSeenSection(p)}${sightHtml(p.sight)}${due}<section><p class="muted">No troops seen here now.</p></section>`;
  const armies = p.armies.map((a) => `<li>${a.role === "garrison" ? "" : `<button type="button" class="btn btn-secondary pick-army" data-pick-army="${esc(a.id)}">Select</button>`}<strong>${a.role === "garrison" ? "Garrison" : esc(armyName(a))}</strong> · ${esc(a.ownerName)}${a.roadTo ? ` <span class="muted">· on the road to ${esc(a.roadToName)}</span>` : ""}
<br>${a.rough ? `${icon("eye")} ${esc(a.rough)} <span class="muted">· too far away to count</span>` : a.units.map((u) => `<span class="unit" data-tip="unit:${esc(u.id)}">${u.icon}${esc(u.name)} ${countText(u.count)}</span>`).join(" ")}${a.role === "garrison" && p.garrison ? `<br><span class="muted">Recovering: full strength in about ${roughHours(p.garrison.hours)}</span>` : ""}${a.commander ? `<br>Led by ${esc(a.commander)}` : a.rough ? "" : "<br><span class=\"muted\">No commander</span>"}</li>`).join("");
  const lords = p.lords.map((c) => `<li>${characterHtml(c)}</li>`).join("");
  return `${lastSeenSection(p)}${sightHtml(p.sight)}${due}<section>${armies ? `<ul class="plain cards">${armies}</ul>` : ""}${
    lords ? `<h3>Lords here</h3><p class="muted">Their skills only count when they lead an army.</p><ul class="plain cards">${lords}</ul>` : ""}</section>`;
}

function battleSection(p) {
  const b = p.battle;
  if (!b) return "";
  const sides = b.sides.map((s) => `<li><strong>${swatch(s.color)}${esc(s.realmName)}</strong> <span class="muted">(${s.role.toLowerCase()})</span>
<br>${s.armies} ${s.armies === 1 ? "army" : "armies"}${s.companies === null ? "</li>" : ` · ${s.companies} ${s.companies === 1 ? "company" : "companies"}
<br>Strength ${num(s.strength * 100)}%${meter(pct(s.strength, 1), "strength")}<span class="muted">Breaks below ${num(s.breaksAt * 100)}%</span></li>`}`).join("");
  const when = b.round === null ? "Too far away to see how it goes" : b.round ? `Round ${b.round} fought · next round ${esc(formatGameTime(b.nextRoundAt))}` : b.fort ? `The attackers prepare the storm: first round ${esc(formatGameTime(b.nextRoundAt))}` : `First round ${esc(formatGameTime(b.nextRoundAt))}`;
  const where = b.roadToName ? `<p class="muted">On the road to ${esc(b.roadToName)}</p>` : "";
  return `<section class="battle-section"><h3>${icon("swords")} ${b.assault ? "Assault on the walls" : b.fort ? `Battle for the ${esc(b.fort.name)}` : "Battle"}</h3>${where}<p class="muted">${when}</p><ul class="plain cards">${sides}</ul></section>`;
}

function bordersSection(p) {
  const items = p.neighbors.map((n) => `<li><button type="button" class="link-btn" data-province="${esc(n.id)}">${swatch(n.ownerColor)}${esc(n.name)}</button>
<span class="muted">${n.link === "land" ? "" : `${esc(label(n.link))} · `}${num(n.km)} km${n.fort ? ` · ${esc(n.fort)}` : ""}</span></li>`).join("");
  const shores = p.shores.map((s) => `<li>${icon("anchor")} ${esc(s.name)} <span class="muted">${esc(s.fort)}</span></li>`).join("");
  return `<section><h3>Borders</h3><ul class="plain neighbors">${items}${shores}</ul></section>`;
}

/** Whole companies standing in the province. */
const companiesIn = (p) => p.armies.reduce((sum, a) => sum + a.units.reduce((n, u) => n + wholeCompanies(u.count), 0), 0);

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
 * @param {string} [opts.capture]  the occupation and capture section (ui/panels/capture.js, D-098), in the Overview
 * @param {string} [opts.alert]    what the capture section is about, plain text, for the other tabs
 * @returns {string}
 */
export function provincePanelHtml(p, { debug = false, own = false, tab = "overview", content = "", capture = "", alert = "" } = {}) {
  const owner = p.owner ? `${swatch(p.owner.color)}${esc(p.owner.name)}${p.owner.minor ? " <span class=\"muted\">(independent)</span>" : ""}` : "Unclaimed";
  const facts = [p.capital && "Capital", p.stronghold && "Stronghold", label(p.terrain), ...p.features.map(label)].filter(Boolean).map(esc).join(" · ");
  const talk = p.owner && !own && !p.owner.minor ? ` <button type="button" class="btn btn-secondary talk" data-go="realm:${esc(p.owner.id)}">Diplomacy</button>` : "";
  const below = `<p class="sub">${owner}${talk}</p><p class="muted">${facts}</p>${debug ? `<p class="muted debug-id">${esc(p.id)}</p>` : ""}`;
  const urgent = p.battle ? "Battle here" : alert;
  const body = tab === "overview"
    ? `${battleSection(p)}${revoltSection(p)}${blockadeSection(p)}${capture}${sightHtml(p.sight)}${productionSection(p)}${supplySection(p)}${holdSection(p)}${landSection(p)}${bordersSection(p)}`
    : tab === "troops" ? troopsSection(p) : content;
  return `<div class="province-head">${windowHead({ titleId: "panel-title", title: p.name, below, closeLabel: "Close the province window" })}
${keyNumbersHtml(p)}</div>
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
export function provinceTooltipHtml(p, { hover = true } = {}) {
  const owner = p.owner ? `${swatch(p.owner.color)}${esc(p.owner.name)}` : "Unclaimed";
  const marks = [p.capital && "Capital", p.stronghold && "Stronghold"].filter(Boolean).join(" · ");
  const land = [label(p.terrain), label(p.resource), ...p.features.map(label)].map(esc).join(" · ");
  const hold = [p.morale === null ? null : `Morale ${num(p.morale)}%`, `Fort: ${p.fort ? esc(p.fort.name) : "none"}`]
    .filter(Boolean).join(" · ");
  const units = companiesIn(p);
  const far = p.armies.map((a) => a.rough).filter(Boolean);
  const troops = far.length ? `Troops: ${far.map((t, i) => (i ? t.toLowerCase() : t)).map(esc).join(", ")}` : p.sight?.blind ? `<span class="muted">${p.sight.level === "none" ? "Out of sight: armies there are hidden" : "Armies there would be hidden"}</span>` : units ? `Troops: ${num(units)} ${units === 1 ? "company" : "companies"}` : "No troops seen";
  const battle = p.battle ? `<br><strong class="fight">${icon("swords")} Battle: ${p.battle.sides.map((s) => esc(s.realmName)).join(" vs ")}</strong>` : "";
  return `<strong>${esc(p.name)}</strong>${marks ? ` <span class="muted">${marks}</span>` : ""}
<br>${owner}
<br>${land}
<br>${hold}${p.buildings?.length ? `
<br><span class="tip-buildings">${p.buildings.map((b) => `<span class="unit">${buildingIcon(b.id)}${esc(b.name)} ${b.level}</span>`).join(" ")}</span>` : ""}${p.supply ? `
<br>${supplyLine(p.supply)}` : ""}
<br>${troops}${p.lastSeen.map((s) => `<br><span class="muted">Last seen ${esc(s.ago)}:</span> ${esc(s.size)} of ${esc(s.ownerName)}`).join("")}${battle}${hover ? `
<br><span class="muted">Click for details</span>` : ""}`;
}
