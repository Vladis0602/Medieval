// Orders from the panels, map and hotkeys (split from main.js, M5.5). orderFor() turns a button into
// an order's type and payload; createOrders() sends it to the host and remembers why the last one
// was refused, to show it in its own section. The engine decides; nothing is checked here. The
// answer comes a moment later (host/gameHost.js), so every order returns a promise.

import { MARCHES, undoOrders } from "./undo.js";
import { readyLevies } from "../engine/index.js";
import { armyName } from "./annals.js";
import { agentOrder } from "./panels/agents.js";
import { buildPayload } from "./parts/borderForts.js";
import { parseRoadKey, targetPayload } from "./map/roads.js";

/** Orders of the fleet bar (D-193). */
function fleetOrder(value, fleet, split) {
  const [what, a, b] = value.split(":");
  const [to, toward, frac] = (b ?? "").split("|"); // a place, or a point of a way (D-301)
  if (what === "go") return { type: "MoveFleet", payload: { fleetId: fleet, to, ...(toward && { toward, frac: Number(frac) }), ...(a && { task: a }) } };
  if (what === "task") return { type: "SetFleetTask", payload: { fleetId: fleet, task: a } };
  if (what === "merge") return { type: "MergeFleets", payload: { fleetId: a, intoFleetId: fleet } };
  if (what === "split") return { type: "SplitFleet", payload: { fleetId: fleet, ships: { ...split } } };
  return { type: "DisbandFleet", payload: { fleetId: fleet } };
}

/** Army orders that take only the army (Halt, the raiding stance, D-099, and the forced march, D-177). */
const ARMY_ONLY = new Set(["Halt", "Disband", "Assault", "Pillage", "StopPillage", "ForceMarch", "StopForceMarch", "PackHorses", "StopPackHorses", "ClearStandingOrder"]);

/** A Move button's data-target: "road:" + roadKey, or a province id. */
function buttonTarget(value) {
  const road = value.startsWith("road:") ? parseRoadKey(value.slice(5)) : null;
  return road ? { road } : { province: value };
}

/**
 * @param {string} type   the order type
 * @param {string} value  the button's value: a target, building, unit, job or capture option
 * @param {{province: string|null, army: string|null, split?: Record<string, number>, target?: any}} selected
 * @returns {{type: string, payload: any, section: "army"|"capture"|"recruit"|"build"|"captives"|"court"}}
 */
export function orderFor(type, value, { province, army, fleet = null, split = {}, target = null }) {
  const order = (section, payload) => ({ type, payload, section });
  if (type === "Fleet") return { ...fleetOrder(value, fleet, split), section: "army" };
  if (type === "PassStrength") { // "levy_spearmen:c1:c2": from, to
    const [unit, from, to] = value.split(":");
    return order("army", { ...(fleet ? { fleetId: fleet } : { armyId: army }), unit, from, to });
  }
  if (type === "BuildShip") { // "raider", or "raider:sea_channel" with the port it will lie in
    const [ship, port] = value.split(":");
    return order("recruit", { provinceId: province, ship, ...(port && { port }) });
  }
  if (type === "CancelShip") return order("recruit", { provinceId: province, jobId: value });
  if (type === "Embark" || type === "RedirectVoyage") return order("army", { armyId: army, provinceId: value, ...(type === "Embark" && target?.via?.length && { via: target.via }) });
  if (type === "Move" || type === "Redirect") return order("army", { armyId: army, ...targetPayload({ ...buttonTarget(value), via: target?.via }) });
  if (ARMY_ONLY.has(type)) return order("army", { armyId: army });
  if (type === "AppointCommander") return order(value === "court" ? "court" : "army", {});
  if (type === "AssignCommander") { // "char_3", or "char_3:off" to relieve him
    const [characterId, off] = value.split(":");
    return order("army", off ? { characterId } : { characterId, armyId: army });
  }
  if (type === "Ransom") { // "char_3:2800": the price asked, or paid
    const [characterId, gold] = value.split(":");
    return order("captives", { characterId, gold: Number(gold) });
  }
  if (type === "Release" || type === "Execute") return order("captives", { characterId: value });
  if (type === "Agent") return agentOrder(value);
  if (type === "SiegeStance") return order("army", { armyId: army, stance: value });
  if (type === "SetSiegeOrder") return order("army", { armyId: army, siegeOrder: value });
  if (type === "BuildEngine") return order("army", { armyId: army, unit: value });
  if (type === "CancelEngine") return order("army", { armyId: army, jobId: value });
  if (type === "Split") return order("army", { armyId: army, units: { ...split } });
  if (type === "Merge") return order("army", { armyId: value, intoArmyId: army }); // the other one joins the selected one
  if (type === "SetStandingOrder") return order("army", { armyId: army, kind: "RetreatIfStronger", provinceId: value });
  if (type === "CaptureChoice") return order("capture", { provinceId: province, option: value });
  if (type === "Sally") return order("capture", { provinceId: province });
  if (type === "BuildGreatWork" || type === "CancelGreatWork") return order("great", {});
  if (type === "Recruit") return order("recruit", { provinceId: province, unit: value });
  if (type === "RaiseLevies") { // "levy_spearmen:3"
    const [unit, count] = value.split(":");
    return order("recruit", { provinceId: province, units: { [unit]: Number(count) } });
  }
  if (type === "CancelRecruitment") return order("recruit", { provinceId: province, jobId: value });
  if (type === "CancelConstruction") return order("build", { provinceId: province, jobId: value });
  return order("build", buildPayload(province, value)); // Build, Demolish
}

