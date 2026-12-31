// Occupation and capture in the province panel (M5, GDD §7, §14, D-098): who holds the city and
// how long until the province falls, a raid on its countryside (D-099), production penalties still
// running, and, for a province the player has just taken, the Occupy / Pillage / Raze choice with
// its loot and penalties.
// Pure functions of the visible state; the outcome numbers come from the engine (captureOutcome),
// never from a separate estimate.

import { UNREST } from "../../engine/morale.js";
import { infoHtml } from "../parts/info.js";
import { icon, realmShield } from "../parts/icons.js";
import { coastPlunder, occupationStatus, captureOutcome, raidStatus, siegeStatus, forecastSally, foodMaxDays, siegeHunger } from "../../engine/index.js";
import { formatGameTime, rounded } from "../format.js";
import { esc, label } from "../html.js";
import { forecastHtml, forecastInfo } from "./forecast.js";

const COLOR_RE = /^#[0-9a-f]{6}$/i;
const SOURCE = { captured: "Captured", pillage: "Pillaged", raze: "Razed", raid: "Raided" };
const OPTION_TEXT = {
  occupy: "Keep the province intact.",
  pillage: "Loot it to pay for the war.",
  raze: "Deny it to an enemy you expect to retake it.",
};

/**
 * @param {string} pid
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @returns {null|{occupation: null|object, penalties: {source: string, pct: number, until: number}[], choice: null|object}}
 */
export function captureInfo(pid, { world, engine, state, playerId }) {
  const prov = state.provinces[pid];
  if (!prov) return null;
  const { rules } = engine;
  const status = occupationStatus(rules, world, state, pid);
  const realm = status && world.realms[status.realm];
  const occupation = status && {
    ...status,
    realmName: realm?.name ?? status.realm,
    color: COLOR_RE.test(realm?.color ?? "") ? realm.color : "#888888",
    mine: status.realm === state.players[playerId]?.realmId,
    joined: status.realms.includes(state.players[playerId]?.realmId),
    allies: status.realms.filter((r) => r !== status.realm).map((r) => world.realms[r]?.name ?? r),
    siege: siegeStatus(rules, world, state, pid),
    byShip: siegeHunger(rules, world, state, pid) < 1,
    foodMax: foodMaxDays(rules.buildings, prov.fortLevel, prov.buildings),
    sally: prov.owner === state.players[playerId]?.realmId ? sallyInfo(pid, { world, engine, state, playerId }) : null,
  };
  const siegeSeen = !status && prov.occupation ? world.realms[prov.occupation.realm]?.name ?? prov.occupation.realm : null; // from a distance (D-136)
  const penalties = (prov.penalties ?? []).filter((p) => p.until > state.time);
  const rs = raidStatus(rules, state, pid);
  const raider = rs && world.realms[rs.realm];
  const raid = rs && {
    ...rs,
    realmName: raider?.name ?? rs.realm,
    color: COLOR_RE.test(raider?.color ?? "") ? raider.color : "#888888",
    mine: rs.realm === state.players[playerId]?.realmId,
    def: rules.buildings.raiding,
  };
  const myRealm = state.players[playerId]?.realmId;
  const sea = coastPlunder(rules, world, state, pid);
  const plunder = sea.takers.length ? { pct: Math.round(sea.share * 1000) / 10, by: [...new Set(sea.takers.map((t) => world.realms[t.fleet.owner]?.name ?? t.fleet.owner))], mine: prov.owner === myRealm } : null;
  const c = prov.captureChoice;
  const choice = c && c.realm === myRealm && prov.owner === myRealm && c.until > state.time
    ? {
      until: c.until,
      options: Object.keys(rules.buildings.capture.options).map((id) => {
        const out = captureOutcome(rules, world.provinces[pid], prov, id);
        const def = rules.buildings.capture.options[id];
        const blocked = engine.checkOrder(state, { orderId: "preview", playerId, issuedAt: state.time, type: "CaptureChoice", payload: { provinceId: pid, option: id } }, state.time);
        return { id, name: label(id), def, out, blocked: blocked ? blocked.reason : null };
      }),
    }
    : null;
  if (!occupation && !siegeSeen && !raid && !plunder && !penalties.length && !choice) return null;
  return { occupation, siegeSeen, raid, plunder, penalties, choice };
}

/** The garrison's sally (D-125): what to expect and whether it can go now. Null without a garrison under siege. */
function sallyInfo(pid, { world, engine, state, playerId }) {
  const f = forecastSally(engine.rules, world, state, pid);
  if (!f) return null;
  const no = engine.checkOrder(state, { orderId: "preview", playerId, issuedAt: state.time, type: "Sally", payload: { provinceId: pid } }, state.time);
  return { forecast: forecastInfo(f, { world, state, rules: engine.rules }), blocked: no?.reason ?? "" };
}

