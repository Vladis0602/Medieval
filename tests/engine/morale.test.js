// Province morale (M4, GDD §6, D-085): target from the realm's base, culture, distance and buildings;
// hourly drift toward it; parity with tools/maplib.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createEngine, buildWorld, moraleTarget, driftMorale, distancePenalty, greatCircleKm, hours, warsOf } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const cfg = rules.data.economy.morale;
const B = rules.buildings.buildings;
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

const tinyFiles = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const tiny = buildWorld(rules, tinyFiles.map, tinyFiles.scenario);
const tinyEngine = createEngine(rules, { world: tiny });
const fresh = () => tinyEngine.createGame({ gameSeed: 7 });

const euFiles = await loadMapFiles("europe", "1200");
const europe = buildWorld(rules, euFiles.map, euFiles.scenario);
const euStart = createEngine(rules, { world: europe }).createGame({ gameSeed: 1 });

test("distance: nothing up to freeKm, then in proportion, capped", () => {
  const d = cfg.distance;
  assert.equal(distancePenalty(cfg, 0), 0);
  assert.equal(distancePenalty(cfg, d.freeKm), 0);
  assert.ok(near(distancePenalty(cfg, d.freeKm + d.stepKm), d.penaltyPerStep));
  assert.ok(near(distancePenalty(cfg, d.freeKm + 2.5 * d.stepKm), 2.5 * d.penaltyPerStep));
  assert.equal(distancePenalty(cfg, 100_000), d.maxPenalty);
  assert.ok(near(greatCircleKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }), 111.19, 1e-3), "one degree at the equator");
});

test("target: realm base + culture + distance + buildings, within min..max", () => {
  const s = structuredClone(fresh());
  const t = (pid) => moraleTarget(rules, tiny, s, pid);
  const capital = s.realms.west.capital;
  assert.deepEqual(t(capital).parts, {
    base: tiny.realms.west.baseMorale, culture: 0, distance: 0,
    buildings: Object.entries(s.provinces[capital].buildings).reduce((sum, [id, l]) => sum + (B[id].effects.moraleAdd ?? 0) * l, 0),
    works: 0,
    levies: 0,
    ruler: 5, // Aldric the Fair is Just
    deeds: 0,
    taxes: 0,
    size: 0,
    wars: cfg.war.perWar,
    army: 5, // its army stands in the capital
    conquest: 0,
  });
  // A Church and more Market levels raise it; a foreign culture lowers it.
  const pid = "prov_greenwood";
  const before = t(pid);
  s.provinces[pid].buildings = { church: 2, market_town: 1 };
  assert.ok(near(t(pid).parts.buildings, 2 * B.church.effects.moraleAdd + B.market_town.effects.moraleAdd));
  s.provinces[pid].owner = "east"; // as if captured (M5): east's culture and capital apply
  const foreign = t(pid);
  assert.equal(foreign.parts.base, tiny.realms.east.baseMorale);
  assert.equal(foreign.parts.culture, tiny.provinces[pid].culture === tiny.realms.east.culture ? 0 : cfg.cultureMismatch);
  assert.notDeepEqual(foreign, before);
  // Clamped.
  s.provinces[pid].buildings = { church: 2, market_town: 3 };
  s.provinces[pid].owner = "west";
  assert.ok(t(pid).target <= cfg.max);
});

test("drift: up and down at their rates, slower losses with a Church, never past the target", () => {
  const { up, down } = cfg.driftPerHour;
  assert.equal(driftMorale(rules, 50, 70, {}, 2), 50 + 2 * up);
  assert.equal(driftMorale(rules, 69.5, 70, {}, 2), 70, "stops at the target");
  assert.equal(driftMorale(rules, 70, 50, {}, 2), 70 - 2 * down);
  const slow = B.church.effects.moraleLossSlowerPct;
  assert.ok(near(driftMorale(rules, 70, 50, { church: 1 }, 2), 70 - 2 * down * (1 - slow)));
  assert.equal(driftMorale(rules, 50, 70, { church: 1 }, 2), 50 + 2 * up, "the Church doesn't speed up gains");
  assert.equal(driftMorale(rules, 51, 50, {}, 5), 50);
});

