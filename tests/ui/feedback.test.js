// "Send feedback" (D-349): what the text holds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../../engine/index.js";
import { loadWorld } from "../../host/loadGame.js";
import { feedbackFacts, feedbackText } from "../../ui/feedback.js";
import { feedbackHtml } from "../../ui/panels/feedback.js";
import { VERSION } from "../../ui/releases.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const { world } = await loadWorld("tiny", "duel", { root: FIXTURE_MAPS, rules });
const state = createEngine(rules, { world }).createGame({ gameSeed: 987654321, pace: "swift", years: 2, players: [{ id: "p", realmId: "west" }] });
const about = { world, rules, state, realmId: "west", difficulty: "hard", speed: rules.data.time.gameSpeeds.singleplayerFast, screen: "pc · mouse · 1440 × 900", browser: "Test/1.0" };

test("the facts say which version, match and screen it is about", () => {
  const text = feedbackFacts(about).join("\n");
  for (const part of [`Version ${VERSION}`, world.scenario.name, "Kingdom of the West", "Day 1 · 00:00", "Hard", "Swift", "2 years", "Speed: Fast", "1440 × 900", "Test/1.0"]) assert.ok(text.includes(part), part);
  assert.ok(!text.includes("Error"));
  assert.ok(!text.includes("987654321"), "the seed stays hidden");
  assert.match(feedbackFacts({ ...about, speed: 5000, error: "it broke" }).join("\n"), /Speed: x5000[\s\S]*Error: it broke/);
});

test("the text begins with the player's own words", () => {
  assert.equal(feedbackText("  Too hard. ", ["a", "b"]), "Restless Crowns: feedback\n\nToo hard.\n\n---\na\nb\n");
  assert.match(feedbackText(" ", []), /\(no words\)/);
});

test("the window shows every fact and escapes what it shows", () => {
  const html = feedbackHtml({ facts: ["<b>1", "two"], words: "</textarea><i>" });
  assert.match(html, /&lt;b&gt;1\ntwo/);
  assert.ok(!html.includes("<i>"));
});
