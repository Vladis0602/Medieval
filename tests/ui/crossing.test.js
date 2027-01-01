// Crossing the sea on screen (D-198): the two ways to a target, the card, armies on ships, and the news.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { seaChart, voyageLine, voyageMarkers } from "../../ui/map/fleets.js";
import { armyShown } from "../../ui/map/armies.js";
import { figureKind } from "../../ui/parts/figures.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { landingThreats, wayInfo, wayTooltipHtml } from "../../ui/panels/crossing.js";
import { fleetBarHtml, fleetInfo, seaTipHtml } from "../../ui/panels/fleet.js";
import { groupInfo, groupOrders, groupTooltipHtml } from "../../ui/panels/armyGroup.js";
import { outlinerInfo } from "../../ui/panels/outliner.js";
import { noticeFor } from "../../ui/notifications/rules.js";
import { orderFor } from "../../ui/orders.js";
import { days } from "../../engine/index.js";
import { lossesThere } from "../../ui/panels/losses.js";
import { rules, order } from "../helpers.js";
import { engine, world, map as mapData, setup, fleet, ok, later, of, WM, IH, HC, W, E } from "../fixtures/seaWorld.js";

const chart = seaChart(createMapModel(mapData));
const ctx = (state, realm = "west") => ({ world, engine, state: engine.visibleState(state, `p_${realm}`), playerId: `p_${realm}` });
let n = 0;
function army(s, owner, at, units = { men_at_arms: 6 }) {
  const id = `army_${900 + ++n}`;
  s.armies[id] = { id, owner, location: at, units: { ...units }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return id;
}
/** West at war with East across the sea; every way by land is closed by peace, unless `open`. */
function game(open = false) {
  const s = setup({ wars: [["west", "east"], ...(open ? [["west", "south"], ["west", "north"]] : [])] });
  for (const pid of world.provinceIds) if (![WM, IH].includes(pid)) s.provinces[pid].owner = "south";
  return s;
}
const until = (s, done) => { for (let i = 0; i < 400 && !done(s); i++) s = later(s, 1); assert.ok(done(s)); return s; };

test("no road there: the way is by ship, with its time, its price and the shore", () => {
  const s = game();
  const id = army(s, "west", WM);
  const w = wayInfo(id, { province: IH }, ctx(s));
  assert.equal(w.type, "Embark");
  assert.equal(w.cost, 6 * rules.sea.transport.goldPerCompany);
  assert.deepEqual(w.zones, [W, E]);
  assert.equal(w.other, undefined);
  const card = armyBarHtml(armyInfo(id, { province: IH }, ctx(s)), { mode: "move" });
  assert.match(card, /Cross to|Attack/);
  assert.match(card, /90 for the ships/);
  assert.match(card, /board in Westmarch/);
  assert.match(card, /data-move="Embark" data-target="prov_ironhold"/);
  const o = orderFor("Embark", IH, { province: null, army: id });
  assert.equal(engine.checkOrder(s, order("p_west", o.type, o.payload)), null);
});

test("a road and the sea: the player can choose, and keeps his road when ships gain little", () => {
  const s = game(true);
  const id = army(s, "west", WM);
  const w = wayInfo(id, { province: IH }, ctx(s));
  assert.ok(w.other);
  const sea = wayInfo(id, { province: IH }, ctx(s), "sea"), land = wayInfo(id, { province: IH }, ctx(s), "land");
  assert.deepEqual([sea.type, land.type], ["Embark", "Move"]);
  assert.equal(sea.other.hours, land.hours);
  assert.equal(Boolean(w.sea), sea.hours <= land.hours * 0.75);
  assert.match(armyBarHtml(armyInfo(id, { province: IH }, ctx(s), { by: "sea" }), { mode: "move" }), /data-by="land" aria-pressed="false"/);
  assert.match(wayTooltipHtml(land), /By ship: /);
});

test("why it can't cross is said; inland the road is all there is", () => {
  const s = game();
  const id = army(s, "west", WM);
  s.realms.west.resources.gold = 10;
  assert.match(wayTooltipHtml(wayInfo(id, { province: IH }, ctx(s))), /Hiring ships costs 90 gold/);
  s.realms.west.resources.gold = 1000;
  s.provinces[WM].buildings = {};
  assert.match(wayTooltipHtml(wayInfo(id, { province: IH }, ctx(s))), /No open Port/);
  assert.ok(!wayInfo(id, { province: HC }, ctx(s)).sea);
});

test("hostile fleets on the way are named, and what an escort changes", () => {
  const s = game();
  const id = army(s, "west", WM);
  fleet(s, "east", W, { cog: 3 }, "guard");
  const hidden = wayTooltipHtml(wayInfo(id, { province: IH }, ctx(s)));
  assert.match(hidden, /You can't see who is in the West Sea/, "its middle is far from our shores (D-336)");
  assert.doesNotMatch(hidden, /ships of Duchy/);
  fleet(s, "west", W, { cog: 1 }, "raid"); // a lookout
  const text = () => wayTooltipHtml(wayInfo(id, { province: IH }, ctx(s)));
  assert.match(text(), /3 ships of Duchy of the East in the West Sea/);
  assert.match(text(), /They sink about 36%/);
  fleet(s, "west", WM, { war_galley: 2 }, "escort");
  assert.match(text(), /2 ships sail along as escort/);
  assert.match(text(), /If your escort loses/);
});

test("boarding and at sea: status, commands, marker, line, list and another landing", () => {
  let s = game();
  const id = army(s, "west", WM);
  s = ok(s, "west", "Embark", { armyId: id, provinceId: IH });
  let a = armyInfo(id, null, ctx(s));
  assert.match(a.status, /Boarding in Westmarch for Ironhold, sails in/);
  assert.equal(a.blocked.halt, undefined, "Halt calls it off");
  assert.equal(outlinerInfo(ctx(s)).armies.find((x) => x.id === id).idle, false);
  s = until(s, (x) => x.voyages[id]?.leg.from === W);
  const view = ctx(s).state;
  a = armyInfo(id, null, ctx(s));
  assert.match(a.status, /Sailing to Ironhold/);
  assert.ok(a.etaAt > s.time && a.commandable && a.blocked.halt && !a.blocked.move);
  assert.ok(outlinerInfo(ctx(s)).armies.some((x) => x.id === id && x.moving));
  const [m] = voyageMarkers(chart, view);
  assert.equal(m.text, "6");
  assert.equal(armyShown(view, m.id), view.voyages[id].army, "walking up from the shore it still has its own figure (D-291)");
  assert.notEqual(figureKind(engine.rules.units, armyShown(view, m.id)), "unknown");
  const line = voyageLine(chart, view.voyages[id], s.time);
  assert.deepEqual(line.at(-1), chart.at(IH));
  const back = armyInfo(id, { province: WM }, ctx(s));
  assert.equal(back.order.type, "RedirectVoyage");
  assert.match(armyBarHtml(back, { mode: "move" }), /data-move="RedirectVoyage"/);
  s = ok(s, "west", "RedirectVoyage", { armyId: id, provinceId: WM });
  assert.match(armyInfo(id, null, ctx(s)).status, /to Westmarch/);
});

test("the enemy sees ships off its coast, and any fleet that isn't raiding can catch them", () => {
  let s = game();
  const id = army(s, "west", WM);
  s = ok(s, "west", "Embark", { armyId: id, provinceId: IH });
  s = until(s, (x) => x.voyages[id]?.leg.to === IH);
  assert.deepEqual(landingThreats(ctx(s, "east")), [], "still far out (D-336)");
  fleet(s, "east", E, { cog: 1 }, "raid"); // a lookout
  const east = ctx(s, "east");
  assert.deepEqual(landingThreats(east).map((t) => t.zone), [E]);
  assert.match(armyInfo(id, null, east).status, /At sea in the East Sea/);
  assert.match(seaTipHtml(E, east), /Kingdom of the West \(enemy\)<\/dt><dd>an army on ships/);
  const f = fleet(s, "east", IH, { cog: 2 });
  assert.match(fleetBarHtml(fleetInfo(f, E, ctx(s, "east")), { mode: "move" }), /1 enemy army is at sea there/);
});

test("a group crosses together: one order each, one price", () => {
  const s = game();
  const ids = [army(s, "west", WM), army(s, "west", WM, { knights: 2 })];
  const g = groupInfo(ids, { province: IH }, ctx(s), { together: true });
  assert.equal(g.march.ships, 2);
  assert.match(groupTooltipHtml(g.march), /By ship: 120 gold/);
  assert.deepEqual(groupOrders(g.march, { provinceId: IH }, s.time).map((o) => o.type), ["Embark", "Embark"]);
});

test("a fleet can be told to escort, and the news tell both sides", () => {
  let s = game();
  const f = fleet(s, "west", WM, { cog: 1 }, "escort");
  assert.match(fleetBarHtml(fleetInfo(f, null, ctx(s))), /data-fleet="task:escort" aria-pressed="true"/);
  delete s.fleets[f];
  fleet(s, "east", W, { cog: 2 }, "guard");
  const id = army(s, "west", WM, { men_at_arms: 10 });
  s = ok(s, "west", "Embark", { armyId: id, provinceId: IH });
  s = until(s, (x) => of(x, "ArmyLanded").length > 0);
  const told = (realmId) => s.events.map((e) => noticeFor(e, { world, rules, realmId })).filter(Boolean).map((x) => x.title).join("|");
  assert.match(told("west"), /sails.*attacked at sea.*landed/);
  assert.match(told("east"), /A landing turned back/);
});

test("the card of a crossing tells of hunger where it lands, and of a harsher season soon after (D-270)", () => {
  const s = game(), small = army(s, "west", WM, { men_at_arms: 1 }), large = army(s, "west", WM, { men_at_arms: 19 });
  const card = (id) => armyBarHtml(armyInfo(id, { province: IH }, ctx(s)), { mode: "move" });
  assert.match(card(large), /strength a day in Ironhold \(\w+\): it needs supplies for 19/);
  assert.doesNotMatch(card(small), /needs supplies/);
  const { lengthDays, order: seasons } = rules.terrain.seasons, first = Math.max(0, seasons.indexOf(world.scenario.startSeason ?? seasons[0]));
  const winter = ((seasons.indexOf("winter") - first + seasons.length) % seasons.length) * days(lengthDays);
  const view = { world, engine, state: s }, a = s.armies[large];
  assert.match(lossesThere(a, IH, winter - days(2), view).soon, /^Winter begins about 2 days after it arrives\. Loses about \d+% strength a day there then/);
  assert.equal(lossesThere(a, IH, winter - days(5), view).soon, "", "too far off");
  assert.equal(lossesThere(a, IH, winter + days(1), view).soon, "", "it is winter already");
});

test("a landing on an open shore with a battle ahead tells how well the army fights, and when it arrives", () => {
  const s = game(), id = army(s, "west", WM);
  army(s, "east", IH, { men_at_arms: 4 });
  Object.assign(s.provinces[IH], { buildings: {}, fortLevel: 0, garrison: {} });
  const r = wayInfo(id, { province: IH }, ctx(s), "sea"), text = wayTooltipHtml(r);
  assert.ok(r.shore, "open shore");
  assert.ok( ["battle", "unknown"].includes(r.forecast.kind), r.forecast.kind);
  assert.match(text, /fights at \d+% until it is in order again, \d+ h after it lands/);
  assert.match(text, /\d+ h · arrives Day \d+ · \d\d:\d\d/);
});
