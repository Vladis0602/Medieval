// The list of saves, and when the game saves itself (M12, D-164).
import { test } from "node:test";
import assert from "node:assert/strict";
import { days } from "../../engine/index.js";
import { createSaver, savesHtml } from "../../ui/saves.js";
import { savedGameUrl, newGameUrl } from "../../ui/setup.js";

const levels = { normal: { name: "Normal" } };
const head = (id, o = {}) => ({ id, kind: "auto", gameId: id, savedAt: 1e12, realmName: "France", color: "#112233", difficulty: "normal", time: days(4), over: false, ...o });

test("nothing saved, nothing shown; else the last unfinished game is one press away", () => {
  assert.equal(savesHtml({ heads: [], levels }), "");
  const html = savesHtml({ heads: [head("a", { over: true }), head("b", { realmName: "<i>" }), head("c"), head("d")], levels });
  assert.match(html, /data-load="b" data-continue>Continue as &lt;i&gt; · Day 5</);
  assert.match(html, /Finished · Normal · Autosave/);
  assert.doesNotMatch(html, /data-load="d"/);
  assert.match(html, /Show all 4/);
  assert.match(savesHtml({ heads: [head("a"), head("b"), head("c"), head("d")], levels, all: true }), /data-load="d"/);
  assert.doesNotMatch(savesHtml({ heads: [head("a", { over: true })], levels }), /data-continue/);
  assert.match(savesHtml({ heads: [head("a")], levels, sure: "a" }), /Press again to delete/);
  const maps = [{ id: "m", name: "Small" }, { id: "big", name: "Big (all of it)" }];
  const told = savesHtml({ heads: [head("a", { mapId: "big", pace: "swift" })], levels, paces: { swift: { name: "Swift" } }, maps });
  assert.match(told, / · Big · .*Swift · /);
  assert.match(savesHtml({ heads: [head("a")], levels, busy: true }), /disabled>Loading/);
});

function saver(save) {
  const o = { view: {}, news: [], tick: null, hide: null, calls: [], unsaved: [] };
  const page = { visibilityState: "visible", addEventListener: (_n, f) => { o.hide = () => { page.visibilityState = "hidden"; f(); }; } };
  o.it = createSaver({ host: { getState: () => o.view, save: async (k) => { o.calls.push(k); return save(k); } }, onNews: (...n) => o.news.push(n), onUnsaved: (t) => o.unsaved.push(t), page: /** @type {any} */ (page), every: (f) => { o.tick = f; } });
  return o;
}

test("it saves now and then and when the page is hidden, but only if something happened", async () => {
  const o = saver(async () => ({ time: days(1) }));
  await o.tick();
  await o.tick();
  assert.deepEqual(o.calls, ["auto"]);
  assert.deepEqual(o.news, [["Autosaved: Day 2 · 00:00", false]]);
  o.view = {};
  o.hide();
  assert.equal(await o.it.auto(), true);
  assert.deepEqual(o.calls, ["auto", "auto"], "asked twice at once, written once");
  await o.it.manual();
  assert.deepEqual(o.calls.at(-1), "manual");
});

test("after a save by hand the autosave still catches up: what loads it must not go back in time", async () => {
  const o = saver(async () => ({ time: days(1) }));
  await o.it.auto();
  o.view = {};
  await o.it.manual();
  assert.equal(await o.it.auto(), true);
  assert.deepEqual(o.calls, ["auto", "manual", "auto"]);
});

test("a failed save says so and is tried again", async () => {
  const o = saver(async () => { throw new Error("full"); });
  assert.equal(await o.it.auto(), false);
  assert.deepEqual(o.news, [["Not saved: full", true]]);
  await o.tick();
  assert.equal(o.calls.length, 2);
  assert.deepEqual(o.unsaved, ["Not saved: full"], "told on the screen once, not every half minute");
});

test("addresses: a save's leads to that save alone", () => {
  const url = savedGameUrl(new URLSearchParams("debug=1&realm=x&seed=4"), "auto_1");
  assert.equal(url.toString(), "debug=1&load=auto_1");
  assert.equal(newGameUrl(url).toString(), "debug=1");
});