/** Orders after which their card stays open, for the next one. */
const KEEPS_CARD = new Set(["BuildEngine", "CancelEngine", "SetSiegeOrder", "AppointCommander", "ForceMarch", "StopForceMarch", "PackHorses", "StopPackHorses", "PassStrength"]);

/** How long "Order given" stays in the army bar (real time); longer while a march can be taken back. */
const DONE_MS = 4000;
const UNDO_MS = 10000;

/**
 * What an accepted army order did, in a few words.
 * @param {string} type
 * @param {any} payload
 * @param {{world: any, state: any}} ctx
 */
function doneText(type, payload, ctx) {
  if (type === "Move" || type === "Redirect") return "Order given: the army is on its way.";
  if (type === "Embark") return "Order given: ships will take the army across.";
  if (type === "RedirectVoyage") return "Order given: the ships change course.";
  if (type === "MoveFleet") return "Order given: the fleet sets sail.";
  if (type === "SetFleetTask") return payload.task === "escort" ? "The fleet sails along with your armies." : payload.task === "raid" ? "The fleet hunts hostile goods and plunders enemy coasts." : payload.task === "blockade" ? "The fleet closes the enemy Ports here." : "The fleet stands guard.";
  if (type === "MergeFleets") return "The fleets have joined.";
  if (type === "SplitFleet") return "A new fleet lies beside this one.";
  if (type === "PassStrength") return "Strength passed on.";
  if (type === "SendAgent") return "The agent has set out.";
  if (type === "Halt") return "The army has halted.";
  if (type === "Merge") return `${armyName({ id: payload.armyId }, ctx)} has joined.`;
  if (type === "Split") return `Split off from ${armyName({ id: payload.armyId }, ctx)}.`;
  if (type === "Disband") return "The levies have gone home.";
  if (type === "AppointCommander") return "A new commander has entered your service.";
  if (type === "AssignCommander") return payload.armyId ? "Command given." : "Command given up.";
  if (type === "SiegeStance") return payload.stance === "bombard" ? "The engines batter the walls." : "The engines hold their fire.";
  if (type === "Assault") return "The army storms the walls.";
  if (type === "Pillage") return "The army now raids the countryside.";
  if (type === "StopPillage") return "The army has stopped raiding.";
  if (type === "ForceMarch") return "The army will hurry.";
  if (type === "StopForceMarch") return "The army goes at its usual pace.";
  if (type === "PackHorses") return "Pack horses carry its food now.";
  if (type === "StopPackHorses") return "The pack horses have gone home.";
  if (type === "SetStandingOrder") return "Standing order set.";
  if (type === "ClearStandingOrder") return "Standing order cancelled.";
  return "";
}

/**
 * @param {{host: any, world: any, playerId: string, selection: ReturnType<typeof import("./selection.js").createSelection>, onDone: () => void, onNewArmy?: (id: string) => void, onGiven?: () => void}} o
 *   onDone: refresh the screen after an order, accepted or not; onNewArmy: an army was split off; onGiven: the engine took an order
 */
