// Is a game state consistent with itself? Nothing may point at an army, fleet, lord or province that is
// gone, and no stock or company may be negative or not a number. Used by tests/bots/consistency.test.js.

/** @returns {string[]} what is wrong; empty if all is well */
export function inconsistencies(state) {
  const out = [];
  const bad = (what) => out.push(`t=${state.time}: ${what}`);
  const isArmy = (id) => Object.hasOwn(state.armies, id);
  const anywhere = (id) => isArmy(id) || Object.hasOwn(state.voyages, id);
  const amounts = (o, what) => { for (const [k, n] of Object.entries(o)) if (!(n >= -1e-9)) bad(`${what}: ${k} is ${n}`); };

  for (const id of Object.keys(state.embarks)) if (!isArmy(id)) bad(`a crossing of ${id}, which is gone`);
  const fighting = new Set();
  const member = (b, id, there) => {
    if (!there) bad(`${b.id} is fought by ${id}, which is gone`);
    if (fighting.has(id)) bad(`${id} fights twice`);
    fighting.add(id);
  };
  for (const b of Object.values(state.battles)) for (const id of [...b.sides.a.armies, ...b.sides.b.armies]) member(b, id, isArmy(id));
  for (const b of Object.values(state.seaBattles)) for (const id of [...b.sides.a.fleets, ...b.sides.b.fleets]) member(b, id, Object.hasOwn(state.fleets, id));

  for (const a of [...Object.values(state.armies), ...Object.values(state.voyages).map((v) => v.army)]) {
    amounts(a.units, a.id);
    if (!Object.keys(a.units).length) bad(`${a.id} is empty`);
    if (!Object.hasOwn(state.provinces, a.location)) bad(`${a.id} is nowhere`);
    if (a.commanderId && state.characters[a.commanderId]?.armyId !== a.id) bad(`${a.id} is led by ${a.commanderId}, who doesn't know`);
    if (a.move && battleHas(state, a.id)) bad(`${a.id} marches and fights`);
  }
  for (const c of Object.values(state.characters)) {
    if (c.armyId && !anywhere(c.armyId)) bad(`${c.id} leads ${c.armyId}, which is gone`);
    if (c.armyId && c.status !== "free") bad(`${c.id} is ${c.status} and leads an army`);
  }
  const garrisons = new Set();
  for (const a of Object.values(state.armies)) {
    if (a.role !== "garrison") continue;
    if (garrisons.has(a.location)) bad(`two garrisons in ${a.location}`);
    garrisons.add(a.location);
    if (state.provinces[a.location].owner !== a.owner) bad(`${a.id} holds ${a.location} of another realm`);
  }
  for (const f of Object.values(state.fleets)) amounts(f.ships, f.id);
  for (const r of Object.values(state.realms)) amounts(r.resources, r.id);
  for (const p of Object.values(state.provinces)) {
    amounts({ pool: p.levyPool, food: p.food, walls: p.fortHp }, p.id);
    if (!(p.morale >= 0 && p.morale <= 100)) bad(`morale of ${p.id} is ${p.morale}`);
  }
  for (const s of state.scheduled) if (!(s.at >= state.time)) bad(`${s.id} (${s.type}) should have happened at ${s.at}`);
  return out;
}

const battleHas = (state, id) => Object.values(state.battles).some((b) => b.sides.a.armies.includes(id) || b.sides.b.armies.includes(id));
