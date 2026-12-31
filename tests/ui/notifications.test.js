// Notifications (M5, D-100): which events become a notice for the player, how loud, which ones
// pause the game, the cursor over the append-only log, and the card and log HTML. No DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { noticeFor, collectNotices, NOTICE_TYPES } from "../../ui/notifications/rules.js";
import { pickToasts, addToLog, toastHtml, logHtml, bellLabel, LOG_SIZE } from "../../ui/notifications/view.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const HC = "prov_highcrag";
const PLAYERS = [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }];
const west = { world, rules, realmId: "west" };
const east = { world, rules, realmId: "east" };
const ev = (type, payload, id = "evt_1", time = hours(5)) => ({ id, type, time, payload });

test("a battle you are in is urgent and pauses; one you aren't in is not shown", () => {
  const e = ev("BattleStarted", { battleId: "b1", provinceId: HC, road: null, attacker: { realm: "east", armies: ["army_2"] }, defender: { realm: "west", armies: ["army_1"] } });
  const n = noticeFor(e, west);
  assert.equal(n.level, "urgent");
  assert.equal(n.pause, true);
  assert.equal(n.provinceId, HC);
  assert.match(n.title, /Battle at /);
  assert.match(n.text, /attacks your army/);
  assert.match(noticeFor(e, east).text, /Your army attacks/);
  assert.equal(noticeFor(e, { ...west, realmId: "nobody" }), null);
});

test("battle result: victory is news, defeat urgent, and neither pauses", () => {
  const p = { battleId: "b1", provinceId: HC, attacker: { realm: "east" }, defender: { realm: "west" }, winnerRealm: "west", rounds: [1, 2, 3] };
  const won = noticeFor(ev("BattleResolved", p), west);
  const lost = noticeFor(ev("BattleResolved", p), east);
  assert.equal(won.level, "news");
  assert.match(won.title, /^Victory/);
  assert.match(won.text, /3 rounds/);
  assert.equal(lost.level, "urgent");
  assert.match(lost.title, /^Defeat/);
  assert.equal(won.pause || lost.pause, false);
});

test("sieges, raids and losses pause for the victim only", () => {
  const cases = [
    ["SiegeStarted", { provinceId: HC, realm: "east", owner: "west", armyIds: [], food: 2 }],
    ["OccupationStarted", { provinceId: HC, realm: "east", owner: "west", armyIds: [] }],
    ["RaidStarted", { provinceId: HC, realm: "east", owner: "west", armyIds: [] }],
    ["ProvinceCaptured", { provinceId: HC, from: "west", to: "east", armyIds: [] }],
  ];
  for (const [type, p] of cases) {
    const victim = noticeFor(ev(type, p), west);
    const doer = noticeFor(ev(type, p), east);
    assert.equal(victim.level, "urgent", type);
    assert.equal(victim.pause, true, type);
    assert.notEqual(doer, null, type);
    assert.equal(doer.pause, false, type);
    assert.notEqual(doer.level, "urgent", type);
  }
  assert.match(noticeFor(ev("SiegeStarted", cases[0][1]), west).text, /Food for 2 days/);
  assert.match(noticeFor(ev("ProvinceCaptured", cases[3][1]), east).text, /Occupy, Pillage or Raze/);
});

test("routine news for your realm only: buildings, companies, arrivals, your raids", () => {
  const routine = [
    ev("BuildingCompleted", { realm: "west", provinceId: HC, jobId: "j", building: "farmland", level: 2 }),
    ev("UnitRecruited", { realm: "west", provinceId: HC, jobId: "j", unit: "spearmen", armyId: "army_7" }),
    ev("ArmyArrived", { realm: "west", armyId: "army_7", provinceId: HC, final: true }),
    ev("RaidEnded", { provinceId: HC, realm: "west", owner: "east", hours: 12, loot: { gold: 40.4, grain: 0.2 } }),
  ];
  for (const e of routine) {
    const n = noticeFor(e, west);
    assert.equal(n.level, "info", e.type);
    assert.equal(n.pause, false, e.type);
    if (e.type !== "RaidEnded") assert.equal(noticeFor(e, east), null, e.type);
  }
  assert.match(noticeFor(routine[0], west).title, /Farmland 2/);
  assert.match(noticeFor(routine[1], west).text, /joined Army 7/);
  assert.match(noticeFor(routine[3], west).text, /Loot: 40 gold\./);
  assert.equal(noticeFor(ev("ArmyArrived", { realm: "west", armyId: "army_7", provinceId: HC, final: false }), west), null, "only the end of a march");
});

test("upkeep and world news; order echoes are silent", () => {
  const unpaid = noticeFor(ev("UpkeepUnpaid", { realm: "west", short: { gold: 3 } }), west);
  assert.equal(unpaid.level, "urgent");
  assert.equal(unpaid.pause, false);
  assert.equal(unpaid.provinceId, null);
  assert.equal(noticeFor(ev("UpkeepUnpaid", { realm: "east" }), west), null);
  const fallen = noticeFor(ev("RealmEliminated", { realm: "east", lastProvince: HC }), west);
  assert.equal(fallen.level, "news");
  assert.equal(fallen.provinceId, HC);
  for (const type of ["ArmyMoveOrdered", "ConstructionQueued", "RaidMoraleLost", "CaptureChoiceMade"]) {
    assert.equal(NOTICE_TYPES.includes(type), false, type);
    assert.equal(noticeFor(ev(type, { realm: "west", provinceId: HC }), west), null, type);
  }
});

