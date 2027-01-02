// The advisor (X5, D-258): the two or three most useful things to do now. It asks what a bot would do in the
// player's place (advise() of the game host: from his own view, nothing more) and puts that into plain words.
// Nothing is ordered: each piece of advice leads to where the player can do it himself. Pure: no DOM.

import { armyName } from "./annals.js";
import { canMoveOn } from "./panels/losses.js";
import { recruitOptions, soldierNeeds } from "./panels/recruit.js";
import { realmEconomy } from "./panels/resourceBar.js";
import { alliesOf } from "../engine/index.js";
import { listed, plural, wholeNumber, shortRealmName, withArticle } from "./format.js";

/** How many pieces of advice at once. */
export const ADVICE_MAX = 3;

/** @typedef {{id: string, icon: string, title: string, text: string, go: {kind: string, id: string}|null, picture?: Picture|null}} Advice */
/** What a piece of advice shows (D-285). @typedef {{building?: string, level?: number, unit?: string, ship?: string, realm?: string}} Picture */
/** @typedef {{world: any, engine: any, state: any, playerId: string}} Ctx */

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const goodsList = (goods) => listed(Object.entries(goods).map(([r, n]) => `${Math.round(n * 10) / 10} ${r}`));

/** What an order would look like to the player: helpers with the names. */
function namer(ctx) {
  const { world, state, engine } = ctx, realm = (id) => withArticle(shortRealmName(world.realms[id]?.name ?? "another realm")); // an offer may be gone by now
  const place = (id) => world.provinces[id]?.name ?? (world.seas.zones[id] ? `the ${world.seas.zones[id].name}` : "your siege");
  const person = (id) => state.characters[id]?.name ?? "your lord";
  return {
    realm, place, person, state, work: world.realms[state.players?.[ctx.playerId]?.realmId]?.greatWork, units: engine.rules.units, ships: engine.rules.sea.units,
    army: (id) => (state.armies[id] ? `the ${armyName(state.armies[id], ctx)}` : "your army"),
    at: (id) => place(state.armies[id]?.location),
    from: (id) => realm(state.proposals[id]?.from),
  };
}

const army = (p) => ({ kind: "army", id: p.armyId });
const fleet = (p) => ({ kind: "fleet", id: p.fleetId });
const page = (kind) => () => ({ kind, id: "" });
const tab = (kind) => (p) => ({ kind, id: p.provinceId });
const OPTIONS = { occupy: "Occupy", pillage: "Pillage", raze: "Raze" };

/**
 * How each order of a bot reads as advice. rank: the lower, the more it presses; group: only one of a group is
 * shown while there is something else to say. Orders that aren't here are small steps no advisor speaks of.
 * @type {Record<string, {rank: number, group: string, icon: string, title: (p: any, n: ReturnType<typeof namer>, why: string) => string, go: (p: any, n: ReturnType<typeof namer>) => {kind: string, id: string}}>}
 */
