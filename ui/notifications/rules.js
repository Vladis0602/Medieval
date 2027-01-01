// Notification rules (M5, GDD §23 X7, D-100): which events of the append-only event log become a
// notification for the player, with what words, how loud, and whether single-player auto-pause
// stops the clock. Pure functions of an event and the player's realm; no DOM, no clock.
//
// Levels:
//   urgent  your land or armies are hit (battle, siege, occupation, loss, unpaid upkeep) — red;
//           the ones marked pause also stop the clock when auto-pause is on;
//   news    good news and world news (a victory, a capture, a realm eliminated);
//   info    routine (a building finished, a company trained, an army arrived, your own raids).
// Only events that involve the player's realm are shown, plus world news that every ruler would
// hear (capitals moving, realms eliminated). Fog of war (M9) will filter the rest.

import { alliesOf, placeName, warsOf, BORDER_FORT_ID } from "../../engine/index.js";
import { endName, roadName } from "../parts/roadNames.js";
import { borderFortName } from "../parts/borderForts.js";
import { armyName } from "../annals.js";
import { fleetName } from "../map/fleets.js";
import { label } from "../html.js";
import { percent, plural, shortRealmName, withArticle } from "../format.js";
import { DIPLOMACY_RULES } from "./diplomacyRules.js";

/**
 * @typedef {object} Notice
 * @property {string} id         the event id (one notice per event)
 * @property {number} time       game time of the event
 * @property {"urgent"|"news"|"info"} level
 * @property {boolean} pause     stop the clock when auto-pause is on
 * @property {string} icon
 * @property {{id: string, color: string}} [realm]  the other realm in it, whose arms are shown
 * @property {string} [season]  the season that begins
 * @property {string} title
 * @property {string} text
 * @property {string|null} provinceId  where clicking takes you
 * @property {string} [report]   the event of a battle that has a report (ui/panels/battleReport.js)
 * @property {boolean} [quiet]  only for the News, without a card over the map
 * @property {string} [go]       or the page of the realm it opens ("diplomacy", "trade")
 */

/**
 * @param {{world: any, rules: any}} ctx
 */
function namers({ world, rules, state }) {
  const prov = (id) => placeName(world, id);
  const realm = (id) => withArticle(shortRealmName(world.realms[id]?.name ?? id)); // as in the chronicle: "France", "the Byzantine Empire"
  const building = (id) => (id === BORDER_FORT_ID ? "Border fort" : id === "fortifications" ? "Fort" : rules.buildings.buildings[id]?.name ?? id);
  const unit = (id) => rules.units[id]?.name ?? id;
  const army = (id) => armyName({ id }, { world, state });
  const isSea = (id) => Object.hasOwn(world.seas?.zones ?? {}, id);
  const sea = (id) => (isSea(id) ? world.seas.zones[id].name : prov(id));
  const ship = (id) => rules.sea.units[id]?.name ?? id;
  const road = (r) => roadName(world, r);
  /** What a fort faces. */
  const facing = (id, pid) => endName(world, id, pid);
  const work = (id) => world.realms[id].greatWork;
  return { work, road, facing, prov, realm, building, unit, army, rules, sea, isSea, ship, fleet: fleetName };
}

const lootText = (loot) => {
  const parts = Object.entries(loot ?? {}).filter(([, v]) => v >= 0.5).map(([r, v]) => `${Math.round(v).toLocaleString("en-US")} ${r}`);
  return parts.length ? parts.join(", ") : "nothing";
};
/**
 * What a season does to a realm, from the data: marching, output and levies. Continental numbers:
 * the climate makes penalties harder in the north and milder in the south.
 */
export function seasonText(rules, season) {
  const { movement, production } = rules.terrain.seasons;
  const { regenSeason, whileRaised } = rules.data.economy.levies;
  const change = (f) => `${f > 1 ? "+" : "−"}${Math.round(Math.abs(f - 1) * 100)}%`;
  const list = (parts) => parts.filter(([, f]) => (f ?? 1) !== 1).map(([name, f]) => `${name} ${change(f)}`).join(", ");
  const output = list(Object.entries(production[season] ?? {}));
  const march = list([["plains", movement.plains[season]], ["mountains", movement.mountains[season]]]);
  const harvest = whileRaised.seasonMultiplier[season] ?? 1;
  return [
    output ? `Output: ${output}.` : "Normal output.",
    march ? `Marching speed: ${march}.` : "Marching at full speed.",
    harvest > 1 && `Raised levies cost their provinces ${harvest === 2 ? "twice" : `${harvest} times`} as much.`,
    (regenSeason[season] ?? 1) > 1 && "Levy pools refill faster.",
  ].filter(Boolean).join(" ");
}
const harmIcon = (p) => ({ unrest: "heart", arson: "flame", spoil: "grain" })[p.mission];
/** What an agent did to a province (D-307), for the one who sent him and the one who suffers it. */
const harmText = (p, n) => ({
  unrest: () => `Morale fell to ${Math.round(p.morale)}% and won't recover for ${n.rules.data.espionage.missions.unrest.holdHours} hours.`,
  arson: () => `The ${n.building(p.building)} ${p.level ? `is down to level ${p.level}` : "is gone"}. Repairs cost less than building anew.`,
  spoil: () => `Half the food is gone: the castle's stores last ${fmtDays(p.food)} days now.`,
})[p.mission]();
/** The side a realm fights on, leading it or beside an ally (D-141), or undefined. */
const sideOfRealm = (p, me) => ["attacker", "defender"].find((k) => p[k].realm === me || p[k].allies?.includes(me));
/** The side of a sea battle a realm is on, or undefined. */
const seaSide = (p, me) => ["attacker", "defender"].find((k) => p[k].realms.includes(me));
/** "the road near X" for road battles, else the province. */
const placeOf = (n, p) => (p.road ? `on the road near ${n.prov(p.provinceId)}` : `at ${n.prov(p.provinceId)}`);

