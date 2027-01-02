// The court's agents (D-306): the Agents page of the realm, and the buttons that send one: a scout in the window of
// a foreign province, a shadow in the bar of a foreign army, a survey beside a realm at Diplomacy, and sabotage
// against an enemy's province (D-307), folded below its scout. The chances come
// from the engine (missionOdds), worked out from what the player can see. Pure: no DOM.

import { agentsOf, allied, burnable, espionageOf, guardPosts, mayTarget, missionOdds } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { armyName } from "../annals.js";
import { listed, plural, rounded, shortRealmName, signed } from "../format.js";
import { esc } from "../html.js";
import { icon, realmShield } from "../parts/icons.js";
import { infoHtml } from "../parts/info.js";
import { foldHtml } from "../parts/window.js";
import { refusal } from "./refusal.js";
import { roughHours } from "./routePreview.js";

/** What the player calls each mission, on its button and once its target is known. */
const WORDS = {
  scout: { act: "Send a scout", sees: "Your scout sees everything here", busy: "A scout is on his way" },
  shadow: { act: "Shadow this army", sees: "Your agent follows it: you know its companies and where it goes", busy: "An agent is trying to join it" },
  survey: { act: "Survey the realm", sees: "", busy: "An agent is counting their stores" },
  unrest: { act: "Stir up unrest", busy: "An agent is stirring up the people" },
  spoil: { act: "Spoil the stores", busy: "An agent is after the castle's stores" },
  arson: { act: "Burn a building", busy: "An agent is about to set a fire" },
};
const RESOURCES = ["gold", "grain", "timber", "iron", "horses"];
const mine = ({ state, playerId }) => state.players[playerId].realmId;
const hoursTo = (state, at) => Math.max(0, at - state.time) / MS_PER_HOUR;

/**
 * Sending an agent somewhere: what it costs, its chances, and whether one is there already.
 * @param {string} mission  of espionage.json
 * @param {string} target
 * @param {any} ctx
 * @param {string} [building]  what arson is aimed at
 * @returns {any|null}  null where no agent is of use: in own land and with allies
 */
export function missionOffer(mission, target, ctx, building) {
  const { world, engine: { rules }, state } = ctx, me = mine(ctx);
  const M = rules.data.espionage.missions[mission];
  const victim = M.target === "province" ? state.provinces[target]?.owner : M.target === "army" ? state.armies[target]?.owner : target;
  if (!victim || victim === me || allied(state, me, victim) || state.realms[me].status !== "active") return null;
  const court = espionageOf(state, me);
  const running = Object.values(court.missions).find((m) => m.mission === mission && m.target === target);
  const sight = court.reveals.find((r) => r.mission === mission && r.target === target && r.until > state.time);
  const seen = mission === "scout" && state.sight?.[target] === "full" && !sight;
  const odds = missionOdds(rules, world, state, me, mission, target);
  if (!odds) return null;
  return {
    mission, target, gold: M.gold, hours: M.hours, sightHours: M.sightHours, text: M.text, odds, seen,
    running: running ? { id: running.id, hours: hoursTo(state, running.doneAt) } : null, sight: sight ? hoursTo(state, sight.until) : null,
    blocked: running ? "" : refusal("SendAgent", { mission, target, ...(building ? { building } : {}) }, ctx)?.reason ?? "",
  };
}

const partText = (p) => `${p.text} (${signed(p.works)}% to succeed, ${signed(p.seen)}% to be seen)`;

/** The chances in a line, with what makes them up behind the "i". */
export function oddsHtml(o) {
  const why = [...o.odds.parts.map(partText), o.odds.unknown.length ? `What you can't know could change this: ${listed(o.odds.unknown.map((t) => t.charAt(0).toLowerCase() + t.slice(1)))}.` : ""].filter(Boolean).join(" · ");
  return `<span class="spy-odds">${icon("eye")} ${o.odds.works}% to succeed · ${o.odds.seen}% to be seen</span>${infoHtml(`${o.text} It takes ${plural(o.hours, "hour", "hours")}. An agent who is seen is lost for a while, and they learn who sent him.${why ? ` · ${why}` : ""}`)}`;
}

