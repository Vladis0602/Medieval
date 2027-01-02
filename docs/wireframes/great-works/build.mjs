// Writes index.html, the page with the thirty proposed Great Works: node docs/wireframes/great-works/build.mjs
import fs from "node:fs";
import { armsSymbols, armsIcon, knowArms } from "../../../ui/parts/arms.js";
import { LAND } from "../../../ui/parts/ink.js";
import { WORKS } from "../../../ui/parts/workPictures.js";

const root = new URL("../../../", import.meta.url).pathname, read = (f) => fs.readFileSync(root + f);
const scenario = JSON.parse(read("map/europe_full/scenario-1200.json"));
const realms = Object.fromEntries((Array.isArray(scenario.realms) ? scenario.realms : Object.values(scenario.realms)).map((r) => [r.id, r]));
const size = {};
for (const p of Object.values(scenario.provinces)) size[p.owner] = (size[p.owner] ?? 0) + 1;
knowArms(Object.values(realms));

// kind: [name, benefit, what it is worth in gold a day for a realm of 6 provinces, how that number comes about]
const KINDS = [
  ["Great Cathedral", "+4 morale in every province", 29, "The land yields about 6% more of everything, and revolts are rarer.", "france almohads vladimir galicia_volhynia"],
  ["Royal Palace", "+7% gold from every province", 37, "Nothing else comes with it, so it brings the most gold.", "hungary aragon sicily"],
  ["Great Bridge or Canal", "+5% gold from tolls, +1 supply in every province, armies march 10% faster in your own land", 26, "Supply and speed help in every war at home.", "england bohemia novgorod lombard_league"],
  ["Great Walls", "Castles cost half their upkeep and are 15% stronger", 23, "Your border forts count too.", "byzantium bulgaria kiev croatia"],
  ["Arsenal", "Companies, siege engines and ships cost 20% less gold and are ready 25% sooner", 23, "It pays most while you are arming.", "venice genoa norway"],
  ["Masters’ Lodge", "Buildings, forts and roads cost 30% less and are ready 30% sooner", 18, "It also saves timber, which many realms run short of.", "denmark sweden portugal poland"],
  ["Great Hospital", "Damaged companies recover 50% faster, and armies cost 10% less gold", 21, "It pays most after hard battles.", "castile papal_states scotland chernigov serbia"],
  ["High Court", "+3 morale in every province, and conquered land calms down in half the time", 22, "It pays most for a realm that grows.", "hre welf leon"],
];
// realm: [work, city, history, source checked?]
const W = {
  france: ["Notre-Dame", "Paris", "Building began in 1163 and was well under way in 1200."],
  almohads: ["Great Mosque and Giralda", "Seville", "The tower was finished in 1198, two years before the match begins."],
  vladimir: ["Dormition Cathedral", "Vladimir", "Built around 1160 and enlarged by Vsevolod after the fire of 1185."],
  galicia_volhynia: ["Dormition Cathedral", "Vladimir-in-Volhynia", "Built by Prince Mstislav around 1160.", "https://en.wikipedia.org/wiki/Dormition_Cathedral,_Volodymyr"],
  hungary: ["Royal Palace", "Esztergom", "Rebuilt by Béla III, the present king’s father, in the late 12th century.", "https://hungarianreview.com/article/20150912_the_castle_chapel_in_esztergom_the_royal_seat_of_bela_iii/"],
  aragon: ["Aljafería", "Zaragoza", "An 11th-century Moorish palace that became the seat of the kings of Aragon."],
  sicily: ["Royal Palace and silk workshop", "Palermo", "The palace workshop made the coronation mantle of Roger II in 1133–34.", "https://smarthistory.org/coronation-mantle"],
  england: ["London Bridge", "London", "Begun in stone in 1176 and finished in 1209, under King John.", "https://en.wikipedia.org/wiki/Peter_of_Colechurch"],
  bohemia: ["Judith Bridge", "Prague", "The first stone bridge in the land, finished around 1172 and named after a queen.", "https://www.expats.cz/czech-news/article/on-this-day-the-medieval-judith-bridge-collapsed-in-1342"],
  novgorod: ["Great Bridge", "Novgorod", "A new bridge over the Volkhov went up in 1133. It joined the two halves of the town.", "https://doaj.org/article/8f0f96ecf588470f9d8dba0adbc3d81f"],
  lombard_league: ["Naviglio Grande", "Milan", "Work on the canal began around 1177. It reached the city in 1209 or 1258; sources differ.", "https://en.wikipedia.org/wiki/Naviglio_Grande"],
  byzantium: ["Theodosian Walls", "Constantinople", "Eight hundred years old in 1200. The work is their full repair."],
  bulgaria: ["Tsarevets", "Tarnovo", "The fortress of the tsars on its hill above the river."],
  kiev: ["Golden Gate", "Kiev", "The great gate of Yaroslav the Wise, from the 11th century."],
  croatia: ["Knin Fortress", "Knin", "Seat of the Croatian kings in the 11th century.", "https://en.wikipedia.org/wiki/Knin_Fortress"],
  venice: ["Arsenal", "Venice", "The state shipyard, by tradition founded in 1104."],
  genoa: ["Lanterna", "Genoa", "The harbour light. The first tower is usually dated to about 1128, without certain proof.", "https://www.museidigenova.it/en/history-lanterna-di-genova"],
  norway: ["King’s Boathouses", "Bergen", "Imagined: such boathouses stood elsewhere in Norway, but I found none recorded for the king in Bergen.", "https://septentrio.uit.no/index.php/tromura/article/view/8167"],
  denmark: ["Roskilde Cathedral", "Roskilde", "One of the first great brick churches of the north, begun in the 1170s."],
  sweden: ["Uppsala Cathedral", "Uppsala", "Later than 1200: begun around 1270, with a master builder called from Paris.", "https://en.wikipedia.org/wiki/%C3%89tienne_de_Bonneuil"],
  portugal: ["Lisbon Cathedral", "Lisbon", "Begun after the city was taken in 1147."],
  poland: ["Wawel Cathedral", "Kraków", "The second cathedral on the castle hill, from the 12th century."],
  castile: ["Hospital del Rey", "Burgos", "Founded by Alfonso VIII for the pilgrims to Santiago; one source says in 1200.", "https://www.spain.info/en/places-of-interest/hospital-rey-burgos"],
  papal_states: ["Hospital of the Holy Spirit", "Rome", "Founded by Innocent III, the pope of this match, from 1198.", "https://www.historytoday.com/archive/hospital-holy-spirit"],
  scotland: ["Holyrood Abbey", "Edinburgh", "Founded by King David I in 1128."],
  chernigov: ["Yeletskyi Monastery", "Chernigov", "Founded, by tradition, in 1060; its stone cathedral is from the 12th century.", "https://en.wikipedia.org/wiki/Yeletskyi_Monastery"],
  serbia: ["Studenica Monastery", "near Ras", "Founded by Stefan’s father Nemanja in the late 12th century.", "https://whc.unesco.org/en/list/389/"],
  hre: ["Imperial Castle", "Nuremberg", "The Hohenstaufen built it up as a place for their courts and diets."],
  welf: ["Dankwarderode and the Lion", "Brunswick", "Henry the Lion’s castle. The bronze lion before it stood for his right to judge.", "https://en.wikipedia.org/wiki/Brunswick_Lion"],
  leon: ["Hall of the Cortes", "León", "In 1188 Alfonso IX called an assembly at San Isidoro that included townsmen.", "https://en.wikipedia.org/wiki/Cortes_of_Le%C3%B3n_of_1188"],
};
const GOLD = 15, GOODS = 200, STAGES = 3, n = (x) => x.toLocaleString("en-US");
const pic = (body, label) => `<svg class="pic" viewBox="0 0 60 46" role="img" aria-label="${label}"><g stroke="#2b1d10" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const price = (id) => { const s = Math.max(4, size[id]); return `${n(GOLD * s * STAGES)} gold, ${n(GOODS * s * STAGES)} goods`; };
const card = (id) => {
  const [name, city, story, link] = W[id];
  return `<article>${pic(WORKS[id], name)}<div><h3>${name}</h3><p class="who">${armsIcon(realms[id].color)}<span>${realms[id].name.replace(/ \(.*/, "")}, ${city}</span></p><p>${story}${link ? ` <a href="${link}">Source</a>` : ""}</p><p class="price">${price(id)}</p></div></article>`;
};
const poles = (top) => `<path fill="none" d="M7 41V${top - 3}M58 41V${top - 3}M4 ${top}h56M4 ${top + 7}h56" style="stroke:#8a5d37;stroke-width:1.4"/>`;
const stage = (top) => LAND + `<clipPath id="s${top}"><path d="M0 ${top}h60v46H0z"/></clipPath><g clip-path="url(#s${top})">${WORKS.france.slice(LAND.length)}</g>` + poles(top);
const vars = [...read("ui/manuscript.css").toString().matchAll(/--art-[a-z]+: #[0-9a-f]+;/g)].map((m) => m[0]).join("");
const font = (f, range = "") => `@font-face{font-family:Almendra;src:url(data:font/woff2;base64,${read(`ui/assets/fonts/almendra-${f}-400-normal.woff2`).toString("base64")}) format("woff2");font-display:swap${range}}`;
const top = Math.max(...KINDS.map((k) => k[2]));

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>The thirty Great Works</title>
<meta name="claude:search" content="Design proposal for a medieval strategy game: thirty great buildings, one for each realm, with an ink drawing, its price and its benefit. Read it to judge the idea before it is built. Looks like an illuminated manuscript on parchment. Also: wonders, landmarks, monuments list.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${font("latin")}${font("latin-ext", ";unicode-range:U+0100-02FF,U+1E00-1EFF,U+20A0-20CF")}
:root{color-scheme:light;${vars}--ink:#2f2012;--soft:#523c25;--red:#96271a;--gold:#c9a227;--page:#f7edd3;--deep:#e6d2a0;--arms-rim:#2b1d10}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--page);color:var(--ink);font:16px/1.5 "Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;overflow-x:clip}
h1,h2,h3{font-family:Almendra,Georgia,serif;line-height:1.1;margin:0}h1{font-size:clamp(34px,6vw,52px)}h2{font-size:clamp(26px,3.6vw,34px)}h3{font-size:21px}p{margin:0}a{color:#2f4f7e}
.in{max-width:1240px;margin:auto;padding:clamp(26px,4vw,52px) max(16px,3vw)}.pic{display:block;width:100%;height:auto;border:2px solid #2b1d10}
.hero{background:var(--red);color:#fbf2da;border-bottom:6px solid var(--gold)}.hero .in{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(20px,4vw,48px);align-items:center}.hero p{margin-top:14px;max-width:60ch;font-size:17px}.hero .pic{border:3px solid var(--gold)}
.deep{background:var(--deep)}.lead{max-width:68ch;margin-top:10px}
.stages{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:22px}.stages p{margin-top:8px}.stages b{display:block}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:18px 32px;margin-top:26px}.facts b{display:block;font:26px/1.2 Almendra,Georgia,serif;color:var(--red)}
.bars{display:grid;gap:12px;margin-top:22px;max-width:860px}.bars div{display:grid;grid-template-columns:minmax(0,200px) minmax(0,1fr);gap:4px 16px;align-items:center}.bars i{display:block;font-style:normal;font-weight:700;background:var(--gold);padding:5px 10px;white-space:nowrap}
section.kind+section.kind .in{padding-top:0}.kind header{border-top:3px double var(--red);padding-top:16px}.kind header p{font-size:18px;font-weight:600;color:var(--red);margin-top:4px;max-width:70ch}.kind header p+p{font-size:16px;font-weight:400;color:var(--soft)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:26px 22px;margin-top:20px}article div{padding-top:10px}.who{display:flex;gap:8px;align-items:center;font-weight:600;margin:4px 0}.icon.arms{width:22px;height:26px;flex:none}.arms-rim{fill:currentColor;stroke:currentColor;stroke-width:12;stroke-linejoin:round}.price{margin-top:6px;color:var(--soft);font-size:15px}
ul{margin:14px 0 0;padding-left:20px;max-width:72ch}li{margin:8px 0}
@media(max-width:700px){.hero .in{grid-template-columns:minmax(0,1fr)}.bars div{grid-template-columns:minmax(0,1fr)}.stages{gap:10px}.stages p{font-size:14px}}
</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${armsSymbols()}</defs></svg>
<div class="hero"><div class="in"><div><h1>One Great Work for every realm</h1><p>Thirty buildings, nearly all of them real. Each realm can raise its own, once, in its capital. There are eight kinds of benefit, balanced against each other and against what a realm can pay.</p><p>This is a proposal. Nothing here is in the game yet, and the numbers are first drafts.</p></div>${pic(WORKS.england, "London Bridge with houses on it")}</div></div>
<div class="deep"><div class="in"><h2>Built in three stages, mostly from what lies in store</h2><div class="stages">
<div>${pic(stage(33), "Notre-Dame, foundations")}<p><b>Stage 1</b>Foundations</p></div><div>${pic(stage(20), "Notre-Dame, half built")}<p><b>Stage 2</b>Walls</p></div><div>${pic(WORKS.france, "Notre-Dame, finished")}<p><b>Stage 3</b>Finished: the benefit begins</p></div></div>
<div class="facts"><p><b>${GOLD} gold and ${GOODS} goods</b>per province and stage. A realm of six pays 90 gold and 1,200 goods for each stage. Realms with fewer than four provinces pay for four.</p><p><b>Any mix of goods</b>of grain, timber and iron. The builders take what you have most of. Every realm lacks one good, so a fixed recipe would have shut some out for good.</p><p><b>86% could finish it</b>in year one, without saving up for it: 103 of 120 realms in four bot matches, most of them by day 18 to 21 of 56. An estimate from what lay in store, not a test.</p><p><b>About two days a stage</b>at Swift. It takes no building slot. A siege of the capital stops the work. If the capital is lost, so is the benefit until you win it back.</p></div></div></div>
<div class="in"><h2>Is it worth it?</h2><p class="lead">What each kind brings a typical realm in gold a day: six provinces, 71 morale and an income of about 520 gold. At a price of 270 gold, plus 3,600 goods, the gold is back in one to two weeks. The other effects come on top.</p>
<div class="bars">${KINDS.map(([name, , v]) => `<div><span>${name}</span><i style="width:${Math.round((100 * v) / top)}%">about ${v}</i></div>`).join("")}</div>
<p class="lead">The sizes of the bars rest on income, upkeep and spending measured in those four matches. How strong the other effects are can only be seen by playing.</p></div>
${KINDS.map(([name, effect, , why, ids]) => `<section class="kind"><div class="in"><header><h2>${name}</h2><p>${effect}</p><p>${why}</p></header><div class="cards">${ids.split(" ").map(card).join("")}</div></div></section>`).join("")}
<div class="deep"><div class="in"><h2>What I left out, and what is open</h2><ul>
<li><b>No bonus to horses, iron, timber or grain.</b> Most realms already have more than they use. The drafts in the game data had one for iron and one for cheaper cavalry; both are gone.</li>
<li><b>No victory points.</b> The total on the map stays fixed, as it is today.</li>
<li><b>The price is for the realm’s size when a stage begins.</b> The prices on the cards are for the provinces each realm starts with, for all three stages.</li>
<li><b>England, Galicia–Volhynia and the Empire</b> finished least often in the matches. They usually lacked gold or goods on the day.</li>
<li><b>History:</b> entries with a source link were looked up in search summaries on 30 December 2026. The others are general knowledge and unchecked. Two don’t fit the year 1200: Uppsala Cathedral is later, and Bergen’s boathouses are imagined.</li></ul></div></div>
</body></html>`;
const ids = KINDS.flatMap((k) => k[4].split(" "));
if (new Set(ids).size !== 30 || ids.some((i) => !W[i] || !WORKS[i] || !realms[i] || !size[i])) throw new Error("not every realm has its work");
fs.writeFileSync(new URL("index.html", import.meta.url), html);
console.log(ids.length, html.length, ids.map((i) => i + size[i]).join(" "));