const ORDERS = {
  Sally: { rank: 0, group: "siege", icon: "swords", title: (p, n) => `Sally out of ${n.place(p.provinceId)}`, go: tab("overview") },
  AnswerCallToArms: { rank: 1, group: "calls", icon: "bell", title: (p) => (p.accept ? "Answer your ally's call to arms" : "Stay out of your ally's war"), go: page("diplomacy") },
  CaptureChoice: { rank: 1, group: "choice", icon: "flag", title: (p, n) => `${OPTIONS[p.option] ?? cap(p.option)} ${n.place(p.provinceId)}`, go: tab("overview") },
  AcceptPeace: { rank: 1, group: "peace", icon: "hand", title: (p, n) => `Accept peace with ${n.from(p.proposalId)}`, go: page("diplomacy") },
  AcceptAlliance: { rank: 1, group: "ally", icon: "hand", title: (p, n) => `Accept the alliance with ${n.from(p.proposalId)}`, go: page("diplomacy") },
  Assault: { rank: 2, group: "siege", icon: "swords", title: (p, n) => `Storm ${n.at(p.armyId)}`, go: army },
  SiegeStance: { rank: 2, group: "siege", icon: "swords", title: (p, n) => `Bombard ${n.at(p.armyId)}`, go: army },
  BuildEngine: { rank: 2, group: "siege", icon: "build", title: (p, n) => `Build a ${n.units[p.unit].name} for your siege`, go: army },
  RaiseLevies: { rank: 3, group: "levies", icon: "spear", title: (p, n) => `Call up the levies of ${n.place(p.provinceId)}`, go: tab("recruit") },
  ProposePeace: { rank: 3, group: "peace", icon: "hand", title: (p, n) => `Ask ${n.realm(p.realmId)} for peace`, go: page("diplomacy") },
  AssignCommander: { rank: 4, group: "lord", icon: "crown", title: (p, n) => `Give ${n.army(p.armyId)} a commander`, go: army },
  Move: { rank: 5, group: "march", icon: "move", title: (p, n) => `Send ${n.army(p.armyId)} to ${n.place(p.provinceId)}`, go: army },
  Embark: { rank: 5, group: "march", icon: "anchor", title: (p, n) => `Ship ${n.army(p.armyId)} to ${n.place(p.provinceId)}`, go: army },
  Disband: { rank: 5, group: "levies", icon: "home", title: (p, n) => `Send the levies of ${n.army(p.armyId)} home`, go: army },
  Split: { rank: 6, group: "march", icon: "split", title: (p, n) => `Split ${n.army(p.armyId)}`, go: army },
  Merge: { rank: 6, group: "march", icon: "merge", title: (p, n) => `Join ${n.army(p.armyId)} with ${n.army(p.intoArmyId)}`, go: army },
  DeclareWar: { rank: 6, group: "war", icon: "swords", title: (p, n) => `Declare war on ${n.realm(p.realmId)}`, go: (p) => ({ kind: "realm", id: p.realmId }) },
  ProposeAlliance: { rank: 7, group: "ally", icon: "hand", title: (p, n) => `Offer ${n.realm(p.realmId)} an alliance`, go: (p) => ({ kind: "realm", id: p.realmId }) },
  CallToArms: { rank: 7, group: "calls", icon: "bell", title: (p, n) => `Call ${n.realm(p.allyId)} to arms against ${n.realm(p.enemyId)}`, go: (p) => ({ kind: "realm", id: p.allyId }) },
  Build: { rank: 8, group: "build", icon: "build", title: (p, n, why) => buildTitle(why, n.place(p.provinceId)), go: tab("build") },
  BuildGreatWork: { rank: 8, group: "work", icon: "crown", title: (p, n) => `Build your Great Work, ${n.work.name}`, go: (p, n) => ({ kind: "build", id: n.work.provinceId }) },
  Recruit: { rank: 8, group: "recruit", icon: "spear", title: (p, n) => `Recruit ${n.units[p.unit].name} in ${n.place(p.provinceId)}`, go: tab("recruit") },
  PackHorses: { rank: 8, group: "horses", icon: "horses", title: (p, n) => `Give ${n.army(p.armyId)} pack horses`, go: army },
  SendAgent: { rank: 7, group: "agents", icon: "eye", title: (p, n) => ({ scout: `Send a scout to ${n.place(p.target)}`, unrest: `Stir up ${n.place(p.target)}`, arson: `Set a fire in ${n.place(p.target)}`, spoil: `Spoil the stores of ${n.place(p.target)}` }[p.mission] ?? `Shadow ${n.army(p.target)}`), go: (p) => ({ kind: p.mission === "shadow" ? "army" : "province", id: p.target }) },
  SetCounterSpies: { rank: 9, group: "watch", icon: "eye", title: (p, n) => (p.on ? `Post counter-spies in ${n.place(p.provinceId)}` : `Send the counter-spies in ${n.place(p.provinceId)} away`), go: tab("overview") },
  AcceptTrade: { rank: 9, group: "trade", icon: "scales", title: (p, n) => `Accept the trade with ${n.from(p.proposalId)}`, go: page("trade") },
  ProposeTrade: { rank: 9, group: "trade", icon: "scales", title: (p, n) => `Offer ${n.realm(p.realmId)} a trade`, go: page("trade") },
  CancelTrade: { rank: 9, group: "trade", icon: "scales", title: () => "End a trade", go: page("trade") },
  SetTaxes: { rank: 9, group: "taxes", icon: "gold", title: (p) => `Set taxes to ${p.level}`, go: page("court") },
  AppointCommander: { rank: 9, group: "lord", icon: "crown", title: () => "Appoint a new commander", go: page("court") },
  Ransom: { rank: 9, group: "captives", icon: "crown", title: (p, n) => (n.state.characters[p.characterId]?.captivity?.ransom == null ? `Ask a ransom for ${n.person(p.characterId)}` : `Pay the ransom for ${n.person(p.characterId)}`), go: page("captives") },
  BuildShip: { rank: 9, group: "ships", icon: "ship", title: (p, n) => `Build a ${n.ships[p.ship].name} in ${n.place(p.provinceId)}`, go: tab("recruit") },
  MoveFleet: { rank: 10, group: "ships", icon: "ship", title: (p, n) => `Send your fleet to ${n.place(p.to)}`, go: fleet },
  SetFleetTask: { rank: 10, group: "ships", icon: "ship", title: (p) => `Give your fleet a task: ${p.task}`, go: fleet },
  DeclineProposal: { rank: 10, group: "decline", icon: "hand", title: (p, n) => `Decline the offer of ${n.from(p.proposalId)}`, go: page("diplomacy") },
};

