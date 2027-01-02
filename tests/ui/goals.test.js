// The council's goals (D-260): two for every season, worked out from the event log.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld, createEngine } from "../../engine/index.js";
import { MS_PER_DAY } from "../../engine/time.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { dayPage, reignPage } from "../../ui/chronicle.js";
import { councilGoals, goalsNow } from "../../ui/goals.js";
import { goalsHtml, mountGoals } from "../../ui/panels/goals.js";
import { rules } from "../helpers.js";

const files = await loadMapFiles("europe_full", "1200");
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
/** A match as one realm sees it, with these events, at a day (from 0). */
const match = (realmId, day = 0, events = []) => {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: [{ id: "p", realmId }] }));
  s.time = day * MS_PER_DAY;
  s.events.push(...events.map(([d, type, payload], i) => ({ id: `t${i}`, type, time: d * MS_PER_DAY, payload })));
  return { world, rules, realmId, state: s };
};
const captured = (day, provinceId, from, to) => [day, "ProvinceCaptured", { provinceId, from, to }];
const owner = (id) => world.scenario.provinces[id].owner;

test("every realm starts with a goal about land and one at home, and each leads somewhere", () => {
  for (const id of world.realmIds.filter((r) => !world.realms[r].minor)) {
    const goals = goalsNow(match(id));
    assert.equal(goals.length, 2, id);
    assert.ok(["take", "ally", "overseas"].includes(goals[0].kind), `${id}: ${goals[0].kind}`);
    assert.equal(goals[1].kind, "works");
    for (const g of goals) { assert.equal(g.status, "open"); assert.ok(g.go.kind && g.go.id, g.title); assert.equal(g.to, 7 * MS_PER_DAY); }
    if (goals[0].kind === "take") {
      assert.ok(world.realms[owner(goals[0].go.id)].minor, "independent land");
      assert.ok(world.provinces[goals[0].go.id].neighbors.some((n) => owner(n.id) === id), "next door");
    }
  }
});

test("a province: met when it is taken, gone when another realm was faster", () => {
  const [{ go: { id: pid } }] = goalsNow(match("hungary")), from = owner(pid);
  const [met] = goalsNow(match("hungary", 4, [captured(3, pid, from, "hungary")]));
  assert.deepEqual([met.status, met.at], ["met", 3 * MS_PER_DAY]);
  const [gone] = goalsNow(match("hungary", 4, [captured(3, pid, from, "poland")]));
  assert.deepEqual([gone.status, gone.note], ["missed", "Poland took it first"]);
  const [won] = goalsNow(match("hungary", 6, [captured(3, pid, from, "poland"), captured(5, pid, "poland", "hungary")]));
  assert.deepEqual([won.status, won.note], ["met", ""], "won after all");
});

test("buildings are counted, only one's own and only in that season", () => {
  const built = (day, realm = "hungary") => [day, "BuildingCompleted", { realm, provinceId: "prov_esztergom", building: "farmland", level: 1 }];
  const works = (day, events) => councilGoals(match("hungary", day, events))[1];
  assert.deepEqual([works(3, [built(1), built(1, "poland"), built(2)]).have, works(3, [built(1), built(2)]).status], [2, "open"]);
  const { need } = works(0, []);
  assert.ok(need > 2);
  assert.equal(works(3, Array.from({ length: need }, () => built(2))).status, "met");
  assert.equal(works(9, Array.from({ length: need }, () => built(8))).status, "missed", "too late");
});

test("a new season brings new goals; a goal that was set stays the same", () => {
  const events = [captured(9, "prov_esztergom", "hungary", "poland")];
  const early = councilGoals(match("hungary", 8)), late = councilGoals(match("hungary", 20, events));
  assert.deepEqual([early.length, late.length], [4, 6]);
  assert.deepEqual(late.slice(0, 4).map((g) => g.id), early.map((g) => g.id));
  assert.deepEqual([late[4].title, late[4].kind], [`Win back ${world.provinces.prov_esztergom.name}`, "winBack"], "lost land comes first");
  const kinds = late.filter((_, i) => i % 2).map((g) => g.kind);
  assert.equal(new Set(kinds).size, kinds.length, "a different kind at home each time");
  const all = councilGoals(match("hungary", 28));
  assert.equal(all.length, 8);
  assert.ok(all.every((g) => g.status !== "open"));
});