export function createOrders({ host, world, playerId, selection, onDone, onNewArmy = () => {}, onGiven = () => {} }) {
  let notice = { section: "", text: "" };
  let done = "";
  let timer = 0;
  /** The march that can still be taken back: who, and the state before it. @type {{ids: string[], before: any}|null} */
  let last = null;
  const say = (text, march = null) => {
    done = text;
    last = march;
    clearTimeout(timer);
    if (text) timer = setTimeout(() => { done = ""; last = null; onDone(); }, march ? UNDO_MS : DONE_MS);
  };
  const send = async ({ type, payload, section }) => {
    const before = host.getState();
    const result = await host.submit(host.makeOrder(playerId, type, payload));
    notice = { section, text: result.ok ? "" : result.reason };
    if (result.ok) onGiven();
    if (section === "army") {
      if (result.ok && !KEEPS_CARD.has(type)) selection.setMode(null);
      const made = result.ok && type === "Split" && result.state.events.findLast((e) => e.type === "ArmySplit");
      if (made) onNewArmy(made.payload.newArmyId);
      say(result.ok ? doneText(type, payload, { world, state: result.state }) : "", result.ok && MARCHES.has(type) ? { ids: [payload.fleetId ?? payload.armyId], before } : null);
    }
    onDone();
    return result.ok;
  };
  return {
    /** A panel button. @returns {Promise<boolean>} was it accepted? */
    button: (type, value) => send(orderFor(type, value, selection)),
    /** An order that is complete already (the pages of the realm). @param {{type: string, payload: any, section: string}} order */
    give: (order) => send(order),
    /** Raise every ready levy company of the realm as `unit`: one order per province (D-114). */
    raiseRealm: async (unit) => {
      const s = host.getState();
      const realmId = s.players[playerId].realmId;
      const ready = Object.values(s.provinces).filter((p) => p.owner === realmId && readyLevies(p) >= 1);
      const results = await Promise.all(ready.map((p) => host.submit(host.makeOrder(playerId, "RaiseLevies", { provinceId: p.id, units: { [unit]: readyLevies(p) } }))));
      const refused = results.findLast((r) => !r.ok && r.code !== "EnemyPresent"); // besieged provinces are left out
      notice = { section: "recruit", text: refused?.reason ?? "" };
      if (results.some((r) => r.ok)) onGiven();
      onDone();
    },
    /** March the selected army to {province} or {road}: Redirect if it is already moving. By ship: `type`. */
    march: (target, type = null) => {
      if (type) return send({ type, payload: { armyId: selection.army, provinceId: target.province, ...(type === "Embark" && target.via?.length && { via: target.via }) }, section: "army" });
      const a = host.getState().armies[selection.army];
      return send({ type: a?.move ? "Redirect" : "Move", payload: { armyId: selection.army, ...targetPayload(target) }, section: "army" });
    },
    /**
     * One army order for each of several armies (D-170). What was refused is said by army; the others go.
     * @param {{type: string, payload: any}[]} list
     * @param {(n: number) => string} doneAll  what happened, for the number accepted
     * @param {boolean} [together]  a march, slowest first: what the first one accepted takes, the others
     *   get as their time of arrival (D-171). One with an `etaAt` is on its way and needs no order to be first.
     */
    each: async (list, doneAll, together = false) => {
      const results = [], before = host.getState();
      let arriveAt = null;
      for (const { type, payload, etaAt = null } of list) { // in turn: a merge changes what the next may do
        if (together && arriveAt === null && etaAt !== null) { arriveAt = etaAt; results.push({ ok: true }); continue; }
        const r = await host.submit(host.makeOrder(playerId, type, together && arriveAt !== null ? { ...payload, arriveAt } : payload));
        if (together && r.ok) arriveAt ??= r.state.events.findLast((e) => e.payload.armyId === payload.armyId && e.payload.etaAt)?.payload.etaAt ?? null;
        results.push(r);
      }
      const refused = results.flatMap((r, i) => (r.ok ? [] : [`${armyName({ id: list[i].payload.armyId }, { world, state: host.getState() })}: ${r.reason}`]));
      const n = results.length - refused.length;
      notice = { section: "army", text: refused.join(". ") };
      if (n) onGiven();
      if (n && !list.every((o) => KEEPS_CARD.has(o.type))) selection.setMode(null);
      const gone = list.filter((o, i) => results[i].ok && MARCHES.has(o.type)).map((o) => o.payload.armyId);
      say(n ? doneAll(n) : "", n && gone.length ? { ids: gone, before } : null);
      onDone();
    },
    /** Why the last order of this section was refused, or "". */
    notice: (section) => (notice.section === section ? notice.text : ""),
    /** What the last army order did, for a few seconds, or "". */
    done: () => done,
    /** Can the last march still be taken back? */
    canUndo: () => Boolean(last),
    /** Take the last march back: everyone goes on with what he did before. */
    undo: async () => {
      if (!last) return;
      const list = undoOrders(last.ids, last.before, host.getState());
      last = null;
      const results = [];
      for (const { type, payload } of list) results.push(await host.submit(host.makeOrder(playerId, type, payload)));
      notice = { section: "army", text: results.find((r) => !r.ok)?.reason ?? "" };
      selection.setMode(null);
      say(results.some((r) => r.ok) ? "Order taken back." : "");
      onDone();
    },
    /** Say in a section why something can't be done, without sending an order. */
    refuse: (section, text) => { notice = { section, text }; say(""); onDone(); },
    clearNotice: (section) => { if (!section || notice.section === section) { notice = { section: "", text: "" }; say(""); } },
  };
}
