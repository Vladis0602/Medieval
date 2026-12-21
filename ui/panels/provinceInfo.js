// Province panel: what the player can learn about one province. Pure (no DOM): provinceInfo()
// gathers the facts from the static world, the rules and the visible state; provincePanelHtml()
// turns them into the panel's HTML. ui/panels/provincePanel.js puts it on the page.
//
// Only what the engine already knows is shown. Production, supply limit, levy pool and building
// slots arrive with their engine formulas (M4, M5): the panel never estimates them itself.

import { fortHp } from "../../engine/combat.js";
import { foodMaxDays } from "../../engine/forts.js";
import { countText, wholeCompanies } from "../map/armies.js";
import { battleInfo } from "./battle.js";
import { formatGameTime } from "../format.js";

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
 * @property {{level: number, name: string, hp: number, maxHp: number, food: number, foodMax: number}|null} fort  food in days
 * @property {{id: string, name: string, level: number}[]} buildings
 * @property {{id: string, owner: string, ownerName: string, role: string, commander: string|null, units: {id: string, name: string, count: number}[]}[]} armies
 * @property {{id: string, name: string, role: string}[]} lords   characters here who lead no army
 * @property {ReturnType<typeof battleInfo>} battle   the battle under way here, or null
 * @property {{id: string, name: string, link: string, km: number, ownerName: string|null, ownerColor: string|null}[]} neighbors
 */

/** "middle_eastern" → "Middle eastern". */
export const label = (id) => {
  const s = String(id).replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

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
      roadToName: a.road ? world.provinces[roadOther(a)]?.name ?? roadOther(a) : null,
      commander: a.commanderId ? (view.characters?.[a.commanderId]?.name ?? "Unnamed commander") : null,
      units: Object.entries(a.units).map(([uid, count]) => ({ id: uid, name: rules.units[uid]?.name ?? label(uid), count })),
    }));
}

/**
 * Everything the panel shows about a province, or null for an unknown id.
 * @param {string} id
 * @param {{world: import("../../engine/world.js").World, rules: import("../../engine/rules.js").Rules, view: any}} ctx
 *   `view` is the state the player may see (visibleState from M9).
 * @returns {ProvinceInfo|null}
 */
export function provinceInfo(id, { world, rules, view }) {
  const geo = world.provinces[id];
  if (!geo) return null;
  const dyn = view.provinces?.[id] ?? null;
  const owner = ownerOf(world, dyn?.owner);
  const level = dyn?.fortLevel ?? 0;
  const buildingDefs = rules.data.buildings.buildings;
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
    fort: level > 0
      ? {
        level, name: rules.fortLevels[level - 1]?.name ?? `Level ${level}`, hp: dyn.fortHp ?? 0, maxHp: fortHp(rules, level, geo.terrain),
        food: dyn.food ?? 0, foodMax: foodMaxDays(rules.buildings, level, dyn.buildings ?? {}),
      }
      : null,
    buildings: Object.entries(dyn?.buildings ?? {})
      .filter(([, lvl]) => lvl > 0)
      .map(([bid, lvl]) => ({ id: bid, name: buildingDefs[bid]?.name ?? label(bid), level: lvl })),
    armies: armiesIn(id, { rules, view, world }),
    battle: battleInfo(id, { world, rules, view }),
    lords: Object.values(view.characters ?? {})
      .filter((c) => c.location === id && !c.armyId && c.status === "free")
      .map((c) => ({ id: c.id, name: c.name ?? "Unnamed", role: c.role })),
    neighbors: geo.neighbors.map((n) => {
      const o = ownerOf(world, view.provinces?.[n.id]?.owner);
      return { id: n.id, name: world.provinces[n.id].name, link: n.link, km: n.km, ownerName: o?.name ?? null, ownerColor: o?.color ?? null };
    }),
  };
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Escape text for HTML (all names come from data files, but never trust them as markup). */
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

const num = (n) => Math.round(n).toLocaleString("en-US");
/** Days of food to one decimal, without a trailing ".0". */
const days = (d) => String(Math.round(d * 10) / 10);
const pct = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const swatch = (color) => `<span class="swatch"${COLOR_RE.test(color ?? "") ? ` style="background:${color}"` : ""}></span>`;
const meter = (value, kind) => `<span class="meter ${kind}"><span style="width:${value.toFixed(1)}%"></span></span>`;
const row = (name, value) => `<dt>${esc(name)}</dt><dd>${value}</dd>`;

function landSection(p) {
  return `<section><h3>Land</h3><dl>
${row("Terrain", esc(label(p.terrain)))}
${row("Climate", esc(label(p.climate)))}
${row("Main resource", esc(label(p.resource)))}
${row("Features", p.features.length ? esc(p.features.map(label).join(", ")) : "None")}
${row("Culture", esc(label(p.culture)))}
</dl></section>`;
}

function holdSection(p) {
  const morale = p.morale === null ? "Unknown" : `${num(p.morale)}%${meter(pct(p.morale, 100), "morale")}`;
  const fort = p.fort
    ? `${esc(p.fort.name)} (level ${p.fort.level})<br>Walls ${num(p.fort.hp)} / ${num(p.fort.maxHp)}${meter(pct(p.fort.hp, p.fort.maxHp), "walls")}
<br>Food ${days(p.fort.food)} / ${days(p.fort.foodMax)} days`
    : "None";
  const buildings = p.buildings.length
    ? `<ul class="plain">${p.buildings.map((b) => `<li>${esc(b.name)}${b.level > 1 ? ` (level ${b.level})` : ""}</li>`).join("")}</ul>`
    : "None";
  return `<section><h3>Holding</h3><dl>
${row("Morale", morale)}
${row("Victory points", num(p.vp))}
${row("Fort", fort)}
${row("Buildings", buildings)}
</dl></section>`;
}