/** "Archery Range 2 in Esztergom: needed for …" → "Improve Archery Range in Esztergom to level 2". */
function buildTitle(why, place) {
  const what = why.split(` in ${place}`)[0], [, name, level] = /^(.*?)(?: (\d+))?$/.exec(what);
  return level > 1 ? `Improve ${name} in ${place} to level ${level}` : `Build ${name} in ${place}`;
}

/** The building, troops, ship or realm an order is about, for its picture. @returns {Picture|null} */
function pictureOf({ type, payload: p }, { state }) {
  if (type === "Build") {
    const prov = state.provinces[p.provinceId], now = p.toward ? prov?.borderForts?.[p.toward]?.level : prov?.fortLevel; // only forts look different by level
    return { building: p.building, level: (now ?? 0) + 1 };
  }
  if (type === "BuildShip") return { ship: p.ship };
  if (type === "Recruit" || type === "BuildEngine") return { unit: p.unit };
  if (type === "RaiseLevies" || type === "Disband") return { unit: "levy_spearmen" };
  const realm = p.realmId ?? p.allyId ?? state.proposals?.[p.proposalId]?.from;
  return realm ? { realm } : null;
}

/** Hours as a player counts them. */
const duration = (h) => (h >= 48 ? `${Math.round(h / 24)} days` : plural(h, "hour", "hours"));

/** "What: why" is how most reasons read, and the title already says what. Some need both halves, and in some the first one is the reason. */
const WHOLE = /man the fort|the forecast says|^Raid |^Guard |^Blockade |^Hunt |^Catch |together the war is easier|^We join |^We stay out /;
const FIRST = new Set(["RaiseLevies", "Disband", "Sally", "Split"]);

/** The bot's reason, for a player's eyes. @param {any} thought @param {Ctx} ctx */
function reasonText({ type, payload: p, why }, ctx) {
  let s = why;
  for (const { name } of Object.values(ctx.world.realms).toSorted((a, b) => b.name.length - a.name.length)) s = s.replaceAll(name, withArticle(shortRealmName(name)));
  const hours = Number(/about (\d+) h\b/.exec(s)?.[1]);
  if (/gains us most|^Land in /.test(s) && hours) return `It should take about ${duration(hours)} to win. Of all we are strong enough for, it gains us the most for the time.`;
  if (/repays its cost/.test(s)) return `It earns its cost back in about ${duration(hours)}, sooner than anything else we can afford.`;
  if (type === "ProposeTrade") return `We lack ${listed(Object.keys(p.get))} and have ${listed(Object.keys(p.give))} to spare. A fair offer: our ${goodsList(p.give)} for ${goodsList(p.get)} an hour, for ${p.days} days.`;
  if (type === "Ransom") return `The price: ${p.gold} gold.`;
  if (type === "Split" && s.includes(", not for ")) {
    const stay = Math.round(Object.values(p.units).reduce((a, b) => a + b, 0));
    s = s.replace(/^.*?, not for ([^:]+): /, `Before you march to $1, leave ${plural(stay, "company", "companies")} behind: `);
  } else if (!WHOLE.test(s) && s.includes(": ")) s = FIRST.has(type) ? s.slice(0, s.indexOf(": ")) : s.slice(s.indexOf(": ") + 2);
  s = s.replace(/^better than/, "it is better than").replace(/(\d+) more h(ours)?\b/g, (_, h) => plural(Number(h), "more hour", "more hours")).replace(/(\d+) h\b/g, (_, h) => duration(Number(h))).replaceAll("castle", "fort");
  return `${cap(s)}${/[.!?]$/.test(s) ? "" : "."}`;
}

/** Gold lies idle when there is this much more than the realm began with, and more than it earns in so many hours. */
const IDLE_GOLD = { ofStart: 1.25, hours: 48, rank: 5 };