/**
 * The realm a notice is about besides the player's own, for its coat of arms (D-285): the enemy, the ally, the realm that
 * asks. Payloads name realms in many fields, so the first one found counts; none when only the player's is named.
 * @returns {{id: string, color: string}|null}
 */
export function otherRealm(payload, { world, realmId }) {
  const found = [payload.attacker, payload.defender].flatMap((s) => (s ? [s.realm, ...(s.realms ?? [])] : []));
  found.push(...Object.values(payload).flat());
  const id = payload.winners?.includes(realmId) ? null : found.find((x) => typeof x === "string" && x !== realmId && Object.hasOwn(world.realms, x));
  return id && world.realms[id].color ? { id, color: world.realms[id].color } : null;
}

/** How long a battle lasted, in words. */
const roundsText = (p) => { const n = p.rounds?.length ?? p.roundsFought; return n === undefined ? "a few rounds" : plural(n, "round", "rounds"); };

/** Battles that are over: their notice opens the report. */
const FOUGHT = new Set(["BattleResolved", "SallyFought", "SeaBattleResolved"]);

/** Who changes sides in the news of alliances. */
const CHANGES = { AllianceFormed: (p) => p.members, AllianceJoined: (p) => [p.realm], AllianceLeft: (p) => [p.realm] };

/** Alliances of others are only for the News, unless a neighbour changes sides or an ally or enemy of the player is in it. */
function isFarAlliance({ type, payload: p }, { world, realmId, state }) {
  if (!CHANGES[type] || !state?.provinces || !state.relations) return false;
  const all = [...(p.members ?? []), ...CHANGES[type](p)];
  if (all.includes(realmId)) return false;
  const close = new Set([...alliesOf(state, realmId), ...warsOf(state, realmId)]);
  if (all.some((r) => close.has(r))) return false;
  const near = new Set(world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).flatMap((pid) => world.provinces[pid].neighbors.map((n) => state.provinces[n.id].owner)));
  return !CHANGES[type](p).some((r) => near.has(r));
}

/**
 * The notification for one event, or null if the player isn't told.
 * @param {{id: string, type: string, time: number, payload: any}} e
 * @param {{world: any, rules: any, realmId: string, state?: any}} ctx  state: the player's view, for the names of his armies
 * @returns {Notice|null}
 */
export function noticeFor(e, ctx) {
  const rule = RULES[e.type];
  if (!rule) return null;
  const out = rule(e.payload, ctx.realmId, namers(ctx));
  if (!out) return null;
  for (const k of ["title", "text"]) if (out[k]) out[k] = out[k].replace(/(^|[.!?] )the /g, "$1The ");
  const other = otherRealm(e.payload, ctx);
  const report = FOUGHT.has(e.type) && e.payload.start ? { report: e.id } : {};
  return { id: e.id, time: e.time, pause: false, provinceId: e.payload.provinceId ?? null, ...report, ...(other ? { realm: other } : {}), ...(isFarAlliance(e, ctx) ? { quiet: true } : {}), ...out };
}

const urgent = (icon, title, text, extra = {}) => ({ level: "urgent", icon, title, text, ...extra });
const news = (icon, title, text, extra = {}) => ({ level: "news", icon, title, text, ...extra });
const info = (icon, title, text, extra = {}) => ({ level: "info", icon, title, text, ...extra });

