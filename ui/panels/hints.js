// Hints for the first game (M12, D-166): one small card at a time, when its subject comes up. A hint
// goes for good when the player has done what it teaches, or pressed "Got it". One that isn't followed for a
// day steps back and comes again later (D-321). What was learned is kept in the browser, not in the game.
// nextHint, learned, restAfter and hintHtml are pure.

import { MS_PER_DAY } from "../../engine/time.js";
import { BORDER_FORT_ID, atWar, coastPlunder, fortBorders, isLevied, matchEnd, occupationStatus, planCrossing, seasonAt, vpNeeded, warsOf } from "../../engine/index.js";
import { patchHtml } from "../dom/patch.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { canMoveOn, isHungry, lossesNow } from "./losses.js";
import { threatTo } from "./outliner.js";
import { realmEconomy } from "./resourceBar.js";

const KEY = "medieval.hints";
/** Gold for less than this many hours is running out. */
const BROKE_HOURS = 48;
/** A hint nobody follows is shown for so many days of the game, then rests for so many. */
const SHOWN_DAYS = 1, REST_DAYS = 3;

const pctOf = (x) => Math.round(x * 100);

/** What the hints look at. Lazy: most of it isn't asked for once a hint is learned. */
function facts(ctx) {
  const { world, engine, state, playerId } = ctx;
  const realmId = state.players[playerId].realmId;
  const field = Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field");
  const own = (type) => state.events.some((e) => e.type === type && e.payload.realm === realmId);
  const mine = () => world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  return {
    world, rules: engine.rules, state, realmId, field, own, mine, fast: Boolean(ctx.fast),
    name: (pid) => world.provinces[pid].name,
    capital: state.realms[realmId].capital,
    siege: () => world.provinceIds.find((pid) => state.provinces[pid].owner !== realmId && ["blockade", "starving"].includes(occupationStatus(engine.rules, world, state, pid)?.phase ?? "") && occupationStatus(engine.rules, world, state, pid).realms.includes(realmId)),
    broke() {
      const [gold] = realmEconomy(world, engine.rules, state, realmId);
      return gold.net < 0 && gold.stock < -gold.net * BROKE_HOURS;
    },
    hungry: () => field.find((a) => isHungry(lossesNow(a, ctx)) && canMoveOn(a, ctx)),
    abroad: () => field.find((a) => !a.move && state.provinces[a.location].owner !== realmId),
  };
}

/**
 * For the first march: the independent neighbour of the army with the weakest castle, or else one of the realm,
 * or else the independent coast its ships reach soonest (`days`: how long that takes); `pid` is null where there is none.
 */
function easyTarget(f) {
  if (!f.field.length) return null;
  const free = (from) => f.world.provinces[from].neighbors.map((n) => n.id).filter((pid) => f.world.realms[f.state.provinces[pid].owner]?.minor)
    .sort((a, b) => f.state.provinces[a].fortLevel - f.state.provinces[b].fortLevel || (a < b ? -1 : 1));
  const pid = free(f.field[0].location)[0] ?? f.mine().flatMap(free)[0];
  return pid ? { pid, days: null } : overseas(f) ?? { pid: null, days: null };
}

/** The independent coast the first army reaches soonest on hired ships. */
function overseas(f) {
  const known = {};
  const ways = Object.keys(f.world.seas.ofProvince).filter((pid) => f.world.realms[f.state.provinces[pid].owner]?.minor)
    .map((pid) => planCrossing(f.rules, f.world, f.state, f.field[0], pid, { known })).filter(Boolean);
  if (!ways.length) return null;
  const best = ways.reduce((a, b) => (b.arriveAt < a.arriveAt ? b : a));
  return { pid: best.dest, days: Math.max(1, Math.round((best.arriveAt - f.state.time) / MS_PER_DAY)) };
}

/** Levies that stand at home a day after they were called, with nobody attacking. */
function restingLevies(f) {
  const called = f.state.events.findLast((e) => e.type === "LeviesMustered" && e.payload.realm === f.realmId);
  if (!called || f.state.time - called.time < MS_PER_DAY || f.mine().some((pid) => threatTo(pid, f.realmId, f.state))) return null;
  return f.field.find((a) => !a.move && Object.keys(a.homes ?? {}).length && f.state.provinces[a.location].owner === f.realmId) ?? null;
}

/** A province that borders a realm we are at war with, by land, and has no fort on that road yet. */
function openBorder(f) {
  for (const pid of f.mine()) {
    const to = fortBorders(f.world.provinces[pid], f.rules.buildings).find((n) => atWar(f.state, f.realmId, f.state.provinces[n].owner) && !f.state.provinces[pid].borderForts?.[n]);
    if (to) return { pid, to };
  }
  return null;
}

