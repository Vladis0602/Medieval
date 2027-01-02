// What an army loses to hunger and weather, in words (M6, D-117). Shared by the army bar, the
// route preview, the list of the realm and the alerts; the numbers come from engine/supply.js.

import { armyLosses, armyProvince, armyRecovery, occupationStatus, seasonAt, seasonInfo } from "../../engine/index.js";
import { MS_PER_DAY } from "../../engine/time.js";
import { battleOf } from "../../engine/battles.js";
import { label } from "../html.js";

/** An army that hunger costs less than this a day isn't worth an alert. */
const HUNGRY_PCT_PER_DAY = 0.5;

/** A season that begins this soon after an army arrives is worth a warning, if it costs at least so much more a day. */
const SOON_DAYS = 3, MUCH_WORSE_PCT = 1;

/** Companies or supply slots, to one decimal. */
export const fmtSupply = (n) => String(Math.round(n * 10) / 10);
const fmt = fmtSupply;
/** "about 3%" or "under 1%", per day. */
export const dayPct = (pctPerHour) => (pctPerHour * 24 < 1 ? "under 1%" : `about ${Math.round(pctPerHour * 24)}%`);

/** What an army loses where it is now, or null while it fights (it is spared until the battle ends). */
export function lossesNow(a, { world, engine, state }) {
  if (battleOf(state, a.id)) return null;
  return armyLosses(engine.rules, world, state, a, armyProvince(a, state.time), seasonAt(engine.rules.terrain, state.time, world.scenario.startSeason));
}

/**
 * What waits for an army where it is going (D-270): its losses there on arrival, and those of the next season if that
 * begins soon after and is clearly worse. Reckoned with the armies and owners there now.
 * @returns {{arrival: string, soon: string}}  sentences, "" when there is nothing to tell
 */
export function lossesThere(army, pid, arriveAt, { world, engine, state }) {
  const { rules } = engine, { startSeason } = world.scenario;
  const lossIn = (season) => armyLosses(rules, world, state, { ...army, move: null }, pid, season);
  const at = seasonInfo(rules.terrain, arriveAt, startSeason), next = seasonAt(rules.terrain, at.endsAt, startSeason);
  const there = lossIn(at.season), later = lossIn(next), name = world.provinces[pid]?.name ?? pid;
  const soon = at.endsAt - arriveAt <= SOON_DAYS * MS_PER_DAY && (later.pctPerHour - there.pctPerHour) * 24 >= MUCH_WORSE_PCT;
  return {
    arrival: lossText(there, `in ${name} (${at.season})`),
    soon: soon ? `${label(next)} begins ${at.endsAt - arriveAt < MS_PER_DAY / 2 ? "right" : fedText(at.endsAt - arriveAt)} after it arrives. ${lossText(later, "there then")}` : "",
  };
}

/** "about 4 days" / "less than a day" that the land still feeds the armies there. */
export function fedText(ms) {
  const days = Math.round(ms / MS_PER_DAY);
  return days < 1 ? "less than a day" : `about ${days} ${days === 1 ? "day" : "days"}`;
}

const NOT_RECOVERING = {
  battle: "", marching: "No recovery on the march",
  land: "No recovery outside your own and your allies' land",
  unpaid: "No recovery while your upkeep is unpaid", enemy: "No recovery beside an enemy army",
  hungry: "No recovery while the land can't feed all your armies here",
};

/**
 * How an own army recovers (D-179), in a few words, and what lies behind them; null when it is at full strength.
 * {text: "Full strength in about 3 days", hint: "2 of 8 companies' strength lost. Levies come back only …"}
 */
export function recoveryText(a, { world, engine, state }) {
  const r = armyRecovery(engine.rules, world, state, a);
  if (!r || r.missing < 0.05) return null;
  const levies = Object.keys(r.perDay).some((u) => engine.rules.units[u].kind === "levy");
  const text = r.blocked ? NOT_RECOVERING[r.blocked] : `Full strength in ${fedText(r.days * MS_PER_DAY)}`;
  if (!text) return null;
  return { text, days: r.blocked ? null : r.days, hint: `${fmt(r.missing)} of ${fmt(r.full)} companies' strength lost. ${r.blocked ? "An army recovers while it stands in your own or an ally's land." : levies ? "Levies recover only while their provinces have men enough." : "It recovers while it stands here."}` };
}

/** Should an army that goes hungry move on? Not while it is on its way already, or while it starves out a fort: the player is told of the loss, but not to give that up. */
export function canMoveOn(army, { world, engine, state }) {
  if (army.move) return false;
  const o = occupationStatus(engine.rules, world, state, army.location);
  return !o?.realms.includes(army.owner);
}

/** Is an army too big for the land it stands on, enough to matter? */
export function isHungry(losses) {
  return Boolean(losses) && losses.overPct * 24 >= HUNGRY_PCT_PER_DAY;
}

/**
 * "Loses about 5% strength a day <where>: 4 companies' worth too many for its supplies (5 of 1), bad weather",
 * or "" when it loses nothing.
 * @param {{pctPerHour: number, overPct: number, used: number, limit: number, forcedPct?: number}} l
 * @param {string} where  "here", "in Highcrag (winter)"
 */
export function lossText(l, where) {
  if (!(l.pctPerHour > 0)) return "";
  const weather = l.pctPerHour - l.overPct - (l.forcedPct ?? 0);
  const why = [
    l.forcedPct > 0 && "it is on a forced march",
    l.overPct > 0 && `${l.forcedPct > 0 ? "and " : ""}it needs supplies for ${fmt(l.used)}, the land feeds ${fmt(l.limit)}`,
    weather > 1e-9 && (l.overPct > 0 || l.forcedPct > 0 ? "and the weather is harsh" : "the weather is harsh"),
  ].filter(Boolean).join(" ");
  return `Loses ${dayPct(l.pctPerHour)} strength a day ${where}: ${why}`;
}
