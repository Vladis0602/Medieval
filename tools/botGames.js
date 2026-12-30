// Bot-vs-bot games (M11, GDD §22, D-160): every realm is a bot, a whole match is played with the
// local host's clock, and what matters for the balance is written down. tools/bot_games.js plays
// many and writes the report; the tests play one. Dev tooling, not game code.

import { greatWorkActive } from "../engine/index.js";
import { allianceOf, createEngine, days, matchEnd, isMinor, MS_PER_DAY, provinceSlots, usedSlots, vpShares } from "../engine/index.js";
import { createBots } from "../bots/index.js";
import { createLocalHost } from "../host/localHost.js";
import { median } from "./balance.js";

const SPEED = 5000;
/** How often the state is looked at (game days). */
const LOOK = 1;
/** The days whose standings are kept. */
const STANDINGS = [7, 14, 21, 28, 35, 42, 49];

const round = (n, d = 1) => Number(n.toFixed(d));

/** The side that leads: its realms and its share of all VP. */
function leadingSide(world, state, realmIds) {
  const shares = vpShares(world, state);
  const sides = realmIds.map((r) => Object.keys(allianceOf(state, r)?.members ?? { [r]: 1 }).sort())
    .map((realms) => ({ realms, share: round(realms.reduce((s, r) => s + shares[r], 0), 3) }));
  return sides.sort((a, b) => b.share - a.share || (a.realms.join() < b.realms.join() ? -1 : 1))[0];
}

/** What a game's log says about its wars, captures and trade. */
function countEvents(events, realmIds) {
  const of = (type) => events.filter((e) => e.type === type).map((e) => e.payload);
  const captures = of("ProvinceCaptured");
  return {
    captures: captures.length, betweenRealms: captures.filter((p) => realmIds.includes(p.from)).length,
    wars: of("WarDeclared").filter((p) => p.cause !== "scenario").length, peace: of("PeaceMade").length, battles: of("BattleResolved").length,
    trades: of("TradeAgreed").length, revolts: of("ProvinceRevolted").length, eliminated: of("RealmEliminated").map((p) => p.realm),
  };
}

/** Every realm's Great Work (D-310): its kind, the day each stage was finished, and whether it counts at the end. */
function greatWorksOf(rules, world, state, realmIds) {
  const days = Object.fromEntries(realmIds.map((r) => [r, []]));
  for (const e of state.events) if (e.type === "GreatWorkStageDone" || e.type === "GreatWorkCompleted") days[e.payload.realm].push(round(e.time / MS_PER_DAY, 1));
  return Object.fromEntries(realmIds.map((r) => [r, { kind: world.realms[r].greatWork?.kind ?? "none", days: days[r], active: greatWorkActive(rules, world, state, r) }]));
}

/**
 * Play one match, every realm a bot, to its end.
 * @param {import("../engine/rules.js").Rules} rules
 * @param {import("../engine/world.js").World} world
 * @param {number} gameSeed
 * @param {string} [pace]  a pace of time.json (D-173)
 * @param {number} [years]  length; default: the scenario's
 * @returns {any}  plain data, one entry of the report; `state` is the final state
 */
