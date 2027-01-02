// A paper map made into a map the game can play (round 2, D-281): map.json with shapes, seas, rivers and names, and
// a scenario in which every realm starts alike. The roads, the coast roads and the land picture are drawn from it by
// the same Python tools as for Europe (make_map.js). Pure, like the rest: the same number gives the same map.

import { seed as stream } from "../../engine/rng.js";
import { greatCircleKm } from "../../engine/morale.js";
import { lakeRings, provinceRings, riverLines } from "./shapes.js";
import { makeSeas } from "./seas.js";

const KM_PER_DEGREE = 111.195; // on the globe of greatCircleKm; the map lies on the equator, so lengths are true
const LETTERS = "abcdefghij";

function shuffled(rng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = rng.int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Hands out names of a culture, never the same twice and none that a real place bears. */
function namer(rng, names, taken) {
  const used = new Set([...names.real, ...taken].map((n) => n.toLowerCase())), begun = new Map();
  return (culture, kind) => {
    const c = names.cultures[culture];
    for (let k = 0; ; k++) {
      const start = rng.pick(c.start), name = start + rng.pick(c[kind]), times = begun.get(culture + start) ?? 0;
      if (used.has(name.toLowerCase()) || times > Math.floor(k / 40)) continue; // every beginning once, then twice
      used.add(name.toLowerCase());
      begun.set(culture + start, times + 1);
      return name;
    }
  };
}

const listed = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** What the new-game screen tells about a realm. */
function introOf(paper, provinces, realmNames, r) {
  const mine = new Set(paper.groups[r]), free = new Set(), rivals = new Set();
  for (const l of paper.links) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) if (mine.has(a) && !mine.has(b)) { if (paper.owner[b] < 0) free.add(b); else rivals.add(paper.owner[b]); }
  const { missing, twice } = paper.hand[r];
  return `Rich in ${twice}, but without ${missing}: trade for it or take it. ${listed([...free].map((p) => provinces[p].name))} ${free.size > 1 ? "are independent and are" : "is independent and is"} the first step. Your neighbours are ${listed([...rivals].map((k) => `the ${realmNames[k]}`))}.`;
}

/**
 * @param {any} paper  makePaperMap(number, recipe, terrain, {rivers: true})
 * @param {any} recipe
 * @param {any} names  names.json
 * @param {{id: string, name: string, characters: any, taken?: string[]}} o  characters: engine/data/names.json; taken: names not to use
 * @returns {{map: any, scenario: any, tangled: number}}
 */
