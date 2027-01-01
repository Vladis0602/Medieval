// The fleet in the army bar (stage 2 of the naval layer, D-193): its ships, its task, where it goes and
// what it would meet there. Also the tooltips of fleets and seas. fleetInfo() gathers the facts,
// fleetBarHtml() words them, both pure. What is allowed comes from engine.checkOrder, and the
// forecast from the real combat code (engine/fleets.js seaForecast).

import { infoHtml } from "../parts/info.js";
import { coastsToPlunder, veterans, atWar, allied, voyageZone, cargoZone, hulls, portsToClose, fleetRoute, fleetSpeed, fleetsIn, isZone, sameSpot, portLain, onSide, placeName, raidShare, raidVictim, seaBattleOf, seaForecast, shipCount, shipsOf } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, NO_COLOR, hexColor } from "../html.js";
import { aimLineHtml, messagesHtml } from "../parts/aimBar.js";
import { icon, shipPicture } from "../parts/icons.js";
import { countText, wholeCompanies } from "../map/armies.js";
import { fleetName, shipsIn } from "../map/fleets.js";
import { arrivalText, roughHours } from "./routePreview.js";
import { passNoteHtml, rosterCards, rosterHtml } from "../parts/unitCard.js";
import { formatGameTime, listed, plural, percent } from "../format.js";

const shipsText = (n) => plural(n, "ship", "ships");
/** "the North Sea", or "Zara". */
const the = (world, place) => (isZone(world, place) ? `the ${placeName(world, place)}` : placeName(world, place));

/** Where a fleet goes, by name: a place, or a point of a way (D-301): "North Sea, off Zara". */
export const goalName = (world, place, lane = null) => `${placeName(world, place)}${!lane ? "" : isZone(world, lane.to) ? `, towards the ${placeName(world, lane.to)}` : `, off ${placeName(world, lane.to)}`}`;
const theGoal = (world, place, lane = null) => `${isZone(world, place) ? "the " : ""}${goalName(world, place, lane)}`;
/** Where one under way ends, as goalName() takes it. @returns {[string, any]} */
export const goalOf = (move) => (move.stop ? [move.stop.at, move.stop] : [move.path.at(-1) ?? move.leg.to, null]);
/** A target of the map as an order says it. @param {{place: string, lane?: any}} t */
export const goalPayload = ({ place, lane }) => ({ to: place, ...(lane && { toward: lane.to, frac: lane.f }) });

/** When a fleet with stretches still to come gets there; null for one whose way isn't known. */
function laterArrival(f, dest, rules, world, state) {
  const { leg } = f.move;
  const way = leg && fleetRoute(rules, world, state, { ...f, at: leg.to, port: world.provinces[leg.to]?.ports[leg.from] ?? null, spot: null, move: null }, dest);
  return way ? leg.arriveAt + way.hours * MS_PER_HOUR : null;
}

/** What a fleet does now, in a few words. */
export function fleetStatus(f, { world, state, engine }) {
  if (seaBattleOf(state, f.id)) return { text: `Fighting in ${the(world, f.at)}`, etaAt: null, fighting: true };
  if (f.move) {
    const { path, stop, leg } = f.move, [dest] = goalOf(f.move);
    const etaAt = leg.stopAt ?? (path.length || stop ? laterArrival(f, stop ?? dest, engine.rules, world, state) : leg.arriveAt);
    return { text: `${f.move.retreat ? "Fleeing" : "Sailing"} to ${theGoal(world, ...goalOf(f.move))}`, etaAt, fighting: false };
  }
  if (!isZone(world, f.at)) return { text: `In the Port of ${placeName(world, f.at)}${new Set(Object.values(world.provinces[f.at].ports)).size > 1 ? ` on ${the(world, portLain(world, f))}` : ""}`, etaAt: null, fighting: false };
  return { text: `${{ raid: "Raiding in", guard: "Guarding", blockade: "Blockading", escort: "Escort in" }[f.task]} ${the(world, f.at)}`, etaAt: null, fighting: false };
}

/** Does a fleet wait in Port for something to do? */
export const isIdleFleet = (f, { world }) => f.task !== "escort" && !f.move && !isZone(world, f.at) && shipCount(f.lost) < 0.05;