/** The part of a window that sends an agent. @param {ReturnType<typeof missionOffer>} o @param {string} [notice]  why the last one was refused */
export function missionHtml(o, notice = "") {
  if (!o) return "";
  const w = WORDS[o.mission];
  if (o.running) return `<div class="spy-offer"><p>${icon("eye")} ${w.busy}: <strong>${roughHours(o.running.hours)}</strong></p></div>`;
  const know = o.sight === null ? "" : `<p class="good">${icon("eye")} ${w.sees}: ${roughHours(o.sight)} more</p>`;
  if (o.seen) return ""; // already in full sight
  const why = notice || o.blocked;
  return `<div class="spy-offer">${know}<button type="button" class="btn btn-secondary" data-spy="SendAgent:${o.mission}:${esc(o.target)}"${o.blocked ? " disabled" : ""}>${w.act} · ${icon("gold")}<span class="sr-only">gold </span>${o.gold}</button><p>${oddsHtml(o)}</p>${why ? `<p class="${notice ? "blocked" : "muted"}">${esc(why)}</p>` : ""}</div>`;
}

/**
 * Sabotage in a foreign province (D-307): what may be sent there at all, or null against realms at peace.
 * @returns {{unrest: any, spoil: any, arson: any, burns: {id: string, name: string, level: number}[]|null, minor: boolean}|null}  burns null: nobody knows what stands there
 */
export function harmOffer(pid, ctx) {
  const { engine: { rules }, state } = ctx, me = mine(ctx), p = state.provinces[pid];
  if (!p || p.owner === me) return null;
  const may = (m) => mayTarget(rules, state, me, m, p.owner);
  if (!["unrest", "spoil", "arson"].some(may)) return null;
  const burns = p.buildings && may("arson") ? burnable(rules, p).map((id) => ({ id, name: rules.data.buildings.buildings[id].name, level: p.buildings[id] })) : null;
  return {
    unrest: may("unrest") ? missionOffer("unrest", pid, ctx) : null, spoil: may("spoil") && p.fortLevel > 0 ? missionOffer("spoil", pid, ctx) : null,
    arson: may("arson") ? missionOffer("arson", pid, ctx, burns?.[0]?.id) : null, burns,
  };
}

const sendButton = (o, words, extra = "") => `<button type="button" class="btn btn-secondary" data-spy="SendAgent:${o.mission}:${esc(o.target)}${extra ? `:${esc(extra)}` : ""}"${o.blocked ? " disabled" : ""}>${words}</button>`;
const price = (o) => `${icon("gold")}<span class="sr-only">gold </span>${o.gold}`;

/** One kind of sabotage: its button or buttons, its chances, and why it can't be sent. */
function harmRow(o, burns) {
  if (!o) return "";
  const w = WORDS[o.mission];
  if (o.running) return `<div class="spy-offer"><p>${icon("eye")} ${w.busy}: <strong>${roughHours(o.running.hours)}</strong></p></div>`;
  const buttons = o.mission !== "arson" ? sendButton(o, `${w.act} · ${price(o)}`)
    : `<h4>${w.act} · ${price(o)}</h4>${burns?.length ? `<div class="spy-burns">${burns.map((b) => sendButton(o, `${esc(b.name)} ${b.level}`, b.id)).join("")}</div>` : ""}`;
  return `<div class="spy-offer">${buttons}<p>${oddsHtml(o)}</p>${o.blocked ? `<p class="muted">${esc(o.blocked)}</p>` : ""}</div>`;
}

/** The folded part of a foreign province's window that does harm. @param {ReturnType<typeof harmOffer>} h */
export function harmHtml(h, open) {
  return h ? foldHtml("sabotage", "Sabotage", open, `${harmRow(h.unrest)}${harmRow(h.spoil)}${harmRow(h.arson, h.burns)}<p class="muted">They always learn of the damage, but of you only if your agent is seen.</p>`) : "";
}

/** Counter-spies in an own province. @returns {{pid: string, on: boolean, gold: number, posts: number, max: number, blocked: string}} */
export function watchInfo(pid, ctx) {
  const { engine: { rules }, state } = ctx, posts = guardPosts(state, mine(ctx)), { goldPerHour, max } = rules.data.espionage.guards;
  const on = posts.includes(pid);
  return { pid, on, gold: goldPerHour, posts: posts.length, max, blocked: refusal("SetCounterSpies", { provinceId: pid, on: !on }, ctx)?.reason ?? "" };
}