/** A province on the sea, one with a Port if there is any. */
function harbour(f) {
  const coast = f.mine().filter((pid) => f.world.seas.ofProvince[pid]?.length);
  return coast.find((pid) => f.state.provinces[pid].buildings?.port) ?? coast[0] ?? null;
}

/**
 * The hints, most pressing first: what is happening now, then the first steps in order.
 * when(f): what it is about (anything truthy; null: not now). done(f): the player knows it.
 * text(f, about, touch), go(f, about): where its button leads (main.js follow()).
 */
const HINTS = [
  {
    id: "start", title: "Your first realm", when: () => true, done: () => false,
    text(f, _, touch) {
      const v = f.world.scenario.victory;
      return `You win with ${vpNeeded(f.world, v.earlyWinShare)} of the ${f.world.vpTotal} victory points, or with the most on day ${matchEnd(f.rules, f.state) / MS_PER_DAY}. Provinces give the points. The clock is running: pause whenever you want to think${touch ? "" : " (Space)"}. You can give orders while it stands still.`;
    },
  },
  {
    id: "choice", title: "The province is yours", done: () => false,
    when: (f) => f.mine().find((pid) => { const c = f.state.provinces[pid].captureChoice; return c && c.realm === f.realmId && c.until > f.state.time; }),
    text: (f, pid) => `Choose what happens to ${f.name(pid)}. Occupy keeps everything standing. Pillage and Raze bring loot now, but harm the province.`,
    go: (_, pid) => ({ kind: "overview", id: pid }),
  },
  {
    id: "siege", title: "Your first siege", when: (f) => f.siege(), done: () => false,
    text: (f, pid) => `Your army has cut off ${f.name(pid)}. When the food runs out the garrison starves, and the province falls. That takes days. Engines are quicker: build some here, then Bombard the walls. Storm attacks them at once, so read its forecast first.`,
    go: (f, pid) => { const a = f.field.find((x) => x.location === pid && !x.move); return a ? { kind: "army", id: a.id } : null; },
  },
  {
    id: "hungry", title: "Your army goes hungry", when: (f) => f.hungry(), done: () => false,
    text: () => "More companies stand here than the land can feed, so they lose strength every hour. Move on, or split the army over several provinces.",
    go: (_, a) => ({ kind: "army", id: a.id }),
  },
  {
    id: "supply", title: "Feeding an army abroad", when: (f) => f.abroad(), done: () => false,
    text: (_, _a, touch) => `Every province feeds only so many companies, and foreign land feeds fewer of yours. The longer you stay, the less is left. In Winter it is worst. A province's Supply is in its Overview, and the Supply map mode (${touch ? "the button above the zoom" : "V"}) compares them all.`,
    go: (_, a) => ({ kind: "overview", id: a.location }),
  },
  {
    id: "raiders", title: "Raiders off your coast", done: () => false,
    when: (f) => f.mine().find((pid) => coastPlunder(f.rules, f.world, f.state, pid).takers.length),
    text: (f, pid) => `Enemy ships lie off ${f.name(pid)} and take part of what it makes, every hour. A fleet of yours on guard in that sea fights them. Ships are built where you have a Port and a Shipyard.`,
    go: (_, pid) => ({ kind: "overview", id: pid }),
  },
  {
    id: "taxes", title: "Your gold is running out", when: (f) => f.broke(), done: (f) => f.own("TaxesChanged"),
    text(f) {
      const { gold, morale } = f.rules.data.economy.taxes.levels.high;
      return `High taxes bring ${pctOf(gold - 1)}% more gold at once, but morale falls by ${-morale} over the next hours, and everything your provinces make falls with it. Good for a war or a bad week, not for good. Fewer companies and levies at home help too.`;
    },
    go: () => ({ kind: "court", id: "" }),
  },
  {
    id: "disband", title: "Send your levies home", when: restingLevies, done: (f) => f.own("LeviesDisbanded"),
    text: () => "Your levies are standing about while their fields lie idle. Unless you need them soon, press Disband in the army's own bar: they go home and can be raised again later.",
    go: (_, a) => ({ kind: "army", id: a.id }),
  },
  {
    id: "build", title: "Build something", when: (f) => f.capital, done: (f) => f.own("ConstructionStarted"),
    text: () => "Buildings bring in more gold and goods, and let you recruit better companies. Open the Build tab of your capital and press an empty slot, or a building to improve it.",
    go: (f, pid) => ({ kind: "build", id: pid }),
  },
  {
    id: "march", title: "Take new land", when: easyTarget, done: (f) => f.field.some((a) => a.move) || Boolean(f.abroad()) || f.state.events.some((e) => e.type === "ProvinceCaptured" && e.payload.to === f.realmId),
    text: (f, { pid, days }, touch) => !pid ? "Every neighbor of yours is a realm, and no independent land is within your army's reach. Find an ally first: new land will cost you a war, and an ally makes it safer. Under Diplomacy you see who likes you and who doesn't." : `${f.name(pid)} is independent, and no realm will defend it.${days ? ` It lies over the sea: your army hires ships and is there in about ${days} ${days === 1 ? "day" : "days"}.` : ""} Select your army, ${touch ? "press Move and tap the province" : "press Move and click the province, or right-click it"}. Before you confirm you see the way, the time and the odds.`,
    go: (f, { pid }) => (pid ? { kind: "army", id: f.field[0].id } : { kind: "diplomacy", id: "" }),
  },
  {
    id: "levies", title: "Calling up levies", when: (f) => warsOf(f.state, f.realmId).length > 0 && f.capital, done: (f) => f.own("LeviesRaised") || f.mine().some((pid) => isLevied(f.state, pid)),
    text(f) {
      const L = f.rules.data.economy.levies.whileRaised;
      const [harvest, times] = Object.entries(L.seasonMultiplier)[0];
      return `Your provinces hold levies ready: farmers who come within hours and cost no gold to raise. But they eat your grain, and while any are away their province makes ${pctOf(L.productionPct.gold)}% less gold and grain${times === 2 ? `, twice that in ${harvest[0].toUpperCase()}${harvest.slice(1)}` : ""}. Call them for a war, not for good.`;
    },
    go: (f, pid) => ({ kind: "recruit", id: pid }),
  },
  {
    // Nearly nobody fights in Winter, and at normal speed it lasts an hour (match rhythm review). Said once.
    id: "winter", title: "A quiet season", once: true, done: () => false,
    when: (f) => !f.fast && seasonAt(f.rules.terrain, f.state.time, f.world.scenario.startSeason) === "winter",
    text: (_f, _, touch) => `In Winter most realms rest, because armies abroad lose strength to the cold. It's a good time to build. The three arrows beside the clock${touch ? "" : " (F3)"} take you through it quickly. With auto-pause on, the game stops when your land or armies are attacked (switch in the menu).`,
  },
  {
    // Orders are given and it all takes time (D-321). Said once.
    id: "speed", title: "Nothing to do but wait?", once: true, done: (f) => f.fast,
    when: (f) => f.field.some((a) => a.move) && f.own("ConstructionStarted"),
    text(f, _, touch) {
      const { singleplayerDefault: normal, singleplayerFast: fast, singleplayerFastest: fastest } = f.rules.time.gameSpeeds;
      return `Your army is marching and your builders are at work. Let time run ${fast / normal} or ${fastest / normal} times as fast with the arrows beside the clock${touch ? "" : " (F2 and F3)"}. ${touch ? "The single arrow" : "F1"} brings back the normal speed.`;
    },
  },
  {
    id: "fort", title: "Guard the border", when: openBorder,
    done: (f) => f.state.events.some((e) => e.type === "ConstructionStarted" && e.payload.realm === f.realmId && e.payload.building === BORDER_FORT_ID),
    text: (f, { pid, to }) => `Your enemy can march from ${f.name(to)} straight into ${f.name(pid)}. A border fort on that road takes no building slot. With an army in it, it holds the enemy up while you gather troops. Empty, it does nothing.`,
    go: (_, { pid }) => ({ kind: "build", id: pid }),
  },
  {
    id: "sea", title: "The sea is a road", when: harbour, done: (f) => f.own("ShipBuilt") || f.own("ArmyEmbarked"),
    text: () => "From a Port you trade with allies overseas, and your armies cross on hired ships: give them a distant coast as their target. A Shipyard beside the Port builds warships, which guard your waters or raid the enemy's.",
    go: (_, pid) => ({ kind: "build", id: pid }),
  },
];