/** @type {Record<string, (p: any, me: string, n: ReturnType<typeof namers>) => Omit<Notice, "id"|"time"|"pause"|"provinceId">&{pause?: boolean, provinceId?: string|null}|null>} */
const RULES = {
  ...DIPLOMACY_RULES,
  BattleStarted(p, me, n) {
    const mine = sideOfRealm(p, me);
    if (!mine) return null;
    const foe = n.realm(mine === "attacker" ? p.defender.realm : p.attacker.realm);
    if (p.assault) {
      return mine === "attacker" ? info("swords", `Storming ${n.prov(p.provinceId)}`, "Your army storms the walls.")
        : urgent("swords", `${n.prov(p.provinceId)} is being stormed`, `${foe} storms the walls.`, { pause: true });
    }
    if (p.fort) {
      const fort = `${borderFortName(n.rules, p.fort.level)} towards ${n.facing(p.fort.to, p.fort.provinceId)}`;
      return urgent("tower", `${n.prov(p.fort.provinceId)}: ${mine === "attacker" ? "storming the border fort" : "border fort attacked"}`, mine === "attacker" ? `Your army prepares to storm the ${fort}, held by ${foe}.` : `${foe} prepares to storm the ${fort}. There is time to send help.`, { pause: true });
    }
    return urgent("swords", `Battle ${placeOf(n, p)}`, mine === "attacker" ? `Your army attacks ${foe}.` : `${foe} attacks your army.`, { pause: true });
  },
  BattleResolved(p, me, n) {
    const mine = sideOfRealm(p, me);
    if (!mine) return null;
    const foe = n.realm(p[mine === "attacker" ? "defender" : "attacker"].realm);
    if (p.assault) {
      const won = p.winnerRealm === p[mine].realm;
      const where = n.prov(p.provinceId);
      if (mine === "attacker") return won ? news("crown", `${where} stormed`, "The garrison is destroyed. Hold the city for an hour to take it.") : urgent("swords", `Storm of ${where} fails`, "Your troops fall back from the walls.");
      return won || !p.winnerRealm ? news("castle", `${where} holds`, `${foe} falls back from the walls.`) : urgent("swords", `${where} stormed`, `${foe} destroyed the garrison.`);
    }
    if (p.fort && p.winnerRealm) {
      const fort = `${borderFortName(n.rules, p.fort.level)} towards ${n.facing(p.fort.to, p.fort.provinceId)}`;
      if (p.winner === "b") return mine === "defender" ? news("tower", `The border fort holds`, `${foe} is thrown back from the ${fort}.`) : urgent("swords", "Storm of the border fort fails", `Your army falls back from the ${fort}.`);
      const left = p.fort.left ? "It is damaged and one level lower." : "It is destroyed.";
      return mine === "attacker" ? news("crown", "Border fort taken", `The ${fort} is yours to pass. ${left}`) : urgent("tower", "Border fort lost", `${foe} has stormed the ${fort}. ${left}`);
    }
    if (p.winnerRealm === p[mine].realm) return news("crown", `Victory ${placeOf(n, p)}`, `${foe} is beaten after ${roundsText(p)}.`);
    if (p.winnerRealm) return urgent("swords", `Defeat ${placeOf(n, p)}`, `${foe} wins the battle; your troops fall back.`);
    return news("swords", `Battle ${placeOf(n, p)} ends`, "Both sides broke and fell back.");
  },
  SallyFought(p, me, n) {
    const where = n.prov(p.provinceId);
    const lost = (k) => { const all = (units) => Object.values(units).reduce((s, c) => s + c, 0); return `${percent(1 - all(p.end[k]) / (all(p.start[k]) || 1))} of ${k === "a" ? "its" : "their"} strength`; };
    if (p.attacker.realm === me) {
      return news("swords", p.besiegersBroke ? `Sally breaks the siege of ${where}` : `Sally from ${where}`, `Your garrison lost ${lost("a")}, the besiegers ${lost("b")}.`);
    }
    if (!p.defender.realms.includes(me)) return null;
    return urgent("swords", `${where}: the garrison sallies out`, `${p.besiegersBroke ? "The siege camp is overrun and your troops retreat" : "It is back behind its walls"}. The besiegers lost ${lost("b")}, the garrison ${lost("a")}.`, { pause: true });
  },
  CommanderAppointed(p, me, n) {
    if (p.realm !== me) return null;
    return info("crown", `${p.name} enters your service`, `Martial ${p.martial}, ${p.traits.map((t) => n.rules.data.traits.traits[t]?.name ?? t).join(" and ")}. Now at ${n.prov(p.provinceId)}.`);
  },
  CommanderAssigned(p, me, n) {
    return p.realm === me ? info("crown", `${p.name} takes command`, `Now leads ${n.army(p.armyId)} at ${n.prov(p.provinceId)}.`) : null;
  },
  CommanderImproved(p, me, n) {
    return p.realm === me ? news("crown", `${p.name} grows in skill`, `Martial is now ${p.martial}, thanks to victories.`) : null;
  },
  CommanderCaptured(p, me, n) {
    if (p.realm === me) return urgent("crown", `${p.name} captured`, `${n.realm(p.by)} took your commander ${placeOf(n, p)}.${p.ransom ? ` They ask ${p.ransom} gold.` : ""}`, { pause: true });
    return p.by === me ? news("crown", `${p.name} is your captive`, `${label(p.role)} of ${n.realm(p.realm)}. Ransom, release or execute them at your court.`) : null;
  },
  CommanderKilled(p, me, n) {
    if (p.role === "ruler" && p.realm === me) return null; // RulerDied tells it
    if (p.realm === me) return urgent("skull", `${p.name} killed`, `Fell ${placeOf(n, p)}.`);
    return p.by === me ? news("skull", `${p.name} killed`, `The commander of ${n.realm(p.realm)} fell ${placeOf(n, p)}.`) : null;
  },
  CommanderEscaped(p, me, n) {
    return p.realm === me ? news("crown", `${p.name} escaped`, `Got away to ${n.prov(p.to)}.`, { provinceId: p.to }) : null;
  },
  RulerDied(p, me, n) {
    const how = { age: `died at the age of ${p.age}`, battle: "fell in battle", executed: "was executed" }[p.cause];
    const heir = `${p.heir.name}, ${{ child: "the heir", commander: "the best commander", relative: "a relative" }[p.heir.was]}, takes over`;
    if (p.realm !== me) return news("crown", `${p.name} is dead`, `The ruler of ${n.realm(p.realm)} ${how}. ${heir}.`, { provinceId: null });
    return urgent("crown", `${p.name} is dead`, `Your ruler ${how}. ${heir}. Until the succession crisis is over, morale falls and restless provinces may revolt.`, { pause: true, provinceId: null });
  },
  ProvinceRevolted(p, me, n) {
    if (p.realm === me) return urgent("warning", `${n.prov(p.provinceId)} revolts`, "It has left your realm and defends itself. Your armies can take it back.");
    return news("warning", `${n.prov(p.provinceId)} revolts`, `It has left ${n.realm(p.realm)} and is independent.`);
  },
  RansomAsked(p, me, n) {
    if (p.realm !== me) return null;
    return p.gold === null ? news("gold", `${p.name}: no ransom any more`, `${n.realm(p.by)} no longer accepts gold.`) : news("gold", `Ransom for ${p.name}`, `${n.realm(p.by)} asks ${p.gold} gold. Pay it at your court.`);
  },
  CommanderRansomed(p, me, n) {
    if (p.realm === me) return news("crown", `${p.name} is free`, `You paid ${p.gold} gold. Now at ${n.prov(p.provinceId)}.`);
    return p.by === me ? news("gold", `Ransom paid for ${p.name}`, `${n.realm(p.realm)} paid ${p.gold} gold.`) : null;
  },
  CommanderReleased(p, me, n) {
    return p.realm === me ? news("crown", `${p.name} released`, `${n.realm(p.by)} let them go. Now at ${n.prov(p.provinceId)}.`) : null;
  },
  CommanderFreed(p, me, n) {
    return p.realm === me ? news("crown", `${p.name} is free`, `${n.realm(p.by)} has lost its last land. Now at ${n.prov(p.provinceId)}.`) : null;
  },
  CommanderExecuted(p, me, n) {
    if (p.role === "ruler") return null; // RulerDied tells it
    return p.realm === me ? urgent("skull", `${p.name} executed`, `${n.realm(p.by)} ordered it. Your armies fight harder for a while.`) : null;
  },
  CommanderFoundNoArmy(p, me, n) {
    return p.realm === me ? news("crown", `${p.name} finds no army`, `${n.army(p.armyId)} is gone. Now at ${n.prov(p.provinceId)}.`) : null;
  },
  SiegeStarted(p, me, n) {
    if (p.owner === me) return urgent("castle", `${n.prov(p.provinceId)} besieged`, `${n.realm(p.realm)} surrounds the fort. Food for ${fmtDays(p.food)}.`, { pause: true });
    if (p.realm === me) return news("castle", `Siege of ${n.prov(p.provinceId)}`, `Your army surrounds the fort. Its food lasts ${fmtDays(p.food)}.`);
    return null;
  },
  SiegeLeaderChanged(p, me, n) {
    if (p.realm === me) return news("castle", `You lead the siege of ${n.prov(p.provinceId)}`, `${n.realm(p.from)} has left. The province will be yours.`);
    return null;
  },
  OccupationStarted(p, me, n) {
    if (p.owner === me) return urgent("flag", `${n.prov(p.provinceId)} occupied`, `${n.realm(p.realm)} holds the city; it falls within the hour unless you drive them out.`, { pause: true });
    if (p.realm === me) return info("flag", `${n.prov(p.provinceId)} occupied`, "No garrison: hold the city and it is yours.");
    return null;
  },
  OccupationEnded(p, me, n) {
    if (p.owner === me) return news("castle", `${n.prov(p.provinceId)} relieved`, `${n.realm(p.realm)} no longer holds the city.`);
    if (p.realm === me) return info("castle", `${p.blockade ? "Siege" : "Occupation"} of ${n.prov(p.provinceId)} lifted`, "Your army no longer holds the city.");
    return null;
  },
  WallsBreached(p, me, n) {
    if (p.owner === me) return urgent("castle", `${n.prov(p.provinceId)}: walls breached`, "The walls no longer protect the garrison.", { pause: true });
    if (p.realm === me) return news("castle", `${n.prov(p.provinceId)}: walls breached`, "Storming troops no longer have to climb the walls.");
    return null;
  },
  AssaultCalledOff(p, me, n) {
    if (p.attacker.realm !== me && p.defender.realm !== me) return null;
    return news("shield", `Assault on ${n.prov(p.provinceId)} called off`, `A relief army of ${n.realm(p.defender.realm)} has arrived.`);
  },
  GarrisonStarving(p, me, n) {
    if (p.realm === me) return urgent("castle", `${n.prov(p.provinceId)} is starving`, "The garrison's food is gone; it weakens every hour.");
    if (p.besieger === me) return info("castle", `${n.prov(p.provinceId)} is starving`, "The garrison's food is gone.");
    return null;
  },
  GarrisonSurrendered(p, me, n) {
    if (p.realm === me) return urgent("flag", `${n.prov(p.provinceId)} surrenders`, `The starving garrison gave up to ${n.realm(p.besieger)}.`);
    if (p.besieger === me) return news("flag", `${n.prov(p.provinceId)} surrenders`, "Hold the city for an hour to take it.");
    return null;
  },
  ProvinceCaptured(p, me, n) {
    if (p.from === me) return urgent("flag", `${n.prov(p.provinceId)} lost`, `${n.realm(p.to)} took the province.`, { pause: true });
    if (p.allies?.includes(me)) return news("flag", `${n.prov(p.provinceId)} captured`, `Your ally ${n.realm(p.to)} led the siege and holds it.`);
    if (p.to === me) return news("flag", `${n.prov(p.provinceId)} captured`, "Choose Occupy, Pillage or Raze in its panel. Keep an army there until its people have calmed down.");
    return null;
  },
  RaidStarted(p, me, n) {
    if (p.owner === me) return urgent("flame", `${n.prov(p.provinceId)} raided`, `${n.realm(p.realm)} plunders the countryside. Send an army to stop it.`, { pause: true });
    if (p.realm === me) return info("flame", `Raiding ${n.prov(p.provinceId)}`, "Your army plunders the countryside.");
    return null;
  },
  RaidBuildingLost(p, me, n) {
    if (!p.building) return null;
    if (p.owner === me) return urgent("flame", `${n.prov(p.provinceId)}: ${n.building(p.building)} burned`, `Raiders destroyed a level (now ${p.level}). Repairs cost less than building anew.`);
    if (p.realm === me) return info("flame", `${n.prov(p.provinceId)}: ${n.building(p.building)} burned`, `Your raiders destroyed a level (now ${p.level}).`);
    return null;
  },
  GarrisonReturned(p, me, n) {
    return p.realm === me ? info("castle", `New garrison in ${n.prov(p.provinceId)}`, "It is small at first and grows to full strength.", { provinceId: p.provinceId }) : null;
  },
  RaidEnded(p, me, n) {
    if (p.owner === me) return news("flame", `Raiders left ${n.prov(p.provinceId)}`, "Output stays low for a day.");
    if (p.realm === me) return info("flame", `Raid on ${n.prov(p.provinceId)} over`, `Loot: ${lootText(p.loot)}.`);
    return null;
  },
  SeasonChanged(p, me, n) {
    return news("clock", `${label(p.season)} begins`, seasonText(n.rules, p.season), { season: p.season });
  },
  UpkeepUnpaid(p, me) {
    return p.realm === me ? urgent("gold", "Upkeep unpaid", `You are short of ${Object.keys(p.short ?? {}).join(" and ") || "goods"}. Forts decay and no troops can be recruited until it is paid.`, { provinceId: null }) : null;
  },
  UpkeepPaid(p, me) {
    return p.realm === me ? news("gold", "Upkeep paid again", "Forts repair and recruiting is open.", { provinceId: null }) : null;
  },
  MissionEnded(p, me, n) {
    if (p.realm !== me) return null;
    const lost = p.seen ? " Your agent was seen and is lost; they know who sent him." : "";
    const [who, where] = p.mission === "survey" ? [n.realm(p.target), { go: "agents", provinceId: null }] : p.mission !== "shadow" ? [n.prov(p.target), { provinceId: p.target }] : [p.worked ? n.army(p.target) : "an army", { provinceId: p.provinceId }];
    const { name, sightHours, against: harms } = n.rules.data.espionage.missions[p.mission];
    if (!p.worked) return news("eye", `${name} failed: ${who}`, `${harms ? "Your agent did no damage" : "Your agent learned nothing"}.${lost}`, where);
    if (harms) return news(harmIcon(p), `${name}: ${who}`, `${harmText(p, n)}${lost || " Nobody knows it was you."}`, where);
    const what = p.mission === "survey" ? "Their stores and trade are on the Agents page." : p.mission === "scout" ? `You see everything there for ${sightHours} hours.` : `You know its companies and where it goes for ${sightHours} hours.`;
    return news("eye", `${name}: ${who}`, `${what}${lost}`, where);
  },
  AgentReturned(p, me) {
    return p.realm === me ? info("eye", "An agent came home", "What he was sent after is gone, or no longer worth a spy.", { provinceId: null, go: "agents" }) : null;
  },
  Sabotaged(p, me, n) {
    const title = { unrest: "the people are stirred up", arson: `${n.building(p.building)} burned`, spoil: "the stores are spoiled" }[p.mission];
    return p.owner === me ? urgent(harmIcon(p), `${n.prov(p.provinceId)}: ${title}`, `An agent did this. ${harmText(p, n)} Counter-spies would make the next one harder.`, { provinceId: p.provinceId }) : null;
  },
  AgentCaught(p, me, n) {
    if (p.owner !== me) return null;
    const what = { scout: "He was scouting the province.", shadow: "He was following an army.", survey: "He was counting your stores.", unrest: "He was stirring up the people.", arson: "He was setting fires.", spoil: "He was after the stores of the castle." }[p.mission];
    return news("eye", `A spy of ${n.realm(p.sender)} caught in ${n.prov(p.provinceId)}`, what, { provinceId: p.provinceId });
  },
  PackHorsesSpent(p, me, n) {
    return p.realm === me ? news("horses", "No horses left", `${plural(p.armies.length, "army sends its", "armies send their")} pack horses home.`, { provinceId: null, armyId: p.armies[0] }) : null;
  },
  CapitalMoved(p, me, n) {
    const where = n.prov(p.to);
    if (p.realm === me) return urgent("crown", `Capital moved to ${where}`, p.reason === "lost" ? `${n.prov(p.from)} has fallen.` : "Your old capital is yours again.", { provinceId: p.to });
    return news("crown", `${n.realm(p.realm)} moves its capital`, `Now at ${where}.`, { provinceId: p.to });
  },
  RealmEliminated(p, me, n) {
    return p.realm === me
      ? urgent("skull", "Your realm has fallen", `${n.prov(p.lastProvince)} was your last province.`, { provinceId: p.lastProvince, pause: true })
      : news("skull", `${n.realm(p.realm)} has fallen`, `Its last province, ${n.prov(p.lastProvince)}, is taken.`, { provinceId: p.lastProvince });
  },
  RealmHandedOver(p, me) {
    return p.realm === me ? { level: "info", icon: "crown", title: "Your steward rules the realm", text: "The steward gives every order until you take it back." } : null;
  },
  RealmTakenBack(p, me) {
    if (p.realm !== me) return null;
    const n = p.offersWithdrawn;
    return { level: "info", icon: "crown", title: "You rule your realm again", text: `${n ? `${n} open ${n === 1 ? "offer" : "offers"} of your steward withdrawn. ` : ""}Marches, sieges and building go on: see the list of your realm.` };
  },
  GameEnded(p, me, n) {
    const who = p.winners.map(n.realm).join(", ");
    return p.winners.includes(me) ? news("crown", "You have won", "The game is over.", { provinceId: null }) : urgent("crown", "The game is over", `Won by ${who}.`, { provinceId: null });
  },
  ArmyDestroyed(p, me, n) {
    if (p.reason === "assault") return null; // the garrison: told by the assault's result
    return p.realm === me ? urgent("skull", `${n.army(p.armyId)} destroyed`, p.reason === "attrition" ? `Hunger and weather wore it away ${placeOf(n, p)}.` : `Lost ${placeOf(n, p)}.`) : null;
  },
  ArmyRetreated(p, me, n) {
    return p.realm === me ? news("retreat", `${n.army(p.armyId)} retreats`, p.toFort ? `Falling back to the border fort of ${n.prov(p.dest)}.` : `Falling back to ${n.prov(p.dest)}.`, { provinceId: p.dest }) : null;
  },
  ArmyWithdrew(p, me, n) {
    // A standing order fired (D-102): the army fell back from a stronger enemy instead of fighting.
    if (p.realm === me) {
      const lost = p.wanted !== p.dest ? ` (${n.prov(p.wanted)} couldn't be reached)` : "";
      return news("retreat", `${n.army(p.armyId)} withdrew from ${n.prov(p.provinceId)}`, `A${p.reason === "StrongerInSight" ? " much stronger army of" : " stronger army of"} ${n.realm(p.enemy)} ${p.reason === "StrongerInSight" ? "is coming" : "arrived"}: falling back to ${n.prov(p.dest)}${lost}, as ordered.`, { provinceId: p.dest });
    }
    return p.enemy === me ? news("shield", `${n.realm(p.realm)} withdrew`, `${n.army(p.armyId)} fell back from ${n.prov(p.provinceId)} before your army.`) : null;
  },
  ArmyMoveBlocked(p, me, n) {
    if (p.reason === "battle") return p.realm === me ? news("hand", `${n.army(p.armyId)} didn't leave for ${n.prov(p.dest)}`, `It is fighting ${placeOf(n, p)}.`) : null;
    if (p.strait) return p.realm === me ? news("hand", `${n.army(p.armyId)} can't cross`, `Hostile ships close the strait to ${n.prov(p.blockedAt)}; it waits in ${n.prov(p.provinceId)}.`, { provinceId: p.provinceId }) : null;
    return p.realm === me ? news("hand", `${n.army(p.armyId)} stopped`, `It may not enter ${n.prov(p.blockedAt)}; it waits in ${n.prov(p.provinceId)}.`) : null;
  },
  ArmyArrived(p, me, n) {
    if (p.realm !== me || !p.final) return null;
    return info("move", `${n.army(p.armyId)} arrived`, p.road ? `Holding ${n.road(p.road)}.` : `In ${n.prov(p.provinceId)}.`);
  },
  BuildingCompleted(p, me, n) {
    if (p.realm !== me) return null;
    if (p.toward) return info("tower", `${n.prov(p.provinceId)}: ${borderFortName(n.rules, p.level)} finished`, `It faces ${n.facing(p.toward, p.provinceId)}. It works only while an army stands in it.`);
    return info("build", `${n.prov(p.provinceId)}: ${n.building(p.building)} ${p.level}`, "Construction finished.");
  },
  GreatWorkStageDone(p, me, n) {
    return p.realm === me ? news("build", `${n.work(p.realm).name}: stage ${p.stage} finished`, `${n.rules.data.greatWorks.stages - p.stage} more to go.`, { provinceId: p.provinceId }) : null;
  },
  GreatWorkCompleted(p, me, n) {
    const { name } = n.work(p.realm);
    return p.realm === me ? urgent("crown", `${name} is finished`, `${n.rules.data.greatWorks.kinds[p.kind].benefit}.`, { provinceId: p.provinceId })
      : news("crown", `${n.realm(p.realm)} finishes its Great Work`, `${name} in ${n.prov(p.provinceId)}.`, { provinceId: p.provinceId });
  },
  UnitRecruited(p, me, n) {
    if (p.realm !== me) return null;
    return info("manpower", `${n.unit(p.unit)} recruited`, `In ${n.prov(p.provinceId)}, joined ${n.army(p.armyId)}.`);
  },
  SiegeStanceSet(p, me, n) {
    if (p.realm !== me || !p.standing) return null; // your own click needs no news
    return info("trebuchet", `Siege of ${n.prov(p.provinceId)}`, "Your engines batter the walls, as ordered.");
  },
  EngineBuilt(p, me, n) {
    if (p.realm !== me) return null;
    return info("trebuchet", `${n.unit(p.unit)} built`, `At the siege of ${n.prov(p.provinceId)}, joined ${n.army(p.armyId)}.`);
  },
  EnginesAbandoned(p, me, n) {
    if (p.realm !== me) return null;
    return info("trebuchet", `${n.prov(p.provinceId)}: no more engines needed`, `The siege is over for you. ${p.units.length === 1 ? "The unfinished engine was" : `${p.units.length} unfinished engines were`} refunded.`);
  },
  // A standing order of the realm was carried out (D-167).
  RealmOrderCarriedOut(p, me) {
    if (p.realm !== me) return null;
    const home = p.kind === "SendLeviesHome";
    const count = Math.round(p.companies * 10) / 10;
    const what = count ? `${count} ${count === 1 ? "company" : "companies"} ${home ? "back to" : "from"} ${p.provinces} ${p.provinces === 1 ? "province" : "provinces"}.` : home ? "" : "No company was ready.";
    const left = p.waiting ? `${p.waiting} ${p.waiting === 1 ? "army follows" : "armies follow"} once back in your land.` : "";
    return info("flag", `Standing order: ${home ? "levies sent home" : "levies raised"}`, [what, left].filter(Boolean).join(" "));
  },
  ShipBuilt(p, me, n) {
    return p.realm === me ? info("ship", `${n.ship(p.ship)} launched`, `In the Port of ${n.prov(p.provinceId)}.`) : null;
  },
  SeaBattleStarted(p, me, n) {
    const mine = seaSide(p, me);
    if (!mine) return null;
    const foe = n.realm(p[mine === "attacker" ? "defender" : "attacker"].realm);
    return urgent("ship", `Sea battle in the ${n.sea(p.zoneId)}`, mine === "attacker" ? `Your fleet attacks ${foe}.` : `${foe} attacks your fleet.`, { pause: true, provinceId: p.zoneId });
  },
  SeaBattleResolved(p, me, n) {
    const mine = seaSide(p, me);
    if (!mine) return null;
    const foe = n.realm(p[mine === "attacker" ? "defender" : "attacker"].realm), at = { provinceId: p.zoneId };
    if (!p.winnerRealm) return news("ship", `Sea battle in the ${n.sea(p.zoneId)} ends`, p.decided === false ? "Neither side broke." : "Both sides broke and fled.", at);
    return p.winnerRealm === p[mine].realm ? news("crown", `Victory in the ${n.sea(p.zoneId)}`, `The fleet of ${foe} is beaten.`, at) : urgent("ship", `Defeat in the ${n.sea(p.zoneId)}`, `${foe} wins the battle; what is left of your fleet flees to a Port.`, at);
  },
  GoodsRaided(p, me, n) {
    const at = { provinceId: p.zoneId };
    if (p.realm === me) return urgent("ship", `Raiders in the ${n.sea(p.zoneId)}`, `${n.realm(p.by)} took ${lootText(p.goods)} from your trade and coasts. A fleet on guard there would stop them.`, at);
    return p.by === me ? info("ship", `Prizes in the ${n.sea(p.zoneId)}`, `Your raiders brought home ${lootText(p.kept)} from ${n.realm(p.realm)}'s trade and coasts.`, at) : null;
  },
  BlockadeBegan(p, me, n) {
    const at = { provinceId: p.provinceId };
    if (p.realm === me) return urgent("anchor", `${n.prov(p.provinceId)} is blockaded`, `${n.realm(p.by)} closes its Port toward the ${n.sea(p.zoneId)}. Your trade looks for another way. Beat the fleet there to open it.`, at);
    return p.by === me ? news("anchor", `The Port of ${n.prov(p.provinceId)} is closed`, `Your fleet in the ${n.sea(p.zoneId)} lets nothing through.`, at) : null;
  },
  BlockadeLifted(p, me, n) {
    const at = { provinceId: p.provinceId };
    if (p.realm === me) return news("anchor", `The Port of ${n.prov(p.provinceId)} is open again`, "The blockade is over.", at);
    return p.by === me ? news("anchor", `Blockade of ${n.prov(p.provinceId)} over`, "Its Port is open again.", at) : null;
  },
  FleetSlippedAway(p, me, n) {
    const at = { provinceId: p.zoneId };
    if (p.realm === me) return news("ship", `${n.fleet(p.fleetId)} slipped away`, `A stronger fleet of ${n.realm(p.by)} came to the ${n.sea(p.zoneId)}. Yours makes for ${n.prov(p.to)}.`, at);
    return p.by === me ? news("ship", `Raiders driven off`, `${n.realm(p.realm)}'s ships fled the ${n.sea(p.zoneId)} before your fleet.`, at) : null;
  },
  FleetSunk(p, me, n) {
    return p.realm === me ? urgent("skull", `${n.fleet(p.fleetId)} sunk`, `Lost in the ${n.sea(p.zoneId)}.`, { provinceId: p.zoneId }) : null;
  },
  FleetLeftPort(p, me, n) {
    return p.realm === me ? news("ship", `${n.fleet(p.fleetId)} had to put to sea`, `The Port of ${n.prov(p.provinceId)} is closed to it.`, { provinceId: p.zoneId }) : null;
  },
  ArmyEmbarkFailed(p, me, n) {
    const why = { battle: "It is fighting in the Port.", closed: "The way there is closed: no open Port, no lane, or peace with that realm.", gold: "There isn't enough gold to hire the ships." }[p.reason];
    return p.realm === me ? urgent("ship", `${n.army(p.armyId)} didn't sail to ${n.prov(p.dest)}`, `${why} It waits in ${n.prov(p.provinceId)}.`) : null;
  },
  ArmyEmbarked(p, me, n) {
    return p.realm === me ? info("ship", `${n.army(p.armyId)} sails`, `From ${n.prov(p.provinceId)} to ${n.prov(p.dest)}, for ${p.cost} gold.`) : null;
  },
  ArmyIntercepted(p, me, n) {
    const at = { provinceId: p.zoneId };
    if (p.realm === me) return p.to ? urgent("ship", `${n.army(p.armyId)} attacked at sea`, `${n.realm(p.by)}'s fleet sank ${p.sharePct}% of it in the ${n.sea(p.zoneId)}. The rest makes for ${n.prov(p.to)}. An escort would have fought for it.`, { ...at, pause: true }) : null; // else ArmyLostAtSea tells it
    return p.by === me ? news("ship", `A landing turned back`, `Your fleet sank ${p.sharePct}% of an army of ${n.realm(p.realm)} in the ${n.sea(p.zoneId)}.`, at) : null;
  },
  ArmyLostAtSea(p, me, n) {
    const at = { provinceId: p.zoneId };
    if (p.realm === me) return urgent("skull", `${n.army(p.armyId)} lost at sea`, `In the ${n.sea(p.zoneId)}: ${p.by ? `sunk by ${n.realm(p.by)}` : "no friendly coast was left to land on"}.`, at);
    return p.by === me ? news("crown", "An army sent to the bottom", `Your fleet sank an army of ${n.realm(p.realm)} in the ${n.sea(p.zoneId)}.`, at) : null;
  },
  VoyageDiverted(p, me, n) {
    return p.realm === me ? news("ship", `${n.army(p.armyId)} can't land in ${n.prov(p.provinceId)}`, `You are at peace there now. It sails to ${n.prov(p.to)}.`, { provinceId: p.to }) : null;
  },
  ArmyTakenOff(p, me, n) {
    return p.realm === me ? news("retreat", `${n.army(p.armyId)} leaves by ship`, `No way home by land from ${n.prov(p.provinceId)}: it sails to ${n.prov(p.to)}.`, { provinceId: p.to }) : null;
  },
  ArmyLanded(p, me, n) {
    if (p.realm === me) return info("ship", `${n.army(p.armyId)} landed`, p.road ? `On the shore of ${n.prov(p.provinceId)}, where the enemy meets it.` : `In ${n.prov(p.provinceId)}.`);
    return p.owner === me && p.hostile ? urgent("ship", `Enemy landing in ${n.prov(p.provinceId)}`, p.road ? `An army of ${n.realm(p.realm)} has come ashore, in front of those who hold the coast.` : `An army of ${n.realm(p.realm)} has come ashore.`, { pause: true }) : null;
  },
  FleetArrived(p, me, n) {
    return p.realm === me ? info("ship", `${n.fleet(p.fleetId)} arrived`, `${n.isSea(p.at) ? "In the" : "In the Port of"} ${n.isSea(p.at) ? n.sea(p.at) : n.prov(p.at)}.`, { provinceId: p.at }) : null;
  },
  LeviesMustered(p, me, n) {
    if (p.realm !== me) return null;
    const count = Object.values(p.units).reduce((s, x) => s + x, 0);
    return info("flag", `${n.prov(p.provinceId)}: levies raised`, `${count} ${count === 1 ? "company" : "companies"} joined ${n.army(p.armyId)}.`);
  },
};

const fmtDays = (d) => { const v = Math.round((d ?? 0) * 10) / 10; return `${v} ${v === 1 ? "day" : "days"}`; };

/** Event types that can produce a notice (for docs and tests). */
export const NOTICE_TYPES = Object.freeze(Object.keys(RULES));

/**
 * New notices since the last call. The event log is append-only, so a cursor (how many events
 * were already read) is enough; a new game (fewer events than the cursor) starts over.
 * @param {{events: any[]}} state
 * @param {number} cursor
 * @param {{world: any, rules: any, realmId: string, state?: any}} ctx  state: the player's view, for the names of his armies
 * @returns {{notices: Notice[], cursor: number}}
 */
export function collectNotices(state, cursor, ctx) {
  const events = state.events ?? [];
  const from = cursor > events.length ? 0 : cursor;
  const notices = [];
  for (let i = from; i < events.length; i++) {
    const n = noticeFor(events[i], { ...ctx, state });
    if (n) notices.push(n);
  }
  return { notices, cursor: events.length };
}