const WATCH_TEXT = "Counter-spies make every agent sent here more likely to fail and to be seen. Nobody else knows where they are. They stop when your upkeep is unpaid.";
/** @param {ReturnType<typeof watchInfo>} w */
export const watchHtml = (w, notice = "") => `<section><p class="spy-watch"><span>${icon("eye")} Counter-spies: ${w.on ? "<strong>on watch</strong>" : "none"}${infoHtml(`${WATCH_TEXT} ${w.posts} of ${w.max} provinces watched.`)}</span><button type="button" class="btn btn-secondary" data-spy="SetCounterSpies:${esc(w.pid)}:${w.on ? "off" : "on"}"${w.blocked ? ` disabled data-hint="${esc(w.blocked)}"` : ""}>${w.on ? "Send them away" : `Post them · ${w.gold} gold/h`}</button></p>${notice || (w.blocked && !w.on) ? `<p class="${notice ? "blocked" : "muted"}">${esc(notice || w.blocked)}</p>` : ""}</section>`;

/** What a mission is aimed at, in words, and where its row leads. */
function targetOf({ mission, target, building }, ctx) {
  const { world, state, engine: { rules } } = ctx, kind = rules.data.espionage.missions[mission].target;
  if (kind === "province") return { name: `${building ? `${rules.data.buildings.buildings[building].name} in ` : ""}${world.provinces[target].name}`, go: `province:${target}` };
  if (kind === "realm") return { name: shortRealmName(world.realms[target].name), go: `realm:${target}` };
  const a = state.armies[target];
  return a ? { name: `${armyName(a, ctx)} (${shortRealmName(world.realms[a.owner].name)})`, go: `army:${target}` } : { name: "an army out of sight", go: "" };
}

/** The Agents page. */
export function agentsInfo(ctx) {
  const { world, engine: { rules }, state } = ctx, me = mine(ctx), court = espionageOf(state, me);
  const agents = agentsOf(rules, state, me), E = rules.data.espionage;
  const trades = (list) => list.map((t) => ({ with: shortRealmName(world.realms[t.with]?.name ?? t.with), give: Object.keys(t.give), get: Object.keys(t.get) }));
  return {
    agents: { ...agents, nextHours: agents.nextAt === null ? null : hoursTo(state, agents.nextAt) },
    missions: Object.values(court.missions).sort((a, b) => a.doneAt - b.doneAt).map((m) => ({ id: m.id, name: E.missions[m.mission].name, at: targetOf(m, ctx), hours: hoursTo(state, m.doneAt) })),
    sights: court.reveals.filter((r) => r.until > state.time).sort((a, b) => a.until - b.until).map((r) => ({ name: E.missions[r.mission].name, at: targetOf(r, ctx), hours: hoursTo(state, r.until) })),
    reports: Object.values(court.reports).sort((a, b) => b.at - a.at).map((r) => ({ realm: r.realm, name: shortRealmName(world.realms[r.realm].name), color: world.realms[r.realm].color, ago: (state.time - r.at) / MS_PER_HOUR, stocks: r.stocks, net: Object.fromEntries(RESOURCES.map((g) => [g, (r.income[g] ?? 0) - (r.upkeep[g] ?? 0)])), trades: trades(r.trades) })),
    posts: guardPosts(state, me).map((pid) => ({ pid, name: world.provinces[pid].name })), max: E.guards.max, gold: E.guards.goldPerHour, unpaid: Boolean(state.realms[me].upkeepUnpaid),
    capital: state.realms[me].capital ? { name: world.provinces[state.realms[me].capital].name, ...watchInfo(state.realms[me].capital, ctx) } : null,
  };
}

const toHtml = (at) => (at.go ? `<button type="button" class="link" data-go="${esc(at.go)}">${esc(at.name)}</button>` : esc(at.name));

