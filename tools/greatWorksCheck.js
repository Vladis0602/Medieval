// How strong is each kind of Great Work (D-310)? In every match the kinds are dealt anew among the
// realms, so that a strong realm says nothing about its own kind. Two more hands are dealt with them:
// "dummy", a work that costs the same and gives nothing, and "none", a realm that can't build one.
// Each realm is then compared with itself in the other matches. Run by bot_games.js --deal-works.

import { seed as rngOf } from "../engine/rng.js";

export const DUMMY = "dummy", NONE = "none";

/** The rules with the work that gives nothing. */
export const withDummy = (rules) => ({ ...rules, data: { ...rules.data, greatWorks: { ...rules.data.greatWorks, kinds: { ...rules.data.greatWorks.kinds, [DUMMY]: { name: "Dummy", benefit: "nothing", effects: {} } } } } });

/** The world with the kinds dealt anew for this match, each about equally often. */
export function dealWorks(rules, world, seed) {
  const hands = [...Object.keys(rules.data.greatWorks.kinds).filter((k) => k !== DUMMY), DUMMY, NONE];
  const rng = rngOf(seed, "deal_works");
  const shuffled = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const ids = Object.keys(world.realms).filter((r) => !world.realms[r].minor);
  const deck = [];
  while (deck.length < ids.length) deck.push(...shuffled(hands));
  const dealt = shuffled(deck.slice(0, ids.length));
  const realms = { ...world.realms };
  ids.forEach((r, i) => { realms[r] = { ...realms[r], greatWork: dealt[i] === NONE ? null : { ...realms[r].greatWork, kind: dealt[i] } }; });
  return { ...world, realms };
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/**
 * For each kind: how much better or worse realms did with it than the same realms usually do.
 * @param {any[]} games  from playBotGame, with dealt works
 * @returns {{kind: string, n: number, finished: number, day: number|null, vp: number, provinces: number, wins: number, error: {vp: number, provinces: number}}[]}
 *   vp and provinces at the end, against the realm's own average; error: one standard error
 */
export function worksByKind(games) {
  const ids = Object.keys(games[0].realms), usual = {};
  for (const r of ids) usual[r] = { vp: mean(games.map((g) => g.realms[r].vp)), provinces: mean(games.map((g) => g.realms[r].provinces)), wins: mean(games.map((g) => Number(g.winners.includes(r)))) };
  const by = {};
  for (const g of games) for (const r of ids) {
    const w = g.greatWorks[r];
    (by[w.kind] ??= []).push({ vp: g.realms[r].vp - usual[r].vp, provinces: g.realms[r].provinces - usual[r].provinces, wins: Number(g.winners.includes(r)) - usual[r].wins, days: w.days });
  }
  const error = (list) => { const m = mean(list); return Math.sqrt(list.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, list.length - 1) / list.length); };
  return Object.entries(by).map(([kind, list]) => {
    const ends = list.filter((x) => x.days.length === 3).map((x) => x.days[2]).sort((a, b) => a - b), of = (k) => list.map((x) => x[k]);
    return { kind, n: list.length, finished: ends.length / list.length, day: ends[Math.floor(ends.length / 2)] ?? null, vp: mean(of("vp")), provinces: mean(of("provinces")), wins: mean(of("wins")), error: { vp: error(of("vp")), provinces: error(of("provinces")) } };
  }).sort((a, b) => b.vp - a.vp);
}

/** The same as a table. */
export function worksReport(games) {
  const sign = (x, d = 2) => `${x >= 0 ? "+" : ""}${x.toFixed(d)}`;
  return ["## Great Works", "", "Each realm against its own average over all these matches; ± is one standard error.", "",
    "| Kind | Realms | Finished | Median day | Victory points at the end | Provinces at the end | Wins |", "|---|---|---|---|---|---|---|",
    ...worksByKind(games).map((k) => `| ${k.kind} | ${k.n} | ${Math.round(100 * k.finished)}% | ${k.day ?? "–"} | ${sign(k.vp)} ± ${k.error.vp.toFixed(2)} | ${sign(k.provinces)} ± ${k.error.provinces.toFixed(2)} | ${sign(100 * k.wins, 1)}% |`), ""].join("\n");
}