export function playBotGame(rules, world, gameSeed, pace, years) {
  const engine = createEngine(rules, { world });
  let real = 0;
  const host = createLocalHost({ engine, state: engine.createGame({ gameSeed, pace, years, players: [] }), speed: SPEED, now: () => real, bots: createBots(engine) });
  const realmIds = Object.keys(host.getState().realms).filter((r) => !isMinor(r));
  const startVp = vpShares(world, host.getState());
  const last = matchEnd(rules, host.getState()) / MS_PER_DAY;
  const leaders = {};
  for (let d = LOOK; d <= last && !host.getState().result; d += LOOK) {
    real = days(d) / SPEED;
    const s = host.update();
    if (STANDINGS.includes(d) && d < last) leaders[d] = leadingSide(world, s, realmIds);
  }
  const state = host.getState();
  if (!state.result) throw new Error(`seed ${gameSeed}: no winner after ${last} days`);
  const shares = vpShares(world, state);
  const owned = (r) => world.provinceIds.filter((pid) => state.provinces[pid].owner === r);
  const slots = (r) => owned(r).reduce((s, pid) => { const p = state.provinces[pid]; const n = provinceSlots(rules.buildings, world.provinces[pid], state.realms[r].capital === pid); return [s[0] + Math.min(n, usedSlots(rules.buildings, p)), s[1] + n]; }, [0, 0]);
  return {
    seed: gameSeed, reason: state.result.reason, day: round(state.result.at / MS_PER_DAY), winners: [...state.result.winners].sort(), solo: state.result.winners.length === 1,
    alliances: Object.values(state.alliances).map((a) => Object.keys(a.members).sort()).sort((a, b) => (a.join() < b.join() ? -1 : 1)),
    leaders, final: leadingSide(world, state, realmIds), refused: Object.fromEntries(tally(host.refused.map((r) => `${r.type}: ${r.reason}`))), ...countEvents(state.events, realmIds),
    realms: Object.fromEntries(realmIds.map((r) => { const [used, all] = slots(r); return [r, { vpStart: round(startVp[r] * world.vpTotal, 0), vp: round(shares[r] * world.vpTotal, 0), provinces: owned(r).length, slotsUsed: all ? round(used / all, 2) : null, stocks: Object.fromEntries(Object.entries(state.realms[r].resources).map(([k, v]) => [k, Math.round(v)])) }]; })),
    greatWorks: greatWorksOf(rules, world, state, realmIds),
    owners: world.provinceIds.map((pid) => state.provinces[pid].owner).join(),
    state,
  };
}

const finishedWorks = (g) => Object.values(g.greatWorks).filter((w) => w.days.length === 3);
/** The median day the last stage was finished. */
const worksDay = (games) => { const ends = games.flatMap(finishedWorks).map((w) => w.days[2]); return ends.length ? round(median(ends), 0) : "–"; };

