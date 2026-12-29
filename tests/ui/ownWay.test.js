// The way of a march on screen (D-275): round hostile land, the player's own stops, and what asks first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSelection } from "../../ui/selection.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { groupBarHtml, groupInfo } from "../../ui/panels/armyGroup.js";
import { wayInfo } from "../../ui/panels/crossing.js";
import { targetPayload } from "../../ui/map/roads.js";
import { orderFor } from "../../ui/orders.js";
import { engine, world, setup, later, ok, WM, GW, IH, HC } from "../fixtures/seaWorld.js";

const FM = world.provinces[WM].neighbors.map((n) => n.id).find((p) => p !== GW);
function game() {
  const s = setup({ wars: [["west", "east"]] });
  for (const p of world.provinceIds) s.provinces[p].owner = p === HC ? "south" : "west";
  for (const [id, a] of Object.entries(s.armies)) if (a.owner !== "west") delete s.armies[id];
  for (const id of ["army_a", "army_b"]) s.armies[id] = { id, owner: "west", location: WM, units: { men_at_arms: 4 }, commanderId: null, role: "field", move: null, wait: null, road: null, raiding: false, forced: false, standing: null, siegeOrder: "blockade", homes: {}, lost: {} };
  return s;
}
const ctx = (s) => ({ world, engine, state: engine.visibleState(s, "p_west"), playerId: "p_west" });

test("Shift + click adds stops, a click ends the way, Backspace takes one back", () => {
  const sel = createSelection();
  sel.pickArmy("army_a");
  sel.addStop({ province: GW });
  sel.addStop({ province: GW });
  sel.addStop({ province: IH });
  assert.deepEqual(sel.target, { province: IH, via: [GW] }, "the same stop twice counts once");
  assert.deepEqual(targetPayload(sel.onRoute({ province: FM })), { provinceId: FM, via: [GW, IH] });
  assert.deepEqual(sel.onRoute({ province: IH }), sel.target);
  sel.dropStop();
  assert.deepEqual(sel.target, { province: GW, via: [] });
  sel.dropStop();
  assert.equal(sel.isRouting(), false);
  assert.deepEqual(sel.onRoute({ province: FM }), { province: FM });
});

test("the card shows the player's own way and orders it", () => {
  const s = game(), target = { province: IH, via: [GW, WM, FM] };
  const info = armyInfo("army_a", target, ctx(s));
  assert.deepEqual(info.order.path, [WM, GW, WM, FM, IH]);
  const html = armyBarHtml(info, { mode: "move" });
  assert.match(html, /Your own way: 4 stops/);
  assert.match(html, /data-drop-stop/);
  assert.deepEqual(orderFor("Move", IH, { army: "army_a", province: null, target }).payload, { armyId: "army_a", provinceId: IH, via: [GW, WM, FM] });
  assert.match(groupBarHtml(groupInfo(["army_a", "army_b"], target, ctx(s)), { mode: "move" }), /Your own way: 4 stops/);
});

test("on the march the arrival is that of the way it takes", () => {
  let s = ok(game(), "west", "Move", { armyId: "army_a", provinceId: IH, via: [GW, WM, FM] });
  const { etaAt } = s.events.findLast((e) => e.type === "ArmyMoveOrdered").payload;
  s = later(s, 5);
  assert.ok(Math.abs(armyInfo("army_a", null, ctx(s)).etaAt - etaAt) < 60_000);
});

test("a road that leads only through hostile land is asked about, unless the player set it", () => {
  const s = game();
  for (const p of [GW, FM]) s.provinces[p].owner = "east";
  const way = wayInfo("army_a", { province: IH }, ctx(s));
  if (way.sea) assert.equal(way.blocked, null); else { assert.equal(way.ask, true); assert.match(way.warnings[0], /only way by land goes through enemy land/); }
  const own = wayInfo("army_a", { province: IH, via: [GW] }, ctx(s));
  assert.ok(!own.sea && !own.ask && own.path.includes(GW));
});

test("by ship rather than through hostile land", () => {
  const s = game();
  for (const p of [GW, FM]) s.provinces[p].owner = "east";
  s.provinces[WM].buildings.port = 1;
  s.realms.west.resources.gold = 9000;
  const way = wayInfo("army_a", { province: IH }, ctx(s));
  assert.equal(way.by, "sea");
  assert.equal(way.other.by, "land");
});
