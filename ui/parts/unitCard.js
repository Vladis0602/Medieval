// A company, or a ship, as a card (D-227): its portrait, how many, the name, and a bar with its strength. The same
// card, always the same size, in the army bar, the fleet bar and the Troops tab. What a unit is good for is in its
// tooltip: hover with a mouse, tap on a touch screen. The bars show the roster (D-262): a card for every company, without its name (D-342),
// the commander before them. The game knows the strength of all companies of a kind together, not of each one, so
// they share it evenly; the roster shows each one (engine/veterans.js, D-302), and one is passed strength by dragging another of
// its kind onto it (cardDrag.js). A green cross in the upper right corner: it is winning strength back (D-265). In the upper
// left corner one to three chevrons: bronze, silver, gold.

import { countText, headCount } from "../map/armies.js";
import { esc } from "../html.js";
import { icon } from "./icons.js";
import { infoHtml } from "./info.js";
import { personHtml } from "./people.js";
import { percent } from "../format.js";
import { cards, rankOf } from "../../engine/index.js";

/** The green cross. @param {{recovering?: boolean}} u @param {string} kind */
const crossHtml = (u, kind) => (u.recovering ? `<span class="recovering">${icon("cross")}<span class="sr-only">${kind === "ship" ? "Under repair" : "Recovering"} </span></span>` : "");

/**
 * @param {{id: string, name: string, picture: string, count: number, lost?: number, recovering?: boolean, unique?: boolean, gone?: boolean}} u
 *   lost: strength it can win back, or lost in a battle; recovering: it does so now; gone: nothing is left of it; picture: markup
 * @param {string} [kind]  what its tooltip is about: "unit" or "ship"
 */
export function unitCardHtml(u, kind = "unit") {
  const whole = fullSize(u);
  return `<li class="unit-card${u.unique ? " is-unique" : ""}${u.gone ? " is-gone" : ""}" data-tip="${kind}:${esc(u.id)}">${u.picture}${crossHtml(u, kind)}<strong class="unit-count"><span class="sr-only">${esc(u.name)} </span>${
    countText(u.count, whole)}</strong><span class="unit-name" aria-hidden="true">${esc(u.name)}</span><span class="meter strength"><span style="width:${((u.count / whole) * 100).toFixed(0)}%"></span></span></li>`;
}

/** How many cards stand for these: all companies at full size, if known. */
const fullSize = (u) => headCount(u.count, u.lost);

/** The mark of experience: a chevron for each rank. @param {{rank: number, name: string, text: string}|null|undefined} r */
const chevronsHtml = (r) => (r?.rank ? `<span class="chevrons rank-${r.rank}" data-hint="${esc(r.text)}"><svg viewBox="0 0 16 ${5 + r.rank * 5}" aria-hidden="true">${
  Array.from({ length: r.rank }, (_, i) => `<path d="M2 ${7 + i * 5}L8 ${2.5 + i * 5}L14 ${7 + i * 5}"/>`).join("")}</svg><span class="sr-only">${esc(r.name)} </span></span>` : "");

/** One company. @param {Parameters<typeof unitCardHtml>[0]} u @param {string} kind @param {{id: string, hp: number, rank?: any}} c @param {boolean} pass  it can pass strength on, or be given some */
function singleCardHtml(u, kind, c, pass) {
  const share = Math.max(1, Math.round(c.hp * 100));
  return `<li class="unit-card is-single${u.unique ? " is-unique" : ""}" data-tip="${kind}:${esc(u.id)}"${pass ? ` tabindex="0" data-company="${esc(`${u.id}:${c.id}`)}"${share < 100 ? " data-damaged" : ""}` : ""}>${u.picture}${chevronsHtml(c.rank)}${share < 100 ? crossHtml(u, kind) : ""}${share < 100 ? `<strong class="unit-count">${share}%</strong>` : ""}<span class="sr-only">${esc(u.name)}</span><span class="meter strength"><span style="width:${share}%"></span></span></li>`;
}

/** The commander's card: who leads the army, and how well; the rest is in its tooltip. @param {any} c  characterInfo() and `effect` @param {{color: string, change: boolean}} o  change: he can be replaced from here */
function commanderCardHtml(c, { color, change }) {
  return `<li class="unit-card is-single is-commander" style="--realm:${esc(color)}" data-hint="${esc(leaderText(c, change))}">${personHtml(c)}<strong class="unit-count">${icon("helm")}<span class="sr-only">Martial </span>${c.martial}</strong><span class="sr-only">${esc(c.name)}</span>${
    change ? `<button type="button" class="card-cover" data-command="commander" aria-label="${esc(c.name)} leads this army. Change the commander"></button>` : ""}</li>`;
}