test("at war the enemy's land is the goal, and a fallen realm or a finished match has none", () => {
  const minors = world.provinceIds.filter((id) => world.realms[owner(id)].minor).map((id) => captured(1, id, owner(id), "sweden"));
  const war = [2, "WarDeclared", { a: "poland", b: "hungary", cause: "declared" }];
  const [, , land] = councilGoals(match("hungary", 8, [...minors, war]));
  assert.equal(land.title, "Take a province from Poland");
  const [, , peace] = councilGoals(match("hungary", 8, [...minors, war, [3, "PeaceMade", { a: "hungary", b: "poland" }]]));
  assert.notEqual(peace.kind, "beat");
  const over = match("hungary", 8);
  over.state.result = { reason: "yearEnd", winners: ["poland"], at: over.state.time };
  assert.deepEqual(goalsNow(over), []);
  const fallen = match("hungary", 8);
  fallen.state.realms.hungary.status = "eliminated";
  assert.deepEqual(goalsNow(fallen), []);
});

test("holding the land is judged when the season ends", () => {
  // No free land, no war, an ally: a province from anyone, and a season later to lose none.
  const quiet = [...world.provinceIds.filter((id) => world.realms[owner(id)].minor).map((id) => captured(1, id, owner(id), "sweden")), [1, "AllianceFormed", { allianceId: "x", members: ["hungary", "france"] }]];
  const land = (day, more = []) => councilGoals(match("hungary", day, [...quiet, ...more])).filter((_, i) => i % 2 === 0);
  assert.deepEqual(land(15).map((g) => g.kind).slice(1), ["grow", "hold"]);
  assert.equal(land(15)[2].status, "open");
  assert.equal(land(22)[2].status, "met");
  assert.equal(land(22, [captured(16, "prov_esztergom", "hungary", "poland")])[2].status, "missed");
  assert.equal(land(22, [captured(16, "prov_esztergom", "hungary", "poland"), captured(17, "prov_esztergom", "poland", "hungary")])[2].status, "met", "won back in time");
});

test("on screen: open goals lead there, met ones don't; the switch hides them; each is told of once", () => {
  const [{ go: { id: pid } }] = goalsNow(match("hungary"));
  assert.match(goalsHtml(goalsNow(match("hungary"))), new RegExp(`Council goals for Spring.*data-go="province:${pid}"`, "s"));
  assert.equal(goalsHtml([]), "");
  let press, now = match("hungary", 1);
  const btn = { setAttribute() {}, addEventListener: (_, f) => { press = f; } }, kept = {}, told = [];
  const goals = mountGoals({ btn, ctx: () => now, onMet: (t) => told.push(t), storage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } } });
  goals.refresh();
  now = match("hungary", 4, [captured(3, pid, owner(pid), "hungary")]);
  goals.refresh();
  goals.refresh();
  assert.deepEqual(told, [`Take ${world.provinces[pid].name}`]);
  assert.match(goals.html(), /Met on day 4/);
  assert.doesNotMatch(goals.html(), /data-go="province/);
  press();
  assert.deepEqual([goals.html(), goals.isOn(), kept["medieval.goals"]], ["", false, "off"]);
});

test("the chronicle tells of them, unless they are switched off", () => {
  const [{ go: { id: pid } }] = goalsNow(match("hungary"));
  const ctx = match("hungary", 28, [captured(3, pid, owner(pid), "hungary")]);
  const told = (c) => [1, 4].map((d) => dayPage(d, c).own.join(" ")).concat(reignPage(c).own.join(" "));
  const [first, fourth, reign] = told(ctx);
  assert.match(first, /The council's goals for Spring: take .*, and finish \d+ buildings\./);
  assert.match(fourth, /We met a goal of the council: take /);
  assert.match(reign, /Of the council's 8 goals we met \d/);
  assert.doesNotMatch(told({ ...ctx, goals: false }).join(" "), /council/);
});