/** "1 day", "2.5 days". */
export const daysText = (d) => { const v = Math.round(d * 10) / 10; return `${v} ${v === 1 ? "day" : "days"}`; };
/** Signed change with a real minus sign: "−20", "+5". */
const signed = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
const lootText = (loot) => {
  const parts = Object.entries(loot).filter(([, v]) => v >= 0.5).map(([r, v]) => `${rounded(v)} ${esc(r)}`);
  return parts.length ? parts.join(" · ") : "nothing to loot";
};

function occupationHtml(o) {
  const who = `${realmShield(o.color)}${esc(o.realmName)}${o.allies.length ? ` with ${esc(o.allies.join(" and "))}` : ""}`;
  if (o.phase === "holding") {
    return `<p><strong>Occupied by ${who}</strong></p>
<p class="muted">No garrison left. ${o.mine ? "Yours" : "Taken"} ${esc(formatGameTime(o.captureAt))} if ${o.mine ? "your army still holds" : "it still holds"} the city.</p>`;
  }
  const w = o.siege;
  const wallPct = w ? Math.ceil((w.hp / w.fullHp) * 100) : 0;
  const walls = !w || w.breached || w.breachAt === null ? "" : `Walls breached about ${esc(formatGameTime(w.breachAt))}. `;
  const bar = (name, pct, kind, text) => `<div class="siege-bar"><span>${name}</span><span class="meter ${kind}" role="img" aria-label="${name} ${Math.round(pct)}%"><span style="width:${Math.min(100, pct).toFixed(1)}%"></span></span><span class="siege-left">${text}</span></div>`;
  const bars = (o.phase === "starving" ? bar("Garrison", 100 - o.starvedPct, "strength", `starving, ${rounded(100 - o.starvedPct)}%`) : bar("Food", o.foodMax > 0 ? (o.food / o.foodMax) * 100 : 0, "food", daysText(o.foodLasts))) + (w ? bar("Walls", wallPct, "walls", w.breached ? "breached" : `${wallPct}%`) : "");
  return `<p><strong>Besieged by ${who}</strong></p>
${bars}<p class="muted">${walls}Falls about ${esc(formatGameTime(o.captureAt))}${infoHtml(`If the blockade holds.${o.joined ? " Select your army there to bombard or storm it." : ""}`)}${o.byShip ? ` Fed by ship${infoHtml("Ships bring food into its open Port, so it lasts longer; a fleet that blockades the Port would stop that.")}` : ""}</p>`;
}

function sallyHtml(s, notice) {
  if (!s) return "";
  return `<h4>Sally out${infoHtml("The garrison attacks everyone in the siege camp for one hour. Best against siege engines with few troops to guard them.")}</h4>
${s.blocked ? "" : forecastHtml(s.forecast, { full: true })}${s.blocked || notice ? `<p class="blocked"${notice ? ` role="alert"` : ""}>${esc(s.blocked || notice)}.</p>` : ""}
<button type="button" class="btn btn-danger" data-sally${s.blocked ? " disabled" : ""}>${icon("swords")} Sally out</button>`;
}

function raidHtml(r) {
  const who = `${realmShield(r.color)}${esc(r.realmName)}`;
  const d = r.def;
  return `<p><strong>Raided by ${who}</strong></p>
<p class="muted">Taken so far: ${lootText(r.loot)}. Next: morale ${signed(d.moraleChangePerStep)} about ${esc(formatGameTime(r.nextMoraleAt))}, a building level about ${esc(formatGameTime(r.nextBuildingAt))}.${infoHtml(`Morale can't recover and nothing can be built until ${rounded(d.penaltyLastsHoursAfter)} h after the raid.`)}</p>`;
}

/** What fleets carry off from this coast (D-206). */
function plunderHtml(p) {
  return `<p><strong>${esc(p.by.join(" and "))} ${p.by.length === 1 ? "plunders" : "plunder"} this coast</strong></p>
<p class="muted">They take ${p.pct}% of its output${infoHtml(`Everything except manpower.${p.mine ? " A fleet of yours on guard in that sea would fight them." : ""}`)}</p>`;
}

function penaltiesHtml(list) {
  if (!list.length) return "";
  return `<p class="muted">${list.map((p) => (p.source === UNREST ? `Stirred up by an agent: morale doesn't recover until ${esc(formatGameTime(p.until))}` : `${esc(SOURCE[p.source] ?? label(p.source))}: output −${rounded(p.pct * 100)}% until ${esc(formatGameTime(p.until))}`)).join("<br>")}</p>`;
}