/** Gold nobody uses, and what it could buy: companies, the building they need, or goods from an ally. @param {Ctx} ctx */
function idleGold(ctx) {
  const { world, engine: { rules }, state, playerId } = ctx, realmId = state.players?.[playerId]?.realmId;
  if (!realmId) return null;
  const gold = realmEconomy(world, rules, state, realmId).find((r) => r.id === "gold");
  const enough = Math.max((world.scenario.defaults?.startResources?.gold ?? 0) * IDLE_GOLD.ofStart, gold.income * IDLE_GOLD.hours);
  if (gold.net <= 0 || gold.stock <= enough) return null;
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const ready = mine.flatMap((pid) => recruitOptions(pid, ctx)).filter((o) => !o.blocked).sort((a, b) => b.cost.gold - a.cost.gold)[0];
  const [need] = soldierNeeds(ctx), has = `You have ${wholeNumber(Math.floor(gold.stock))} gold, and it grows by ${wholeNumber(gold.net)} an hour. `;
  const [text, go] = ready ? [`Professional soldiers cost mostly gold: you could recruit ${ready.name} now.`, { kind: "works", id: `recruit:${ready.unit}` }]
    : need ? [`Better soldiers cost mostly gold. For ${listed(need.units.map((u) => u.name))}, build ${need.text} first.`, { kind: "works", id: `recruit:${need.units[0].id}` }]
      : alliesOf(state, realmId).length ? ["Buy the goods you are short of from an ally.", { kind: "trade", id: "" }]
        : ["An ally could sell you the goods you are short of.", { kind: "diplomacy", id: "" }];
  return { rank: IDLE_GOLD.rank, group: "gold", id: "gold", icon: "gold", title: "Put your gold to work", text: has + text, go, picture: ready ? { unit: ready.unit } : null };
}

/** Alerts the advisor speaks of itself, because a bot answers them without a word. */
const ALERTS = { attacked: 0, landing: 0, unpaid: 0, revolt: 1, calls: 1, choice: 1, hungry: 4, offers: 9, cut: 9 };
/** What to do about them. @type {Record<string, string>} */
const REMEDIES = {
  attacked: "Look who is coming, and bring your armies together.", landing: "Have an army waiting where they may come ashore.", unpaid: "Raise taxes, trade for it, or send levies home.",
  hungry: "Move on, or split the army over several provinces.",
};

/**
 * What the hint of the moment is about, in groups of advice: the hint says it, so the advisor doesn't say it again,
 * perhaps differently (D-321). Hints that aren't here ask for nothing.
 * @type {Record<string, string[]>}
 */
const HINTED = { choice: ["choice"], siege: ["siege"], hungry: ["hungry"], taxes: ["taxes"], disband: ["levies"], build: ["build"], march: ["march"], levies: ["levies"], fort: ["build"] };
/** Hints that name no place: where the advisor knows one, his own words lead instead. */
const GENERAL = new Set(["build", "levies"]);
/** Only an attack, an unpaid army and the like come before it. */
const HINT_RANK = 1.5;

/**
 * @param {{type: string, payload: any, why: string}[]} thoughts  what a bot would order in the player's place, its most important first
 * @param {import("./panels/alerts.js").Alert[]} alerts
 * @param {Ctx} ctx
 * @param {ReturnType<typeof import("./panels/hints.js").nextHint>} [hint]  the hint for beginners of the moment
 * @returns {Advice[]}  most pressing first, ADVICE_MAX at most
 */
export function adviceList(thoughts, alerts, ctx, hint = null) {
  const n = namer(ctx);
  let all = thoughts.filter((t) => ORDERS[t.type]).map((t, i) => {
    const o = ORDERS[t.type];
    return { rank: o.rank, group: o.group, id: `${t.type}_${i}`, icon: o.icon, title: o.title(t.payload, n, t.why), text: reasonText(t, ctx), go: o.go(t.payload, n), picture: pictureOf(t, ctx) };
  });
  for (const alert of alerts) {
    if (!(alert.id in ALERTS)) continue;
    const a = alert.id === "hungry" ? { ...alert, cases: alert.cases.filter((c) => canMoveOn(ctx.state.armies[c.id], ctx)) } : alert;
    if (!a.cases.length) continue;
    const [first] = a.cases, names = a.cases.map((c) => c.name).filter(Boolean);
    all.push({ rank: ALERTS[a.id], group: a.id, id: a.id, icon: a.glyph, title: a.title, text: names.length ? `${cap(listed(names.slice(0, 4)))}${names.length > 4 ? " and more" : ""}.${REMEDIES[a.id] ? ` ${REMEDIES[a.id]}` : ""}` : REMEDIES[a.id] ?? "", go: { kind: first.kind, id: first.id } });
  }
  const gold = idleGold(ctx);
  if (gold) all.push(gold);
  const same = hint && HINTED[hint.id];
  const known = same && GENERAL.has(hint.id) ? all.find((a) => same.includes(a.group)) : null;
  if (known) known.rank = HINT_RANK;
  else if (same) {
    all = all.filter((a) => !same.includes(a.group) || a.rank === 0); // under attack comes first all the same
    all.push({ rank: HINT_RANK, group: `hint_${hint.id}`, id: `hint_${hint.id}`, icon: "book", title: hint.title, text: hint.text, go: hint.go, picture: null });
  }
  all.sort((a, b) => a.rank - b.rank);
  const told = new Set(), first = [], more = [];
  for (const a of all) if (told.has(a.group)) more.push(a); else { told.add(a.group); first.push(a); }
  return [...first, ...more].slice(0, ADVICE_MAX).map(({ rank, group, ...a }) => a);
}
