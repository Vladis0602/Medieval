// Rulers grow old, die, and are followed by an heir (M8, GDD §11, D-132). At every new year each
// character turns a year older; at the start of every season an old ruler may die, more likely each
// year. A ruler can also fall in battle (engine/captives.js) or be executed. A ruler old enough to
// have a grown child is followed by it (made up); a younger one by his best free commander. Then the
// realm is in crisis for some days: lower morale (engine/deeds.js) and revolts (engine/revolts.js).
// Numbers: traits.json succession.

import { armyAnywhere } from "./voyages.js";
import { addCharacter } from "./characters.js";
import { realmCharacters } from "./commanders.js";
import { addDeed, crisisOf } from "./deeds.js";
import { seed } from "./rng.js";
import { seasonBegun } from "./seasons.js";
import { MS_PER_DAY } from "./time.js";

/** A ruler's chance to die of age at the start of a season. */
export function deathChance(rules, age) {
  const { fromAge, chancePerYear, max } = rules.data.traits.succession.oldAge;
  return Math.min(max, Math.max(0, age - fromAge + 1) * chancePerYear);
}

/** Economy tick system, after seasonTick: birthdays at the new year, then rulers who die of age. */
export function agingTick(draft, ctx) {
  const now = ctx.world && seasonBegun(ctx.rules, ctx.world, draft.time);
  if (!now) return;
  if (now.newYear) for (const c of Object.values(draft.characters)) if (c.status !== "dead") c.age += 1;
  for (const id of ctx.world.realmIds) {
    const realm = draft.realms[id];
    const ruler = draft.characters[realm.rulerId];
    if (!ruler || realm.status !== "active" || ruler.status === "dead") continue;
    if (seed(draft.gameSeed, `${ruler.id}/age_${now.startsAt}`).next() < deathChance(ctx.rules, ruler.age)) rulerDies(draft, ctx, ruler, "age");
  }
}

/**
 * A ruler is dead: his heir takes over at once and the crisis begins (a second death in a crisis
 * starts its days anew).
 * @param {any} draft
 * @param {any} ctx
 * @param {any} ruler
 * @param {"age"|"battle"|"executed"} cause
 */
export function rulerDies(draft, ctx, ruler, cause) {
  const army = armyAnywhere(draft, ruler.armyId);
  if (army?.commanderId === ruler.id) army.commanderId = null;
  if (ruler.travel) ctx.cancel(ruler.travel.scheduleId);
  Object.assign(ruler, { status: "dead", armyId: null, travel: null, captivity: null });
  const realm = draft.realms[ruler.realmId];
  const { heir, was } = crownHeir(draft, ctx, ruler);
  realm.rulerId = heir.id;
  addDeed(draft, ctx.rules, realm.id, "succession");
  const { until } = crisisOf(draft, realm.id);
  for (let at = draft.time + MS_PER_DAY; at <= until; at += MS_PER_DAY) ctx.schedule(at, "RevoltCheck", { realm: realm.id, until });
  ctx.emit("RulerDied", {
    realm: realm.id, characterId: ruler.id, name: ruler.name, age: ruler.age, cause, until,
    heir: { id: heir.id, name: heir.name, age: heir.age, martial: heir.martial, traits: [...heir.traits], was },
  });
}

/**
 * Who would rule if this ruler died now: a grown child, else the best free commander, else a relative.
 * @returns {{was: "child"|"commander"|"relative", character: any}}  character: only a commander is someone yet
 */
export function heirOf(rules, state, ruler) {
  const { grownAge, parentAge } = rules.data.traits.succession.heir;
  if (ruler.age >= parentAge + grownAge) return { was: "child", character: null };
  const best = realmCharacters(state, ruler.realmId).filter((c) => c.role === "commander" && c.status === "free").sort((a, b) => b.martial - a.martial)[0];
  return best ? { was: "commander", character: best } : { was: "relative", character: null };
}

function crownHeir(draft, ctx, ruler) {
  const { was, character } = heirOf(ctx.rules, draft, ruler);
  if (character) {
    character.role = "ruler";
    return { heir: character, was };
  }
  const { grownAge, maxAge, parentAge } = ctx.rules.data.traits.succession.heir;
  const oldest = was === "child" ? Math.min(maxAge, ruler.age - parentAge) : maxAge;
  const age = seed(draft.gameSeed, `${ruler.id}/heir`).int(grownAge, oldest);
  const heir = draft.characters[addCharacter(ctx.rules, ctx.world, draft, ruler.realmId, "ruler", { generated: true, age })];
  heir.location ??= ruler.location; // a realm without land
  return { heir, was };
}