/** "Roger leads: +10% damage. Brave: …" */
const leaderText = (c, change) => [`${c.name} leads${c.effect ? `: ${c.effect}` : ""}.`, ...(c.traits ?? []).map((t) => `${t.name}: ${t.text}.`.replace(/\.\.$/, ".")), change ? "Click to change the commander." : ""].filter(Boolean).join(" ");

/** The empty place of a commander: what it costs to have none, or who is on his way. */
function noCommanderHtml(effect, rider, change) {
  const text = rider ? `${rider.name} takes command in ${rider.hours}. Until then ${effect}.` : `No commander: ${effect}.${change ? " Click to choose one." : ""}`;
  return `<li class="unit-card is-single is-commander is-empty" data-hint="${esc(text)}">${icon("helm")}<strong>${rider ? esc(rider.hours) : esc(effect.replace(/ damage$/, ""))}</strong><span class="sr-only">${esc(text)}</span>${
    change ? `<button type="button" class="card-cover" data-command="commander" aria-label="Choose commander"></button>` : ""}</li>`;
}

/** Nothing is known of each: they share it. */
const evenly = (u) => Array.from({ length: fullSize(u) }, (_, i) => ({ id: `c${i + 1}`, hp: u.count / fullSize(u) }));

/** The companies of a kind in an army, or ships in a fleet, for its roster. @param {any} rules @param {any} force @param {string} unit */
export function rosterCards(rules, force, unit) {
  const X = rules.combat.experience;
  return cards(force, unit).map((c) => {
    const rank = rankOf(rules, c.xp), next = X.ranks[rank];
    const text = rank && `${X.ranks[rank - 1].name}: ${percent(rank * X.damagePctPerRank)} more damage, takes ${percent(1 - 1 / (1 + rank * X.defencePctPerRank))} less.${next ? ` ${next.name} at ${next.xp} points, it has ${Math.floor(c.xp * 10 + 1e-6) / 10}.` : ""}`;
    return { id: c.id, hp: c.hp, rank: rank ? { rank, name: X.ranks[rank - 1].name, text } : null };
  });
}

/** The "i" of a roster where strength can be passed on. @param {{cards?: {hp: number}[]}[]} units @param {boolean} pass */
export function passNoteHtml(units, pass) {
  if (!pass || !units.some((u) => u.cards?.length > 1 && u.cards.some((c) => c.hp < 0.995))) return "";
  return infoHtml("Drag a card onto a damaged one of its kind to pass strength on. Or click one, then the other. The first gives until the second is at full strength. One that has given everything is gone and leaves its place free. Experience is shared by the men who change over. Battles bring experience, more if you win, less against a much weaker enemy: bronze, silver and gold chevrons make a unit hit harder and take less.");
}

/**
 * The roster: the commander, if there is one, and a card for every company or ship.
 * @param {Parameters<typeof unitCardHtml>[0][]} units
 * @param {{kind?: string, name?: string, leader?: any, rider?: {name: string, hours: string}|null, empty?: string, color?: string, change?: boolean, pass?: boolean}} [o]  empty: what an army without a commander fights like, for his empty place; rider: who is on his way; pass: strength can be passed on here
 */
export const rosterHtml = (units, { kind = "unit", name = "Companies", leader = null, rider = null, empty = "", color = "", change = false, pass = false } = {}) => `<ul class="plain unit-cards roster" aria-label="${esc(name)}">${
  leader ? commanderCardHtml(leader, { color, change }) : empty ? noCommanderHtml(empty, rider, change) : ""}${units.map((u) => (u.cards ?? evenly(u)).map((c, _, all) => singleCardHtml(u, kind, c, pass && all.length > 1 && all.some((x) => x.hp < 0.995))).join("")).join("")}</ul>`;

/** A row of cards, one for each kind. @param {Parameters<typeof unitCardHtml>[0][]} units */
export const unitCardsHtml = (units, kind = "unit", name = "Companies") => `<ul class="plain unit-cards" aria-label="${esc(name)}">${units.map((u) => unitCardHtml(u, kind)).join("")}</ul>`;
