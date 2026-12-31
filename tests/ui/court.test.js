// The court: ruler, commanders, captives, appointing (M8, D-133). No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { courtHtml, courtInfo, realmNumbersHtml } from "../../ui/panels/court.js";
import { pressCourt } from "../../ui/panels/captives.js";
import { orderFor } from "../../ui/orders.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] }));
const info = (s) => courtInfo({ world, engine, state: s, playerId: "player_1" });
const html = (s, v) => courtHtml(info(s), v);

test("the ruler: who he is, what he does, who would follow him and how likely that is", () => {
  const s = fresh();
  assert.match(html(s), /Aldric the Fair<\/strong> <span class="muted">40<[\s\S]*Martial <\/span>6<[\s\S]*\+5% damage when leading an army[\s\S]*Just/);
  assert.match(html(s), /data-go="province:prov_westmarch">In Westmarch/);
  assert.match(html(s), /Heir: a grown child/);
  assert.doesNotMatch(html(s), /risk of death/, "too young");
  s.characters.char_1.age = 60;
  assert.match(html(s), /3\.2% risk of death/);
  s.characters.char_1.age = 20;
  assert.match(html(s), /Heir: Sir Bertram/);
});

test("commanders: places used, where each one is, and a link to his army", () => {
  const s = fresh();
  s.armies.army_1.commanderId = "char_2";
  s.characters.char_2.armyId = "army_1";
  assert.match(html(s), /Commanders <span class="muted">2 of 2/);
  assert.match(html(s), /data-go="army:army_1">Leads [^<]* in Westmarch/);
  assert.match(realmNumbersHtml(info(s)), /Provinces<\/span><\/dt><dd>2</);
});

test("an own lord held captive: who has him and what he costs, no link", () => {
  const s = fresh();
  Object.assign(s.characters.char_2, { status: "captured", captivity: { realm: "east", since: 0, ransom: 900 } });
  assert.match(html(s), /<span class="blocked">Held by [^<]*</);
  assert.match(html(s), /data-captive="Ransom:char_2:900"/);
  assert.equal(info(s).commanders[0].go, "");
  assert.equal(info(s).held.length, 0);
});

test("appointing at court: greyed out with the reason, else an order whose refusal shows here", () => {
  const s = fresh();
  assert.match(html(s), /Training Grounds 3[\s\S]*data-court-appoint disabled/);
  s.characters.char_3.status = "dead";
  assert.match(html(s), /data-court-appoint>/);
  assert.match(html(s, { courtNotice: "No <gold>" }), /No &lt;gold&gt;/);
  const sent = [];
  assert.ok(pressCourt({ dataset: {}, hasAttribute: (a) => a === "data-court-appoint" }, { orders: { button: (t, v) => sent.push(orderFor(t, v, { province: null, army: null })) } }));
  assert.deepEqual(sent, [{ type: "AppointCommander", payload: {}, section: "court" }]);
});

test("a realm without a living ruler or commanders still shows its court", () => {
  const s = fresh();
  for (const c of Object.values(s.characters)) c.status = "dead";
  assert.match(html(s), /no ruler[\s\S]*Nobody yet/);
});

test("the realm's number of armies counts those at sea too (D-319)", () => {
  const s = fresh(), n = info(s).armies;
  const [id, army] = Object.entries(s.armies).find(([, a]) => a.owner === "west" && a.role === "field");
  delete s.armies[id];
  s.voyages = { [id]: { army } };
  assert.equal(info(s).armies, n);
});
