# Random maps: plan for the generator

Plan of 2026-12-29, asked for by the user. **Round 1 is built (D-279, limits made stricter in D-280), and round 2 with map 14 (D-281). Rounds 3 and 4 are not decided.** It is step 1 of [COMMUNITY_MAPS_RESEARCH.md](COMMUNITY_MAPS_RESEARCH.md): a tool for us, that ends with three new maps in the game. The "New random map" button for players is step 2 and not part of this plan.

## 1. The goal

A map where every realm starts equally strong, and where people want to play a second time.

| | Plan |
|---|---|
| Realms | 10, each with 5 provinces |
| Independent provinces | 25, placed at random but counted: every realm has a similar number within reach |
| Together | 75 provinces (the smaller 1200 map has 88, All Europe 203) |
| Resources of a realm | 4 of the 5; one of them twice. Each resource is missing for exactly two realms and doubled for two |
| Start | The same treasury, army, forts and buildings for all; no wars, alliances or old grudges |
| Different on purpose | Which resource is missing, the terrain, the culture with its special units, the neighbours |

## 2. What I tested first

Quick trials with our own resource rule, on paper maps without geography:

- **Pure chance doesn't work.** When resources and terrain are dealt at random, only 1 to 2 of 100 maps pass our rule. The usual fault: a realm has nothing to sell.
- **Dealing and then improving works.** The trial tool deals, then changes one province at a time and keeps what helps. In 24 of 25 tries every realm passed the rule within about 7 seconds. Where the tool also aimed for it, every realm lacked exactly the one resource it should in 15 of 17 tries. In 22 of 25 the richest realm was at most 5% richer than the poorest (7% at worst).
- **Still hard:** the softer rule "at least two realms can sell what you lack" was met in only 6 of the 25. Doubling every resource for exactly two realms helps (4 of 9), so the plan does that.
- **Not tested:** the same with geography. Neighbouring land should look alike, which leaves the tool less freedom.
- **Time:** on this computer, 4 fast bot matches on the smaller map took about 1 minute. Drawing shapes, roads and sea routes of All Europe takes a bit over 2 minutes; 75 provinces should need less.

## 3. How a map is made

1. **Land.** A made-up coast: one large land with bays and an inland sea, or two lands with a narrow sea between them.
2. **Provinces.** 75 towns, evenly but not regularly spread. The borders get a natural wobble; without it they'd look like cut glass.
3. **Starting places.** Ten groups of five connected provinces, as alike as possible (section 4). The rest stays independent.
4. **Resources and terrain.** Dealt and improved as in section 2. Terrain follows the resource, because our rules tie them together (horses need plains or steppe, for example).
5. **Mountains, rivers and lakes.** Drawn to fit the terrain, not the other way round: so the picture can never contradict the rules.
6. **Seas, ports and roads.** New: placing the sea zones and the lanes between them, which was done by hand for Europe. The rest is done by the tools we have, with all their rules (nothing over land, forks, bridges).
7. **People.** Names of realms, rulers and towns, colours, coats of arms, garrisons of the independent provinces.
8. **Check.** The same map check as for every map. A map that breaks a rule is thrown away, never repaired by hand.

The same seed number always gives the same map. That is what makes a code to share possible later.

## 4. What "fair" means

Measured for every map **before** any match is played:

| Measure | Limit (first guess) |
|---|---|
| Value of what a realm produces | Richest at most 5% above the poorest |
| Independent provinces next to a realm | 2 to 4 each, the same total strength of garrisons |
| Neighbouring realms | 2 to 4 each |
| March from the capital to the nearest rival capital | Longest at most 1.3 times the shortest |
| Access to the sea | Every realm has at least one province with a port, or none has |
| Victory points at the start | Equal |
| Length of open border | Longest at most 1.5 times the shortest |

**The bots have the last word.** Measures can miss something, so finalists are played 100 times. Every second run the cultures change places. That shows whether a win comes from **the place** (the map's fault) or from **the culture** (a matter of unit balance, which we don't change here).