function troopsSection(p) {
  if (!p.armies.length && !p.lords.length) return `<section><h3>Troops here</h3><p class="muted">None seen.</p></section>`;
  const armies = p.armies.map((a) => `<li><strong>${a.role === "garrison" ? "Garrison" : "Army"}</strong> · ${esc(a.ownerName)}${a.roadTo ? ` <span class="muted">· on the road to ${esc(a.roadToName)}</span>` : ""}
<br>${a.units.map((u) => `${esc(u.name)} ${countText(u.count)}`).join(", ")}${a.commander ? `<br>Led by ${esc(a.commander)}` : "<br><span class=\"muted\">No commander</span>"}</li>`).join("");
  const lords = p.lords.map((c) => `<li>${esc(c.name)} <span class="muted">(${esc(label(c.role))})</span></li>`).join("");
  return `<section><h3>Troops here</h3><ul class="plain cards">${armies}${lords}</ul></section>`;
}

function battleSection(p) {
  const b = p.battle;
  if (!b) return "";
  const sides = b.sides.map((s) => `<li><strong>${swatch(s.color)}${esc(s.realmName)}</strong> <span class="muted">(${s.role.toLowerCase()})</span>
<br>${s.armies} ${s.armies === 1 ? "army" : "armies"} · ${s.companies} ${s.companies === 1 ? "company" : "companies"}
<br>Strength ${num(s.strength * 100)}%${meter(pct(s.strength, 1), "strength")}<span class="muted">Breaks below ${num(s.breaksAt * 100)}%</span></li>`).join("");
  const when = b.round ? `Round ${b.round} fought · next round ${esc(formatGameTime(b.nextRoundAt))}` : `First round ${esc(formatGameTime(b.nextRoundAt))}`;
  const where = b.roadToName ? `<p class="muted">On the road to ${esc(b.roadToName)}</p>` : "";
  return `<section class="battle-section"><h3>⚔ Battle</h3>${where}<p class="muted">${when}</p><ul class="plain cards">${sides}</ul></section>`;
}

function bordersSection(p) {
  const items = p.neighbors.map((n) => `<li><button type="button" class="link-btn" data-province="${esc(n.id)}">${swatch(n.ownerColor)}${esc(n.name)}</button>
<span class="muted">${n.link === "land" ? "" : `${esc(label(n.link))} · `}${num(n.km)} km</span></li>`).join("");
  return `<section><h3>Borders</h3><ul class="plain neighbors">${items}</ul></section>`;
}

/**
 * The panel's HTML. Neighbour buttons carry data-province; the close button data-close.
 * @param {ProvinceInfo} p
 * @param {{debug?: boolean, build?: string, top?: string, capture?: string}} [opts]  debug shows the province id; build is the Build
 *   section's HTML (ui/panels/build.js) for the player's own provinces; top the selected army's section; capture the
 *   occupation and capture section (ui/panels/capture.js, D-098)
 * @returns {string}
 */
export function provincePanelHtml(p, { debug = false, build = "", top = "", capture = "" } = {}) {
  const badges = [p.capital && "Capital", p.stronghold && "Stronghold"].filter(Boolean)
    .map((b) => `<span class="badge">${b}</span>`).join("");
  const owner = p.owner ? `${swatch(p.owner.color)}${esc(p.owner.name)}${p.owner.minor ? " <span class=\"muted\">(independent)</span>" : ""}` : "Unclaimed";
  return `<header class="panel-head">
<div><h2 id="panel-title">${esc(p.name)}</h2>
<p class="sub">${p.seat ? `Seat: ${esc(p.seat)} · ` : ""}${owner}</p>
${badges ? `<p class="badges">${badges}</p>` : ""}${debug ? `<p class="muted debug-id">${esc(p.id)}</p>` : ""}</div>
<button type="button" class="close-btn" data-close aria-label="Close the province panel" title="Close (Esc)">×</button>
</header>
${top}
${battleSection(p)}
${capture}
${landSection(p)}
${holdSection(p)}
${build}
${troopsSection(p)}
${bordersSection(p)}
<p class="muted later">Production, supply limit and levy pool come with supply (M5) and levies (M6).</p>`;
}

/**
 * Short summary for the PC hover tooltip (GDD §21). Everything in it is also in the panel, so
 * touch screens, which have no hover, lose nothing.
 * @param {ProvinceInfo} p
 * @returns {string}
 */
export function provinceTooltipHtml(p) {
  const owner = p.owner ? `${swatch(p.owner.color)}${esc(p.owner.name)}` : "Unclaimed";
  const marks = [p.capital && "Capital", p.stronghold && "Stronghold"].filter(Boolean).join(" · ");
  const land = [label(p.terrain), label(p.resource), ...p.features.map(label)].map(esc).join(" · ");
  const hold = [p.morale === null ? null : `Morale ${num(p.morale)}%`, `Fort: ${p.fort ? esc(p.fort.name) : "none"}`]
    .filter(Boolean).join(" · ");
  const units = p.armies.reduce((sum, a) => sum + a.units.reduce((s, u) => s + wholeCompanies(u.count), 0), 0);
  const troops = units ? `Troops: ${num(units)} ${units === 1 ? "company" : "companies"}` : "No troops seen";
  const battle = p.battle ? `<br><strong class="fight">⚔ Battle: ${p.battle.sides.map((s) => esc(s.realmName)).join(" vs ")}</strong>` : "";
  return `<strong>${esc(p.name)}</strong>${marks ? ` <span class="muted">${marks}</span>` : ""}
<br>${owner}
<br>${land}
<br>${hold}
<br>${troops}${battle}
<br><span class="muted">Click for details</span>`;
}