/** Who is hostile in a zone, and what a battle there would come to; null if the realm sees nobody. */
function meeting(fleet, zone, { world, engine, state }) {
  const there = fleetsIn(state, zone).filter((x) => x.id !== fleet.id);
  const foes = there.filter((x) => atWar(state, fleet.owner, x.owner));
  if (!foes.length) return null;
  const enemies = onSide(state, there, foes[0].owner, fleet.owner);
  const friends = onSide(state, there, fleet.owner, foes[0].owner);
  const f = seaForecast(engine.rules, world, state, zone, shipsOf([fleet, ...friends]), shipsOf(enemies), { own: veterans(engine.rules.sea, [fleet, ...friends]), enemy: veterans(engine.rules.sea, enemies) });
  const n = shipsIn(shipsOf(enemies));
  return {
    who: [...new Set(enemies.map((x) => world.realms[x.owner]?.name ?? x.owner))].join(" and "), ships: n, guards: enemies.some((x) => x.task !== "raid"),
    outcome: f.winner === null ? "draw" : f.winner === "a" ? "win" : "loss", rounds: f.rounds, left: f.left, friends: shipsIn(shipsOf(friends)),
  };
}

/** Foreign goods in a zone the fleet could take from now. */
function catches(fleet, zone, { state }) {
  return (state.cargoes ?? []).filter((c) => c.zone === zone && raidVictim(state, fleet.owner, c)).length;
}

/** The hostile towns whose coast the fleet would plunder in a zone. */
const coasts = (fleet, zone, { world, state }) => coastsToPlunder(world, state, fleet.owner, zone).map((pid) => world.provinces[pid].name);
const list = (names) => listed(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);

/** Hostile armies seen at sea in a zone. */
const armiesAfloat = (fleet, zone, { world, state }) => Object.values(state.voyages ?? {}).filter((v) => atWar(state, fleet.owner, v.owner) && voyageZone(world, v, state.time) === zone).length;
const afloatText = (n) => `${plural(n, "enemy army is", "enemy armies are")} at sea there: any task but Raid attacks ${n === 1 ? "it" : "them"}`;

/** What blockading a zone would close, with everyone who already blockades there for the realm. */
function closing(fleet, zone, { world, engine, state }) {
  const ports = portsToClose(engine.rules, world, state, fleet.owner, zone);
  const ships = [fleet, ...fleetsIn(state, zone).filter((x) => x.id !== fleet.id && x.task === "blockade" && (x.owner === fleet.owner || allied(state, x.owner, fleet.owner)))].reduce((s, x) => s + hulls(x.ships), 0);
  return { ports: ports.map((pid) => world.provinces[pid].name), ships, needs: engine.rules.sea.fleet.holdShips };
}

