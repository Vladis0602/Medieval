# Game Design Document — Restless Crowns

Version: 1.4 · Last updated: 2026-12-30 (checked against the game up to D-311; looked through once a day, see D-304)
Status legend: ✅ decided · 🟡 draft · ❓ open question

**The numbers live in `engine/data`.** This document repeats some of them to explain the rules; `tests/tools/gameDesign.test.js` compares the most important ones. If the two disagree, stop and ask (CLAUDE.md).

---

## 1. Vision

**Pitch:** ✅
A slow-paced, real-time grand strategy game set in medieval Europe and the Near East. Players rule historical realms. They grow the economy, raise levies, build castles, appoint commanders and wage war on a shared map where armies take real time to march. The map and pacing follow Supremacy. Commanders, succession and events come from Crusader Kings; sieges, supply and battles from Total War; and unit counters and Ages from Age of Empires.

**Player fantasy:** A medieval ruler deciding whether to call the levies and starve the harvest, whether to blockade a castle through winter or storm the walls, and which commander to trust with the knights.

**Design pillars:**
1. **Decisions over clicks.** Few, meaningful orders that play out over time.
2. **Medieval dilemmas.** Levies vs harvest, blockade vs assault, campaign vs winter. Every choice has a cost.
3. **History you can feel.** Every culture fights differently, and the differences are grounded in real armies.
4. **PC first.** Designed for mouse and keyboard and a large screen. The phone is kept playable in a simpler form (D-266).
5. **Multiplayer-ready from day one.** Single-player is the first mode, not a separate game.
6. **Asymmetric by design: no realm stands alone.** Location gives every realm built-in strengths and weaknesses through terrain, resources and climate. Nobody has everything, so alliances and trade are the natural way to win, and winning alone is possible but slow and costly. This holds on **every map** and is checked by the tools (§18a).

**Signature features** (what sets it apart from Supremacy-style games):
- Commanders with traits, capture, ransom and succession (§11)
- Levies vs professional troops (§12)
- Seasons and supply (§13)
- Sieges as a process: blockade, assault, sally (§14)
- Terrain, climate & weather that favour different armies (§5a)
- Alliances of a few realms (4 on All Europe) with trade between allies only, and shared victory (§18a)
- War at sea: trade lanes, blockades, raids and landings (§10a)
- Companies that gain experience, and a match that tells its own story: chronicle, named armies, battlefields (§9, §21)
- Agents who inform and sabotage (§12a), and one Great Work for every realm (§7)
- Later: battle stances (§15), Ages (§16), event cards (§17)

## 2. Scope & platforms

| Item | v1 | v1.5 | Later |
|---|---|---|---|
| Mode | Single-player: one realm for the player, bots for all others (29 on All Europe), and independent provinces | + stances, Ages, events | Multiplayer, bots fill empty seats |
| Match length (real time) | Two years: 2, 4 or 8 h without pauses, by speed; one year half of that, three years 3, 6 or 12 h | same | ~4 weeks at multiplayer speed |
| Platform | **PC browser first**, mobile browser kept working (D-266) | same | Optional app wrappers |
| Map | **All Europe, 1200** (main map, D-238): 203 provinces, 30 realms. **Europe, 1200**: 88 provinces, 9 realms, cut out of it (D-239). **Random map 14** (trial, D-281): 75 provinces, ten equal realms | + more scenarios | + Near East |
| Playable realms | every realm of a map (30, 9 and 10) | same | same |
| Save | Local | Local | Server |

**Not in v1:** diplomacy beyond war / peace / alliances / trade / ransom (no vassals or marriages), family trees and dynasties, religion mechanics, chat, accounts, monetization.

**Monetization stance:** ✅ If the game is ever monetized, it will be **no pay-to-win** (details in §23.6).

## 3. Setting & era

- **Start date:** ✅ **c. 1200** (D-001): after the Third Crusade, before the Mongol invasions, with the Byzantine Empire still intact.
- **Ages within a match:** see §16 (v1.5).
- **Historical accuracy policy:** ✅ Units, buildings and events are *inspired by* history and simplified for gameplay. Flavor text should be accurate; stats are game abstractions.

## 4. Time model

- **Game time vs real time:** ✅ All durations in this document are in **game time**. `GAME_SPEED` converts game time to real time.

| Mode | `GAME_SPEED` | 1 game hour = | Match (~4 game weeks) = |
|---|---|---|---|
| Multiplayer (later) | x1 | 1 real hour | ~4 real weeks |
| Single-player default | x168 | ~21 real seconds | ~4 real hours |
| Single-player fast | x336 | ~11 real seconds | ~2 real hours |
| Single-player fastest | x672 | ~5 real seconds | ~1 real hour |
| Debug | up to x5000 | — | minutes |

- **Pace of a match (D-173):** chosen for a new game, the same for every realm, fixed for that match. It changes how long marches and construction take in game time, not the clock:

| Pace | Marching speed | Building time |
|---|---|---|
| Classic | ×1 | ×1 |
| **Swift** (chosen at the start for new games) | ×5 | ×2 |
| Blitz | ×10 | ×3 |

- **Calendar:** a year has 4 seasons × 7 game days (§13). A match lasts **two years**, 56 days; the new-game screen also offers a short one of one year and a long one of three (D-308). The length is kept in the match; a scenario file has its own standard (`matchYears`).
- **Movement:** continuous timestamps (departure and arrival times).
- **Economy tick:** every 10 game minutes.
- **Combat round:** every 1 game hour while hostile armies share a province.
- **Single-player only:** pause and speed changes. Multiplayer has neither.
- **Offline progress (single-player):** ✅ The game is paused while closed (D-009). Multiplayer keeps running.

## 5. Map

- **Type:** ✅ Hand-made, stylized real-geography maps stored as JSON polygons, and generated ones (random maps, below).
- **Main map:** ✅ **All Europe, 1200** (`map/europe_full`, D-238): 203 provinces, 30 realms, 40 independent provinces, no wars at the start (D-234). Balance, bot matches and new features are done there first.
- **Smaller map:** ✅ **Europe, 1200** (`map/europe`, D-002): 88 provinces, 9 realms, 30 independent provinces, cut out of All Europe (D-239). It starts with two historical wars.
- **Random maps** (D-279 to D-281): `tools/random_map` makes maps from a seed: ten realms with five provinces and four of the five goods each, no realm shaped like a snake, no corner of free land for one realm alone. Map 14 is finished and playable as a trial.
- The overviews are in `docs/maps/`. Run `tools/validate_map.py` after every map edit.
- **Lakes and rivers** ✅ (D-254): landmark waters from Natural Earth. Roads go round lakes; bridges are only drawn (D-262), and rivers bend a little to cross roads squarely (D-309). The `river` feature of a province is a rule of its own (§5a).
- **Whole provinces** ✅ (D-264): no part of a province lies inside or between others.
- **Province shapes** ✅ (D-061): draft polygons are generated by `tools/build_shapes.py` from `map/<id>/shapes_src.json`: the real coastline from Natural Earth (public domain, imported by `tools/import_coast.py`, D-077), each province's seat plus extra points across its historical territory, and off-map land for context. Every land/pass link must be a shared border on the shapes and vice versa; the tool reports any mismatch. Neighbouring provinces share exact vertices, so borders have no gaps or overlaps and realm borders and coasts can be drawn from shared edges (D-070). Preview: `docs/maps/europe/map-shapes.svg`. Hand-tweaks: the shapes editor (`tools/shapes/editor.html`, D-075).
- **Links between provinces:** `land`, `pass` (mountain pass, −25% speed) and `strait` (−50% speed; an army crosses without hiring ships, over at most 50 km of open water) (D-011, D-236).
- **One road, two provinces** ✅ (D-207): on every map, a road joins exactly two bordering provinces. Its line runs from the one city to the other through these two provinces only, crosses their shared border once, and stays on land (only straits have a stretch of water, drawn as a dotted ferry). `tools/build_ways.py` makes the lines, and `validate_map.py` rejects a map that breaks the rule. The first half of a road, by marching time, is drawn up to the border and the second half after it, so an army is always drawn in the province it is in. Roads that would cross or run side by side share a stretch and fork (D-237, D-250), and a road can be redrawn by hand with the route editor (D-278).
- **Distances:** real km between province seats × `MAP_DISTANCE_SCALE` (D-010).
- **Independent minors:** neutral provinces with a garrison and fort. They never attack or expand, refill their garrison slowly, and can be captured by anyone (D-004). One that holds several provinces can have a name of its own (scenario `minors.names`, D-215); otherwise the provinces' names are joined.
- **Multiple maps & scenarios** ✅ (D-019): every map is a folder with static geography (`map.json`) and any number of scenarios (`scenario-<id>.json`). Later: other years on the same land (1250 is deferred) and historical war scenarios.
- **Visual identity** ✅: an illuminated manuscript with strong realm colours (D-245), a coat of arms for every realm (D-246), our own ink drawings of troops, ships, buildings and people (D-248, D-282, D-285), and armies as figurines close up (D-284). The map remembers: towns grow, big battles leave a mark, snow and harvest come and go (D-256).
- **Terrain, climate & weather:** see §5a. It is the main source of strategic depth on the map.

- **Province data:** id, name, polygon, neighbors[], terrain, resource, features[] (river / coastal / rich), climate (derived from latitude), culture, owner, buildings{}, fortLevel, fortHP, garrisonFood, morale, levyPool, levyRaised, supplyLimit
- **Start positions:** historical realm borders for the scenario. Each realm starts with a capital (Market Town, Training Grounds, Archery Range; a castle in most), a small army, a ruler and 2 commanders.

## 5a. Terrain, climate & weather ✅

**Goal:** terrain is a real obstacle or advantage, different for each type of unit, and consistent with the real land (mountains mine iron and gold but grow little food; plains feed armies and breed horses).

**Single source of truth:** `engine/data/terrain.json`, read by both the engine and the map tools. Reference tables and worked examples computed from the real map are in `docs/terrain-tables.md` (generated, never edited by hand). Every number is a starting placeholder.

### Three layers
1. **Terrain** (one per province): plains, forest, hills, mountains, marsh, steppe.
2. **Features** (zero or more): `river` (fertile valley, trade, defensive line), `coastal` (trade, fishing, room for a Port), `rich` (major market city).
3. **Climate zone**, derived from latitude: **northern** (≥ 54°N), **continental**, **mediterranean** (≤ 42°N). It sets **weather intensity**: how hard each season hits that province.

Effects multiply: `unit × terrain × season × climate × link × road`.

### Units: each class has its own terrain profile
Each unit maps to one class from its tags: light infantry, heavy infantry, ranged, light cavalry, heavy cavalry, horse archer, siege. Unique units may override (e.g. Almogavars in hills, Druzhina in forest and marsh).

| | Moves well in | Struggles in | Fights well in | Fights badly in |
|---|---|---|---|---|
| **Light infantry** (levies) | everywhere | — | forest, mountains, marsh (ambush, cover) | steppe |
| **Heavy infantry** | plains, steppe | marsh, mountains | anywhere solid | marsh (×0.8) |
| **Ranged** | like light infantry | — | hills (×1.2, high ground) | forest (×0.7, no line of sight) |
| **Light cavalry** | steppe (×1.2) | mountains, marsh (×0.4) | steppe | forest, mountains, marsh |
| **Heavy cavalry** | plains, steppe | marsh (×0.3), mountains | plains, steppe (full charge) | forest, mountains, marsh (×0.5–0.65, **no charge**) |
| **Horse archers** | steppe (×1.25) | mountains, marsh | steppe (×1.25) | forest, mountains (×0.5–0.6) |
| **Siege engines** | plains, steppe | mountains (×0.25), marsh | — | marsh |

- **Charge works only on open ground:** full on plains and steppe, half in hills, none in forest, mountains and marsh. Knights attacking spearmen in a forest do about a third of their plains damage (worked example in `terrain-tables.md`).
- **Defender bonus by terrain:** incoming damage is divided by 1.0 (plains), 1.2 (forest, marsh), 1.3 (hills), 1.5 (mountains), 0.9 (steppe, nowhere to hide). River provinces add +0.1.
- **Army speed = slowest unit, per terrain.** The same knights cross the Hungarian plain fast but crawl through Prussian forest and marsh, so route choice depends on what an army is made of. Each link is travelled half in each province.
- **Slower in enemy land (D-174):** ×0.7 in every province of a realm the army's realm is at war with, on top of terrain, season and roads. Not in independent provinces, nor in land of allies or realms at peace.
- **Forced march (D-177):** a switch on an army: ×1.5 speed in own and allied land, for 0.2% of its strength an hour on the move (at Classic pace). It ends on arrival, a halt, battle or retreat.
- **Pack horses (D-298):** a switch on an army: it marches ×1.15 as fast and needs a quarter less supply from the land, for 1 horse per company a day. It works for every army, everywhere and together with a forced march, stays on until switched off, and ends when the realm has no horses left. Unlike unpaid upkeep that has no other consequence. At sea the horses are still paid for.

### Economy follows the land
- Every province produces some of everything, scaled by terrain: plains ×1.5 grain, forests ×2 timber, mountains ×2 iron but ×0.3 grain, steppe ×3 horses, and so on.
- Its **main resource** adds a large bonus, and must fit the terrain: e.g. no grain-specialist mountains. **The validator enforces this.**
- Features add on top: rivers +25% grain and +0.8 gold; coasts +1.6 gold and +1 grain; rich cities +3.2 gold.
- **Result:** Île-de-France grows ~14× the grain of Tyrol; Tyrol mines ~14× the iron of Île-de-France.
- Terrain also sets the **levy pool** (plains 6, mountains 3), **manpower**, and **building cost and time** (mountains ×1.4, marsh ×1.3).

### Weather = season × terrain × climate
- **Movement by season and terrain:**
  - Spring mud slows plains (×0.85) and floods marsh (×0.6).
  - Winter snow nearly closes mountains (×0.3), while **frozen marsh becomes easier** to cross (×1.1).
  - Mountain passes and straits get their own seasonal penalty; an Alpine pass in winter is close to impassable.
- **Attrition** (outside own territory) comes from terrain and season. Over a 7-day winter: plains ~15%, hills ~30%, steppe ~40%, mountains ~55%. Marsh brings **spring disease**.
- **Climate scales the penalties:**
  - Northern provinces get 1.5× winter severity.
  - Mediterranean provinces get half, but **summer heat** wears down heavy units (+0.1% HP per hour).