/** Every hint's id, in the order they are looked at. */
export const HINT_IDS = HINTS.map((h) => h.id);

/**
 * The hint to show now, or null.
 * @param {{world: any, engine: any, state: any, playerId: string, fast?: boolean}} ctx  fast: time runs faster than normal
 * @param {{seen: string[], touch?: boolean, resting?: string[]}} o  resting: hints that have stepped back for now
 * @returns {null|{id: string, title: string, text: string, go: null|{kind: string, id: string}}}
 */
export function nextHint(ctx, { seen, touch = false, resting = [] }) {
  const { state, playerId } = ctx;
  const player = state.players[playerId];
  if (state.result || player.steward || state.realms[player.realmId].status !== "active") return null;
  const f = facts(ctx);
  for (const h of HINTS) {
    if (seen.includes(h.id) || resting.includes(h.id)) continue;
    const about = h.when(f);
    if (about) return { id: h.id, title: h.title, text: h.text(f, about, touch), go: h.go?.(f, about) ?? null };
  }
  return null;
}

/**
 * Has the hint on the card been there long enough? Then it steps back (D-321).
 * @param {{id: string, since: number}} shown  when it came up
 * @param {number} time
 * @returns {null|{until: number, once: boolean}}  until when it rests; once: it doesn't come again
 */