**The promise stays modest:** fair, not perfectly equal. Even on a mirrored map, whoever attacks first decides a lot.

## 5. From many to three

| Stage | Maps | How | Time on this computer (estimate) |
|---|---|---|---|
| Paper maps | about 300 | The measures above, without drawing | Under an hour |
| Drawn maps | best 20 | All drawing tools and the map check | Under an hour |
| Short bot check | those that pass | 12 fast matches each: errors, refused orders, stuck realms | About an hour, 3 to 4 minutes a map |
| You choose | 5 or 6 | You look at the pictures and pick what you'd like to play | |
| Full bot run | your choice | 100 fast matches each | Overnight, about half an hour a map |
| **In the game** | **3** | No starting place wins more than twice its fair share | |

Twelve matches are too few to judge fairness; they only find what's broken.

## 6. Building it, in four rounds

Each round ends with something you can look at, and we can stop after any of them.

1. **Paper maps (medium).** The generator for land, provinces, starting places and resources, plus the fairness measures. *You get:* a page with 12 simple coloured maps and their numbers. *We go on if* you'd like to play some of them.
2. **One real map (large, the riskiest).** Natural borders, seas, roads, rivers, names, the land picture. *You get:* one map to play in the test copy. *We go on if* it doesn't look worse than Europe.
3. **The selection (small).** The stages of section 5, run by one command, with a report for each map. *You get:* the pictures to choose from.
4. **Three maps in the game (small).** A "Random maps" group on the new-game screen, documents, tests, a check in the browser.

## 7. How it's built

- **New parts in JavaScript, not Python.** Land, provinces, starting places, dealing and names are pure functions with a seed, like the engine, so step 2 can use them in the browser unchanged. Drawing borders, roads and sea routes stays with the Python tools for now; moving those to the browser is the big job of step 2.
- **Output:** the usual `map.json` and `scenario-*.json` under `map/random_1/` and so on. The engine, bots, saves and windows need no change for that.
- **Coordinates:** made-up towns get made-up degrees in a mild latitude, so distances and marching times work as always. All provinces get the same climate at first; different winters would be one more unfairness.
- **Land picture:** `build_land.py` uses real mountain heights. It has to accept heights from the generator too.
- **Number rules** (sizes, limits, shares) go into one data file, not into the code: later the "recipe" that players could write themselves.
- **Tests:** the same seed gives the same map; 50 seeds pass the resource rule; the finished maps pass the map check; one short bot match each.
- **Size:** about 2 MB a map, mostly the land picture and the province shapes.

## 8. Risks

| Risk | What I'd do |
|---|---|
| **The maps look artificial** | Round 2 is judged on one map before anything else is built |
| **They pass every check but are dull** | You choose from pictures; the generator prefers maps with narrow passes, bays and islands |
| **Seas are harder than planned** | Begin with one inland sea and a coast all round; two lands later |
| **Resource rule against natural land** | Resources first, land around them (section 3) |
| **One culture is always stronger** | We'd see it because the cultures change places; it would be a separate balance decision |
| **It takes time from the main game** | All Europe stays the main map; bot runs of random maps only on free nights |

## 9. Choices, with what I'd take

| Question | My choice | Instead |
|---|---|---|
| Names | Made-up, sounding like their culture ("Kingdom of Valmere") | Real names on made-up land: confusing |
| Cultures | 9 cultures have special units, for 10 realms: one appears twice | All the same culture: fairer, but flat |
| Victory | Same rules as All Europe, alliances of up to 3 | |
| Bots | The same character mix, dealt at random in each run | |
| Fair or mirrored | Fair | Mirrored: fairest, but looks unnatural. A good option for step 2 |

## 10. Not in this plan

The button for players, codes to share, the scenario and map editors, uploads, other sizes than 75 provinces, different climates, and any change to units, prices or bots.