/**
 * @param {string|null} id
 * @param {string|{place: string, lane?: any}|null} target  a zone or a province with a Port, or a point of a way
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function fleetInfo(id, target, ctx) {
  if (typeof target === "string") target = { place: target };
  const { world, engine, state, playerId } = ctx;
  const { rules } = engine;
  const f = state.fleets?.[id];
  if (!f) return null;
  const me = state.players[playerId].realmId;
  const own = f.owner === me;
  const check = (type, payload) => engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: state.time, type, payload })?.reason ?? null;
  const color = world.realms[f.owner]?.color;
  const status = fleetStatus(f, ctx);
  const whole = shipCount(f.ships) + shipCount(f.lost);
  const atSea = isZone(world, f.at) && !f.move;
  const together = own ? Object.values(state.fleets).filter((x) => x.id !== id && x.owner === me && sameSpot(x, f) && portLain(world, x) === portLain(world, f)) : [];
  let order = null;
  if (own && target?.place) {
    const { place, lane } = target;
    const blocked = check("MoveFleet", { fleetId: id, ...goalPayload(target) });
    const way = blocked ? null : fleetRoute(rules, world, state, f, lane ?? place);
    order = { to: place, name: goalName(world, place, lane), the: theGoal(world, place, lane), stop: way?.stop ?? null, zone: isZone(world, place), blocked, hours: way?.hours ?? 0, eta: state.time + (way?.hours ?? 0) * MS_PER_HOUR, path: way?.path ?? [], back: Boolean(way?.back), meeting: !blocked && isZone(world, place) ? meeting(f, place, ctx) : null, catches: isZone(world, place) ? catches(f, place, ctx) : 0, coasts: isZone(world, place) ? coasts(f, place, ctx) : [], armies: isZone(world, place) ? armiesAfloat(f, place, ctx) : 0, closing: isZone(world, place) ? closing(f, place, ctx) : null };
  }
  return {
    id, own, name: fleetName(id), owner: f.owner, ownerName: world.realms[f.owner]?.name ?? f.owner, color: hexColor(color, NO_COLOR),
    status: `${status.text}${status.etaAt === null ? "" : ` · arrives ${formatGameTime(status.etaAt)}`}`, fighting: status.fighting,
    ships: Object.entries(f.ships).map(([sid, n]) => ({ id: sid, name: rules.sea.units[sid].name, count: n, lost: f.lost[sid] ?? 0, recovering: own && !f.move && !isZone(world, f.at) && (f.lost[sid] ?? 0) > 0.005 && !state.realms[me].upkeepUnpaid, picture: shipPicture(rules, sid), cards: rosterCards(rules.sea, f, sid) })), pass: own && !status.fighting,
    count: shipsIn(f.ships, f.lost), strength: whole ? shipCount(f.ships) / whole : 1, damaged: shipCount(f.lost) > 0.05, inPort: !f.move && !isZone(world, f.at), repairPct: rules.sea.fleet.repairPctPerDay,
    speed: fleetSpeed(rules, f.ships), task: f.task, share: raidShare(rules, f), coastShare: rules.sea.fleet.coastShare, coasts: atSea ? coasts(f, f.at, ctx) : [], kept: rules.sea.fleet.raidKept, commandable: own && !status.fighting && !f.move?.retreat,
    here: atSea && !status.fighting ? meeting(f, f.at, ctx) : null, catches: atSea ? catches(f, f.at, ctx) : 0, closing: atSea ? closing(f, f.at, ctx) : null, holdShips: rules.sea.fleet.holdShips,
    together: together.map((x) => ({ id: x.id, name: fleetName(x.id), ships: shipsIn(x.ships, x.lost) })), order,
    blocked: {
      split: f.move ? "A fleet can't split while it sails" : shipsIn(f.ships, f.lost) < 2 ? "A single ship can't be split" : null,
      merge: together.length ? null : "No other fleet of yours is here",
      disband: check("DisbandFleet", { fleetId: id }),
    },
  };
}

const note = (cls, text) => `<p class="army-note ${cls}">${text}</p>`;

function meetingHtml(m, task) {
  if (!m) return "";
  const calm = task === "raid" && !m.guards;
  const head = calm ? "They raid too: no battle" : m.outcome === "win" ? `You win in about ${roughHours(Math.max(1, m.rounds))}` : m.outcome === "loss" ? `You lose in about ${roughHours(Math.max(1, m.rounds))}` : "No side breaks";
  return `<div class="forecast ${calm ? "none" : m.outcome}"><strong>${icon("swords")} ${head}</strong><br>${esc(m.who)}: ${shipsText(m.ships)}${m.friends ? `. Your other fleets and allies there: ${shipsText(m.friends)}` : ""}${
    calm ? "" : `<br>Strength left: you ${percent(m.left.own)}, they ${percent(m.left.enemy)}<br><span class="muted forecast-note">Expected result with no luck either way.</span>`}</div>`;
}

/** "Closes Zara and Split.", or why it closes nothing. */
function closingText(c) {
  if (!c.ports.length) return "No enemy Port that you know of is here.";
  const names = listed(c.ports);
  return c.ships >= c.needs ? `Closes ${esc(names)}.` : `Closes nothing yet: it takes ${c.needs} ships, you have ${c.ships}. Enemy Ports here: ${esc(names)}.`;
}

const cancelBtn = `<button type="button" class="btn btn-secondary" data-army-cancel>Cancel</button>`;