export function finishMap(paper, recipe, names, { id, name, characters, taken = [] }) {
  const rng = (what) => stream(paper.number, `random_map/${what}`), { size } = paper, rule = recipe.scenario, places = namer(rng("names"), names, taken);
  const deg = (v) => Math.round((v * size.kmPerCell * 1000) / KM_PER_DEGREE) / 1000, at = ([x, y]) => [deg(x - size.columns / 2), deg(size.rows / 2 - y)];
  const { rings, tangled } = provinceRings(paper, recipe.shapes);

  // cultures: every realm its own, the independent land that of the nearest capital
  const deck = shuffled(rng("cultures"), [...rule.cultures, rng("culture twice").pick(rule.cultures)]);
  const spot = (c) => [(c % size.columns) + 0.5, Math.floor(c / size.columns) + 0.5], far = (p, q) => { const [a, b] = [spot(paper.towns[p]), spot(paper.towns[q])]; return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; };
  const culture = paper.owner.map((o, p) => deck[o >= 0 ? o : paper.capitals.reduce((best, c, r) => (far(p, c) < far(p, paper.capitals[best]) ? r : best), 0)]);

  const ids = paper.towns.map((_, p) => `prov_${String(p + 1).padStart(2, "0")}`);
  const provinces = paper.provinces.map((p, i) => {
    const [lon, lat] = at(spot(paper.towns[i]));
    return { id: ids[i], name: places(culture[i], "lands"), seat: places(culture[i], "towns"), terrain: p.terrain, resource: p.resource, features: p.features, culture: culture[i], climate: rule.climate, lat, lon, neighbors: [], polygon: rings[i].map((r) => r.map(at)) };
  });
  for (const l of paper.links) {
    const km = Math.round(greatCircleKm(provinces[l.a], provinces[l.b]));
    provinces[l.a].neighbors.push({ id: ids[l.b], link: l.kind, km });
    provinces[l.b].neighbors.push({ id: ids[l.a], link: l.kind, km });
  }
  const sea = makeSeas(rng("seas"), recipe, paper), [left, top, right, bottom] = sea.frame, [lonMin, latMax] = at([left, top]), [lonMax, latMin] = at([right, bottom]);
  const middle = [(left + right) / 2, (top + bottom) / 2], zoneNames = seaNames(sea.zones.map((z) => [z.at[0] - middle[0], middle[1] - z.at[1]]));
  const zones = sea.zones.map((z, k) => { const [lon, lat] = at(z.at); return { id: `sea_${k + 1}`, name: zoneNames[k], lat, lon, waters: recipe.seas.waters, coasts: z.coasts.map((p) => ids[p]) }; });
  const rivers = riverLines(paper, rings, recipe.shapes), main = (k) => (paper.rivers.rivers[k].into < 0 ? k : main(paper.rivers.rivers[k].into));
  const waters = {
    lakes: lakeRings(paper, recipe.shapes, recipe.rivers.lakeCells).map((ring, k) => ({ name: `Lake ${places(culture[paper.cells[paper.rivers.lakes[k]]], "lands")}`, ring: ring.map(at) })),
    rivers: rivers.map((line, k) => ({ name: places(culture[paper.cells[paper.rivers.rivers[k].cells[0]]], "rivers"), size: main(k) === k && line.length > 60 ? 1 : 2, lines: [line.map(at)] })),
  };
  const notes = `Generated by tools/random_map/make_map.js from seed ${paper.number} (D-281). Do not edit by hand. A made-up land; it lies on the equator so that lengths are true, and its climate is set for every province.`;
  const map = { schemaVersion: 1, id, name, notes, madeUp: true, seas: { notes: "Sea zones and lanes; shores by tools/build_shores.py.", zones, links: sea.links.map(([a, b]) => ({ a: zones[a].id, b: zones[b].id, via: [] })) }, provinces, background: { frame: { lonMin, lonMax, latMin, latMax, pixelDeg: 0.02 }, offMap: {} }, waters };

  const realmNames = paper.capitals.map((c, r) => `${names.cultures[deck[r]].realm} ${provinces[c].name}`);
  const person = (rand, r, seat, martial, traits, age, had) => { let given; do given = rand.pick(characters.cultures[deck[r]].given); while (had.has(given)); had.add(given); return { name: `${given} of ${seat}`, age, martial, traits }; };
  const realms = paper.capitals.map((c, r) => {
    const rand = rng(`people ${r}`), had = new Set(), seats = paper.groups[r].filter((p) => p !== c).map((p) => provinces[p].seat);
    return {
      id: `random_${LETTERS[r]}`, name: realmNames[r], culture: deck[r], color: rule.colors[r], playable: true, difficulty: "medium",
      ruler: person(rand, r, provinces[c].seat, rule.martial.ruler, rule.traits.ruler, 35, had),
      commanders: rule.martial.commanders.map((m, k) => person(rand, r, seats[k], m, rule.traits.commanders[k], 38, had)),
      intro: introOf(paper, provinces, realmNames, r),
    };
  });
  const owners = Object.fromEntries(ids.map((pid, p) => {
    const o = paper.owner[p], capital = o >= 0 && paper.capitals[o] === p;
    return [pid, { owner: o < 0 ? `minor_${pid.slice(5)}` : realms[o].id, fortLevel: rule.fort[capital ? "capital" : o < 0 ? "independent" : "realm"], ...(capital && { capital: true, stronghold: true }) }];
  }));
  return { map, tangled, scenario: { schemaVersion: 1, id: "equal", mapId: id, name: `${name}: ten equal realms`, startSeason: "spring", notes: "Generated with its map (D-281). Every realm: five provinces, four of the five resources, the same forts, army, treasury and people. No wars, alliances or grudges at the start.", realms, provinces: owners } };
}

/** The seas by where they lie: "Northern Sea", or by number of their side when there are several. */
function seaNames(from) {
  const plain = { N: ["Northern Sea", "Frozen Sound", "Grey Sea"], S: ["Southern Sea", "Warm Sea", "Amber Gulf"], E: ["Eastern Sea", "Sunrise Sea", "Pearl Coast"], W: ["Western Sea", "Sunset Sea", "Long Bay"], NE: ["Raven Sea", "Gulf of Storms", "Whale Sea"], NW: ["Sea of Mists", "Seal Sea", "Winter Bay"], SE: ["Coral Sea", "Sea of Cranes", "Lantern Bay"], SW: ["Golden Sea", "Dolphin Sea", "Lion Gulf"] }, used = {};
  return from.map(([x, y]) => {
    const steep = Math.abs(y) / (Math.abs(x) + 1e-9), key = (steep > 0.4 ? (y > 0 ? "N" : "S") : "") + (steep < 2.4 ? (x > 0 ? "E" : "W") : ""), k = (used[key] = (used[key] ?? -1) + 1);
    return plain[key][k] ?? `${plain[key][0]} ${k + 1}`;
  });
}