function optionHtml(o) {
  const d = o.def;
  const facts = o.id === "occupy" ? "No loot, no damage." : [
    `Loot: ${lootText(o.out.loot)}`,
    d.buildingLevelsLost === "all" ? "every building destroyed" : `buildings −${d.buildingLevelsLost} level`,
    d.fortLevelsLost ? `fort −${d.fortLevelsLost} level` : null,
    `morale ${signed(d.moraleChange)}`,
    `output −${rounded(d.productionPenaltyPct * 100)}% for ${rounded(d.penaltyHours)} h`,
  ].filter(Boolean).join(" · ");
  return `<li class="build-option"><div class="build-text"><strong>${esc(o.name)}</strong> <span class="muted">${esc(OPTION_TEXT[o.id] ?? "")}</span>
<br><span class="muted">${facts}</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn${o.id === "occupy" ? "" : " btn-danger"}" data-capture="${esc(o.id)}"${o.blocked ? " disabled" : ""} aria-label="${esc(o.name)} this province">${esc(o.name)}</button></li>`;
}

/**
 * The capture section's HTML (empty string when there is nothing to show). Choice buttons carry
 * data-capture="<option>", the sally's data-sally.
 * @param {ReturnType<typeof captureInfo>} c
 * @param {string} [notice]
 */
export function captureSectionHtml(c, notice = "") {
  if (!c) return "";
  const head = c.occupation ? (c.occupation.phase === "holding" ? ["flag", "Occupied"] : ["castle", "Siege"])
    : c.raid ? ["flame", "Raid"] : c.choice ? ["flag", "Captured"] : c.plunder ? ["ship", "Raiders at sea"]
      : c.penalties.length && c.penalties.every((p) => p.source === UNREST) ? ["heart", "Stirred up"]
        : c.penalties.every((p) => p.source === "raid") ? ["flame", "After the raid"] : ["flag", "After the capture"];
  const choice = c.choice
    ? `<h4>Choose before ${esc(formatGameTime(c.choice.until))} <span class="muted">(Occupy if you don't)</span></h4>
${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
<ul class="plain cards build-list">${c.choice.options.map(optionHtml).join("")}</ul>`
    : "";
  return `<section class="capture-section" id="capture-section"><h3>${icon(head[0])} ${head[1]}</h3>
${c.occupation ? occupationHtml(c.occupation) + sallyHtml(c.occupation.sally, notice) : ""}${c.raid ? raidHtml(c.raid) : ""}${c.plunder ? plunderHtml(c.plunder) : ""}${penaltiesHtml(c.penalties)}${choice}</section>`;
}

/** The most pressing thing here in a few words, for the other tabs of the window, or "". Plain text. */
export function captureAlert(c) {
  if (!c) return "";
  if (c.choice) return "Occupy, pillage or raze: your choice";
  if (c.occupation) return `${c.occupation.phase === "holding" ? "Occupied" : "Besieged"} by ${c.occupation.realmName}`;
  if (c.siegeSeen) return `Besieged by ${c.siegeSeen}`;
  return c.raid ? `Raided by ${c.raid.realmName}` : c.plunder ? `Plundered from the sea by ${c.plunder.by.join(" and ")}` : "";
}

/** One line for the hover tooltip, or "". */
export function captureTooltipHtml(c) {
  if (!c) return "";
  const o = c.occupation;
  const occ = o ? `<br><strong class="fight">${o.phase === "holding" ? `${icon("flag")} Occupied` : `${icon("castle")} Besieged`} by ${esc(o.realmName)}</strong>` : "";
  const far = c.siegeSeen ? `<br><strong class="fight">${icon("castle")} Besieged by ${esc(c.siegeSeen)}</strong>` : "";
  const raid = c.raid ? `<br><strong class="fight">${icon("flame")} Raided by ${esc(c.raid.realmName)}</strong>` : "";
  const sea = c.plunder ? `<br><strong class="fight">${icon("ship")} Plundered from the sea by ${esc(c.plunder.by.join(" and "))}</strong>` : "";
  const w = o?.siege;
  const facts = w ? `<br>${o.phase === "starving" ? "Garrison starving" : `Food for ${daysText(o.foodLasts)}`} · ${w.breached ? "walls breached" : `walls ${Math.ceil((w.hp / w.fullHp) * 100)}%`}` : "";
  return occ + facts + far + raid + sea;
}
