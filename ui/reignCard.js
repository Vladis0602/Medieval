// The whole reign on one page, as a picture to keep or send (D-259): what stands on it and how its text is set.
// Drawing it: panels/reignPicture.js. Pure: no DOM.

import { reignPage } from "./chronicle.js";
import { ordinal, plural } from "./format.js";
import { realmRanking } from "../engine/index.js";

/** @typedef {{title: string, lead: string, text: string, scene: "victory"|"defeat", realmId: string, color: string|null, file: string, facts: [string, string][]}} Card */

/** What stands on the picture: the last page of the chronicle and a few numbers. @param {import("./chronicle.js").Ctx} ctx @returns {Card} */
export function reignCard(ctx) {
  const { world, state, realmId } = ctx, realm = world.realms[realmId], page = reignPage(ctx);
  const ranking = realmRanking(world, state), rank = ranking.findIndex((r) => r.realmId === realmId) + 1;
  const count = (test) => state.events.filter(test).length;
  const won = count((e) => (e.type === "BattleResolved" || e.type === "SeaBattleResolved") && e.payload.winnerRealm === realmId);
  const taken = count((e) => e.type === "ProvinceCaptured" && e.payload.to === realmId);
  return {
    title: realm.name, lead: page.standing.replace(/ Among the realms we came .*$/, ""), text: page.own.join(" "), scene: page.scene === "victory" ? "victory" : "defeat", realmId, color: realm.color ?? null,
    file: `restless-crowns-${realmId.replaceAll("_", "-")}.png`,
    facts: [[rank ? ordinal(rank) : "–", `of ${plural(ranking.length, "realm", "realms")}`], [String(won), won === 1 ? "battle won" : "battles won"], [String(taken), taken === 1 ? "province taken" : "provinces taken"]],
  };
}

/**
 * Break a text into lines.
 * @param {string} text @param {(s: string) => number} measure  how wide a piece of it is @param {(line: number) => number} width  how much room the n-th line has
 * @returns {string[]}
 */
export function wrap(text, measure, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && measure(longer) > width(lines.length)) { lines.push(line); line = word; } else line = longer;
  }
  return line ? [...lines, line] : lines;
}

/**
 * The largest type with which a text fits its place.
 * @param {(size: number) => string[]} linesAt @param {{most: number, least: number, height: number, leading: number}} o
 * @returns {{size: number, lines: string[]}}
 */
export function fit(linesAt, { most, least, height, leading }) {
  let size = most, lines = linesAt(size);
  while (size > least && lines.length * size * leading > height) lines = linesAt(--size);
  return { size, lines };
}