test("the economy tick moves every province toward its target, and stays there", () => {
  const s0 = fresh();
  const s1 = tinyEngine.advanceTo(s0, hours(1));
  const { up, down } = cfg.driftPerHour;
  for (const pid of tiny.provinceIds) {
    const target = moraleTarget(rules, tiny, s0, pid).target;
    const m0 = s0.provinces[pid].morale;
    const expect = m0 < target ? Math.min(target, m0 + up) : Math.max(target, m0 - down);
    assert.ok(near(s1.provinces[pid].morale, expect), `${pid}: ${s1.provinces[pid].morale} vs ${expect}`);
  }
  const later = tinyEngine.advanceTo(s0, hours(100));
  for (const pid of tiny.provinceIds) assert.ok(near(later.provinces[pid].morale, moraleTarget(rules, tiny, later, pid).target), pid);
});

test("Europe 1200: distant and foreign provinces get lower targets", () => {
  const t = (pid) => moraleTarget(rules, europe, euStart, pid);
  assert.equal(t("prov_brabant").parts.culture, cfg.cultureMismatch, "western Brabant under the Welfs");
  assert.ok(t("prov_dyrrhachium").parts.distance < -10, "Dyrrhachium is ~800 km from Constantinople");
  assert.equal(t("prov_constantinople").parts.distance, 0);
  assert.equal(t("prov_bavaria").parts.base, europe.realms.hre.baseMorale, "the realm base where no override is set");
  assert.ok(t("prov_dyrrhachium").target < t("prov_adrianople").target, "farther than Thrace");
});

test("moraleTarget matches maplib.morale_target on every Europe province at the start", async () => {
  const py = spawnSync(process.platform === "win32" ? "py" : "python3", ["-c", [
    "import json, sys",
    "sys.path.insert(0, 'tools')",
    "from maplib import morale_target, load_json",
    "m = load_json('map/europe/map.json'); s = load_json('map/europe/scenario-1200.json')",
    "print(json.dumps({p['id']: [morale_target(m, s, p['id'], levied=l, taxes=t, owned=n) for l, t, n in ((False, 'normal', None), (True, 'high', 20))] for p in m['provinces']}))",
  ].join("\n")], { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const expected = JSON.parse(py.stdout);
  const levied = structuredClone(euStart);
  for (const r of Object.values(levied.realms)) if (r.taxes) r.taxes.level = "high";
  for (const p of Object.values(levied.provinces)) p.muster = [{ id: "mus_1", units: { levy_spearmen: 1 } }];
  for (const pid of europe.provinceIds) {
    for (const [i, state] of [euStart, levied].entries()) {
      const js = moraleTarget(rules, europe, state, pid, i ? Object.fromEntries(europe.realmIds.map((r) => [r, 20])) : undefined);
      const [target, parts] = expected[pid][i];
      assert.ok(near(js.target, target), `${pid} target ${js.target} vs ${target}`);
      for (const k of Object.keys(parts)) assert.ok(near(js.parts[k], parts[k]), `${pid} ${k}`);
    }
  }
  assert.equal(Object.keys(expected).length, europe.provinceIds.length);
});

test("scenario loyalty lasts: an override is the province's base for that realm, and only that realm", () => {
  const t = (state, pid) => moraleTarget(rules, europe, state, pid);
  const market = B.market_town.effects.moraleAdd;
  const con = t(euStart, "prov_constantinople");
  assert.equal(con.loyal, true);
  assert.deepEqual(con.parts, { base: europe.realms.byzantium.moraleOverrides.prov_constantinople, culture: 0, distance: 0, buildings: market, works: 0, levies: 0, ruler: 0, deeds: 0, taxes: 0, size: 0, wars: warsOf(euStart, "byzantium").length * cfg.war.perWar, army: con.parts.army, conquest: 0 });
  const slavonia = t(euStart, "prov_slavonia");
  assert.ok(con.parts.army > 0, "its army stands there");
  assert.equal(slavonia.target - slavonia.parts.ruler, europe.realms.hungary.moraleOverrides.prov_slavonia, "culture and distance are part of the override");
  assert.equal(t(euStart, "prov_adrianople").loyal, false);
  // Held for a game day, loyal provinces stay at their override.
  const later = createEngine(rules, { world: europe }).advanceTo(euStart, hours(24));
  assert.ok(near(later.provinces.prov_swabia.morale, europe.realms.hre.moraleOverrides.prov_swabia + cfg.war.perWar));
  // Captured by another realm (M5), the normal formula applies.
  const taken = structuredClone(euStart);
  taken.provinces.prov_slavonia.owner = "venice";
  assert.equal(t(taken, "prov_slavonia").loyal, false);
  assert.equal(t(taken, "prov_slavonia").parts.base, europe.realms.venice.baseMorale);
});