- **Production:** autumn harvest grain ×1.5, winter grain ×0.5; winter mines and logging ×0.8.

### Supply, forts and vision
- **Supply limit by terrain:** plains 8, steppe 6, forest 5, hills 4, marsh 3, mountains 2; rivers +2.
- **Horses graze:** cavalry uses 0.5 supply slots on plains and steppe from spring to autumn, and 1.5 slots in winter (fodder).
- **Over the limit:** 0.05% HP per hour for each unit over.
- **Fort strength by terrain:** fort HP ×1.5 in mountains and ×1.25 in hills and marsh (Venice's lagoon); ×0.8 on the steppe. Rams deal ×0.5 on mountain slopes and in marsh; trebuchets are unaffected.
- **Siege engines can be built on site** (§14). Cheap where there is forest, expensive on the open steppe.
- **Line of sight (D-334):** every own town, border or coastal fort, army and fleet sees a distance around it, as the crow flies. An enemy army is seen when it stands inside such a circle, in a town or on a road. Numbers: `terrain.json` `vision`, `units.json` `sight`.

  | Who looks | Sees (km) |
  |---|---|
  | Town of your own | 100, and 10 more for each castle level |
  | Foot soldiers | 80 |
  | Knights | 110 |
  | Light cavalry | 150 |
  | Siege engines alone | 40 |
  | Border or coastal fort, also empty (D-340) | 120 |
  | Ships | 150 |
  | Every shore of your own, out to sea | 100 |

  - An army sees as far as its best unit. **High ground** (hills, mountains) lets whoever stands on it see a quarter further, a Keen-eyed commander 30%.
  - **Cover:** an army in forest, marsh or mountains is seen only from half the distance.
  - In the **inner half** of a circle you count the companies and see the commander. Further out you see only that an army is there and whether it is small (up to 5 companies), medium (up to 14) or large. Light cavalry (and Jinetes, Cuman Horse Archers) counts as far as it sees.
  - **Your own and your allies' land** lies open: every army in it is seen. Allies share all they see.
  - **Towns:** buildings, morale, food, walls and garrison of a foreign town show only to an army near it in its province, or to an agent (§12a). With the town in a circle, or on a coast of seas you have news from, you see who besieges it. A realm's plans (recruitment, levy pool, where an army marches next) never show.
  - An army you lose sight of leaves a faded "last seen" marker with its age, for 3 game days or until you see that it isn't there any more (D-137).
  - **Always known:** owner, fort level, border forts, wars, and who rules and serves each realm (not where they are).
  - **On screen:** foreign land and the open sea are dark, and the circles are cut out of it with a soft edge (in the coloured map modes, where a shade would change what a colour means, they are hatched instead, D-341). A selected army or fleet shows its two circles: how far it sees, and dashed, how far it counts. An army seen roughly has one to three dots on its shield instead of a number, and what you can't know reads "?" or "Unknown". The battle forecast gives no numbers against troops you can't count.
- **Turning away in time (D-335):** an army with the order to retreat from a stronger enemy (§23 X2; off until the player gives it) marches off as soon as it sees enemies come for it who are 1.5 times as strong or more as it and the friends and garrison who would fight beside it. It avoids towns where it sees other enemies. It checks every hour. An enemy too far off to count is taken for the smallest of its size. It marches as usual, so faster troops can still catch it. In a manned fort it stays: there the walls decide on contact.

### Roads
Each Road level removes 40% of the terrain and season movement penalty inside the province (level 2 = 80%). Roads are how a realm tames its own mountains and marshes, and why invaders are slower than defenders.

### Design rules
- No terrain effect is hard-coded in JS. Everything comes from `terrain.json`.
- New terrain types or features need: tables in `terrain.json`, validator support, regenerated docs, and simulator matchups.

## 6. Economy

| Resource | Source | Used for |
|---|---|---|
| **Gold** | All provinces; Market Town | Everything; professional upkeep; ransoms |
| **Grain** | Plains, Marsh; Farmland | Army food; garrison food stocks |
| **Timber** | Forest; Lumber Camp | Buildings, bows, siege engines |
| **Iron** | Hills, Mountains; Mine | Men-at-arms, knights, crossbows |
| **Horses** | Plains, Steppe; Horse Pastures | All cavalry |
| **Manpower** | All provinces (by morale & culture) | Professional recruitment; refills levy pools |

- **Base production:** derived from terrain, main resource and features (§5a, D-007, D-021). Nothing is stored per province.
- **Production per tick:** `base × (1 + building bonus) × morale% × season modifier × (1 − levy penalty)`, and for Gold also × taxes; the levy penalty hits only Gold and Grain (§12)
- **Upkeep:** professional units and forts cost Gold + Grain every tick, buildings Gold + Timber (D-252). Raised levies cost only Grain (§12).
- **Out of grain:** armies lose morale and then HP.
- **Taxes (D-176):** one level per realm: low (Gold ×0.7, morale +10), normal, or high (Gold ×1.3, morale −10). Changed at most once in 24 h. Morale moves everything a province makes, so the buttons on the Court page show what is left once it has settled: high taxes bring about +11% gold and −15% of the other goods at the start of a match, not +30% (D-317).
- **Captured provinces:** 30% output for 1 game day. Morale recovers toward a target set by culture match and distance from the capital.
- **Morale:** ✅ The core stat, as in Supremacy. It scales production and manpower, and a province below 40% may revolt in a succession crisis (§11, D-132), and newly conquered land below 25% at any time (D-289, below).
  - **Raised by:** Church, Market, same culture as the owner, a Just ruler, low taxes, and the owner's army on watch: +1 per company, at most +20, while it stands in the city or in a fort of the province. Garrisons, marching armies and levies raised in that very province don't count (D-289).
  - **Lowered by:** each war with a realm that still stands (−5 in every province, at most −20, D-289), a recent conquest (below), nearby enemy occupation, a different culture from the owner, distance from the capital, succession crisis, raised levies, high taxes, a realm too large to rule (D-178: −1.5 everywhere for each province above 1.5 fair shares of the map, or above the largest realm's start if that is more, D-242).

## 7. Buildings ✅

**Single source of truth:** `engine/data/buildings.json` (with `terrain.json` and `economy.json`). Reference tables, unit requirements and payback numbers computed from the real map are in `docs/buildings-tables.md` (generated). All values are placeholders.

### Design goals
1. **Every building is a choice.** Limited slots, rising costs and upkeep mean a province can't have everything, and a realm can't build everything everywhere.
2. **Buildings amplify geography; they don't erase it.** Economy bonuses are percentages of what the land already produces, and extraction buildings may only go where the land suits them. A Mine on the plains is not allowed; a Farmland in the mountains is allowed only if grain is the main resource. Buildings deepen each realm's strengths and leave its shortages for trade and alliances (§18a).
3. **Buildings make war meaningful.** Captured provinces can be occupied, pillaged or razed; occupying armies can raid; castles cost upkeep.

### Slots
- Base slots by terrain: **plains 5, steppe/forest/hills 4, marsh/mountains 3**; +1 each for river, coast, rich city and capital.
- Provinces of All Europe have 3–9 slots.
- Each building type uses one slot at any level. **Fortifications, border forts and Roads use no slot.**
- Demolishing frees a slot (1 h, no refund).

### Catalogue
| Category | Buildings | Role |
|---|---|---|
| Economy | Farmland, Lumber Camp, Mine, Horse Pastures, Market Town | +20–25% of one resource per level. Farmland also adds +2 supply and +1 levy; Market Town adds +5 morale and +1 supply |
| Trade | **Trading Post** (new), **Port** (new, coast only) | Trading Post: +20% gold per level, no upkeep, and 30% less carriage loss per level on the trade routes through it, up to −60% (D-329); sea trade must start and end at a Port |
| Stability | Church | +8 morale per level, slower morale loss |
| Logistics | Granary, Road (no slot) | Castle food +50% per level and a smaller winter grain penalty; Roads remove 40% of the movement penalty per level |
| Naval (D-189) | **Shipyard** (coast only, beside a Port, 2 levels) | Builds warships (§10a) |
| Military | Training Grounds, Archery Range, Stables, Siege Workshop | Required to recruit professional units in that province (see `buildings-tables.md` §4); Training Grounds 3 adds a commander slot; Siege Workshop level = realm know-how for building siege engines on site |
| Fortifications | Palisade → Motte-and-Bailey → Stone Keep → Concentric Castle (no slot) | Defense, free garrison, food stock; HP scaled by terrain |
| Great Works ✅ (D-310) | One per realm, in the city it starts with; no slot | See below |

### Costs, time and upkeep
- Level n costs **level-1 cost × 1.6^(n−1)** and takes **build time × 1.4^(n−1)**.
- Terrain construction multipliers apply (mountains ×1.4, marsh ×1.3, hills ×1.15, steppe ×1.1).
- **Winter build time** × (1 + 0.5 × winter severity): ×1.5 continental, ×1.75 northern, ×1.25 mediterranean.
- **Payback in the build menu (D-317)** counts the morale a building adds (morale multiplies all production) and its upkeep, at the morale the province settles at. So a Church shows one too. A Port shows none: its worth is the trade.
- **Calibration:** in a province that suits it, a level-1 Farmland pays back in **~54 game hours**, level 2 in ~86 h, level 3 in ~138 h; the other economy buildings in ~90–100, 140–160 and 225–255 h (D-211, D-252). In unsuited provinces it takes 300–580 h, on fields 113 h: still allowed, but a poor investment.
- **Upkeep (per hour, D-252):** buildings pay about 40% in gold and 60% in timber, forts 40% in gold and 60% in grain.
  - Military and trade buildings: 0.3–0.5 per level.
  - Forts: 0.2 / 0.5 / 1.2 / 3.0.
  - Starting upkeep takes 4–14% of a realm's gold income. Gold-poor realms like Vladimir and Chernigov feel it most, which is intended.
  - **Unpaid upkeep:** forts decay 1% HP per hour and military buildings stop recruiting.

### Construction rules
- One active construction per province, up to 3 queued; a stage of a Great Work counts as the active one. Construction runs in parallel with recruitment.
- Cancel = 75% refund.
- **No construction** while the province is besieged, has an enemy army in it, or was pillaged in the last 24 h.
- Recruitment happens **in the province that has the required building**, one recruitment queue per province. Each level above the requirement cuts build time by 10%.

### Fortifications
| Lvl | Name | Cost | Time | Upkeep/h | Defender bonus | Free garrison | Food |
|---|---|---|---|---|---|---|---|
| 1 | Palisade | 60 g, 90 timber | 6 h | 0.1 g, 0.1 grain | +25% | 1 levy | 1 day |
| 2 | Motte-and-Bailey | 150 g, 150 timber | 12 h | 0.2 g, 0.3 grain | +50% | 2 levies | 2 days |
| 3 | Stone Keep | 375 g, 90 timber, 60 iron | 24 h | 0.5 g, 0.7 grain | +100% | 3 levies | 4 days |
| 4 | Concentric Castle | 750 g, 150 timber, 120 iron | 48 h | 1.2 g, 1.8 grain | +150% | 4 levies | 6 days |

- The free garrison is separate from the levy pool and stays in the province. Every fortified realm province has it from the start of the game (levy spearmen, `buildings.json` `fortifications.garrisonUnit`), and finishing a fort level fills it up to the new level's count (D-097). It sallies out to fight beside its realm's army in the city (§10).
- **Garrisons recover (D-122):** once the besiegers are beaten off or leave, what is left of the garrison grows back for free, one company every 12 game hours, up to its full strength. Independent provinces do the same, up to the scenario's garrison. Not during a siege or battle, nor while upkeep is unpaid. One that surrendered or was destroyed is replaced (D-180, next point).
- **New garrisons (D-180):** a fort without a garrison (stormed, starved out or just captured) gets a new one after 24 quiet game hours in a row, whatever its level. It starts from nothing and grows one company every 12 game hours. An enemy army, a siege, a battle or unpaid upkeep starts the 24 hours again. Independent provinces do the same.
- Forts repair 2% HP per hour when not besieged. A fort captured after a breach keeps 25% HP.
- Fort HP, armor and siege rules are in §10 and §14; terrain modifiers in §5a.
- **Building forts never adds victory points.** Only the scenario's fixed list of **strongholds** gives fort VP (§20).

### Border forts ✅ (D-208)
Small forts on the road to a neighbouring province, on your own side just before the border. They buy time against an invasion.

| Lvl | Name | Cost | Time | Upkeep/h | Defender bonus | Holds attackers up |
|---|---|---|---|---|---|---|
| 1 | Watchtower | 45 g, 60 timber | 5 h | 0.1 grain | +25% | 6 h |
| 2 | Blockhouse | 105 g, 120 timber | 10 h | 0.1 g, 0.2 grain | +50% | 12 h |
| 3 | Border Keep | 210 g, 90 timber, 45 iron | 18 h | 0.2 g, 0.4 grain | +75% | 24 h |

- One for each border by land or over a pass (not across a strait). **No building slot**; built through the province's construction queue, with the terrain and Winter rules of other forts.
- **No garrison.** A fort holds the enemy up only while it is **manned**: a field army of the province's owner, or of its ally, stands in it. Past an **empty fort** the enemy marches on; it only looks out.
- **Manned, it holds the enemy up:** whoever comes down that road must storm it. The attackers first need the hours in the table (divided by the pace's marching speed) before the fighting begins; armies can join either side meanwhile. Its defenders take less damage: damage ÷ (1 + bonus).
- **The province behind it stays free:** while the fort holds, the enemy in front of it doesn't count as being in the province, so it goes on building and raising levies.
- **It is a lookout:** a fort sees 120 km around it, also with nobody in it (D-340, §5a). It stands close to the border (at 46% of the marching time between the two towns, the border at 50%), so it looks deep into the land beyond.
- **A refuge:** a beaten army on its way home stops at its own fort on the last road and mans it.
- **Taken by storm** it loses a level (level 1 is destroyed). A captured province keeps its border forts; razing it destroys them. They can't be demolished.
- **Coastal forts (D-222):** the road from a town down to its port icon can have one too, one per port, with the same levels, costs and rules. Whoever holds that road, with or without a fort, meets enemies who land there, from any sea the port serves, **on the shore** and not in the city. In front of a manned fort the landers first need its storming hours; the disorder of coming ashore (§9) lasts from then on. Beaten landers go back to their ships; if they win, they stand on the shore and march on to the city when ordered. A manned coastal fort also sees the seas next to its own. Landings in an own or allied Port are not affected.
- Everyone knows where border forts stand and their level; whether one is manned shows only if the army in it is seen.
- **Bots** weigh a manned fort on their way with the battle forecast. At war they build forts, border and coastal, where an idle army is at hand to man them (D-222).

### Capture, pillage and raze
When you capture a province, you choose:

| Option | Loot (share of building cost) | Building levels lost | Morale | Production penalty |
|---|---|---|---|---|
| **Occupy** | 0 | 0 | 0 | — |
| **Pillage** | 25% | 1 each | −20 | −30% for 48 h |
| **Raze** | 40% | all, and fort −1 | −40 | −50% for 72 h, trust −5 |

Occupying keeps a valuable province intact. Pillaging pays for the war. Razing denies the province to an enemy you expect to retake it. The choice is open for 24 game hours after the capture; Occupy is the default (D-098). Production penalties from the capture, pillage and raze multiply.

**Conquered land is restless (D-289).** Whatever you choose, morale falls to 25% at most, and −30 weighs on its target, fading evenly to nothing over 7 days. Independent provinces mind less: 40%, −15, 4 days. Land that was yours at the start of the match is freed, not conquered: no penalty. While the penalty lasts, once a day a province below 25% morale has a 35% chance to revolt (§11: it becomes independent, with its garrison). Three of your companies in the city rule that out; one or two lower the chance.

**Repairs (D-181):** building levels lost to a pillage or to raiders can be put up again for half the price and half the time, with **Repair** in the Build tab, by whoever owns the province then. What was razed is gone for good and costs the full price. Walls repair themselves for free (2% an hour).

### Great Works ✅ (D-310)
- Every realm may build **one Great Work** in a match, in the city it starts with as its capital: Notre-Dame, London Bridge, the Theodosian Walls. Which one stands in the scenario; a realm without one there (random maps) builds a Great Cathedral.
- It is built in **3 stages** of 24 h at Classic pace, twice that at Swift, slower in Winter like any building. It uses no slot, but it keeps the builders of the city busy (D-311): a stage can only begin when nothing is under construction there, and buildings ordered meanwhile (up to 3) wait until it is finished. So a realm pays with goods, and with days in which its best city doesn't grow.
- **Price of a stage:** 22 gold and 300 goods for every province the realm owns when the stage begins, for at least 4 provinces. The goods are grain, timber and iron in any mix, taken from what there is most of, so stores that lie idle have a use. No horses.
- **The benefit** begins with the last stage, and lasts while the realm holds the city. It returns if the city is won back; the taker of the city gets nothing.
- While an enemy army holds the city the work rests. If the city is lost, the stage under way is lost with it, and finished stages stay. A stage can be given up for the share a building gives back.
- Everyone knows how many stages stand; that one is under way is known only at home. A finished work is news everywhere. It gives no victory points.

| Kind | Benefit |
|---|---|
| Great Cathedral | +6 morale in every province |
| Royal Palace | +10% gold from every province |
| Great Bridge | +7% gold and +1 supply in every province, armies march 15% faster in own land |
| Great Walls | Castles and border forts cost 75% less upkeep, castle walls 22% stronger |
| Arsenal | Companies, siege engines and ships cost 30% less gold and are ready 35% sooner |
| Masters' Lodge | Buildings, forts and roads cost 45% less and are ready 45% sooner |
| Great Hospital | Damaged companies recover 75% faster, armies cost 15% less gold |
| High Court | +5 morale in every province, conquered land calms 75% sooner |

Numbers in `great_works.json`; the realms' works in `docs/buildings-tables.md` §7.

### Raiding
- An army in an enemy province that it is **not besieging** can **Pillage the countryside**:
  - it takes 50% of the province's production per hour as loot;
  - the province produces −50% (lasting 24 h after the raid) and loses morale;
  - one economy building level is destroyed every 12 h;
  - the raiders move 20% slower.
- Raiding hurts an enemy without fighting for its castles. It's the core of the raider personality (e.g. Denmark), and a reason to keep field armies at home.
- Not allowed in own or allied provinces.
- **Raids from the sea** (D-203): the Pillage stance holds during a crossing, so an army can land and raid at once. Seafaring cultures take 50% more on coasts and need no Port to leave again.
- **Since M5 (D-099):** raiding is a **stance** (Pillage / Stop raiding). A raiding army doesn't blockade or occupy, stays in the stance while it marches, and raids every enemy province where it stands. The loot is the share of production the province loses. Morale drops 10 every 12 h and can't recover while the penalty lasts; the lost building level is a random economy building (seeded). A field army of the owner in the province stops the raid.

## 8. Cultures & realms

Each culture group shares the **core roster** (§9), and most add **1–2 unique units**. Realms in the same group play the same in v1.

| Culture group | Realms on All Europe (1200) | Unique units | Playstyle |
|---|---|---|---|
| **Western (Frankish)** | France | *Chevaliers* | Heavy cavalry shock |
| **British Isles** | England, Scotland | *Longbowmen*, *Schiltron Spearmen* | Strong defensive ranged |
| **Italian** | Venice, Genoa, Lombard League, Papal States, Sicily | *Genoese Crossbowmen* | Rich economy, crossbows |
| **Iberian** | Castile, Aragon, Portugal, León | *Jinetes*, *Almogavars* | Mobile light troops |
| **Central European** | Holy Roman Empire, Welf Germany, Bohemia, Poland, Hungary | *Teutonic Knights*, *Cuman Horse Archers* | Balanced; strong castles |
| **Nordic** | Denmark, Norway, Sweden | *Huscarls* | Elite infantry, raids, seafarers |
| **Byzantine** | Byzantine Empire | *Cataphracts*, *Varangian Guard* | Expensive elite army, strong walls |
| **Rus** | Novgorod, Kiev, Vladimir, Chernigov, Galicia–Volhynia | *Druzhina* | Tough cavalry, winter-hardened |
| **Middle Eastern** | Almohad Caliphate | *Mamluk Cavalry*, *Naffatun* | Horse archery, siege defense |
| **Balkan** | Bulgaria, Serbia, Croatia | none (core roster) | Few provinces, mountains |

Every realm of every map can be played. **Baltic** and **Steppe** exist only as independent lands and use the core roster (D-005).

*(Historical note: Huscarls and the Varangian Guard peaked before or around 1200. Treat them as "veteran tradition" units in flavor text.)*

## 9. Units ✅

**Single source of truth:** `engine/data/units.json`. Balance goals are in `engine/data/balance_targets.json`, checked by the reference simulator `tools/combat_sim.py` and tuned with `tools/tune_units.py`. The generated report `docs/units-tables.md` holds every stat, price, upkeep, matchup result, the cost-efficiency matrix, terrain effects, robustness checks and the military economy per realm. **Don't copy numbers out of it into code or this document; read the data.**

One unit on the map is a **company** (about 100 soldiers, or one siege engine and its crew).

**An army holds at most 20 companies, and its commander** (D-269, `armies.maxCompanies`), for players and bots. A damaged company takes up a whole place. Merging beyond the limit is refused; recruits, levies and siege engines that don't fit form a new army beside it. Several armies can still fight side by side.

### How the roster was balanced
1. **Structure from proven games:**
   - Age of Empires II's damage model (armour subtracts from attack; bonus damage by tag).
   - Crusader Kings III's counter cycle and terrain logic.
   - Cost and upkeep ratios informed by CK3 and Medieval II: Total War.
   - Details and figures are in `units-tables.md` §1.
2. **Every goal is a number**, 41 targets in all (war at sea and experience included):
   - counter strengths and terrain effects;
   - battle length, forts, commanders and siege times;
   - unique-unit fairness;
   - **no dominant and no trap unit:** every core unit's overall cost efficiency is 0.85–1.2.
3. **Simulated and tuned:** 100 randomised equal-cost battles per target. Stats and prices are searched within **identity bounds** (spears stay cheap and fragile, knights stay heavy hitters), and results are pushed away from the edges of their ranges.
4. **Robust:** results are identical at any army size; a ±1-point change to a single stat rarely breaks a target (3 of 62). The **balance-critical stats** are listed in `units-tables.md` §8.

### Damage model ✅ (AoE-style armour and bonus damage, stat scale ×10)
- Each unit has:
  - **tags** (`Inf`, `Spear`, `Archer`, `Cav`, `Heavy`, `Siege`, `Ranged`, `Levy`);
  - **Melee** and/or **Pierce** attack;
  - **Melee armour** and **Pierce armour**;
  - **bonus damage** against tags;
  - optionally a **Charge** bonus (round 1).
- **Hit** = `max(minHit, attack − matching armour) + Σ bonus vs the target's tags`; minHit = 10. Bonus damage is not reduced by armour.
- **All values use stat scale ×10** (e.g. Men-at-Arms HP ≈ 900, attack ≈ 130). One point is a 1–3% change, which allows fine tuning without breaking balance.
- Each unit maps to a **terrain class** from its tags (`terrain.json`), which sets its movement and combat on every terrain (§5a).

### Core roster
| Unit | Role | Counters | Countered by |
|---|---|---|---|
| **Levy Spearmen** (levy) | Cheap anti-cavalry line | All cavalry (×2.4–2.7) | Archers, Men-at-Arms |
| **Levy Bowmen** (levy) | Cheap ranged support | Spearmen, crossbows | All cavalry |
| **Men-at-Arms** | Armoured infantry, the backbone | Levies, light cavalry | Crossbows; knights on open ground |
| **Crossbowmen** | Armour-piercing ranged | Men-at-Arms (×1.8), even with knights | Light cavalry, bowmen |
| **Light Cavalry** | Fast raider, scout, archer-hunter | Bowmen, crossbows, siege engines | Spearmen, Men-at-Arms, knights |
| **Knights** | Shock heavy cavalry | Archers (×2.7), light cavalry; Men-at-Arms on open ground | Spearmen, rough terrain, crossbows |
| **Battering Ram / Trebuchet** | Siege | Forts | Light cavalry; anything in the field |

- **Prices** are in the data; the average professional unit costs ~1,770 resource value, and Knights cost about 2× Men-at-Arms (CK3: 2.2×).
- **Upkeep:**
  - Professionals cost **0.3% of their value per game hour**, which is half the price per 7-day season, paid 45% gold and 55% grain (D-252; fleets 70% and 30%). A standing army is the main sink of gold and food, so disbanding in peace matters.
  - Levies cost 1 grain per hour plus the levy production penalty (§12).
- **Manpower:** professional companies cost 50–100 manpower. Provinces regenerate about 2 per hour (×terrain), roughly one company per province every 2 days. Manpower becomes the limit once trade or loot adds gold.
- **Military economy** (generated per realm in `units-tables.md` §9):
  - A war army of **2 professional units per province** costs **~35–50% of income** in upkeep.
  - Rebuilding it takes **5–7 game days**, under one season.

### Unique units
- Unique units are defined as **changes from their base unit** (`delta` / `set`), so they follow any rebalancing of the core roster.
- **Professional uniques** are **priced** so their median cost efficiency against the six core units equals the base unit's. All are within ~10%, and each keeps a clear specialty: Longbowmen vs armour, Almogavars in mountains, Huscarls storming walls, Cuman horse archers on the steppe.
- **Levy uniques** (Longbowmen, Schiltron Spearmen) use the same levy slot, so they are capped at **+20% strength per company**.
- Current prices relative to the base unit: Chevaliers ×1.05, Cataphracts ×1.25, Varangian Guard ×1.4, Almogavars ×0.7, Naffatun ×0.75 (all in `units-tables.md` §4).
- **Abilities of their own (D-232):**
  - *Teutonic Knights* hold out longer: an army of only them retreats at half the usual strength (15%, not 30%; under a *Cautious* commander 22.5%, not 45%). In a mixed army the effect shrinks with their share of the strength that has fought (half: 22.5%).
  - *Naffatun* companies have +20 to both armours while their army holds a border or coastal fort (§7). Castles give them nothing extra: recruited units are never in a garrison.
- *Building requirements for every unit are in `engine/data/buildings.json` (`unitRequirements`) and `docs/buildings-tables.md` §4.*

### Armies ✅
- Armies are mixed stacks. Speed = the slowest unit.
- Each army can have **one commander** (§11). An army without a commander fights at −10% damage.
- At most 20 companies (above, D-269). What usually limits an army before that is supply (§13).
- Armies can be redirected mid-move: they turn around from their current position.
- **Time of arrival (D-171):** a march order may name one. The army waits where it is and leaves just in time, so that several arrive, and fight, together.
- **Roads on the map (D-204, D-207):** see §5, "One road, two provinces". Distances and marching times don't depend on the drawing.
- **Positions on roads (D-097, Supremacy-style):** an army can **Halt** anywhere on the road between two provinces, or march to a chosen point on a road, and **hold** it. A road point belongs to the province on its side of the border. Hostile armies on the same road fight **where they meet**: head-on, when one catches up with another, or when one walks into an army standing on the road. So a realm can meet an invader at the border instead of waiting at its city.

## 10. Combat ✅

All constants are in `engine/data/units.json` → `combat` (current values in `units-tables.md` §2).

- **Trigger (D-097):** battles happen at a **place**: a province's **city**, or a **point on a road**.
  - **On a road:** hostile armies fight where they meet (head-on, overtaking, or one standing in the way). The battle is in the open, with the terrain of the province whose side of the border it is on.
  - **In the city:** an army reaching a city with hostile troops fights everything there: the field armies standing in it **and the province's garrison, which sallies out beside its realm's army**. All fighting is in the open; the walls only matter in a siege (§14). If the defenders lose, the field armies retreat and the garrison's survivors fall back behind the walls (a siege follows, M7); without a fort the garrison is routed.
  - A garrison alone behind its walls doesn't come out: that is a siege. Armies of either realm that reach a battle join their side.
- **Round (every 1 game hour):**
  1. **Charge (round 1 only):** charge units add their Charge to Melee, × the terrain charge multiplier (§5a). Enemy spearmen take a part off it as big as their share of the units (by count): a quarter of spears leaves three quarters of the charge, nothing but spears stops it (D-329).
  2. **Ranged phase:** every `Ranged` unit hits with Pierce (javelin units only in round 1).
  3. **Melee phase:** every non-siege unit hits with Melee (ranged units weakly).
  4. **Siege phase:** siege units hit the fort if there is one; otherwise rams use Melee and trebuchets use Pierce against units.
- **Damage resolution:**
  - Each attacker's damage is split across the enemy's unit types in proportion to their count. **Screening:** in melee, while ≥ 30% of a side's units are melee units, its ranged units and engines are hit with weight 0.3, because they stand behind the line. This is what makes combined arms pay off.
  - Total damage × `COMBAT_SCALE` × the terrain combat multiplier of the unit's class × commander (±5.2% per martial point from 5; no commander −10%) × army morale (100 = normal; only an *Inspiring* commander changes it) × (1 + the shares his traits add, §11) × random(0.9–1.1).
  - The defender's terrain bonus (+river) divides incoming damage.
  - Units are tracked as continuous strength: a company at 40% HP deals 40% damage. Results therefore don't depend on army size.
  - `COMBAT_SCALE` is set so the typical battle lasts **4–6 game hours** (ranged-heavy fights 3, spear lines up to 8).
- **Forts:**
  - Fort HP = 4,000 × level, fort armour = 20 × level (stat scale ×10); the garrison gains +10 × level to both armours.
  - **Before a breach, non-siege attackers deal ×0.57 / 0.33 / 0.19 / 0.11** at fort level 1–4. Storming walls without engines is a massacre: a garrison in a Motte-and-Bailey trades ~4.5× better than equal-cost attackers.
  - Non-siege units deal ×0.5 to a level 3 fort and ×0.25 to level 4; `COMBAT_SCALE` doesn't apply to fort damage.
  - Siege times: 4 rams breach a Stone Keep in ~9 h, 2 trebuchets in ~8 h. An equal-cost Men-at-Arms force would need ~44 h; that is a check in the simulator only, because in play only siege engines hit the walls (§14, D-121).
- **Retreat:** an army below 30% HP retreats automatically to the nearest province of its realm, to one with an enemy army in it only if there is no other (D-273). A *Cautious* commander retreats at 45%. *Teutonic Knights* hold out longer (§9).
- **Commander fate:** when an army is destroyed or routs, its commander may be killed or captured, far more often when it is destroyed (§11, D-131).
- **Determinism:** each battle's randomness comes from `seed(gameSeed, battleId)`, so results are reproducible.
- **Output:** every battle writes a `BattleResolved` event to the event log (§19) with per-round data. This powers notifications, battle reports, the chronicle and the marks of battlefields.

### Experience of companies and ships ✅ (D-302)

- Every company and ship learns from battle: **2 points if its side wins, 1 if it doesn't**, in the open, in a storm and at sea. A sally counts half. Against an enemy worth less than half of its own side it learns less. Garrisons don't learn.
- **Ranks:** bronze from 2 points, silver from 5, gold from 9. Each rank gives +5% damage and about 3% less damage taken. Numbers: `combat.experience` in `units.json`.
- Every card in the roster shows its own strength and one to three **chevrons**. Recovery doesn't water experience down; new companies start green.
- **Passing strength on:** drag a card onto a damaged one of its kind (or click one, then the other). The giver gives until the other is at full strength: 75% and 75% become 100% and 50%. One that gives everything is gone and frees its place. The men who change over bring their experience: the taker's becomes the average. Not in battle or at sea on hired ships.
- Losses hit all companies of a kind alike; what is won back goes to the damaged ones.

## 10a. War at sea ✅ *(stages 2 to 4 of the naval layer, D-189 to D-201)*
Single source of truth: `engine/data/ships.json`; the generated table is in `docs/units-tables.md` §10.
- **Ships** are built in a province with a **Port** and a **Shipyard**, one at a time. Three types that beat each other: the **Raider** (fast, cheap, takes most from trade) beats the **Cog**, the Cog (tall, tough, slow) beats the **War Galley**, the galley beats the Raider. Galleys are strong on sheltered seas and weak on open ones and in winter, Cogs the other way round. Specialities: Norse **Longship**, Italian **Venetian Galley**, Byzantine **Dromon**.
- **Upkeep** in gold and grain, like professionals.
- **Fleets** sail from sea zone to sea zone, as fast as their slowest ship, and lie in their own and allied Ports. A province can have two ports on different seas: a new ship lies in the one nearest to the city unless the player picks the other when building it (D-294), and a fleet leaves by the seas of the port it lies in (D-291). The lane round Spain is not for them.
- **Between two places** (D-301): a fleet can be sent to any point of a lane between two seas, or of the way from a sea to a coast, and turns or goes on from there. It belongs to the nearer sea (off a coast: to that sea) and guards, raids, blockades, sees and fights there as if it lay in its middle. Hostile fleets that meet on the same way stop and fight there, unless both only raid; a raider may slip away. One that flees is let go. Armies on hired ships can't stop between two seas.
- **One task at sea.** *Guard:* fights every hostile fleet in its zone. *Raid:* takes part of every hostile cargo that passes (Raider 10%, others 5% per ship, at most 30% for all raiders in the zone together) and keeps half of it; the rest is lost. Raiders leave each other alone. While it raids, a fleet also plunders the coast (D-206): half that share of what each hostile realm's province on its zone produces, so 5% per Raider and at most 15%, not manpower or harbour dues. The owner loses it, the raiders keep half. Independent towns, buildings and land are left alone. A cargo is hostile if you are at war with a realm at either end of the trade and allied with neither.
- *Blockade* (D-195): 3 ships or more, allies' included, close every hostile Port on their zone. No goods pass between a closed Port and that zone, so its lanes earn no dues. Trade looks for another Port and waits if there is none. A Port on two seas stays open on the other. Goods that only cross the zone are for raiders. Blockading fleets fight every hostile fleet that comes, raiders too; while they fight, a blockade that stood goes on, but a new one can't begin. Fleets in a closed Port can still sail out to break it. Peace ends it.
- **Food by sea** (D-196): a besieged castle whose Port is open on some side eats its stock at half speed. Close the Port and it starves as fast as an inland one.
- **Straits** (D-197): 3 ships on guard or blockading close the straits on their zone to hostile armies. New marches look for another way or are refused; an army on its way waits before the strait. Only armies going home from land they may not stay in are let through.
- **Battles at sea** use the combat code of §10, one round per hour, with ships for companies and waters for terrain; no commanders, walls or river. Allies in the zone fight along. The forecast is the same code without luck.
- **Slipping away:** raiders that would lose and are faster than every hunter there flee to a Port before the battle.
- **Losses:** half of what a battle costs is sunk for good, the rest is repaired in an own or allied Port, 20% a day. A beaten fleet flees to the nearest Port; without one it is lost.
- **Sight** (D-336): you see ships within 100 km of any shore of yours or your allies, and within 150 km of your fleets and armies at sea. Hostile ships that close one of your Ports, plunder your coast or bar a strait of your land always show, however far out. News of the seas you touch (which Ports are closed, which hostile goods pass) reaches you as before.
- **Crossing the sea** (D-198): an army can be sent to any coast it may enter, friendly or hostile. It marches to the own or allied Port that gets it there soonest, boards **hired ships** (6 h, 15 gold per company, paid when they leave) and sails at 10 km/h. From the port it **walks up to the city at its own marching speed** (D-297), so cavalry is there sooner and siege engines later; landing takes at least 4 h in a friendly Port and 12 h on an open shore. Where a province has two ports, it takes the one that brings it into the city soonest. If the province changes hands meanwhile, the rest of the way takes as long as it does under the new owner (D-292). Boarding and landing times follow the match's pace. Halt or another march order before it sails calls the crossing off, free of charge; at sea it can be sent to another coast. It eats no supplies at sea but costs its upkeep, and doesn't recover.
- **Armies at sea can't defend themselves** (D-199). Hostile fleets on guard, blockading or escorting sink 12% of the army per ship, at most 60%, and turn the rest back to the nearest friendly coast; one turned back is let go. Raiders are after goods and leave armies alone.
- *Escort* (D-199): own fleets with this task sail along with every army that leaves from where they lie, and fight whoever is after it. While they fight, the army waits; if they win, it goes on.
- **Every province by the sea has a way to it** (D-253): at least one port site, so it can build a Port and a Shipyard. One port can serve several seas, and its sea route then forks. A province has a second one only where its coasts face different ways, at least 60 km from the first. Routes at sea never cut through each other.
- **Coast roads** (D-221): each coastal town has a road to each of its ports, where the port icon stands. Armies can march there and hold it (right-click or tap the icon with an army in that province chosen; if a fort stands there, the army goes into it). An army that boards is shown walking down to its ships, one that has landed walking up to the town.
- **Coming ashore** (D-202): off an open shore, an army is in disorder for 12 h and deals only **half its damage** in that province, whether it attacks or is attacked. In an own or allied Port it lands in order. The forecast and the march card say so, and the enemy sees it. Merging or splitting the army doesn't end it.
- **Seafarers** (D-203, Nordic and Baltic cultures): crossings cost them half, landing on an open shore takes at least 6 h instead of 12 (the walk to the city is often longer) and leaves them 75% of their damage instead of 50%, they can board their ships on any coast where they stand, and raids on coastal provinces bring 50% more loot.
- An army beaten on a coast without a way home by land leaves by ship.

## 11. Commanders & rulers ✅ (v1, Crusader Kings lite)

**Characters:** each realm has **1 ruler + up to 4 commanders**. The ruler can also lead an army, at a risk.

- **Character data:** id, name, realm, role (ruler / commander), age, martial (1–10), traits[] (max 2), status (free / captured / dead), location.
- **Generated characters (D-128):** a name of their culture nobody in the match has yet, age 22–50, martial 3–7, one random trait and a 40% chance of a second. Opposites never meet in one person (Brave or Reckless with Cautious, Cruel with Just).
- **Getting commanders:** new commanders are appointed for 1,000 gold with random traits, and enter service at the capital at once (D-129). Start with 2. Each Training Grounds level 3 in the realm allows one more, up to 4.
- **Leading an army (D-129):** the ruler or a commander takes over a standing field army in his province at once. To an army elsewhere he rides, at light cavalry pace, and takes command on arrival. An army marching or fighting keeps the commander it has.
- **Experience (D-130):** martial +1 per 3 battles won, max 10. Every commander on the winning side counts the victory.
- **Martial effect:** +5.2% army damage per point above 5 and −5.2% per point below (D-051, §10).

**Traits (v1 list, D-130):** in a battle the commander with the best martial leads the whole side, with his traits. Supply, winter and marching traits work for his own army only. Damage shares add up.

| Trait | Effect |
|---|---|
| Brave | +10% melee damage; +50% chance to be killed or captured |
| Cautious | Retreats at 45% HP; −30% chance to be captured |
| Cavalry Master | +15% damage for Cav units |
| Siege Engineer | +30% fort damage, whoever leads the siege; −40% Ram and Trebuchet build time in his province (D-209) |
| Logistician | +30% supply limit for his army; −50% attrition |
| Inspiring | +15 army morale (= +15% damage); levies fight at +10% |
| Cruel | Blockades work 30% faster; −10 morale in a province he captures, once |
| Defender | +20% damage when defending own territory |
| Winter Campaigner | Ignores half the winter movement penalty and attrition |
| Reckless | +20% damage dealt, +10% damage taken |
| Keen-eyed | His army sees 30% further (D-334) |
| Just *(ruler only)* | +5 morale target in all provinces, while he is free |
| Ambitious | +1 martial per 2 wins; small chance to demand land (v1.5 events) |

**Capture & ransom:**
- When a commander's army is destroyed: 50% captured, 20% killed, 30% escapes to the capital (modified by traits). When it is beaten and falls back: 10% captured, 4% killed (D-131). Hunger and winter take no prisoners.
- A captor can **ransom** a captive (default price = 400 gold × martial, about one Knight company for a martial-7 commander; at most twice that; bots pay up to 1.25×), **release** him (+5 morale in the captor's land for 3 days) or **execute** him (−10 morale there for 3 days; the victim's realm deals +10% damage for 3 days). A captor who loses all his land loses his captives. Independent provinces ask the default price at once (D-131).

**Ruler death & succession:**
- Everyone turns a year older every match year (28 game days). From the age of 45, a ruler may die at the start of each season: 0.2% at 45 and 0.2 points more for every year (3.2% at 60), at most 15%. A ruler can also fall in battle or be executed in captivity (D-132).
- **The heir takes over at once:** a grown child (made up, 16–40 years old) if the ruler was old enough to have one (34 or older); otherwise his best free commander, or a relative if there is none.
- A **succession crisis** follows for 3 game days: −15 morale everywhere, and once a day each province below 40% morale has a 20% chance to **revolt**. A field army of the realm standing in the city prevents it; the capital never revolts.
- **A revolt:** the province becomes independent, its garrison goes over to the rebels, and work under way there is lost. It can be taken back like any independent province.

## 12. Levies vs professionals ✅ (v1)

- **Levy pool:** each province has a pool = `terrain levy base (terrain.json) × morale%`, plus 1 per Farmland level. Full at the start; each province regrows 1 company every 2 game days (×1.5 faster in Spring) for 50 manpower, up to its limit less the companies already raised. It stands still without manpower or with an enemy army in the province (D-114).
- **Raise Levies order:** per province or realm-wide. Levies muster over 2 game hours and appear in the province. Whole companies only, spearmen or bowmen (these need an Archery Range of level 1 there, Longbowmen too; D-263).
- **The cost of raising levies:** while a province's levies are raised:
  - that province's Grain and Gold production drop by **−40%** (−80% in Autumn, §13), and its morale target by −10. The first company costs as much as all of them, and mustering counts (D-115);
  - each levy company costs Grain upkeep only.
- **Disband:** in any own province, not during a battle: every levy of the army goes straight back to its home province's pool. Losses come out of the pool and regenerate slowly.
- **Levies without a home:** the starting armies' levies, and those whose home province was captured. They serve and cost grain like the others but cause no penalty; disbanded, they join the pool of the province they are in, up to its limit. A captured province's pool starts from nothing.
- **Professionals:** cost resources and Gold + Grain upkeep, but don't affect production and are available year-round.
- **The resulting dilemma:** a big levy army can win the war but cripple the economy. A small professional core is efficient but costly. Raising levies at harvest time (Autumn, §13) hurts the most.

**Recovery (D-179):** the damaged companies of a field army win back strength while it stands in its own or an ally's land. **Never in enemy or independent land.**
- **Professionals:** free, 10% of their full strength a game day. **Levies:** 20%, and every man comes out of the levy pool of the province the levies are from, so an exhausted province sends nobody.
- **In an ally's land:** half as fast.
- **Not** on the march, in battle, beside an enemy army, over the supply limit or while upkeep is unpaid.
- Only damaged companies refill: a kind of company that was wiped out has to be recruited again. Numbers in `economy.json` (`recovery`).

## 12a. Espionage ✅ *(D-306, sabotage D-307)*

Agents learn what the fog of war hides, and in a war they do damage. Every number is in `engine/data/espionage.json`.

- **Agents:** every realm has 2, whatever its size. An agent at work is busy; one who is seen is lost, and a new one is ready after 48 h. An agent can be called back at any time; the gold is gone.
- **Missions**, against anyone but allies:

| Mission | Sent from | Cost | Takes | Works | Is seen | What it brings |
|---|---|---|---|---|---|---|
| Scout | the window of a foreign province | 40 g | 6 h | 90% | 15% | the province in full sight for 48 h: garrison, walls, food, buildings, morale |
| Shadow | the bar of a foreign army in sight | 60 g | 6 h | 80% | 20% | its companies and where it goes for 48 h, wherever it is |
| Survey | a realm at Diplomacy (no independents) | 90 g | 12 h | 70% | 25% | one report: goods in store, gain an hour, trade contracts |

- **Sabotage** *(D-307)*, folded in the window of the province under "Sabotage":

| Mission | Against | Cost | Takes | Works | Is seen | What it does |
|---|---|---|---|---|---|---|
| Unrest | enemies (a war is on) | 60 g | 12 h | 60% | 35% | −15 morale, and morale doesn't rise for 48 h. Land just conquered may break away (§7) |
| Arson | enemies | 100 g | 18 h | 50% | 45% | one building of the sender's choice loses a level; repairs at half price, as after a raid. He must see what stands there (a scout), nobody may be working on it, and no other building there may need it (a Port under a Shipyard). Not castles or border forts |
| Spoiled stores | enemies and independents | 120 g | 18 h | 50% | 45% | half the food in a castle is gone, so a siege ends sooner |

- **Never in peace:** no sabotage against realms at peace or in a truce. If the war ends first, or the target is gone, the agent comes home.
- **The victim always learns of the damage,** but of the sender only if the agent was seen.
- **What changes the chances** (to succeed / to be seen): counter-spies −25 / +25, a capital −10 / +10, each fort level −3, a standing field army of the owner −10, morale below 50 +10, people of the sender's culture +10 / −10, the same target within 72 h −20 / +20 (sabotage counts apart: a scout nobody saw warns nobody). Both stay between 10% and 90%. The window shows both chances and what makes them up, and names what the player can't know.
- **Counter-spies:** in up to 3 own provinces, 1 gold/h each. Only their realm knows where they are. While upkeep is unpaid they don't watch.
- **Secrecy:** nobody learns of an agent who wasn't seen. If he was, the realm he was sent against learns what he did and who sent him; outside a war that costs the sender 3 trust. A failed shadow doesn't tell where the army is.
- **Allies** see what a scout sees, as with every sight. An army's shadow and the reports stay with the realm that paid.
- **Bots** use it only in a war with a realm, one agent a day at most and with 400 gold left: they scout enemy border provinces they can't see into, else follow a strong army they can't count. They guard their capital while the war lasts. They don't use surveys. Sabotage, with 700 gold left: the stores of a castle they besiege, unrest in land the enemy has just conquered if it could revolt, else a fire in the dearest building they see next to their land.
- **Not built:** robbing the tax chest, false letters, an opened gate, freeing captives.

## 13. Seasons & supply ✅ (v1)

**Seasons:** each lasts 7 game days; the match starts in the scenario's first season (Spring in Europe 1200). Each change is logged (`SeasonChanged`) and announced in the News (D-116). How hard a season hits depends on **terrain and climate** (§5a); the table below is the **continental, plains** baseline.

| Season | Movement (plains) | Production | Other |
|---|---|---|---|
| Spring | 0.85 (mud); marsh floods (0.6) | Grain ×0.8 | Levy pools regenerate faster; marsh disease |
| Summer | 1.0 | Normal | Campaigning season; supply ×1.2; mediterranean heat |
| Autumn | 0.95 | Grain ×1.5 (harvest) | Levies raised in Autumn cost double production |
| Winter | 0.75; mountains 0.3; frozen marsh 1.1 | Grain ×0.5, iron & timber ×0.8 | Terrain attrition outside own territory; supply ×0.6; cavalry needs fodder |

**Supply:**
- Each province has a **supply limit** = terrain base (+2 river) + building bonuses (Farmland +2 per level, Market Town +1 per level, Granary +1 per level), × season modifier (§5a), its winter and spring penalty scaled by climate.
- **Own territory:** full limit. **Hostile and independent territory:** half the limit, and it runs out (D-120): full share for 3 days, then less each day, nothing from day 10. It recovers half a day per day once the realm's armies have left. Capturing the province ends it. **Under blockade:** 0 for the besieged side.
- Cavalry counts 0.5 when grazing (plains and steppe, spring–autumn) and 1.5 in winter.
- **Who shares it (D-117):** all field armies a realm has in a province share its limit there; each realm has its own. Garrisons live off the fort's food and don't count. On a road, the province on the army's side of the border feeds it. An army in a battle loses nothing until it ends.
- An army above the limit loses **0.05% HP per game hour for each unit over**. For example, 6 over = 0.3% per hour, about 40% per week.
- **Weather attrition** (outside own territory) comes from terrain × season × climate. Over a 7-day winter: plains ~15%, hills ~30%, steppe ~40%, mountains ~55% (§5a).
- **On screen (D-118):** the supply limit and what your armies use are shown on hover (PC) or long press, and in the province window in both layouts; a Supply map mode colours the whole map. An alert and the list of the realm point out armies short of supplies. The season's tooltip (hover or tap) says what it does and when the next one starts. The route preview warns before an army enters a province where it would be over supply or suffer attrition.
- **Effect:** huge armies become impractical, armies must split, and timing a campaign around terrain and season matters.

## 14. Sieges as a process ✅ (v1)

An army arriving at a province with a fort and no defending field army starts a **siege**. The besieger chooses a **siege stance**:

| Stance | How it works | Trade-off |
|---|---|---|
| **Blockade** (default) | The garrison eats its food stock (§7). When food runs out, the garrison loses 5% HP per game hour and surrenders when it reaches 0. | Slow, but cheap in lives. Needs the besieger to stay in supply. |
| **Bombard** | Siege units reduce fort HP each round. At 0 HP the walls are **breached**. | Requires siege units. Can be combined with Blockade. |
| **Assault** | Full combat against the garrison with the fort's armor and defender bonus. After a breach, the fort bonuses no longer apply. | Fast and bloody. Before a breach it's usually a massacre. |

**Defender options:**
- **Before a siege (D-097):** while its realm's field army is in the city, the garrison fights beside it in the open; only if they lose does it fall back behind the walls, and the siege begins.
- **Sally out:** the garrison attacks the besiegers for one combat round, then returns to the walls. Good against siege units that are left unguarded. The owner orders it from the province window, which shows the expected losses first, at most once per 12 game hours (D-125).
- **Standing siege order** (X2, D-126): each army carries one, set at any time, also on the march: *Blockade* (the default), *Bombard* (as soon as the siege has an engine) or *Storm* (once the forecast says the realm's armies there win with at least 70% of their strength left; until then bombard or blockade).
- **Relief:** a friendly army arriving starts a field battle. If the besiegers lose, the siege ends.

**Capture:** the garrison surrenders (starved) or is destroyed (assault), and an army remains in the province for 1 game hour.
- **Allies besiege together (D-123):** armies of allied realms at the same castle are one siege; all their siege engines bombard. The realm that began the siege (the bigger contingent, if they arrive together) leads: it picks the stance and gets the province. If it leaves, an ally still there leads on, with the hunger and wall damage so far. An assault is each realm's own choice, and an ally can join one under way. Realms that aren't allies never add up: only the stronger side besieges. In play from M10, when alliances can be made.
- **Since M7 (D-121):** the stance belongs to the whole siege, not to one army. The garrison eats its food under every stance. Only siege engines bombard. An assault uses every besieging army of the realm; while the walls stand, its engines hit them and not the garrison, and a breach in the middle of an assault counts at once. Beaten attackers retreat; a beaten garrison is destroyed. If the garrison's field army arrives, the assault is called off and becomes a field battle in the open.
- **In v1 since M5 (D-098):** a blockade is lifted when the besiegers leave or the owner's army arrives. The new owner chooses Occupy / Pillage / Raze within 24 game hours (Occupy by default). The old owner's construction and recruitment queues are cancelled with no refund, and the new owner gets a garrison after 24 quiet game hours (D-180) or when a fort level is finished. A realm that loses its capital moves it to its province with the most VP and back when it is retaken; a realm with no provinces left is eliminated.

**Building siege engines on site:**
- Instead of hauling slow trebuchets across the map, a besieging army can build Rams and Trebuchets at the siege. Historically this was common.
- Any army at the siege can build them (D-339), but **the realm must own a Siege Workshop** of the engine's level somewhere (know-how).
- Timber cost and build time depend on terrain: cheap in forest (timber ×0.7), expensive on the steppe (×1.6, time ×2). A *Siege Engineer* commander builds 40% faster.
- **Since M7 (D-124):** each realm builds one engine at a time at a siege, and up to 3 wait. The full price is paid when ordered. The engine joins the army that ordered it. Cancelling refunds 75% of the engine being built and all of a waiting one; the same happens when the siege ends or your last army leaves it.
- This keeps siege engines in the game without crippling sieges far from home.

**Notes:**
- Winter blockades are hard on the besieger (attrition) but deadly for the garrison (no resupply). The *Cruel* and *Siege Engineer* traits matter here.
- The Granary building and the fort level set how long a castle can hold out.

## 15. Battle reports ✅ and battle stances (v1.5)

**Stances:** each army has a stance, set before or during a march.

| Stance | Effect | Strong vs | Weak vs |
|---|---|---|---|
| Hold | +20% defense, no charge | Charge | Skirmish |
| Charge | Charge bonus ×1.5, −10% defense in round 1 | Skirmish | Hold |
| Skirmish | Ranged units fire twice in round 1; melee −15% | Hold | Charge |
| Feigned Retreat *(Cav-heavy armies only)* | Round 1: take −50% damage, deal no melee; round 2: +40% damage | Charge | Hold |

**Battle report:** since D-229 (v1) a window with both sides as unit cards, the losses, the commanders and the strength round by round. In v1.5 it gets a short animated SVG replay drawn from the `BattleResolved` event. Two lines of unit blocks go through ranged → charge → melee, with losses per round, commander fate and the result. No real-time tactical battles.

## 16. Ages (v1.5, AoE / Civ)

Realms advance through three Ages. Advancing takes resources, time and a requirement.

| Age | Advance cost | Requirement | Unlocks |
|---|---|---|---|
| **Feudal** (start) | — | — | Levies, Men-at-Arms, Light Cavalry, Palisade, Motte-and-Bailey, Ram |
| **Castle** | 500 g, 200 timber, 100 iron; 2 days | 8 provinces or 2 Market Towns | Crossbowmen, Knights, Trebuchet, Stone Keep, **unique units** |
| **High Medieval** | 1200 g, 300 iron, 20 horses; 3 days | Castle Age + 1 Stone Keep + 15 provinces | Concentric Castle, armor upgrades (+1/+1), elite unique units |

*In v1, without Ages, everything is unlocked from the start and gated only by buildings.*

## 17. Event cards (v1.5, Crusader Kings)

- Data-driven JSON events. A random event can fire each game day per realm, with weighted triggers.
- Each event has 2–3 choices with clear effects. Bots pick choices by personality.
- Event content is cheap to write and keeps matches varied. Target: 60–100 events by v1.5.

```json
{
  "id": "rebellious_baron",
  "title": "A Baron Defies You",
  "text": "Lord {provinceOwnerName} of {province} refuses to send his levies...",
  "trigger": { "provinceMoraleBelow": 40, "atWar": true },
  "weight": 10,
  "choices": [
    { "label": "Grant him gold", "effects": [{ "gold": -100 }, { "provinceMorale": 15 }] },
    { "label": "Send soldiers", "effects": [{ "spawnRebels": 3 }, { "realmMorale": 5 }] },
    { "label": "Ignore him", "effects": [{ "levyPool": -50 }] }
  ]
}
```

Example themes: plague, bountiful harvest, papal demand, rebellious baron, wandering mercenaries, royal marriage proposal, comet omen, a tournament, a famous knight seeking service (a free commander).

## 18. Bots

- **Must be able to:** grow the economy, raise and disband levies around harvest and winter, build forts on the border, choose a siege stance, appoint commanders, ransom captives, recruit counters based on what they've seen, attack the weakest neighbor, defend the capital, and make peace when losing.
- **Personalities by culture:** e.g. Western = aggressive cavalry, Byzantine = defensive walls and ransom diplomacy, Nordic = raiding.
- **No cheating:** bots use the same order API and the same fog-of-war view as players.
- **Difficulty (D-163):** Easy, Normal or Hard changes only how the player's own realm starts: its stocks and morale (`engine/data/difficulty.json`). Bots play the same on every level and get no bonus. A realm's own rating (easy, medium, hard) is shown beside it when choosing.
- **Diplomacy (v1):** every realm starts at peace except the scenario's starting wars. All Europe has none: it is the calm sandbox, also meant for multiplayer later; smaller historical scenarios may start with wars (D-234). Wars begin with a `DeclareWar` order; peace is offered and accepted through orders too. Minors can be attacked without declaring war (D-012). Alliances and trade: §18a.
- **Personalities per realm:** set in each scenario file (`botPersonality`), otherwise the usual one of the realm's culture (`byCulture`, D-159); parameters (aggression, honor, trade eagerness, alliance seeking, balance of power, castle focus, winter caution…) in `engine/data/bot_personalities.json`.

### How bots think about geography, alliances and trade
Bots use the same realm profile the tools generate (§18a), so their behaviour follows the map's deliberate asymmetry:

1. **Know thyself (at game start, and again when borders change):**
   - Deficits and surpluses; which unit classes the home terrain favours (terrain combat multipliers averaged over own provinces); climate (when it's safe to campaign); chokepoints (passes, straits) on its borders.
   - Army composition follows the land where the bot expects to fight. Example: Hungary fields cavalry for the plains, but brings infantry and ranged units into Transylvania or Bosnia.
2. **Choose allies** (scored every game day; the best candidate gets a proposal):
   - `score = complementarity (their surplus covers my deficit and vice versa) + common enemy + a trade route is possible + historical affinity + their trust − competition over the same border and minors − helping a runaway leader`
   - Each term is weighted by personality. Alliances respect the size limit and cooldowns.
3. **Trade to cover deficits:**
   - The bot keeps target stock levels from its build plans. It offers surpluses for its deficits at the engine's fair rate, ± its trade eagerness.
   - It re-routes or cancels when a route is cut.
4. **Balance of power:**
   - When any realm or alliance passes the **leader threshold** (30% of all VP, D-182), every other bot raises its willingness to ally with the others and to declare war on the leader. They also answer calls to arms against the leader far more readily.
   - This is the main reason a solo run is hard, and it works the same against humans and bots.
5. **Keep or break promises:**
   - Defensive calls to arms are answered based on honor, trust and how stretched the bot is.
   - Before a player calls a bot ally into a war, the Diplomacy page says how likely that ally is to come and why. It uses the ally's own rule, fed only with what the player can see (D-337).
   - Realms with little honor (Venice, Genoa, Sicily, Novgorod, Denmark, Norway, Sweden in 1200) now and then leave their alliance when an ally is badly outnumbered in a war, with the usual notice of 24 hours and the trust penalty where it breaks an oath. Never while their side leads or near the end of the match, and they don't return to the same allies for two weeks (D-332).
6. **Campaign planning uses terrain and season:**
   - Prefers summer campaigns and attacks after the harvest. Avoids mountain passes in winter.
   - Matches the army to the target's terrain: no knights into forest, horse archers on the steppe.
   - Builds siege engines on site in forest provinces.
7. **Explainability:** the debug "thought log" records the top reasons behind each diplomatic and military decision.
- **Economy (D-147):** a bot builds what repays its cost soonest, Trading Posts in rich provinces included (D-330), keeps a reserve and three slots in its capital for soldiers, calls up levies when an enemy army comes near (in Autumn and Winter only once it is in the land) and sends them home when it is gone.
- **Military (D-148):** a bot spends a share of its gold income on its army, more if aggressive or at war, and trains what does best against the enemies its scouts have seen. It raises forts where it faces other realms. An army attacks the province that gains most for the time, with no more companies than that land feeds, and only if it is strong enough for the enemies it can see; the rest guard home. With nothing in reach, an aggressive bot declares war on the neighbour that is the best prize: weak enough, counting the help of its own allies who border it, and best of all if its side is ahead, but never in Winter, and only if an army could set out for a province there at once (D-337). Invaders are fought if the battle forecast is good; otherwise an army falls back on the capital.
- **No lost battles (D-272):** a bot asks the battle forecast before it sends an army anywhere: not into or through a city where it would lose, nor to a border fort that the enemy reaches first. An enemy coming the other way on the road counts too, and a landing must be a match for the enemies seen next door (D-331). One on its way there turns off, at sea as well, one at home slips away from a stronger enemy and leaves the walls to the garrison, and a garrison strikes no last blow while help is coming.
- **Drive to win (D-235):** a bot knows that the match ends and that the strongest side wins. From early in the match it grows bolder, up to a full drive before the middle: a little in any case, more the further its side is behind the strongest one in victory points, and more once no independent land borders it. The drive raises its `aggression`, so its army, its wars, its answers to calls and its wish for peace all follow. The leader keeps only the base. A steward has no drive: he keeps to the nature his player chose.
- **Sieges (D-149):** a bot storms a castle when the forecast says that costs less than waiting for its surrender, bombards as soon as it has an engine, and builds engines at the siege if they save enough time and it can pay for them. Against an enemy castle of level 3 or 4 it prepares (D-338): on the march it puts the price of the first engine aside. Its garrisons sally out when that pays, or for a last blow. A castle under siege is relieved by the nearest army that wins, or by several that meet first; the capital and the castle nearest to falling come first.
- **Commanders (D-150):** the best free commander takes over the army in his city, or rides to a bigger army that has none. If nobody can come and the army is worth it, the bot appoints a new one for gold, raising a Training Grounds to level 3 first if every place is taken. The ruler stays at home.
- **Build planning, loot and raids (D-151):** goods that pile up unused count for little, and where slots are few, only the buildings that earn most there get one. From day 5 on, a bot also builds Roads that shorten its marches to the border and Granaries in castles facing an enemy, and raises castles on passes and straits one level higher. It pillages or razes what it takes only if it is likely to lose it again, sooner with a taste for `plunder` and never on its own old land. A plunderer with nothing to conquer raids a hostile neighbour and brings the loot home.
- **Knowing its realm (D-152):** what a bot's land lacks and offers, which soldiers fight well on it, its climate and the passes and straits into it are worked out anew from the land it holds at that moment, so nothing has to be updated when borders change. Shown in the debug realm overview.
- **The last Winter (D-331):** nothing comes after the match's last season, so bots don't rest in it: they still declare war, keep their levies and stay at sieges. They begin only what can be finished before the end.
- **Land and season (D-153):** soldiers are picked by battles tried on the two kinds of land where the bot expects to fight most. On a campaign it takes those who fight best there for what they eat; knights stay out of the forest, and levies stay home if the harvest would call them back too soon. It doesn't set out if weather and hunger would cost too much by the end, never crosses a mountain pass in Winter to attack, and goes home before Winter catches it at a siege. Armies their own city can't feed take quarters in other provinces.
- **Alliances (D-154):** once a day a bot offers an alliance to the realm that suits it best: goods that complete each other over an open route, a common enemy or neighbour, old friendship and trust, less for land both want, for a realm with more victory points than most (D-205) and for a side that is winning. How well two rulers get on is drawn once per match, so that matches differ (D-161). It answers offers by the same score. A call to defence is a matter of honour and trust, a call to attack one of aggression; wars of its own, enemies in its land, empty coffers and bad odds hold it back. It calls allies who border its enemy, and counts a victim's allies before declaring war.
- **Trade (D-155):** a bot wants a fixed stock of every resource. Once a day it offers an ally a 4-day contract: what it has plenty of for what it lacks most, at the fair rate, up to 10% more or less by `tradeEagerness`. It accepts an offer if the price is near the fair rate, it can spare the goods for the whole contract and it isn't swamped with what it gets. The next shipment is put aside. A contract it can't keep, or whose route stays cut for 2 days, is cancelled. If only the sea leads to an ally, it builds a Port.
- **Balance of power (D-156):** the strongest side, a realm or an alliance, is the leader from 30% of all VP on (D-182; 35% before). While there is one, bots outside it want each other as allies more, join wars against it far sooner, start no other wars, and declare war on it when they border it and are strong enough together with those who already fight it. `balanceOfPower` sets how much. A human leader is treated the same.
- **Peace (D-159):** a bot wants out of a war when it has lost land, the enemy is stronger or stands in its land, its coffers are empty, it has other wars, or nothing has been won or lost for days. Won land, a siege about to succeed, aggression and a winning side as the enemy speak against it. It asks once a day and answers offers by the same measure, a human's too. After a refusal it waits two days before it asks that realm again, and each further refusal doubles the wait until land changes hands between the sides (D-337). If allies fight in the war, the peace is for both alliances.
- **Steward (vacation mode, X4, D-158):** a player can leave the realm to a bot with a chosen nature (Steady, Cautious, Merchant or Bold) and take it back at any time. While he rules, only he gives orders, wars and treaties included. On return his open offers, standing orders and raiding stances are undone; marches, sieges, building and contracts go on. Other players can't see that a realm is run by a steward.
- **Multiplayer:** bots take over for inactive players.

## 18a. Diplomacy, alliances & trade ✅ (v1)

### Asymmetric by design (applies to every map)
Every realm's location gives it built-in advantages and disadvantages from **terrain, resources and climate**. This is deliberate, and map tooling enforces it:

1. **No realm is self-sufficient.** Measured against the map's per-province average, each realm has **at least one deficit** (< 0.75) and **at least one surplus** (> 1.3), and at most 3 surpluses. A realm of up to 5 provinces lacks at most two resources, a larger one exactly one (D-237). `validate_map.py` fails otherwise.
2. **Every shortage has at least 2 possible suppliers**, so no single realm holds another hostage (warning).
3. **Home terrain shapes the army.** A realm's own land favours some unit classes and hinders others; nobody's land favours all of them.
4. **Climate gives each realm good and bad seasons.** Northern realms suffer in winter; mediterranean ones campaign in winter but feel the summer heat.
5. **Asymmetry is not imbalance.** Overall power is balanced through starting treasury, morale and difficulty ratings, and checked with bot-vs-bot tests (§22).

The generated scenario docs (`docs/maps/<map>/<scenario>.md`) show every realm's profile: needs, offers, favoured troops, climate and natural trade partners. Bots use the same data.

Europe 1200 examples:
- France is rich in gold but short of timber and iron. Its natural partner is the Hohenstaufen Empire (iron and timber, short of gold), which matches their historical alliance of 1198.
- Denmark is the grain and horse basket of the north but has no iron.
- Venice is the richest in gold and timber but needs grain, iron and horses from others.

### Alliances
- **Size limit:** `maxAllianceSize` per scenario (default max(2, ⌊major realms ÷ 3⌋); **4 on All Europe**, 3 on the smaller map). A realm can be in only one alliance.
- **Forming:** `ProposeAlliance` → `AcceptAlliance`. Both sides must be at peace with each other. A new alliance can be formed with another realm **24 game hours** after leaving the last one. Any member may invite a realm that is in no alliance, and such a realm may ask any member; nobody may join who is at war with a member. Offers lapse after 24 game hours (D-139).
- **Benefits:**
  - **Shared vision:** you see what your allies see, and where their armies march; not their stocks or recruiting (D-141).
  - **Military access:** allied territory counts as friendly. Armies share **one** supply limit with the host there: the host's armies are fed first, guests get what is left (shared among them by need), so guests go hungry before the host does (D-120). Half the weather attrition. When the alliance ends, guests march home.
  - **Joint battles:** allied armies in the same province fight together, can relieve each other's sieges, and besiege castles together (§14, D-123). Only allies who are at war with everyone on the other side take part; one who stays out of a war neither fights nor shields a castle by standing in it (D-141).
  - **Trade** (only between allies).
  - **Shared victory** (§20).
- **Obligations:**
  - When war is declared on a member, the others receive a **defensive call to arms**. Joining puts them at war with the attacker. Declining, or not answering within 24 game hours, costs **−15 trust**. An ally who has a truce with the attacker isn't called (D-139).
  - **Offensive** calls may be declined freely; accepting one gives +5 trust. Whoever joins an attack is an attacker too: the enemy's allies are called to arms against him.
- **Closed land (D-273):** only the owner, its allies and its enemies may have armies in a realm's land. An army that finds itself in closed land (after a peace, the end of an alliance, or because a third realm has just taken the province) goes home at once: through that same land and any land open to it, else by ship. Only if neither leads home does it cross another realm's land, without stopping.
- **Peace:** any member may propose peace for the whole alliance; if it is accepted, all wars between the two sides end. Peace stops battles, sieges and raids at once, and armies in the other's land march home; they can't stop there (D-139). A **separate peace** costs −10 trust.
- **Leaving:** `LeaveAlliance` takes effect after **24 game hours**. Leaving while an ally is in a defensive war started less than 24 h ago is **oath-breaking**: −30 trust and −10 morale in all your provinces for 2 game days.
- **Open offers:** when an alliance is founded or joined, alliance offers still open between two realms who are allies now disappear (D-315).
- **Expelling:** members can expel a member by majority; a vote counts for 24 game hours.
- **Truce:** after an alliance ends or peace is signed, the parties cannot declare war on each other for **72 game hours**.

### Trust
- Every realm has a public **trust** score from 0 to 100, starting at 50. Scenario affinities adjust how far two realms trust **each other**: ±5 per point of affinity (D-140).
- **Raised by** honoured calls to arms (defensive +10, offensive +5), trade contracts of 3 days or more that were kept (+3), and released captives (+5). **Lowered by** declined defensive calls, separate peace, oath-breaking, attacking a former ally within 24 game hours after the truce (−15), and razing a province (−5).
- Bots weigh trust heavily; humans see it in the diplomacy panel.

### Trade (allies only)
- **Only allied realms can trade.** There is no global market and no trade with neutrals, enemies or minors. Trade is a reason to ally, and losing an alliance hurts.
- **Agreements:**
  - one-off shipments ("200 iron for 300 gold"), or
  - **standing contracts** ("2 iron per game hour for 3 gold per hour, for 4 days").
  - Gifts within the alliance are allowed and need no consent.
  - A contract sends its goods every 6 game hours; if either side can't pay, neither sends that time.
- **Routes:**
  - A **land route** runs through own and allied provinces (straits allowed).
  - A **sea route** runs from **Port** to **Port** through the map's **sea zones** and the lanes between them (D-185). Two Ports on the same sea: straight distance × 1.3. On Europe a slow lane round Spain (counted as 2,400 km) joins the northern and southern seas, for goods only.
  - **Independent harbours:** an independent coastal province lets goods change between land and sea for a **toll of 10%** of them, unless somebody besieges it. Goods can't cross its land (D-186). Merchants bring every realm word of a harbour that takes no goods, near or far, but not of who besieges it (D-346).
  - The engine picks the quickest valid route from capital to capital, but pays a toll only when there is no way without; it may mix land and sea (D-142).
- **Delivery:**
  - Travel time = km ÷ 8 km/h on land (caravans), ÷ 12 km/h at sea (ships).
  - **Winter at sea** (`terrain.json seasons.sea`): on open waters (the northern seas and the Black Sea) ships sail at 60% speed and lose 60% more; on sheltered ones (the Adriatic, the Mediterranean) at 85%, and lose 20% more. Autumn is a little worse than summer on open waters.
  - **Carriage loss** 5% per 500 km, capped at 25%. Short routes between neighbours are efficient. **Trading Posts** on the route (own or allied) cut the loss by 30% per level, up to −60%; Port level 2 cuts sea loss by a further 25%.
- **Raids (D-192):** in war, hostile fleets take part of the goods that pass their sea zone, and of what coastal provinces there produce (§10a, D-206). Fleets on guard stop them.
- **Harbour dues (D-187):** a Port earns 1.5 gold/h per level for every ally its owner trades with through it, if those contracts are worth at least 5 gold/h together.
- **Disruption:** if a province or Port on a route is captured by a non-ally, or put under siege, contracts using it are **suspended** until a new route exists; goods already on their way still arrive. Raiding trade routes becomes a war aim.
- **Fair rate:** the engine shows a suggested exchange rate from map-wide scarcity (the realm-profile averages): the average province's gold output ÷ its output of the resource. On Europe 1200 that is grain 0.9, timber 1.9, iron 3.6 and horses 9.4 gold (D-143). Humans may agree any rate; bots trade near it.
- **Ending:** when an alliance ends, its trade contracts end after the 24 h notice.

### Solo play is possible, but hard by design
A realm without allies has to **conquer** what it lacks instead of trading for it. That takes time (marches, sieges, seasons) and resources (upkeep, attrition). The balance-of-power behaviour of bots (§18) means that growing alone soon draws a coalition against you. A solo victory should feel like an achievement, not the default.

## 19. Multiplayer readiness ✅

The single-player game is built as a client that happens to run the server engine locally.

- **Authoritative engine:** game state changes only through validated orders `{orderId, playerId, issuedAt, type, payload}`. The engine checks ownership, cost and legality for every order.
- **Server time:** the engine never reads the clock. Time is passed in (local clock × `GAME_SPEED` in single-player, server clock in multiplayer).
- **Catch-up simulation:** `advanceTo(state, time)` advances the game through all ticks and events up to a time. A server can sleep and catch up in one call.
- **Deterministic randomness:** `seed(gameSeed, eventId)` for every random roll.
- **Event log:** an append-only list of resolved events (`BattleResolved`, `ProvinceCaptured`, `CommanderCaptured`, `SeasonChanged`, …). It drives notifications, battle reports, replays and, later, client sync.
- **Per-player views:** `visibleState(state, playerId)` applies fog of war. In multiplayer the server sends only this view.
- **Single-player-only features behind flags:** pause, speed change and reloading saves. They are never available in multiplayer.
- **Versioned state:** every save carries a `schemaVersion`, with migration functions from day one.
- **Portable engine:** it runs unchanged in the browser and in Node / Cloudflare Workers (no DOM, no browser APIs).
- **Target backend (later):** ⏸ (D-016) Cloudflare Durable Objects (one per match, alarms for ticks) or Supabase. To decide before multiplayer.

## 20. Victory & defeat

- **Victory Points** ✅ (D-008, D-036): capital +5, **stronghold** +2 (a fixed list in the scenario of castles that start at level 3+: 33 on All Europe, 13 on the smaller map), every province +1. That is 419 VP on All Europe and 159 on the smaller map, and the total never changes. Building new forts adds no VP.
- **Solo early win:** one realm holds **50%** of all VP.
- **Alliance early win:** an alliance holds **60%** combined. The alliance must be at least **4 game days** old, and every member must hold at least **10%** (no passengers). A member counts, here and at the end of the match, after 4 days in the alliance; until then he competes alone (D-144).
- **When the years are over:** the alliance (if at least 4 days old) or solo realm with the most VP wins. All members of a winning alliance win. The end screen also ranks individual realms. Ties go to the side with more provinces. **In practice every match is decided here:** with 30 realms the winners hold about a seventh of all VP after one year and 12 to 20% after two or three, so the early wins above never come into play on All Europe (D-303).
- When somebody has won, the match stands still. The ranking and the ways to win can be seen at any time from the menu.
- The higher alliance threshold and the 4-day rule stop last-minute "everyone joins the leader" wins. The size limit keeps several power blocs possible on every map.
- **Lose:** a realm falls with its last province (D-165). If its capital falls while it holds others, one of them becomes the capital. With an army still in the field it can take a province and rise again. The match goes on without it.
- **Afterwards:** the end screen shows the victory points of every realm over the match and what the player's own realm did.

## 21. UI / UX — PC first, mobile kept working (D-266)

Rebuilt in M5.5 (D-103 to D-113). Picture of the target: `docs/wireframes/ui-v2.html`.

**The screen, both layouts:** the map fills everything and windows float over it. The top bar holds the realm's shield (opens the court: ruler, heir, commanders, captives; D-133), resources with their net per hour, date, season, victory points and speed. **Alerts** (round icons) show what needs the player now; pressing one goes there. A **map mode** button recolours the map: realms, war and peace, terrain, resources, income, supply (D-118). Zoomed out, the map names realms; closer in, provinces, then roads. Under a province's name stand its main resource and, closer in, its fort and buildings; capitals are gold stars and built roads bold black lines that end at the province's border (D-169, D-207).

**PC (primary):**
- **Armies** are shields when the map is far away and figurines near by: the commander, else the unit with the most companies, or a hooded man when an army is too far away to make out (D-284). Armies of one realm on the same spot share one mark with "+1", which opens side by side when clicked (D-286).
- Pan by drag or WASD, zoom with the wheel. Left-click selects; **right-click moves or attacks** the province (the tooltip shows route, ETA, warnings and forecast). After **Move (M) one click gives the order**; a touch screen asks first, and so does a way through hostile land when neither the army nor its target is in hostile land (an attack on an enemy province goes at once). **Undo (Z)** takes the last march or voyage back for 10 seconds (D-296). A click, right-click or drop **on a road** sends the army to exactly that point, where it stops and holds the road; everywhere else the province is meant (D-249). The way is a line with an arrowhead: gold while planning, the realm's colour under way, red through hostile land, dashed at sea, with the time of arrival at its end and a mark for each new day. Hostile armies in sight show a short arrow in the direction they march. A march **goes round hostile land**; if no other way leads there, it takes a ship, and without one the bar asks first. **Shift + click sets the stops of a way of your own**, one after the other; a right-click ends and orders it, Backspace takes back a stop (D-275); the button **Add stop** does the same without the key. A way can also be **bent with the mouse** (D-299): pull its line over a town or a road to add a stop, drag a numbered flag to move a stop, click it to remove it. That works while planning and for an army under way. A stop may be a point on a road: the army then goes along that whole road. If the last stop is a Port, ships can take it on from there. A selected army or fleet can also be **dragged** to its target; on touch a card asks first (D-228). **Shift + drag draws around several armies** to order them together, Shift + click on a shield adds or removes one (D-170); a double-click on one selects all in view, and the middle button drags the map (D-172). The armies of a group **arrive together** unless that is switched off: the nearer ones wait and leave later (D-171).
- **Few words (D-287):** windows show facts and choices; how a rule works sits behind a small "i" or in a tooltip (hover, keyboard focus or tap). Warnings, prices and refusal reasons are always visible.
- **Overview** at the left while no window is open there (D-212, PC): buttons for the realm's pages, the race for victory points, what needs the player, the latest news; it folds. **Small map** at the bottom right on wide screens.
- **Province window** at the left (key numbers, tabs Overview, Build, Recruit, Troops), **army bar** at the bottom (Move, Halt, Split, Merge, Raid, Retreat to), **outliner** at the right with a switch between armies (with wars and fleets) and provinces (with work in progress), key E (D-288), news and menu behind buttons.
- **Tooltips** on everything, with what a number is made of. Never the only place for something the player must know.
- **Standing orders of the realm** (X2, D-167): the realm window's *Orders* page (on a phone, a page of the Realm tab) lists, adds, changes and deletes them, at most 8. *Send levies home* when a chosen season begins: called-up levies leave armies standing in their own land, armies abroad follow on their return while the season lasts, homeless levies stay. *Raise levies* when a chosen season begins, in one province or all. *Limit upkeep*: a company waits to be trained while the realm's gold upkeep would pass N% of the gold its provinces make. They rest while a steward rules. The page also lists the armies that carry an order of their own.
- **Hints for the first game** (D-166): one small card at a time when its subject comes up (goal and clock, building, marching, levies, supply, sieges, captured provinces, taxes, raiders off the coast, the sea, border forts). It goes once the player has done it or pressed "Got it"; one not followed for a day of the game makes room for the next and comes again after three days (D-321). While the advisor is open, his list shows the hint instead. A menu switch turns hints off.
- **Names on the map** (D-261): a province name never covers a town or castle. Resource and building marks keep clear of both. Names of rivers and lakes take what room is left, and small lakes have none.
- **Bridges** (D-262): close up, a little bridge stands where a road crosses a river. It gives way to towns, names, marks and forts. Only drawn: no rule knows it.
- **Supply map mode with an army selected** (D-268): the colours show how much strength that army (or the group together) would lose a day in each province now, from hunger and weather; blue feeds it. Without an army: how many companies each province feeds.
- **Calmer map** (D-274): one button hides the marks of buildings and old battlefields, and shows them again.
- **Commanders on the road** (D-274): one who rides to an army is a round mark with a rider on the map, seen by his own realm only; a click selects the army he rides to.
- **For every eye and hand** (D-323): Tab goes through the buttons of an open window; a "Large text" switch in the menu makes text and windows about a fifth larger; realm and map colours are chosen so that red- or green-blind players can tell neighbors apart.
- **Morale map mode** (D-262): red to blue, to see at a glance where a Church helps most.
- **Roster** (D-262): the army and fleet bars show a card for every company or ship, and the commander's card, with his portrait, before them. A green cross marks those that are winning strength back (D-265).
- **Border forts on the map** (D-265): a drawing for each level, on the land of the province that built it.
- **Whole provinces** (D-264): no part of a province lies inside or between others, even where history had such exclaves.
- **Council goals** (D-260): two aims for every season, one about land and one at home, without a reward and without any effect on the rules. In the overview (PC), the Realm tab (phone) and the advisor's window; the menu switches them off.
- Hotkeys: Space = pause (single-player), F1, F2 and F3 = speed (F4 = x5000 with `?debug=1`); Ctrl + 1–9 keeps the selected armies as a number group, the number selects them, pressed again it shows them (D-184), Esc = close; WASD / arrows = pan, + / − = zoom, Home = whole map (D-071), C = the realm's court, F = diplomacy, T = trade, K = chronicle, I = advisor, Z = undo the last march, E = armies or provinces in the list at the right, V = next map mode, X = buildings and old battlefields on or off (D-274); B = build, R = recruit (without a province window: the Build page of the realm, D-183); M = move, H = halt, P = raid; N = news, G = outliner; Tab = next idle army, Shift + Tab = next province to build in (D-172); comma and full stop = the army or fleet before and after, with Shift the province (D-312). L = levies (Recruit tab, D-114).

**Mobile (supported):**
- **Bottom tabs:** Map, Realm, Armies, News, Menu. Windows are **bottom sheets** with three heights, dragged by their head; held sideways they open at the left instead (D-112). One sheet at a time.
- Every hover has a **long-press equivalent** that opens the same card, and nothing is shown only on hover.
- Order flow: select → Move → tap target → confirm. The loop button, then a drag, selects several armies (D-170), a double tap all in view.
- The realm's **Build page** (PC: a tab of the realm window; mobile: Realm, then Build) lists every own province where a picked building, repair or company can be ordered, and orders it there (D-183).
- Tap targets ≥ 44 px; pinch-zoom on the map.

**Pages that tell the story** (all without any effect on the rules):
- **Chronicle** (K, D-257): one illuminated page for each day, and a last page for the whole reign, which can be saved or sent as a picture (D-259).
- **For newcomers** (D-316): the new-game screen says in one sentence what the game is and names realms for a first game (`firstGame` in the scenario). The realm's recruit page says once what to build for better soldiers; an offer of alliance says who else is in it and whom they fight.
- **Advisor** (I, D-258): names up to three useful things to do, with the reason. It shows what a bot would do in the player's place and gives no orders. It also says when gold lies unused, and what it could buy (D-316).
- **Annals** (D-256): armies carry names and honours; the player's battles are named.

**Screens, all built:** map with map modes, province (Overview, Build, Recruit, Troops), arrows in its head and in the army and fleet bars to the one before and after (D-312), realm (court, captives, agents, build and orders pages), army and fleet bars with a card for every company, siege, capture choice, diplomacy, trade, news, battle reports, ranking and victory, chronicle, advisor, new game with zoomable map, saves, menu. **Not built:** battle replay (M13), Ages, event cards.

## 22. Balance targets

### Combat targets (machine-readable)
The combat, terrain, fort, commander, siege and unique-unit targets live in **`engine/data/balance_targets.json`** (each with its rationale and its reference-game source). Results are in `docs/units-tables.md` §5. Rules:
- **Efficiency** = enemy value destroyed ÷ own value lost; equal-cost armies; median of 100 seeds; plains, no fort, full morale, no commander unless stated.
- **Cost value** = `resourceValue` in `engine/data/economy.json`. Levies use a *balance value* (≈ 0.6 × heavy infantry, from reference ratios), only for these tests.
- **Core counters:** spears beat cavalry ×2–3, cavalry beats archers ×1.5–3, archers beat spears ×1.5–2, crossbows beat Men-at-Arms ×1.5–2, Men-at-Arms beat levies ×1.5–2.1, knights ≈ Men-at-Arms ≈ crossbows, and a **mixed army beats single-type armies (median 1.1–1.4)**.
- **No dominant / trap unit:** every core unit's overall efficiency is 0.85–1.2.
- **Unique units:** median within ±20% of their base unit; better at their specialty, not overall.
- **Battle length:** median 4–6 game hours (each mirror 3–8).
- **Forts:** a Motte-and-Bailey garrison trades ≥ 2× better than equal-cost attackers without siege engines.
- **Commanders:** martial 8 vs 5 gives 1.15–1.3 efficiency, in the combat formulas (C1) and in a battle played in the game (C3). Between equal armies he wins at least 75% of the battles (C4), against an army a tenth bigger at most 25% (C5). *C3–C5 are `commanderTargets` in `balance_targets.json`, run by `npm run seasons`, `tools/simulator.html` and the tests (D-134).*
- **Three targets were corrected using the reference data** (recorded in the targets file):
  - knights vs crossbows is now roughly even (CK3: crossbows counter heavy cavalry);
  - Men-at-Arms vs light cavalry may reach 1.7 (AoE2: Man-at-Arms strong vs scout cavalry);
  - Men-at-Arms vs spears may reach 2.1 and knights vs Men-at-Arms 1.25 (both pulled against the no-trap-unit rule).

### Siege targets
- 4 Battering Rams vs a Stone Keep: breach in **8–12 game h**.
- 2 Trebuchets vs a Stone Keep: breach in **6–10 game h**.
- Blockade of a Stone Keep with no Granary: surrender in about **5 game days** (4 days of food + 20 h of starvation; measured 4.9, accepted 4.5–6, D-127). A level 1 Granary adds 2 days.
- An equal-cost non-siege army assaulting an unbreached Stone Keep loses at **efficiency ≤ 0.5**.

*The blockade and bombardment times are in `siegeTargets` in `balance_targets.json` and are played with the real JS engine: `npm run seasons`, `tools/simulator.html` and the tests (D-127). The assault is combat target F2.*

### Economy, levy & season targets
- First professional unit affordable at the start (starting treasury ≈ 1–1.5 professional units: gold 2,000–3,500 depending on the realm).
- First border conflict around **game day 2–3**.
- Raising all levies for a full season costs about **25–35%** of what the realm would have produced that season; in Autumn, at harvest time, **45–65%**. The grain the levies eat comes on top (D-119).
- A 20-unit army spending one winter week (7 days) in enemy territory, within supply, loses about **15% (plains), 30% (hills), 40% (steppe), 55% (mountains)** (computed in `docs/terrain-tables.md`).

*The levy and winter targets are in `seasonTargets` in `balance_targets.json` and run with the real JS engine: `npm run seasons`, `tools/simulator.html` and the tests (D-119).*

### Terrain targets
- Equal-cost Knights attacking Levy Spearmen **in forest**: efficiency ≤ 0.5. **On plains** without enough spears to stop the charge: ≥ 1.5.
- Horse archers vs Men-at-Arms **on steppe** ≥ 1.5; **in forest** ≤ 0.7.
- Levy Bowmen defending **hills** vs equal-cost Men-at-Arms: ≥ 1.2 (high ground).
- Any army attacking a defended **mountain** province without siege or numbers loses (efficiency ≤ 0.7).
- A knight army crossing an Alpine pass in **winter** takes ≥ 2× as long as in summer (the current data gives about 4×).
- A plains grain province produces ≥ 3× the grain of a mountain province; a mountain iron province ≥ 3× the iron of a plains province. The validator and generated docs check this.
- A match ends when its years are over (two: 56 days). In trials the second year has more battles than the first, and the leader after the first year won 2 of 6 matches (D-308).

### Asymmetry & diplomacy targets
- Every scenario passes the asymmetry rules above (`validate_map.py`).
- **Bot-vs-bot (M11), 100 games on a scenario:** no realm wins (solo or in an alliance) more than 2× its fair share, and every playable realm wins at least sometimes.
- **Solo victories are rare:** fewer than 15% of bot-vs-bot games end in a solo win.
- *These and the slot target below are `botGameTargets` in `balance_targets.json`; `npm run botgames` plays 100 matches and writes the report `docs/maps/<mapId>/<scenarioId>-bots.md` (D-160).*
- *(Not measured yet)* A realm that trades for its deficits reaches its first Knights / Men-at-Arms army about **30–50% sooner** than the same realm without trade.
- *(Not measured yet)* An alliance of 3 complementary realms beats an equally strong solo realm in VP at year end in more than 70% of simulated games.

### Building targets
- Economy buildings pay back in **about 55–100 h at level 1** in provinces that suit them (generated in `buildings-tables.md` §3).
- No economy building pays back in under 12 h anywhere (`validate_map.py` warning).
- Starting upkeep is ≤ 25% of every realm's gold income (warning).
- **Bot-vs-bot (M11):** a typical realm has used 45–90% of its slots by year end (D-214).

### Tooling
- **Now:** `tools/combat_sim.py` is the reference simulator. `tools/tune_units.py` searches stats within identity bounds, and `tools/build_units_doc.py` (run by `build_docs.py`) writes `units-tables.md`.
- **M2:** `tools/simulator.html` runs the same `balance_targets.json` with the **real JS engine**. A comparison test requires it to match `combat_sim.py` (efficiency within 2%).
- **Balance changes:** edit `units.json` → run the simulator → all targets pass → regenerate the docs. Change balance-critical stats (`units-tables.md` §8) in steps of 3% or less.

## 23. Roadmap & differentiators ✅

### 23.1 Where the genre leaves room
Public reviews of Supremacy 1914 / Call of War and of multiplayer grand strategy in general keep returning to the same problems:
1. **Pay-to-win** monetisation.
2. **Slow pacing:** long waits for movement and construction.
3. **Player dropout** in long matches, leaving dead nations that are free land for their neighbours.
4. **AI that can't keep up**, and runaway leaders (the "snowball").
5. **Opaque outcomes:** players lose battles without understanding why.

### 23.2 What we already do differently (by design)
| Problem | Our answer | Where |
|---|---|---|
| Pay-to-win | No gameplay purchases, ever | §2, 23.6 |
| Snowballing leader | Asymmetric realms, small alliances, bots that form coalitions above 30% VP, morale by distance, culture and the size of the realm (D-178) | §6, §18, §18a |
| Shallow choices | Terrain × season × unit class, building slots and placement, levies vs harvest, sieges as a process | §5a, §7, §12–14 |
| Weak or cheating AI | Bots use the same orders and fog as players, with personalities and an explainable thought log | §18 |
| Long waits | Single-player compresses two years into an evening or two, one year into a single one; the multiplayer formats below | 23.3 |

### 23.3 Experience features (cheap because of our architecture)
| # | Feature | What it is | Why it's cheap for us | When |
|---|---|---|---|---|
| X1 | **Battle forecast** | Before attacking, show the expected outcome: who wins, losses, rounds, and the terrain, charge and screening effects that matter | Deterministic engine: run the real combat code once with randomness off. No separate formula | **v1** (M5) |
| X2 | **Standing orders** | Conditional orders: retreat to X if a larger army attacks or comes into sight (D-335); blockade or assault on arrival; re-raise levies after the harvest; disband levies in winter; pause recruitment if upkeep would exceed N% | Orders are data; conditions are checked in `advanceTo` | **v1** (M5–M7, M12) |
| X3 | **Match formats** | **Evening** (single-player, x168–x672, with a pace, D-173); **Blitz** (multiplayer, x10: one game year in ~3 real days); **Classic** (multiplayer, x1: ~4 real weeks) | `GAME_SPEED` already exists; same content at every speed | Evening **v1**; Blitz/Classic with multiplayer (M16) |
| X4 | **Vacation mode & drop-in seats** | A player away can hand their realm to a bot with a chosen personality and take it back later. A quitting player's realm goes to a bot, and a new player can **join that seat mid-match** | Bots already use the player order API | M11 (bot side), M16 (seats) |
| X5 | **Advisor that explains itself** | Optional hints built from the bot's reasoning: "Your Knights fight at 0.43× in forest", "Hungary has spare horses and needs iron: propose a trade" | The bot thought log and realm profiles already exist | built (D-258) |
| X6 | **Replays & shareable battle reports** | Replay a battle or a whole match; share a link to a battle report | Deterministic engine + append-only event log | v1.5 (M13) |
| X7 | **Notifications** | Battle, siege, call to arms, trade route cut, season change, upkeep warning | Event log → notification rules | v1 basic (M5), multiplayer push (M16) |

### 23.4 Content expansions (after v1)
| Pack | Content | Reuses |
|---|---|---|
| **Scenarios on the Europe map** | 1066 Conquests; **1240 Mongol Invasion** (a coalition against a steppe superpower); 1340 Hundred Years' War | Map, units, tools: mostly a scenario file + events |
| **War scenarios** | Smaller maps with their own war, such as the Reconquista or the Wars of the Roses (D-234), and the Holy Land | Map tools; cultures already defined (Iberian, Middle Eastern, British, Rus) |
| **Mercenary companies** | Hire veteran companies for gold: a gold-to-power valve that bypasses manpower, with loyalty risk | Unit and economy data |
| **Dynasties & marriages** | Diplomacy beyond alliances: marriages, claims, inheritance | Characters (§11) |
| **Religion & crusades** | Crusades as alliance-forming events; religious morale effects | Events, alliances |
| **Random maps** | More finished maps, then players' own (`docs/RANDOM_MAPS_PLAN.md`, `docs/COMMUNITY_MAPS_RESEARCH.md`) | The generator exists; one map is playable (D-281) |

### 23.5 Community & longevity
- **Modding:** maps, scenarios, units, buildings and events are already data + validators + generated docs. Publishing the tools makes mods cheap, and keeps them correct (same checks, same simulator).
- **Map/scenario editor:** grows out of the shapes editor (D-075) and the route editor (D-278).
- **Ranked seasons:** alliance and individual leaderboards; seasonal rotating scenarios.
- **Challenges:** "Hold Constantinople to year end", "Win as Venice without conquering", "Survive 1240 as Hungary".
- **Spectating and replays** of top matches (from X6).

### 23.6 Monetisation (if any) ✅
- **Never sold:** resources, speed-ups, units, buildings, stats, extra slots, or anything that affects a match.
- **Allowed:**
  - a one-time purchase or free base game;
  - **scenario / region packs**;
  - **cosmetics:** coat-of-arms designs, map styles, army marker styles;
  - an optional supporter pass (cosmetic + early access to scenarios).
- Packs never change balance for players who don't own them: buyers choose new scenarios, not better units.

### 23.7 Priorities
The order of work since 2026-12-28 is in `docs/COMPETITIVENESS_PLAN.md`:
1. **Done:** goods that matter (D-252), revolts in conquered land (D-289), council goals, advisor and chronicle.
2. **Done:** espionage, both parts (§12a, D-306, D-307), and Great Works (§7, D-310; their balance waits for the bot matches).
3. **Open:** a finish worth playing for (countdown, feasts), peace with terms, mercenaries, places worth a war, ambushes, rivalries.
4. **Later:** stances, Ages and event cards (M13 to M15), multiplayer (M16), more scenarios and maps.

## 24. Open questions ❓

What version 1 still needs, and what comes after it: `docs/V1_PROPOSAL.md`. Still open:
- Multiplayer backend (D-016, deferred to M16).
- How version 1 ends early enough to stay exciting: the side that leads on day 21 won about 9 of 10 bot matches (D-303, measured when a match had one year).
- The rules marked 🟡 in `docs/DECISIONS.md` wait for the user's matches.

## 25. Change log

| Date | Change |
|---|---|
| 2026-12-19 | v0.1 template |
| 2026-12-19 | v0.2 medieval setting, cultures, roster, buildings, combat model |
| 2026-12-19 | v0.3 AoE-style armor/bonus damage model, matchup targets, simulator plan |
| 2026-12-19 | v0.4 PC-first; game-time model; commanders, levies vs professionals, seasons & supply, siege process; v1.5 stances, battle reports, Ages, events; multiplayer readiness |
| 2026-12-19 | v0.5 Europe 1200 map & scenario, independent minors, links & distances, baseline production, VP victory, diplomacy basics; open questions moved to DECISIONS.md |
| 2026-12-19 | v0.6 Multiple maps & scenarios structure (D-019, D-020) |
| 2026-12-19 | v0.7 Terrain, climate & weather system (§5a, terrain.json): per-class movement and combat, charge rules, terrain-driven production, features, climate zones, seasonal weather by terrain, siege engines on site; rescaled attrition and over-supply |
| 2026-12-19 | v0.8 Diplomacy: asymmetric-by-design pillar and map rules, alliances (max 3), trust, trade between allies only, alliance victory, bot geography/diplomacy logic (§18, §18a) |
| 2026-12-19 | v0.9 Buildings rework (§7, buildings.json): slots, terrain placement, cost/time growth, calibrated payback, upkeep, Port and Trading Post, recruitment and construction rules, capture options, raiding, strongholds for VP, landmarks (v1.5) |
| 2026-12-19 | v1.0 Units & combat rebalanced with a simulator (§9, §10, §22): units.json, balance_targets.json, stat scale ×10, screening, fort walls, upkeep and manpower, unique units as deltas, prices ×15 to match the economy, 29/29 targets |
| 2026-12-19 | v1.1 Roadmap & differentiators (§23): genre gaps, experience features X1–X7, content expansions, community, monetisation rules, priorities |
| 2026-12-28 | v1.3 Goods matter as much as gold (§6, §7, §9, D-252): upkeep partly in goods, soldiers dearer in iron, timber and horses and cheaper in gold, a lower yield of everything but grain |
| 2026-12-25 | v1.2 Everything since then is in `docs/DECISIONS.md` (D-069 to D-209): the finished single-player game, the naval layer, border forts, and where version 1 ends |
| 2026-12-30 | v1.4 Whole document checked against the game (D-304). Corrected: fort prices, gold of rivers, coasts and rich cities, slots, payback, victory points, alliance sizes. Brought up to date: main map, realms and cultures, random maps, screens, story pages, roadmap. Between v1.3 and v1.4 each change was added to its section when it was built (D-253 to D-302) |
| 2026-12-30 | v1.5 Espionage, the part that informs (§12a, D-306) |
| 2026-12-30 | v1.5 Sabotage: unrest, arson, spoiled stores (§12a, D-307) |
| 2026-12-30 | A match lasts two years; one or three can be chosen (D-308) |
| 2026-12-30 | v1.5 Great Works, one for every realm (§7, D-310) |
| 2026-12-31 | Great Works give and cost half as much again (§7, D-314) |
| 2026-12-30 | Arrows between provinces, armies and fleets (§21, D-312) |
| 2026-12-30 | A Great Work keeps the builders of its city busy (§7, D-311) |
| 2026-12-30 | Daily check up to D-310: signature features, rivers, screens, priorities and open questions | 2026-12-30 | Daily check up to D-310: signature features, rivers, screens, priorities and open questions brought up to date |
| 2026-12-31 | Charge against spears, Trading Post, Reckless (§7, §10, §11, D-329) |
| 2026-12-31 | Daily check up to D-328: hints that step back, large text and keyboard, open offers between new allies (§18a, §21) |
| 2027-01-01 | Bots build Trading Posts (§18, D-330) |
| 2027-01-01 | Bots look ahead on roads and at sea, and fight on in the last Winter (§18, D-331) |
| 2027-01-01 | Realms with little honour sometimes betray an ally (§18, D-332) |
| 2027-01-01 | Line of sight in kilometres, and turning away in time (§5a, §7, §11, D-334, D-335) |
| 2027-01-01 | The sea is dark too: ships are seen 100 km from a shore (§5a, §10a, D-336) |
| 2027-01-01 | Bots ask less often for peace and start no war without a target; the player is told which allies will come (§18, D-337) |
| 2027-01-01 | Bots prepare for strong castles: the gold for an engine is saved on the march (§18, D-338) |
| 2027-01-01 | Any army at a siege can build engines: no commander or Men-at-Arms needed any more (§14, D-339) |
| 2027-01-01 | Border and coastal forts stand closer to the border and look out with nobody in them (§5a, §7, D-340) |
