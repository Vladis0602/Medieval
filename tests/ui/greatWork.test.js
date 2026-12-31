// The Great Work in the windows (D-310): its card, the line in a city's Overview, news, chronicle and advice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, greatWorkCost } from "../../engine/index.js";
import { loadWorld } from "../../host/loadGame.js";
import { adviceList } from "../../ui/advice.js";
import { dayPage } from "../../ui/chronicle.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { buildInfo } from "../../ui/panels/build.js";
import { orderFor } from "../../ui/orders.js";
import { finishedLineHtml, greatWorkHtml, greatWorkInfo, isFinished, workAt, workLineHtml } from "../../ui/panels/greatWork.js";
import { outlinerInfo } from "../../ui/panels/outliner.js";
import { tipHtml } from "../../ui/panels/tips.js";
import { iconSprite } from "../../ui/parts/icons.js";
import { workPicture } from "../../ui/parts/workPictures.js";
import { order } from "../helpers.js";

const { world, rules } = await loadWorld("europe_full", "1200");
const engine = createEngine(rules, { world });
/** The first hour, with stores that pay for a stage. */
const fresh = () => {
  const s = structuredClone(engine.createGame({ gameSeed: 1, players: [{ id: "p", realmId: "france" }] }));
  Object.assign(s.realms.france.resources, { grain: 1000, timber: 900 });
  return s;
};
const ctxOf = (state) => ({ world, engine, state, playerId: "p", rules, realmId: "france" });
const card = (state) => greatWorkHtml(greatWorkInfo(ctxOf(state)));
const withWork = (stage) => { const s = fresh(); s.greatWorks.france = { stage, job: null }; return s; };

test("every realm of 1200 has its own picture, and other realms get the one of their kind", () => {
  const sprite = iconSprite(), used = new Set();
  for (const r of Object.values(world.realms).filter((x) => !x.minor)) {
    const id = /href="#([^"]+)"/.exec(workPicture(r.id, r.greatWork.kind))[1];
    assert.ok(sprite.includes(`<symbol id="${id}"`), r.id);
    used.add(id);
  }
  assert.equal(used.size, 30);
  for (const kind of Object.keys(rules.data.greatWorks.kinds)) assert.match(workPicture("random_a", kind), /<svg class="portrait"/);
});

test("the card: what it is, what it costs, and the button that orders it", () => {
  const s = fresh(), html = card(s), { gold, goods } = greatWorkCost(rules, world, s, "france");
  assert.match(html, /Notre-Dame[^]*\+6 morale in every province/);
  assert.deepEqual([gold, goods], [132, 1800]);
  assert.ok(!html.includes("1,800"), "it shows what would be taken");
  assert.match(html, /data-great="BuildGreatWork" aria-label="Build stage 1 of Notre-Dame">Build</);
  const { type, payload } = orderFor("BuildGreatWork", "", { province: null, army: null });
  assert.ok(engine.applyOrder(s, order("p", type, payload), 0).ok);
});

test("too poor: how much is missing", () => {
  const s = fresh();
  Object.assign(s.realms.france.resources, { gold: 50.5, grain: 1000.9, timber: 100, iron: 0 });
  assert.equal(greatWorkInfo(ctxOf(s)).blocked, "Need 82 more gold and 700 more goods");
  assert.match(card(s), /132 gold and 1,800 goods[^]*disabled/);
});

test("under way it can be cancelled and stands in the list of what is being built; finished it only tells", () => {
  const s = engine.applyOrder(fresh(), order("p", "BuildGreatWork"), 0).state;
  assert.match(card(s), /Stage 1: 0% · 2 d left|Stage 1: 0% · 24 h left/);
  assert.match(card(s), /data-great="CancelGreatWork"/);
  assert.deepEqual(outlinerInfo(ctxOf(s)).work.map((w) => [w.name, w.go]), [["Notre-Dame, stage 1", "build:prov_paris"]]);
  const done = card(withWork(3));
  assert.match(done, /<span class="muted">finished<\/span>/);
  assert.ok(!done.includes("<button type=\"button\" class=\"btn"));
});

test("a city's Overview shows a work once a stage stands, whoever's it is", () => {
  const at = (s) => workLineHtml(workAt("prov_paris", { world, rules, state: s }));
  assert.equal(at(fresh()), "");
  assert.match(at(withWork(1)), /Notre-Dame<\/strong> <span class="muted">1 of 3 stages finished/);
  const lost = withWork(3);
  lost.provinces.prov_paris.owner = "england";
  assert.match(at(lost), /finished, but the city is lost/);
  assert.equal(workAt("prov_berry", { world, rules, state: lost }), null);
});

test("news, chronicle, tooltip and advice name it", () => {
  const payload = { realm: "england", provinceId: "prov_london", kind: "bridge", stage: 3 };
  const s = withWork(3);
  const news = noticeFor({ id: "e1", type: "GreatWorkCompleted", time: 0, payload }, ctxOf(s));
  assert.deepEqual([news.title, news.text], ["England finishes its Great Work", "London Bridge in Home Counties."]);
  assert.equal(noticeFor({ id: "e2", type: "GreatWorkCompleted", time: 0, payload: { ...payload, realm: "france", provinceId: "prov_paris", kind: "cathedral" } }, ctxOf(s)).level, "urgent");
  s.events.push({ id: "e1", type: "GreatWorkCompleted", time: 0, payload });
  assert.ok(dayPage(1, ctxOf(s)).others.some((t) => /England finished London Bridge/.test(t)));
  assert.match(tipHtml("morale:prov_paris", ctxOf(s)), /Notre-Dame/);
  const [advice] = adviceList([{ type: "BuildGreatWork", payload: {}, why: "Stage 1 of Notre-Dame: +6 morale in every province" }], [], ctxOf(s));
  assert.deepEqual([advice.title, advice.text, advice.go], ["Build your Great Work, Notre-Dame", "+6 morale in every province.", { kind: "build", id: "prov_paris" }]);
});

test("what is ordered in the city meanwhile waits for the Great Work, and says so", () => {
  const begun = engine.applyOrder(fresh(), order("p", "BuildGreatWork"), 0).state;
  Object.assign(begun.realms.france.resources, { gold: 5000, grain: 5000, timber: 5000, iron: 5000 });
  const s = engine.applyOrder(begun, order("p", "Build", { provinceId: "prov_paris", building: "road" }), 0).state;
  assert.equal(buildInfo("prov_paris", ctxOf(s)).queue[0].behindWork, true);
  const busy = engine.applyOrder(fresh(), order("p", "Build", { provinceId: "prov_paris", building: "road" }), 0).state;
  Object.assign(busy.realms.france.resources, { gold: 5000, grain: 5000 });
  assert.match(greatWorkInfo(ctxOf(busy)).blocked, /^The builders of .+ are busy/);
});

test("a finished work is one line at the end of the page (D-320)", () => {
  const w = greatWorkInfo(ctxOf(withWork(3)));
  assert.equal(isFinished(w), true);
  assert.match(finishedLineHtml(w), /Notre-Dame<\/strong> in [^:]+: <span class="good">\+6 morale/);
  assert.equal(isFinished(greatWorkInfo(ctxOf(withWork(2)))), false);
});