/** How often each value occurs, the most frequent first: [value, times][]. */
function tally(values) {
  const n = {};
  for (const v of values) n[v] = (n[v] ?? 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

/**
 * The bot-vs-bot targets (balance_targets.json "botGameTargets") over many games.
 * @param {any[]} games  from playBotGame
 * @param {any} targets  balance_targets.json
 * @returns {{id: string, ok: boolean, value: number, min: number, max: number, unit: string, why: string, note: string}[]}
 */
export function checkBotGames(games, targets) {
  const realmIds = Object.keys(games[0].realms);
  const wins = Object.fromEntries(realmIds.map((r) => [r, games.filter((g) => g.winners.includes(r)).length]));
  const fair = games.reduce((s, g) => s + g.winners.length, 0) / realmIds.length;
  const most = realmIds.reduce((a, b) => (wins[b] > wins[a] ? b : a));
  const never = realmIds.filter((r) => wins[r] === 0);
  const values = {
    max_fair_share: [wins[most] / fair, `${most} wins ${wins[most]} of ${games.length}`],
    never_win: [never.length, never.join(", ") || "none"],
    solo_wins: [(100 * games.filter((g) => g.solo).length) / games.length, ""],
    slots_used: [100 * median(games.flatMap((g) => realmIds.map((r) => g.realms[r].slotsUsed).filter((x) => x !== null))), "median realm at the end"],
    refused_orders: [games.reduce((s, g) => s + Object.values(g.refused).reduce((a, b) => a + b, 0), 0), [...new Set(games.flatMap((g) => Object.keys(g.refused)))].slice(0, 5).join("; ")],
  };
  return targets.botGameTargets.map((t) => { const [value, note] = values[t.type]; return { ...t, value, note, ok: value >= t.min && value <= t.max }; });
}

const row = (cells) => `| ${cells.join(" | ")} |`;
const table = (head, rows) => [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");

/** The report as Markdown. */
export function botGamesReport(games, targets, world) {
  const realmIds = Object.keys(games[0].realms);
  const name = (r) => world.realms[r]?.name ?? r;
  const names = (key) => key.split(",").map(name).join(" + ");
  const med = (f, d = 0) => round(median(games.map(f)), d);
  const range = (f, d = 0) => `${med(f, d)} (${round(Math.min(...games.map(f)), d)}–${round(Math.max(...games.map(f)), d)})`;
  const pct = (n) => `${Math.round((100 * n) / games.length)}%`;
  const checks = checkBotGames(games, targets);
  return [
    `# Bot-vs-bot games: ${world.scenario.name ?? world.scenarioId}`, "",
    `Generated by \`node tools/bot_games.js\` (D-160). Do not edit by hand. ${games.length} matches, seeds ${games[0].seed}–${games.at(-1).seed}, every realm a bot.`, "",
    "## Targets (GDD §22)", "", table(["Target", "Wanted", "Measured", "", ""], checks.map((c) => [c.why, `${c.min}–${c.max}${c.unit}`, `${round(c.value, 2)}${c.unit}`, c.ok ? "✅" : "❌", c.note])), "",
    "## Who wins", "", table(["Winners", "Games", "Alone?"], tally(games.map((g) => g.winners.join())).map(([k, n]) => [names(k), n, k.includes(",") ? "" : "alone"])), "",
    table(["Realm", "Wins", "VP at the start", "VP at the end", "Provinces at the end", "Slots used", "Gold", "Grain", "Timber", "Iron", "Horses"], realmIds.map((r) => [name(r), pct(games.filter((g) => g.winners.includes(r)).length), games[0].realms[r].vpStart, range((g) => g.realms[r].vp), range((g) => g.realms[r].provinces), pct(games.reduce((s, g) => s + (g.realms[r].slotsUsed ?? 0), 0)), ...["gold", "grain", "timber", "iron", "horses"].map((k) => med((g) => g.realms[r].stocks[k]).toLocaleString("en-US"))])), "",
    "Medians, with the lowest and highest in brackets.", "",
    "## The course of a game", "", table(["", "Median (range)"], [
      ["Ends by", tally(games.map((g) => g.reason)).map(([k, n]) => `${k}: ${n}`).join(", ")],
      ["Last day", range((g) => g.day, 1)], ["Winner's share of all VP", range((g) => 100 * g.final.share, 1)],
      ...STANDINGS.filter((d) => games.some((g) => g.leaders[d])).map((d) => [`Leader on day ${d} wins the game`, pct(games.filter((g) => g.leaders[d]?.realms.join() === g.winners.join()).length)]),
      ["Provinces changing hands", range((g) => g.captures)], ["Of those, between realms", range((g) => g.betweenRealms)],
      ["Wars declared, calls to arms included", range((g) => g.wars)], ["Pairs making peace", range((g) => g.peace)], ["Battles", range((g) => g.battles)],
      ["Trades agreed", range((g) => g.trades)], ["Provinces revolting", range((g) => g.revolts)], ["Realms eliminated", range((g) => g.eliminated.length)],
      ...(games[0].greatWorks ? [["Great Works finished", range((g) => finishedWorks(g).length)], ["Day a Great Work is finished", worksDay(games)]] : []),
    ]), "",
    "## How different the games are", "",
    `- Different sets of alliances at the end: ${tally(games.map((g) => JSON.stringify(g.alliances))).length} in ${games.length} games. The most frequent:`,
    ...tally(games.map((g) => g.alliances.map((a) => a.map(name).join(" + ")).join("; "))).slice(0, 5).map(([k, n]) => `  - ${pct(n)}: ${k || "none"}`),
    `- Different maps at the end: ${tally(games.map((g) => g.owners)).length}`, "",
  ].join("\n");
}
