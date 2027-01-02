// Which events the player hears (D-344), and what wins when several happen at once. Only his own affairs: his
// battles, provinces, buildings and offers. A sound always belongs to a notice, so it never tells anything alone.
// Pure functions of an event and the player's realm.

import { seaSide, sideOfRealm } from "./sides.js";

/** Most pressing first: the end of the match, then an attack before everything else. */
export const SOUND_ORDER = Object.freeze(["end", "attack", "fallen", "lost", "taken", "won", "offer", "season", "built", "order"]);

/** The one sound for several events at once, or null. @param {string[]} ids */
export const mostPressing = (ids) => SOUND_ORDER.find((id) => ids.includes(id)) ?? null;

/** Won, lost, or nothing when both sides broke. */
const outcome = (p, mine) => (!mine || !p.winnerRealm ? null : p.winnerRealm === p[mine].realm ? "won" : "lost");
/** Someone does this to the player's land. */
const onOwner = (p, me) => (p.owner === me ? "attack" : null);
const ifMine = (id) => (p, me) => (p.realm === me ? id : null);

/** @type {Record<string, (p: any, me: string) => string|null>} */
const SOUNDS = {
  SiegeStarted: onOwner,
  OccupationStarted: onOwner,
  RaidStarted: onOwner,
  ArmyLanded: (p, me) => (p.hostile && p.realm !== me ? onOwner(p, me) : null),
  BattleStarted: (p, me) => (sideOfRealm(p, me) === "defender" ? "attack" : null),
  SeaBattleStarted: (p, me) => (seaSide(p, me) === "defender" ? "attack" : null),
  WarDeclared: (p, me) => (p.b === me ? "attack" : null),
  BattleResolved: (p, me) => outcome(p, sideOfRealm(p, me)),
  SeaBattleResolved: (p, me) => outcome(p, seaSide(p, me)),
  ProvinceCaptured: (p, me) => (p.to === me ? "taken" : p.from === me ? "fallen" : null),
  ProvinceRevolted: ifMine("fallen"),
  BuildingCompleted: ifMine("built"),
  GreatWorkStageDone: ifMine("built"),
  GreatWorkCompleted: ifMine("built"),
  ProposalMade: (p, me) => (p.to === me ? "offer" : null),
  CalledToArms: (p, me) => (p.to === me ? "offer" : null),
  SeasonChanged: () => "season",
  GameEnded: () => "end",
};

/**
 * @param {{type: string, payload: any}} e
 * @param {string} me  the player's realm
 * @returns {string|null}  a sound of ui/sound/synth.js
 */
export const soundFor = (e, me) => SOUNDS[e.type]?.(e.payload, me) ?? null;