function reportHtml(r) {
  const cells = RESOURCES.map((g) => `<li data-hint="${g}: in store, and gained an hour after upkeep">${icon(g)}<span class="sr-only">${g} </span><strong>${rounded(r.stocks[g] ?? 0)}</strong> <span class="${r.net[g] < 0 ? "bad" : "muted"}">${signed(r.net[g])}</span></li>`).join("");
  const trades = r.trades.length ? `<p class="muted">Trades: ${esc(r.trades.map((t) => `${listed(t.give)} for ${listed(t.get)} with ${t.with}`).join("; "))}</p>` : `<p class="muted">No trade contracts.</p>`;
  return `<li data-key="${esc(r.realm)}"><button type="button" class="link" data-go="realm:${esc(r.realm)}">${realmShield(r.color)}${esc(r.name)}</button> <span class="muted">${r.ago < 1 ? "just now" : `${roughHours(r.ago)} ago`}</span><ul class="plain spy-goods">${cells}</ul>${trades}</li>`;
}

/** @param {ReturnType<typeof agentsInfo>} a @param {{agentsNotice?: string}} [v] */
export function agentsHtml(a, { agentsNotice = "" } = {}) {
  const g = a.agents;
  const state = [g.free ? `${g.free} free` : "", g.busy ? `${g.busy} at work` : "", g.lost ? `${g.lost} lost, the next one is ready in ${roughHours(g.nextHours)}` : ""].filter(Boolean).join(" · ");
  const row = (glyph, html, act = "") => `<li class="waiting">${icon(glyph)}<div>${html}</div>${act}</li>`;
  const missions = a.missions.map((m) => row("clock", `<strong>${esc(m.name)}</strong> · ${toHtml(m.at)}<br><span class="muted">${roughHours(m.hours)} more</span>`, `<button type="button" class="btn btn-secondary" data-spy="RecallAgent:${esc(m.id)}" data-hint="He is free again at once. The gold is gone.">Recall</button>`)).join("");
  const sights = a.sights.map((s) => row("eye", `<strong>${esc(s.name)}</strong> · ${toHtml(s.at)}<br><span class="muted">You see it for ${roughHours(s.hours)} more</span>`)).join("");
  const posts = a.posts.map((p) => row("shield", toHtml({ name: p.name, go: `province:${p.pid}` }), `<button type="button" class="btn btn-secondary" data-spy="SetCounterSpies:${esc(p.pid)}:off">Send them away</button>`)).join("");
  const c = a.capital, offer = c && !c.on ? `<p><button type="button" class="btn btn-secondary" data-spy="SetCounterSpies:${esc(c.pid)}:on"${c.blocked ? " disabled" : ""}>Guard your capital, ${esc(c.name)} · ${c.gold} gold/h</button></p>${c.blocked ? `<p class="muted">${esc(c.blocked)}</p>` : ""}` : "";
  return `<div class="court agents">${agentsNotice ? `<p class="blocked" role="alert">${esc(agentsNotice)}</p>` : ""}
<section><h3>Agents <span class="muted">${state}</span>${infoHtml("Scout: the window of a foreign province. Shadow: the bar of a foreign army you see. Survey: a realm on the Diplomacy page. Sabotage: the window of an enemy's province. Nobody learns of an agent who isn't seen.")}</h3>
${missions || sights ? `<ul class="plain">${missions}${sights}</ul>` : `<p class="muted">None abroad. Send a scout from the window of a foreign province, shadow a foreign army from its bar, or survey a realm at Diplomacy.</p>`}</section>
<section><h3>Counter-spies <span class="muted">${a.posts.length} of ${a.max} provinces · ${a.posts.length * a.gold} gold/h</span>${infoHtml(WATCH_TEXT)}</h3>${a.unpaid && a.posts.length ? `<p class="warn">${icon("warning")} Your upkeep is unpaid: they don't watch.</p>` : ""}${posts ? `<ul class="plain">${posts}</ul>` : ""}${offer}</section>
<section><h3>What you know of other realms</h3>${a.reports.length ? `<ul class="plain spy-reports">${a.reports.map(reportHtml).join("")}</ul>` : `<p class="muted">No survey yet.</p>`}</section></div>`;
}

/** A data-spy button's order: "SendAgent:scout:prov_x", "SendAgent:arson:prov_x:farmland", "RecallAgent:spy_1", "SetCounterSpies:prov_x:on". */
export function agentOrder(value) {
  const [type, a, b, c] = value.split(":");
  const payload = type === "SendAgent" ? { mission: a, target: b, ...(c ? { building: c } : {}) } : type === "RecallAgent" ? { missionId: a } : { provinceId: a, on: b === "on" };
  return { type, payload, section: a === "shadow" ? "army" : "agents" }; // the bar of the army says why not
}
