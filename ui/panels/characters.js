// Rulers and commanders in words (M8, GDD §11, D-128): who they are and what their traits do. The
// numbers come from traits.json and terrain.json. Pure functions, no DOM.

import { traitEffects } from "../../engine/index.js";
import { signed } from "../format.js";
import { esc, label } from "../html.js";
import { icon } from "../parts/icons.js";

const pct = (n) => `${n < 0 ? "−" : "+"}${Math.round(Math.abs(n) * 100)}%`;

/** How each effect in traits.json reads. */
export const EFFECTS = {
  meleeDamagePct: (v) => `${pct(v)} melee damage`,
  killedOrCapturedPct: (v) => `${pct(v)} risk of being killed or captured`,
  retreatAtHpShare: (v) => `retreats at ${Math.round(v * 100)}% strength`,
  capturedPct: (v) => `${pct(v)} risk of capture`,
  cavalryDamagePct: (v) => `${pct(v)} cavalry damage`,
  fortDamagePct: (v) => `${pct(v)} damage to walls`,
  supplyLimitPct: (v) => `${pct(v)} supply for the army`,
  attritionPct: (v) => `${pct(v)} losses to hunger and weather`,
  armyMoraleAdd: (v) => `${signed(v)} army morale (${pct(v / 100)} damage)`,
  levyDamagePct: (v) => `${pct(v)} levy damage`,
  blockadeSpeedPct: (v) => `blockades ${Math.round(v * 100)}% faster`,
  occupiedMoraleAdd: (v) => `${signed(v)} morale in provinces this lord captures`,
  sightPct: (v) => `${pct(v)} sight for the army`,
  ownLandDamagePct: (v) => `${pct(v)} damage when defending own land`,
  winterPenaltyPct: (v) => `${pct(v)} winter slowdown and losses`,
  damagePct: (v) => `${pct(v)} damage`,
  damageTakenPct: (v) => `${pct(v)} damage taken`,
  realmMoraleAdd: (v) => `${signed(v)} morale in every province`,
  winsPerMartialPoint: (v) => `+1 martial every ${v} battles won`,
};

/** The icon of each trait (D-285); a trait without one shows only its name. */
const TRAIT_ICONS = {
  brave: "swords", cautious: "shield", cavalry_master: "horses", siege_engineer: "trebuchet", logistician: "sack", inspiring: "flag",
  cruel: "skull", defender: "castle", winter_campaigner: "snow", reckless: "flame", keen_eyed: "eye", just: "scales", ambitious: "up",
};
export const traitIcon = (id) => icon(TRAIT_ICONS[id] ?? "");

/** What a trait does: "+10% melee damage, +50% risk of being killed or captured". */
export function traitText(rules, id) {
  const t = rules.data.traits.traits[id];
  if (!t) return "";
  const parts = Object.entries(t.effects).map(([k, v]) => EFFECTS[k]?.(v)).filter(Boolean);
  if (id === "siege_engineer") parts.push(`${pct(rules.terrain.siegeOnSite.siegeEngineerTraitTimeMultiplier - 1)} time to build siege engines`);
  return parts.join(", ");
}

/**
 * What the province window shows about a character.
 * @param {any} rules
 * @param {any} c  a character of the state
 */
export function characterInfo(rules, c) {
  return {
    id: c.id, name: c.name ?? "Unnamed", role: c.role, age: c.age, martial: c.martial,
    winsToGo: c.martial < rules.data.traits.martial.max ? (traitEffects(rules, c.traits).winsPerMartialPoint ?? rules.data.traits.martial.winsPerPoint) - (c.wins ?? 0) : null,
    traits: c.traits.map((t) => ({ id: t, name: rules.data.traits.traits[t]?.name ?? label(t), text: traitText(rules, t) })),
  };
}

const chipHtml = (glyph, words, hint) => `<span class="chip" tabindex="0" data-hint="${esc(hint)}">${glyph}${words}<span class="sr-only">: ${esc(hint)}</span></span>`;

/**
 * Martial skill and traits as chips; what each does is its tooltip (D-287).
 * @param {{martial: number, winsToGo: number|null, traits: {id: string, name: string, text: string}[]}} c
 * @param {string} [effect]  what the skill does: "+10% damage"
 */
export function skillsHtml(c, effect = "") {
  const wins = c.winsToGo ? `Martial ${c.martial + 1} after ${c.winsToGo} more ${c.winsToGo === 1 ? "victory" : "victories"}` : "";
  const hint = [`Martial skill${effect ? `: ${effect} when leading an army` : ""}`, wins].filter(Boolean).join(". ");
  return `<span class="chips">${chipHtml(icon("helm"), `<span class="sr-only">Martial </span>${c.martial}`, hint)}${c.traits.map((t) => chipHtml(traitIcon(t.id), esc(t.name), t.text)).join("")}</span>`;
}

/** @param {ReturnType<typeof characterInfo>} c @param {string} [effect]  what the martial skill does */
export function characterHtml(c, effect = "") {
  const facts = [c.role === "ruler" ? "Ruler" : "", c.age === null ? "" : `${Math.floor(c.age)}`].filter(Boolean).join(" · ");
  return `<strong>${esc(c.name)}</strong>${facts ? ` <span class="muted">${esc(facts)}</span>` : ""}${skillsHtml(c, effect)}`;
}
