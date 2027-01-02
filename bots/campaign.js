// Is now the time for this campaign (M11, GDD §18, D-153)? How long it takes, through which seasons,
// what weather and hunger cost on the way to the end, and whether it crosses a mountain pass in
// Winter. Shared by the general's attacks, raids and marches.

import { fortLevelDef } from "../engine/forts.js";
import { armyLinkHours, planMove } from "../engine/movement.js";
import { seasonInfo } from "../engine/seasons.js";
import { armyLosses } from "../engine/supply.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { matchEnd } from "../engine/victory.js";
import { hunters, planCrossing } from "../engine/voyages.js";

export const seasonThen = ({ rules, world }, time) => seasonInfo(rules.terrain, time, world.scenario.startSeason);

/** When the next season of this name begins; now if it is that season. */
export function nextSeason(bot, name) {
  let info = seasonThen(bot, bot.state.time);
  if (info.season === name) return bot.state.time;
  while (info.season !== name) info = seasonThen(bot, info.endsAt);
  return info.startsAt;
}

/** Is it the match's last season at a time? Nothing comes after it that an army or a harvest could be saved for (D-331). */
export const lastSeason = (bot, time = bot.state.time) => seasonThen(bot, time).endsAt >= matchEnd(bot.rules, bot.state);

/** Is it one of these seasons of rest? The match's last season never is. @param {string[]} seasons */
export const resting = (bot, seasons, time = bot.state.time) => seasons.includes(seasonThen(bot, time).season) && !lastSeason(bot, time);

/** When the next of these seasons of rest begins: now if it is one, Infinity if none comes before the end. @param {string[]} seasons */
export function nextRest(bot, seasons) {
  for (let t = bot.state.time; ; t = seasonThen(bot, t).endsAt) {
    if (resting(bot, seasons, t)) return t;
    if (lastSeason(bot, t)) return Infinity;
  }
}

/** Is there time for something of so many hours before the match ends? */
export const inTime = (bot, hours) => !(bot.state.time + hours * MS_PER_HOUR >= matchEnd(bot.rules, bot.state));

/** A time to begin a war: not in the seasons of rest or shortly before one, nor so late that nothing could come of it. */
export function warSeason(bot) {
  const { notIn, daysAhead } = bot.rules.data.bots.global.war;
  const ahead = bot.state.time + daysAhead * MS_PER_DAY;
  return inTime(bot, daysAhead * 24) && ![bot.state.time, ahead].some((t) => resting(bot, notIn, t));
}

/** Hours from arriving in a province until it is ours, by starving its castle out. */
export function hoursToTake({ rules, state }, pid) {
  const { fortLevel } = state.provinces[pid];
  const siege = fortLevel > 0 ? fortLevelDef(rules.buildings, fortLevel).foodDays * 24 + rules.data.bots.global.general.starveHours : 0;
  return siege + rules.buildings.capture.holdHours;
}

/**
 * The march to a province: when it ends, what weather and hunger cost on the way (as lossBetween),
 * and if it goes over a pass while it is Winter there.
 * @returns {{arriveAt: number, hours: number, lossPct: number, winterPass: boolean, path: string[]}|null}  null if there is no way
 */
export function marchTo(bot, army, pid) {
  const { rules, world, state } = bot;
  const plan = planMove(rules, world, state, army, state.time, { province: pid });
  if (!plan) return null;
  let t = plan.startAt;
  let winterPass = false;
  let lossPct = 0;
  for (let i = 1; i < plan.path.length; i++) {
    const [a, b] = [plan.path[i - 1], plan.path[i]];
    const { season } = seasonThen(bot, t);
    const start = t;
    t += armyLinkHours(rules, world, state, army, a, b, season) * MS_PER_HOUR;
    // Half the way lies on each side of the border.
    lossPct += lossBetween(bot, army, a, start, (start + t) / 2) + lossBetween(bot, army, b, (start + t) / 2, t);
    if (world.provinces[a].neighbors.find((n) => n.id === b).link === "pass" && [start, t].some((x) => seasonThen(bot, x).season === "winter")) winterPass = true;
  }
  return { arriveAt: plan.arriveAt, hours: (plan.arriveAt - state.time) / MS_PER_HOUR, lossPct, winterPass, path: plan.path };
}

/**
 * The crossing to a coast, told as marchTo tells a march, with `sea`: the plan (engine/voyages.js). Null without a way, or if
 * hostile ships we see wait on it and none of ours is there. `known` keeps the sailing times for the next question.
 */
export const crossTo = (known) => (bot, army, pid) => {
  const { rules, world, state } = bot;
  const sea = planCrossing(rules, world, state, army, pid, { known });
  if (!sea || sea.path.some((z) => hunters(state, z, army.owner).length)) return null;
  return { arriveAt: sea.arriveAt, hours: (sea.arriveAt - state.time) / MS_PER_HOUR, lossPct: 0, winterPass: false, sea };
};

/** % of its strength an army loses to weather and hunger in a province between two times, season by season. Cautious bots count Winter for more, but not the last one. */
export function lossBetween(bot, army, pid, from, to) {
  let sum = 0;
  for (let t = from; t < to;) {
    const { season, endsAt } = seasonThen(bot, t);
    const end = Math.min(to, endsAt);
    const { pctPerHour } = armyLosses(bot.rules, bot.world, bot.state, army, pid, season);
    sum += ((end - t) / MS_PER_HOUR) * pctPerHour * (resting(bot, ["winter"], t) ? 1 + bot.weights.winterCaution : 1);
    t = end;
  }
  return sum;
}