function moveCard(a) {
  const o = a.order;
  if (o.blocked) return { body: `<h3>${esc(o.name)}</h3><p class="blocked">${esc(o.blocked)}</p>`, foot: cancelBtn };
  const go = (task, glyph, text, secondary) => `<button type="button" class="btn${secondary ? " btn-secondary" : ""}" data-fleet="go:${task}">${icon(glyph)} ${text}</button>`;
  return {
    body: `<h3>Sail to ${esc(o.the)}</h3><div class="army-route">${arrivalText(o.hours, o.eta)}${o.path.length > 1 ? ` <span class="muted">· ${o.path.length} stretches</span>` : ""}${o.zone && o.catches ? `<br>${plural(o.catches, "hostile cargo is", "hostile cargoes are")} there now` : ""}${o.coasts.length ? `<br>${icon("flame")} Raid: plunders ${esc(list(o.coasts))}` : ""}${o.armies ? `<br>${icon("shield")} ${afloatText(o.armies)}` : ""}${o.closing?.ports.length ? `<br>${icon("anchor")} Blockade: ${closingText(o.closing).replace(/^C/, "c")}` : ""}${meetingHtml(o.meeting, a.task)}</div>`,
    foot: `${cancelBtn}${o.zone ? `${o.closing.ports.length || a.task === "blockade" ? go("blockade", "anchor", "Blockade", a.task !== "blockade") : ""}${go("raid", "flame", "Raid there", a.task !== "raid")}${go("guard", "shield", "Guard it", a.task !== "guard")}${a.task === "escort" ? go("escort", "flag", "Escort", false) : ""}` : go("", "anchor", "Enter Port", false)}`,
  };
}

function splitCard(a, split) {
  const picked = Object.values(split).reduce((s, n) => s + n, 0);
  const all = picked >= a.ships.reduce((s, u) => s + u.count, 0) - 0.5;
  const rows = a.ships.map((u) => {
    const n = split[u.id] ?? 0, max = Math.floor(u.count + 1e-9);
    const step = (by, glyph, word) => `<button type="button" class="btn btn-secondary btn-icon" data-split-unit="${esc(u.id)}" data-by="${by}" data-max="${max}"${(by < 0 ? n <= 0 : n >= max) ? " disabled" : ""} aria-label="${word} ${esc(u.name)}">${icon(glyph)}</button>`;
    return `<li><span class="unit">${icon("ship")}${esc(u.name)}</span><span class="stepper">${step(-1, "minus", "One fewer")}<output>${n} / ${wholeCompanies(u.count)}</output>${step(1, "plus", "One more")}</span></li>`;
  }).join("");
  return { body: `<h3>Ships for the new fleet</h3><ul class="plain split-list">${rows}</ul>${all && picked ? `<p class="blocked">At least one ship must stay.</p>` : ""}`,
    foot: `${cancelBtn}<button type="button" class="btn" data-fleet="split"${!picked || all ? " disabled" : ""}>${icon("split")} Split off${picked ? ` ${shipsText(picked)}` : ""}</button>` };
}

const mergeCard = (a) => ({ body: `<h3>Which fleet joins ${esc(a.name)}?</h3><ul class="plain merge-list">${a.together.map((b) => `<li><button type="button" class="btn btn-secondary" data-fleet="merge:${esc(b.id)}">${icon("merge")} ${esc(b.name)} · ${shipsText(b.ships)}</button></li>`).join("")}</ul>`, foot: cancelBtn });
const disbandCard = (a) => ({ body: `<h3>Pay off ${esc(a.name)}</h3><p>${a.count === 1 ? "The ship is" : `All ${a.count} ships are`} gone for good, and so is their upkeep. Nothing is refunded.</p>`, foot: `${cancelBtn}<button type="button" class="btn btn-danger" data-fleet="disband">${icon("home")} Pay off</button>` });

const TASKS = {
  guard: { name: "Guard", glyph: "shield", text: () => "Fights every hostile fleet that comes here.", more: () => "Your goods pass safely. Enough ships also close a strait to enemy armies." },
  raid: { name: "Raid", glyph: "flame", text: () => `Robs hostile cargoes and coasts, avoids battle.`, more: (a) => `Takes ${percent(a.share)} of every hostile cargo that passes and ${Math.round(a.share * a.coastShare * 1000) / 10}% of what enemy provinces on this sea produce, and keeps ${a.kept === 0.5 ? "half" : percent(a.kept)} of it. Slips away from stronger but slower fleets.` },
  blockade: { name: "Blockade", glyph: "anchor", text: (a) => (a.closing ? `<strong>${closingText(a.closing)}</strong>` : "Closes the enemy Ports on a sea."), more: (a) => `No trade passes through them, and no food for a besieged fort. Takes ${a.holdShips} ships, and fights whoever comes.` },
  escort: { name: "Escort", glyph: "flag", text: (a) => `Sails along with your armies that leave from here.${a.inPort ? "" : " Best in the Port where they board."}`, more: () => "It fights whoever is after them." },
};