test("a new season is news for every realm, does not pause, and says what it does", () => {
  const at = (season) => noticeFor(ev("SeasonChanged", { season, previous: "spring", year: 1 }), west);
  const autumn = at("autumn");
  assert.deepEqual([autumn.level, autumn.pause, autumn.provinceId, autumn.title], ["news", false, null, "Autumn begins"]);
  assert.match(autumn.text, /Output: grain \+50%\..*Raised levies cost their provinces twice as much/);
  assert.match(at("winter").text, /grain −50%, iron −20%, timber −20%\. Marching speed: plains −25%, mountains −70%/);
  assert.equal(at("summer").text, "Normal output. Marching at full speed.");
  assert.match(at("spring").text, /Levy pools refill faster/);
});

test("the cursor reads each event once; a shorter log (new game) starts over", () => {
  let s = structuredClone(engine.createGame({ gameSeed: 5, players: PLAYERS }));
  const start = s.events.length;
  const r = engine.applyOrder(s, order("player_1", "Build", { provinceId: Object.keys(s.provinces).find((id) => s.provinces[id].owner === "west"), building: "farmland" }), 0);
  assert.equal(r.ok, true, r.reason);
  s = engine.advanceTo(r.state, hours(48));
  const first = collectNotices(s, start, west);
  assert.ok(first.notices.some((n) => n.title.includes("Farmland 1")), "the finished farm");
  assert.equal(first.cursor, s.events.length);
  assert.deepEqual(collectNotices(s, first.cursor, west).notices, []);
  assert.equal(collectNotices({ events: [] }, first.cursor, west).cursor, 0);
});

test("cards: urgent first, at most three; the log keeps the newest hundred", () => {
  const mk = (id, level) => ({ id, time: 0, level, pause: false, icon: "!", title: id, text: "", provinceId: null });
  const batch = [mk("a", "info"), mk("b", "urgent"), mk("c", "news"), mk("d", "info"), mk("e", "urgent")];
  assert.deepEqual(pickToasts(batch).map((n) => n.id), ["e", "b", "c"]);
  let store = { items: [], unread: 0 };
  store = addToLog(store, batch);
  assert.deepEqual(store.items.map((n) => n.id), ["e", "d", "c", "b", "a"]);
  assert.equal(store.unread, 5);
  store = addToLog(store, Array.from({ length: 120 }, (_, i) => mk(`x${i}`, "info")));
  assert.equal(store.items.length, LOG_SIZE);
  assert.equal(store.items[0].id, "x119");
  assert.equal(store.unread, LOG_SIZE);
  assert.deepEqual(bellLabel(0), { text: "", label: "News" });
  assert.equal(bellLabel(120).text, "99+");
});

test("card and log HTML: escaped, clickable when there is a province", () => {
  const n = { id: "evt_9", time: hours(26), level: "urgent", pause: true, icon: "swords", title: "Battle <at> X", text: "a & b", provinceId: HC };
  const card = toastHtml(n, { paused: true });
  assert.match(card, /role="alert"/);
  assert.match(card, new RegExp(`data-province="${HC}"`));
  assert.match(card, /Battle &lt;at&gt; X/);
  assert.match(card, /a &amp; b/);
  assert.match(card, /Game paused/);
  assert.match(card, /Day 2 · 02:00/);
  assert.match(toastHtml({ ...n, provinceId: null, level: "news" }), /role="status".*disabled/);
  const log = logHtml({ items: [n, { ...n, id: "evt_8" }], unread: 1 }, { autoPause: true });
  assert.equal((log.match(/class="notice urgent unread"/g) ?? []).length, 1);
  assert.match(log, /class="notice-day">Day 2<\/li>[\s\S]*notice-time muted">02:00</, "a heading for the day, the hour on each line");
  assert.match(log, /Auto-pause on/);
  assert.match(logHtml({ items: [], unread: 0 }, { autoPause: false }), /Auto-pause off[\s\S]*Nothing has happened yet/);
});

test("realms go by their short name in the news, with an article where English wants one (D-319)", () => {
  const named = (name) => ({ ...west, world: { ...world, realms: { ...world.realms, east: { ...world.realms.east, name } } } });
  const war = (name) => noticeFor(ev("FleetSlippedAway", { fleetId: "fleet_1", realm: "east", by: "west", zoneId: Object.keys(world.seas?.zones ?? { x: 1 })[0], to: HC }), named(name));
  assert.match(war("Kingdom of Portugal").text, /^Portugal's ships fled/);
  assert.match(war("Byzantine Empire").text, /^The Byzantine Empire's ships fled/);
});
