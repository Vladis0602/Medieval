// What a player tells us about the game (D-349): their own words and what was going on. Pure; the window is
// panels/feedback.js. Nothing here is sent anywhere: the player copies the text and decides who gets it.

import { realmVp } from "../engine/index.js";
import { formatGameTime } from "./format.js";
import { VERSION } from "./releases.js";
import { START_SPEEDS } from "./setup.js";

/**
 * The facts that go with the words, one a line. Only what helps to understand a report: nothing about the person.
 * @param {{world: any, rules: any, state: any, realmId: string, difficulty: string, speed: number, screen: string, browser: string, error?: string}} o
 *   state: what the player sees; screen: "pc · 1440 × 900"; error: the last message of ui/trouble.js
 * @returns {string[]}
 */
export function feedbackFacts({ world, rules, state, realmId, difficulty, speed, screen, browser, error = "" }) {
  const { levels } = rules.data.difficulty, { paces, gameSpeeds } = rules.data.time;
  const speedName = START_SPEEDS.find((s) => gameSpeeds[s.id] === speed)?.name ?? `x${speed}`;
  const provinces = Object.values(state.provinces).filter((p) => p.owner === realmId).length;
  return [
    `Version ${VERSION}`,
    `${world.scenario.name} · ${world.realms[realmId].name}`,
    `${formatGameTime(state.time)} · ${provinces} provinces · ${realmVp(world, state)[realmId] ?? 0} of ${world.vpTotal} victory points${state.result ? " · the match is over" : ""}`,
    `Difficulty: ${levels[difficulty]?.name ?? difficulty} · Pace: ${paces[state.pace]?.name ?? state.pace} · Length: ${state.years === 1 ? "1 year" : `${state.years} years`} · Speed: ${speedName}`,
    `Screen: ${screen}`,
    `Browser: ${browser}`,
    ...(error ? [`Error: ${error}`] : []),
  ];
}

/** The whole text to copy. @param {string} words @param {string[]} facts */
export const feedbackText = (words, facts) => `Restless Crowns: feedback\n\n${words.trim() || "(no words)"}\n\n---\n${facts.join("\n")}\n`;