export function restAfter({ id, since }, time) {
  if (time - since < SHOWN_DAYS * MS_PER_DAY) return null;
  return { until: time + REST_DAYS * MS_PER_DAY, once: Boolean(HINTS.find((h) => h.id === id)?.once) };
}

/** Hints the player no longer needs, because he has done what they teach. */
export function learned(ctx, seen) {
  const f = facts(ctx);
  return HINTS.filter((h) => !seen.includes(h.id) && h.done(f)).map((h) => h.id);
}

/**
 * @param {NonNullable<ReturnType<typeof nextHint>>} h
 * @param {{fold?: boolean, open?: boolean}} [o]  fold: only the title until it is tapped (phones, D-226)
 */
export function hintHtml(h, { fold = false, open = false } = {}) {
  if (fold && !open) return `<div class="hint-body is-folded" data-key="${h.id}"><button type="button" class="hint-more" data-hint-more aria-expanded="false">${icon("book")}<strong>${esc(h.title)}</strong><span>Read</span>${icon("chevron")}</button></div>`;
  return `<div class="hint-body" data-key="${h.id}"><h2>${icon("book")}${esc(h.title)}</h2><p>${esc(h.text)}</p>
<div class="btn-row">${h.go ? `<button type="button" class="btn" data-hint-go>Show me</button>` : ""}<button type="button" class="btn${h.go ? " btn-secondary" : ""}" data-hint-ok>Got it</button><button type="button" class="btn-link" data-hint-off>No more hints</button></div></div>`;
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/**
 * The card on the map and its switch in the menu.
 * @param {{el: HTMLElement, btn: HTMLElement, ctx: () => any, onGo: (kind: string, id: string) => void, storage?: Pick<Storage, "getItem"|"setItem">|null}} o
 */
export function mountHints({ el, btn, ctx, onGo, storage = safeStorage() }) {
  let prefs = { on: true, seen: /** @type {string[]} */ ([]) };
  try {
    const kept = JSON.parse(storage?.getItem(KEY) ?? "{}");
    prefs = { on: kept.on !== false, seen: Array.isArray(kept.seen) ? kept.seen : [] };
  } catch { /* unreadable: start afresh */ }
  /** @type {ReturnType<typeof nextHint>} */
  let now = null;
  let html = "";
  /** Since when the hint on the card is there, and until when others rest: game time, for this visit only. @type {{id: string, since: number}|null} */
  let shown = null;
  const rests = /** @type {Map<string, number>} */ (new Map());
  /** The hint the player has opened on a phone. */
  let opened = "";
  const keep = (next) => {
    prefs = { ...prefs, ...next };
    try { storage?.setItem(KEY, JSON.stringify(prefs)); } catch { /* full or refused: only for now */ }
  };
  function refresh() {
    btn.setAttribute("aria-pressed", String(prefs.on));
    now = null;
    if (prefs.on && prefs.seen.length < HINTS.length) {
      const c = ctx();
      const done = learned(c, prefs.seen);
      if (done.length) keep({ seen: [...prefs.seen, ...done] });
      const time = c.state.time, rest = shown && restAfter(shown, time);
      if (rest) {
        if (rest.once) keep({ seen: [...prefs.seen, shown.id] }); else rests.set(shown.id, rest.until);
        shown = null;
      }
      const resting = [...rests.keys()].filter((id) => rests.get(id) > time);
      now = nextHint(c, { seen: prefs.seen, touch: document.body.dataset.input === "touch", resting });
      if (now?.id !== shown?.id) shown = now && { id: now.id, since: time };
    }
    const next = now ? hintHtml(now, { fold: document.body.dataset.layout === "mobile", open: opened === now.id }) : "";
    if (next !== html) { patchHtml(el, next); html = next; }
    el.hidden = !now;
  }
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b || !now) return;
    if (b.hasAttribute("data-hint-more")) opened = now.id;
    else if (b.hasAttribute("data-hint-go")) onGo(now.go.kind, now.go.id);
    else if (b.hasAttribute("data-hint-off")) keep({ on: false });
    else keep({ seen: [...prefs.seen, now.id] });
    refresh();
  });
  // Switched on again, they start from the first one.
  btn.addEventListener("click", () => { keep(prefs.on ? { on: false } : { on: true, seen: [] }); shown = null; rests.clear(); refresh(); });
  return { refresh, /** The hint on the card now, for the advisor. */ current: () => now };
}
