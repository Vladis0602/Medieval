// The design document repeats some numbers of the game to explain its rules. These tests keep the most important ones
// true (D-304): if one fails, either the document or the data was changed without the other.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const json = (path) => JSON.parse(read(path));
const gdd = read("docs/GAME_DESIGN.md");
const buildings = json("engine/data/buildings.json");
const says = (text) => assert.ok(gdd.includes(text), `docs/GAME_DESIGN.md should say: ${text}`);

const SHORT = { gold: "g", timber: "timber", iron: "iron", grain: "grain" };
const price = (cost) => Object.entries(cost).map(([k, n]) => `${n} ${SHORT[k]}`).join(", ");

test("prices, times and upkeep of castles and border forts", () => {
  buildings.fortifications.levels.forEach((l, i) => says(`| ${i + 1} | ${l.name} | ${price(l.cost)} | ${l.buildHours} h | ${price(l.upkeep)} | +${l.defenderBonus * 100}% | ${l.garrisonLevies} lev`));
  buildings.borderForts.levels.forEach((l, i) => says(`| ${i + 1} | ${l.name} | ${price(l.cost)} | ${l.buildHours} h | ${price(l.upkeep)} | +${l.defenderBonus * 100}% | ${l.stormHours} h |`));
});

test("what rivers, coasts and rich cities add", () => {
  const { river, coastal, rich } = json("engine/data/terrain.json").features;
  says(`rivers +${Math.round((river.grainMultiplier - 1) * 100)}% grain and +${river.goldAdd} gold; coasts +${coastal.goldAdd} gold and +${coastal.grainAdd} grain; rich cities +${rich.goldAdd} gold`);
});

test("size, realms and victory points of the maps", () => {
  const facts = (id) => {
    const map = json(`map/${id}/map.json`);
    const s = json(`map/${id}/scenario-1200.json`);
    const strongholds = Object.values(s.provinces).filter((p) => p.stronghold).length;
    const { capital, stronghold, province } = s.victory.points;
    return { provinces: map.provinces.length, realms: s.realms.length, strongholds, ally: s.diplomacy.maxAllianceSize,
      vp: map.provinces.length * province + s.realms.length * capital + strongholds * stronghold };
  };
  const [all, small] = [facts("europe_full"), facts("europe")];
  says(`${all.provinces} provinces, ${all.realms} realms`);
  says(`${small.provinces} provinces, ${small.realms} realms`);
  says(`${all.strongholds} on All Europe, ${small.strongholds} on the smaller map`);
  says(`${all.vp} VP on All Europe and ${small.vp} on the smaller map`);
  says(`**${all.ally} on All Europe**, ${small.ally} on the smaller map`);
});

test("morale, armies and experience", () => {
  const { war, army, conquest, revolt } = json("engine/data/economy.json").morale;
  const { armies, combat } = json("engine/data/units.json");
  says(`**An army holds at most ${armies.maxCompanies} companies`);
  says(`−${-war.perWar} in every province, at most −${-war.maxPenalty}`);
  says(`+${army.perCompany} per company, at most +${army.max}`);
  says(`morale falls to ${conquest.realm.startsAt}% at most, and −${-conquest.realm.moraleAdd} weighs on its target, fading evenly to nothing over ${conquest.realm.days} days`);
  says(`below ${revolt.belowMorale}% morale has a ${revolt.chancePerDay * 100}% chance to revolt`);
  says(`bronze from ${combat.experience.ranks[0].xp} points, silver from ${combat.experience.ranks[1].xp}, gold from ${combat.experience.ranks[2].xp}`);
});

test("agents: prices, times and chances", () => {
  const { missions: M, odds, agents, replaceHours, guards } = json("engine/data/espionage.json");
  says(`every realm has ${agents}, whatever`);
  says(`a new one is ready after ${replaceHours} h`);
  for (const m of Object.values(M)) says(`| ${m.gold} g | ${m.hours} h | ${m.works}% | ${m.seen}% |`);
  says(`counter-spies −${-odds.guards.works} / +${odds.guards.seen}, a capital −${-odds.capital.works} / +${odds.capital.seen}, each fort level −${-odds.fortLevel.works}`);
  says(`up to ${guards.max} own provinces, ${guards.goldPerHour} gold/h each`);
});