function tasksHtml(a) {
  return `<div class="order-choice fleet-tasks" role="group" aria-label="What to do at sea">${Object.entries(TASKS).map(([id, t]) =>
    `<button type="button" class="btn btn-secondary" data-fleet="task:${id}" aria-pressed="${a.task === id}"${a.task === id ? " disabled" : ""}>${icon(t.glyph)} ${t.name}</button>`).join("")}</div>
<p class="muted">${a.inPort && a.task !== "escort" ? "In Port it does nothing: send it to sea." : TASKS[a.task].text(a)}${infoHtml(`${TASKS[a.task].name}: ${TASKS[a.task].more(a)}`)}</p>`;
}

function commandsHtml(a, mode) {
  const cmd = (id, name, glyph, hint, key = "") => {
    const why = a.blocked[id];
    return `<button type="button" class="btn btn-secondary command" data-command="${id}"${why ? ` aria-disabled="true"` : ""} aria-pressed="${mode === id}" data-hint="${esc(why ?? hint + key)}">${icon(glyph)}<span>${name}</span></button>`;
  };
  return `<div class="army-commands is-fleet" role="group" aria-label="Commands">${cmd("move", "Move", "move", "Pick a sea, a point of a sea route or a Port. Right-click on the map does the same at once.", " (M)")}${cmd("split", "Split", "split", "Send some ships off as a new fleet.")}${
    cmd("merge", "Merge", "merge", "Join another of your fleets lying here.")}${cmd("disband", "Pay off", "home", "Give up these ships and their upkeep.")}</div>`;
}

const unitsHtml = (a) => `${rosterHtml(a.ships, { kind: "ship", name: "Ships", pass: a.pass })}`;

/**
 * @param {NonNullable<ReturnType<typeof fleetInfo>>} a
 * @param {{mode?: string|null, split?: Record<string, number>, notice?: string, done?: string, undo?: boolean, input?: "pc"|"touch"}} [view]
 */
export function fleetBarHtml(a, { mode = null, split = {}, notice = "", done = "", undo = false, input = "pc", stepper = "" } = {}) {
  const card = !a.commandable ? null : mode === "move" && a.order ? moveCard(a) : mode === "split" ? splitCard(a, split) : mode === "merge" && a.together.length ? mergeCard(a) : mode === "disband" && !a.blocked.disband ? disbandCard(a) : null;
  const head = `<header class="army-head"><span class="army-shield" style="--realm:${esc(a.color)}">${icon("ship")}</span><div class="army-title"><h2 id="army-title">${esc(a.name)} <span class="muted">${a.own ? "" : `${esc(a.ownerName)} · `}${shipsText(a.count)} · ${a.speed} km/h</span></h2>
<p class="${a.fighting ? "fight" : "muted"}">${esc(a.status)}</p></div><div class="army-marks">${passNoteHtml(a.ships, a.pass)}</div>${stepper}<button type="button" class="btn btn-secondary btn-icon" data-deselect-army aria-label="Deselect the fleet" data-hint="Deselect (Esc)">${icon("close")}</button></header>`;
  const messages = messagesHtml({ notice, done, undo });
  if (card) return `${head}<div class="army-body army-card">${card.body}</div>${messages}<div class="army-foot">${card.foot}</div>`;
  const damage = !a.own || !a.damaged ? "" : note(a.inPort ? "muted" : "warn", `Strength ${percent(a.strength)}. ${a.inPort ? `Repairs ${a.repairPct}% a day.` : "Repairs only in your own or an ally's Port."}`);
  const now = `${a.own ? damage : ""}${a.here ? meetingHtml(a.here, a.task) : ""}${a.catches && a.task === "raid" ? note("", `${plural(a.catches, "hostile cargo is", "hostile cargoes are")} passing now.`) : ""}${a.own && a.task === "raid" && a.coasts.length && !a.fighting ? note("", `Plunders the coast of ${esc(list(a.coasts))}.`) : ""}`;
  if (a.commandable && mode === "move") return `${aimLineHtml({ name: a.name, prompt: input === "pc" ? "Click a sea, a sea route or a Port" : "Tap a sea, a sea route or a Port" })}${messages}`;
  const below = a.commandable ? commandsHtml(a, mode) : "";
  return `${head}<div class="army-body">${unitsHtml(a)}${now}${a.commandable ? tasksHtml(a) : ""}</div>${messages}${below}`;
}

