// Companies and ships one by one (D-302): how strong each is and what it has learnt. The rules count a kind of company in an army
// together (`units`, `lost`); `force.men` = {unit: [{id, hp, xp}]} says how that strength is spread, once it matters: after
// a battle, or when the player has passed strength on. Without it all are equally strong and have no experience. What
// changes `units` elsewhere needn't know: `cardsOf` fits the list to the numbers, so `men` never adds or takes strength.
//   Losses hit all alike; what is won back goes to the damaged ones; new companies are full and green.
//   Experience: after a battle, by who won and how large the enemy was (units.json combat.experience). Its rank (0 to 3: none,
//   bronze, silver, gold) makes a company hit harder and take less. A `force` is a field army or a fleet.

/** @typedef {{id: string, hp: number, xp: number}} Card  hp: 1 = full strength */

const EPS = 1e-6;
const whole = (n) => Math.ceil(n - EPS);
const sum = (cards) => cards.reduce((s, c) => s + c.hp, 0);
const unitsOf = (force) => force.units ?? force.ships ?? {};
/** Numbered in the order they came. */
const number = (cards) => { let n = cards.reduce((m, c) => Math.max(m, Number(c.id.slice(1))), 0); return () => `c${++n}`; };

/** How many companies `n` are that can still win back `lost`. */
export const headCount = (n, lost = 0) => Math.max(whole(n), whole(n + lost));

/** Give the damaged ones `more` between them, by what they miss. */
function fill(cards, more) {
  const missing = cards.reduce((s, c) => s + Math.max(0, 1 - c.hp), 0);
  if (missing > EPS) for (const c of cards) c.hp += Math.max(0, 1 - c.hp) * Math.min(1, more / missing);
  return Math.max(0, more - missing);
}

/**
 * The companies of one kind as they are now.
 * @param {Card[]|undefined} men  as last noted
 * @param {number} n  their strength now
 * @param {number} [lost]
 * @returns {Card[]}
 */
export function cardsOf(men, n, lost = 0) {
  if (!(n > 0)) return [];
  const size = headCount(n, lost), had = men ?? [];
  // Fewer than before: the weakest are gone, and what they had left is among the others.
  const kept = new Set([...had].sort((a, b) => b.hp - a.hp).slice(0, size).map((c) => c.id));
  const cards = had.filter((c) => kept.has(c.id)).map((c) => ({ ...c }));
  const next = number(had), fresh = [];
  while (cards.length + fresh.length < size) fresh.push({ id: next(), hp: 0, xp: 0 });
  const now = sum(cards);
  if (now > n) for (const c of cards) c.hp *= n / now;
  else fill(cards, fill(fresh, n - now));
  return [...cards, ...fresh];
}

/** @param {any} force @param {string} unit @returns {Card[]} */
export const cards = (force, unit) => cardsOf(force.men?.[unit], unitsOf(force)[unit] ?? 0, force.lost?.[unit]);

/** Note how the companies are now, before others join or after some have left. Nothing to do where all are alike. */
export function settle(force) {
  if (!force.men) return;
  for (const u of Object.keys(force.men)) {
    if (unitsOf(force)[u] > 0) force.men[u] = cards(force, u);
    else delete force.men[u];
  }
  if (!Object.keys(force.men).length) delete force.men;
}

/** `from` joins `into`: call it before their numbers are added up. */
export function joinMen(into, from) {
  settle(into);
  settle(from);
  if (!into.men && !from.men) return;
  const men = {};
  for (const u of Object.keys({ ...unitsOf(into), ...unitsOf(from) })) {
    if (!into.men?.[u] && !from.men?.[u]) continue;
    const mine = cards(into, u), next = number(mine);
    men[u] = [...mine, ...cards(from, u).map((c) => ({ ...c, id: next() }))];
  }
  into.men = men;
}

/**
 * `n` companies of a kind leave: the strongest go. Call it before the numbers change.
 * @returns {number|null}  how much of what is `lost` goes with them; null: nothing is known of each, so an equal share
 */
export function leaveMen(from, unit, n, into) {
  if (!from.men?.[unit]) return null;
  const all = cards(from, unit), byStrength = [...all].sort((a, b) => b.hp - a.hp);
  const going = [];
  while (byStrength.length && sum(going) < n - EPS) going.push(byStrength.shift());
  (into.men ??= {})[unit] = going;
  from.men[unit] = all.filter((c) => !going.includes(c));
  if (!from.men[unit].length) delete from.men[unit];
  return Math.min(from.lost?.[unit] ?? 0, Math.max(0, going.length - n));
}

/** @param {any} rules @param {number} xp @returns {0|1|2|3} */
export const rankOf = (rules, xp) => rules.combat.experience.ranks.filter((r) => xp >= r.xp - EPS).length;

/** The average rank of every kind of company on a side, where it has any: what the combat code reads. @returns {Record<string, number>} */
export function veterans(rules, forces) {
  const total = {}, skilled = {};
  for (const f of forces) {
    for (const [u, n] of Object.entries(unitsOf(f))) {
      total[u] = (total[u] ?? 0) + n;
      if (f.men?.[u]) skilled[u] = (skilled[u] ?? 0) + cards(f, u).reduce((s, c) => s + c.hp * rankOf(rules, c.xp), 0);
    }
  }
  return Object.fromEntries(Object.entries(skilled).filter(([, s]) => s > 0).map(([u, s]) => [u, s / total[u]]));
}

const worth = (rules, units) => Object.entries(units).reduce((s, [u, n]) => s + n * rules.units[u].value, 0);

/**
 * What a battle teaches everyone on a side who is still there.
 * @param {any} rules  rules, or rules.sea
 * @param {any} combat  the finished battle (engine/combat.js)
 * @param {"a"|"b"} side
 * @param {string|null} winner
 * @param {any[]} forces
 */
export function learn(rules, combat, side, winner, forces, part = 1) {
  const X = rules.combat.experience;
  const own = worth(rules, combat.sides[side].start), foe = worth(rules, combat.sides[side === "a" ? "b" : "a"].start);
  const points = (winner === side ? X.won : X.fought) * part * Math.min(1, foe / Math.max(1e-9, own * X.fullAtEnemyShare));
  if (!(points > 0)) return;
  for (const f of forces) {
    f.men ??= {};
    for (const u of Object.keys(unitsOf(f))) f.men[u] = cards(f, u).map((c) => ({ ...c, xp: c.xp + points }));
  }
}

/**
 * One company passes strength on to another of its kind until that is full. One with nothing left is no more: its men serve in the other.
 * @returns {boolean} the giver is gone
 */
export function passStrength(force, unit, fromId, toId) {
  const all = cards(force, unit);
  const from = all.find((c) => c.id === fromId), to = all.find((c) => c.id === toId);
  const moved = Math.min(from.hp, 1 - to.hp);
  to.xp = (to.xp * to.hp + from.xp * moved) / (to.hp + moved);
  to.hp += moved;
  from.hp -= moved;
  const gone = from.hp < EPS;
  if (gone) {
    const lost = Math.min(force.lost?.[unit] ?? 0, Math.max(0, all.length - 1 - unitsOf(force)[unit]));
    if (lost > EPS) force.lost[unit] = lost;
    else if (force.lost) delete force.lost[unit];
  }
  (force.men ??= {})[unit] = all.filter((c) => c !== from || !gone);
  return gone;
}