/** Tooltip block for a right-click with a fleet selected (PC). */
export function voyageTipHtml(a) {
  const o = a?.order;
  if (!o) return "";
  if (o.blocked) return `<div class="route-tip blocked">Can't sail to ${esc(o.name)}: ${esc(o.blocked)}</div>`;
  return `<div class="route-tip"><strong class="route-verb">Right-click: ${o.zone ? ({ raid: "raid in", guard: "guard", blockade: "blockade", escort: "escort in" })[a.task] : "sail to"} ${esc(o.the)}</strong><br>${arrivalText(o.hours, o.eta)}${o.catches ? `<br>${plural(o.catches, "hostile cargo is", "hostile cargoes are")} there now` : ""}${o.coasts.length && a.task === "raid" ? `<br>Plunders ${esc(list(o.coasts))}` : ""}${o.armies ? `<br>${afloatText(o.armies)}` : ""}${meetingHtml(o.meeting, a.task)}</div>`;
}

/** A fleet on the map. */
export function fleetTipHtml(a) {
  return a ? `<strong>${esc(a.name)}</strong> <span class="muted">${esc(a.ownerName)}</span><br>${esc(a.status)}<dl class="tip-rows">${a.ships.map((u) => `<dt>${icon("ship")} ${esc(u.name)}</dt><dd>${countText(u.count)}</dd>`).join("")}</dl>` : "";
}

/** A sea: who is there and what passes. */
export function seaTipHtml(zone, { world, state, playerId }) {
  const z = world.seas.zones[zone];
  if (!z) return "";
  const me = state.players[playerId].realmId;
  const kind = z.waters === "open" ? "Open sea: best for Cogs" : "Sheltered sea: best for galleys";
  if (state.seaSeen && !state.seaSeen.includes(zone)) return `<strong>${esc(z.name)}</strong><br><span class="muted">${kind}. You see nothing there: it needs a coast or a fleet of yours or your allies.</span>`;
  const dark = state.seaWatched && !state.seaWatched.includes(zone) ? `<p class="tip-note muted">Out of sight: you see only ships near your shores or your own ships.</p>` : "";
  const fleets = fleetsIn(state, zone).map((f) => `<dt>${esc(world.realms[f.owner]?.name ?? f.owner)}${f.owner === me ? "" : atWar(state, me, f.owner) ? " (enemy)" : allied(state, me, f.owner) ? " (ally)" : ""}</dt><dd>${shipsText(shipsIn(f.ships, f.lost))}, ${{ raid: "raiding", guard: "on guard", blockade: "blockading", escort: "as escort" }[f.task]}</dd>`);
  const afloat = Object.values(state.voyages ?? {}).filter((v) => voyageZone(world, v, state.time) === zone).map((v) => `<dt>${esc(world.realms[v.owner]?.name ?? v.owner)}${v.owner === me ? "" : atWar(state, me, v.owner) ? " (enemy)" : ""}</dt><dd>an army on ships</dd>`);
  const mine = Object.values(state.shipments ?? {}).filter((s) => cargoZone(s, state.time) === zone).length;
  const foreign = (state.cargoes ?? []).filter((c) => c.zone === zone);
  const hostile = foreign.filter((c) => raidVictim(state, me, c)).length;
  const goods = [mine && plural(mine, "cargo of yours", "cargoes of yours"), hostile && plural(hostile, "hostile cargo", "hostile cargoes"), foreign.length - hostile && `${foreign.length - hostile} of others`].filter(Boolean).join(", ");
  return `<strong>${esc(z.name)}</strong><br><span class="muted">${kind}</span><dl class="tip-rows">${fleets.join("")}${afloat.join("")}<dt>Goods passing</dt><dd>${goods || "none now"}</dd></dl>${dark}`;
}
