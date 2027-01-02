# Decisions log

Format: **ID · Status · Decision**, then the reason and what it affects.
Status: ✅ decided · 🟡 proposed (confirm or change, then mark ✅) · ⏸ deferred

**2026-12-19:** all proposals confirmed by Vlad except D-018 (project name, chosen 2026-12-26). D-016 stays deferred to M16.

**2026-12-25:** the user approved `docs/V1_PROPOSAL.md` (D-209). 90 entries went from 🟡 to ✅. The "Open" notes inside older entries were gone through on 2026-12-26 and closed (D-214). Still 🟡: 26 that wait for the user's matches, and 4 for the check on a real phone.

Claude Code: record every architectural or design choice here. Never contradict a ✅ entry without asking.

---

### D-001 · ✅ · Start date: c. 1200
After the Third Crusade, before the Fourth Crusade (1204) and the Mongol invasions. Every v1 culture fits. It also gives natural starting conflicts: the HRE throne dispute (1198–1208) and the Bulgarian–Byzantine wars.

### D-002 · ✅ · v1 map: "Europe c. 1200", Normandy → Constantinople, 69 provinces
(73 provinces since D-078.) Changed from the earlier "Central Europe & Balkans" idea, because the 4 playable cultures need France (Western) and Denmark (Nordic) on the map. Data: `map/europe/map.json`, `map/europe/scenario-1200.json`; overview: `docs/maps/europe/1200.md`.

### D-003 · ✅ · Playable: Western, Central European, Nordic, Byzantine
That gives 7 playable realms: France, HRE, Welf Germany, Poland, Hungary, Denmark, Byzantium. Venice (Italian) and Bulgaria (Balkan) are bot-only in v1.

### D-004 · ✅ · Independent minors
12 neutral provinces (15 since D-078/D-079; e.g. Normandy, Serbia, Lombardy) with a garrison and fort. They never attack or expand. They give every realm early expansion targets, a role Supremacy fills with AI nations.

### D-005 · ✅ · Bot-only and minor cultures use the core roster
Balkan, Baltic, Steppe and Rus have no unique units in v1. This avoids balancing units nobody plays as.

### D-006 · ✅ · Horses stay a separate resource
This makes cavalry strategic and gives plains and steppe provinces value. Every plains/steppe province makes a little; Jutland, the Great Plain, Thessaly, Dobruja and Cumania make a lot. Venice makes none on purpose (a merchant republic). Revisit after M4 playtests.

### D-007 · ✅ · Baseline production everywhere, scaled by terrain
Every province makes some of every resource, scaled by its terrain, plus its main resource. Without this, France, Byzantium and others would have had zero iron. Superseded in detail by D-021: amounts are derived from `engine/data/terrain.json`, not stored per province.

### D-008 · ✅ · Victory by Victory Points
VP: capital +5, fort level 3+ +2, every province +1 (140 VP on the map). Early win at 50% (70 VP); otherwise the most VP at year end wins. With real distances, conquering 60% of the map in one game year isn't realistic.

### D-009 · ✅ · Single-player pauses while the game is closed
Simpler, and players don't come back to a lost game. Multiplayer always runs (§19).

### D-010 · ✅ · Real distances between province seats
`neighbors[].km` holds the real distance. Travel time = km × `MAP_DISTANCE_SCALE` ÷ unit speed ÷ terrain/link modifiers. Start with `MAP_DISTANCE_SCALE = 1.0` (Paris → Troyes ≈ 1.6 game days for infantry) and tune in M5.

### D-011 · ✅ · Straits and passes instead of ships
Straits (Øresund, Great Belt, Rügen, Bosporus) are land links at −50% speed; mountain passes −25%. Naval warfare is v2+.

### D-012 · ✅ · Diplomacy: peace by default, wars are declared
Every realm starts at peace except HRE ↔ Welf and Byzantium ↔ Bulgaria. A `DeclareWar` order exists in v1. Minors can be attacked by anyone at any time.

### D-013 · ✅ · Map rendering: SVG
Easy hit-testing and tapping, crisp at any zoom, and styleable for the parchment look. Revisit only if performance fails at max zoom-out (M12).

### D-014 · ✅ · Test runner: `node:test` (built into Node)
No dependencies to install, which keeps the phone workflow simple. Command: `npm test`, which runs `node --test "tests/**/*.test.js"` (changed 2026-12-20: Node 22 treats `node --test tests/` as a file path and fails). Test files end in `.test.js`; a root `package.json` with `"type": "module"` (no dependencies) lets Node load the ES modules.

### D-015 · ✅ · Dev hosting: GitHub Pages
No extra account needed. Move to Cloudflare later if the multiplayer backend goes there.

### D-016 · ⏸ · Multiplayer backend
Deferred to M16. Leaning towards Cloudflare Durable Objects (one object per match, alarms for ticks).

### D-017 · ✅ · Map tooling: Python scripts in `/tools`
`validate_map.py` (checks every map and scenario, writes preview SVGs) and `build_docs.py` (generates `docs/maps/<mapId>/<scenarioId>.md`), sharing `maplib.py`. Dev-only; the game never runs them. Run both after any change to the map data. They can be ported to JS later if Python becomes inconvenient.

### D-018 · ✅ · Project name: Restless Crowns (chosen by the user, 2026-12-26)
- Shown in the page title and on the new-game screen. The scenarios are called "Europe, 1200" and "All Europe, 1200 (draft)", without the game's name. The repository, the web address and the keys under which browsers keep saves and settings stay `medieval`, so nothing is lost.
- **Before it goes public:** search Steam, itch.io, BoardGameGeek, the app stores and the EU trademark register by hand (`docs/reviews/name.md`).

Earlier candidates, never used: **Crowns in Contest**, **Banners of 1200**, **Iron Crowns**, **Dominium**, **Fief & Fealty**. Check that the name and domain are free before deciding.
- **Names looked up (2026-12-26):** `docs/reviews/name.md`. 

### D-019 · ✅ · Multiple maps and scenarios are supported from the start
Each map is a folder `map/<mapId>/` containing `map.json` (static geography) and any number of `scenario-<id>.json` files (owners, forts, realms, characters). State and saves record `mapId` + `scenarioId`. The engine and bots never reference specific province, realm or culture ids (rules in `CLAUDE.md`). This costs almost nothing now and makes new content mostly data work:
- new scenario on an existing map (e.g. 1066): a few evenings;
- new region with existing cultures: 1–2 weeks;
- new region with new cultures: 2–4 weeks;
- random-map generator: a bigger one-off feature (v2).

### D-020 · ✅ · Content roadmap for maps
v1 ships with Europe 1200 only. Next: a 1066 scenario on the same map (cheapest). Later: a new region and a random-map mode (v2), which would add the most replay value.

### D-021 · ✅ · Terrain, climate & weather system
One data file, `engine/data/terrain.json`, defines everything terrain does: movement and combat per unit class, charge limits, defender bonus, production multipliers and allowed main resources, features (river / coastal / rich), climate zones from latitude, seasonal weather by terrain, supply, fort and ram modifiers, construction cost, vision, levy pools. The engine and `tools/maplib.py` both read it; `docs/terrain-tables.md` is generated from it with worked examples from the real map. Production is derived, never stored in `map.json`. Design: GDD §5a.

### D-022 · ✅ · Attrition scale
Rates are per game hour, so they must be small. Weather attrition targets for one winter week outside own territory: plains ~15%, hills ~30%, steppe ~40%, mountains ~55%. Over-supply: 0.05% per hour per unit over the limit. The earlier values (1–2% per hour) would have destroyed armies within a day.

### D-023 · ✅ · Siege engines can be built on site
A besieging army with a commander or 2+ Men-at-Arms can build Rams and Trebuchets at the siege, if the realm owns a Siege Workshop of the matching level somewhere (know-how, D-039). Timber cost and time depend on terrain. Reason: at their speed, hauled trebuchets would need 15–20 game days to cross a large region, which would make distant sieges impossible.

### D-024 · ✅ · Map consistency fixes
Brandenburg: marsh/grain → forest/timber. Prussia: forest → marsh. These were the only provinces whose main resource didn't fit the new terrain rules (validator check).
Asymmetry fixes (D-025 check): Upper Hungary (Kassa) iron → gold (the medieval mining towns of Upper Hungary), Transdanubia grain → horses, Lesser Poland gold → grain (the loess lands around Kraków and Sandomierz). Before this, Hungary was self-sufficient and Poland had nothing to offer.

### D-025 · ✅ · Asymmetric by design: no realm stands alone (all maps)
Location gives every realm built-in strengths and weaknesses through terrain, resources and climate. This is deliberate and a core pillar. Rules, enforced by `tools/validate_map.py` for every scenario: each realm has ≥ 1 deficit (< 0.75 × map average per province) and ≥ 1 surplus (> 1.3), at most 3 surpluses, and each deficit should have ≥ 2 possible suppliers. Generated scenario docs show every realm's profile; bots use the same profile. Overall power is balanced through treasury, morale and difficulty, and verified with bot-vs-bot tests. Asymmetry is not imbalance.

### D-026 · ✅ · Alliances: max size per scenario, one alliance per realm
`diplomacy.maxAllianceSize` in each scenario; default max(2, ⌊major realms ÷ 3⌋) = 3 on Europe 1200. Benefits: shared vision, military access with friendly supply, joint battles, trade, shared victory. Obligations: defensive calls to arms. Leaving takes 24 h notice; oath-breaking is penalised. Truce of 72 h after an alliance ends or peace is signed.

### D-027 · ✅ · Trade only between allies
No global market and no trade with neutrals or enemies. Trade uses a land route through own and allied land, or a sea route between coastal provinces. It has delivery time and carriage loss (5% per 500 km, max 25%), and is suspended when the route is cut. The engine suggests a fair rate from map scarcity.

### D-028 · ✅ · Trust score
A public score from 0 to 100 (start 50, adjusted by affinity). Raised by keeping obligations, lowered by declining defensive calls, separate peace and oath-breaking. It drives bot decisions and is visible to humans.

### D-029 · ✅ · Victory: alliances win more naturally than solo realms
Solo early win at 50% of VP. Alliance early win at 60% combined, only if the alliance is ≥ 4 game days old and every member holds ≥ 10%. Year end: the alliance or solo realm with the most VP wins. Solo play is possible but hard by design (time, resources, and coalitions forming against the leader).

### D-030 · ✅ · Bot diplomacy and balance of power
Bots score potential allies on complementarity, common enemies, trade-route feasibility, affinity, trust, border competition and leader avoidance, weighted by personality (`engine/data/bot_personalities.json`). Above 35% of VP held by one realm or alliance, the other bots lean toward a coalition against it. Bots choose army composition and campaign timing from terrain and climate.

### D-031 · ✅ · Historical affinities per scenario
Small biases from −3 to +3 between realms (e.g. France–Hohenstaufen +2, Hohenstaufen–Welf −3), set in the scenario file with a stated reason. They nudge bots and starting trust; they never force alliances.

### D-032 · ✅ · Milestones renumbered
New M10 "Diplomacy, alliances & trade" inserted before Bots. Bots are now M11, release M12, v1.5 M13–M15, multiplayer prototype M16.

### D-033 · ✅ · Buildings data in `engine/data/buildings.json`
One file defines slots, building costs, growth, effects, placement, upkeep, unit requirements, fort ladder, capture options, raiding and landmarks. `docs/buildings-tables.md` is generated from it with payback numbers from the real map. Design: GDD §7.

### D-034 · ✅ · Building slots by terrain
Plains 5, steppe/forest/hills 4, marsh/mountains 3; +1 each for river, coast, rich city and capital (3–8 on Europe 1200). One slot per building type; forts and roads use none. Reason: before this, every realm could fully build every province within 5–8 game days, so building was no longer a decision.

### D-035 · ✅ · Placement follows terrain; costs calibrated by payback
Extraction buildings only where the terrain is at least average for that resource, or it is the main resource. This fixed Upper Lorraine (forest iron) and the mountain timber provinces, which the old "forest only / hills only" rules blocked. Costs grow ×1.6 per level, time ×1.4. Level-1 payback is ~36 game hours in suited provinces (L2 ~58, L3 ~92); the validator warns below 12 h.

### D-036 · ✅ · Fort victory points only for scenario strongholds
Each scenario lists its strongholds (Europe 1200: the 13 provinces starting with fort level 3+). Building new forts never adds VP, so the VP total is fixed and the victory thresholds can't be inflated by building Stone Keeps everywhere.

### D-037 · ✅ · Upkeep for military/trade buildings and forts
0.3–0.5 gold per hour per level; forts 0.2 / 0.5 / 1.2 / 3.0. Starting upkeep is 7–23% of gold income (validator warns above 25%). Unpaid upkeep: forts decay and recruitment stops.

### D-038 · ✅ · Port and Trading Post
Sea trade must start and end at a Port (coast only). Trading Posts on a route cut its carriage loss by 15% per level, up to −60%. These give trade its own buildings and make coastal provinces matter.

### D-039 · ✅ · Recruitment and construction rules
Units are recruited in the province that has the required building, one queue per province. One construction per province (3 queued); 75% refund on cancel; no construction under siege, with an enemy army present, or within 24 h of being pillaged. Winter build time is longer, scaled by climate.

### D-040 · ✅ · Capture options and raiding
On capture: occupy, pillage (25% loot, −1 building level) or raze (40% loot, all buildings and 1 fort level lost, trust −5). Armies not besieging can raid an enemy province's countryside for loot, at the cost of the province's production and buildings.

### D-041 · ✅ · Horse resource value lowered from 20 to 10
At 20, Horse Pastures on the Great Plain paid back in 4 h. Every plains and steppe province now produces some horses, so they are less scarce than the GDD v0.3 formula assumed. The values live in `engine/data/economy.json`.

### D-042 · ✅ · Culture landmarks in v1.5
One unique capital building per culture group (e.g. Theodosian Walls, Gothic Cathedral, Arsenal, Kremlin). The specification is in `buildings.json` and is not used in v1.

### D-043 · ✅ · Units and balance targets are data; a reference simulator is the judge
`engine/data/units.json` (stats, prices, upkeep, combat constants, unique units) and `engine/data/balance_targets.json` (29 targets with rationale and reference sources). `tools/combat_sim.py` implements GDD §10 exactly and runs every target over 100 seeds; `tools/tune_units.py` searches stats within identity bounds; `docs/units-tables.md` is generated. The M2 JS simulator must match the Python one (within 2%).

### D-044 · ✅ · Combat stat scale ×10
All HP/attack/armour/bonus values are ×10 (minimum hit 10, fort HP 4,000 × level). The subtractive armour formula gives identical results at any scale, but one point is now a 1–3% change instead of 10–30%. With the old small integers, 27 of 62 single ±1 changes broke a target; now 3 of 62.

### D-045 · ✅ · Unit prices ×15 and professional upkeep 0.3% of value per hour
Before this, the Hohenstaufen Empire could buy 32 Knights per day and upkeep was undefined. Now an average professional company is worth ~1,770; a war army of 2 per province costs 35–50% of income in upkeep and takes 5–7 game days to rebuild. Upkeep is half the price per season (between CK3 and Medieval II), paid 70% gold / 30% grain. Levies cost 1 grain per hour plus the production penalty.

### D-046 · ✅ · Screening rule rewards combined arms
In melee, while ≥ 30% of a side is melee units, its ranged units and engines are hit with weight 0.3. Without it, mixed armies were no better than single-type ones (1.03–1.06); now median 1.2.

### D-047 · ✅ · Manpower base lowered from 10 to 2 per province per hour
At 10, manpower never constrained anything (25 Men-at-Arms per day for the HRE). At 2 it is about one company per province every ~2 days, close to the gold-limited rate. That makes manpower the next limit once trade or loot adds gold.

### D-048 · ✅ · Fort walls before a breach
Non-siege attackers deal ×0.57 / 0.33 / 0.19 / 0.11 at fort levels 1–4 until the walls are breached. Earlier, a garrison in a Motte-and-Bailey lost to an equal-cost assault (0.33); now it trades ~4.5× better.

### D-049 · ✅ · Unique units as changes from their base unit, priced by simulation
Defined with `delta`/`set` so they follow rebalancing. Their absolute stats had made Chevaliers weaker than ordinary Knights after tuning. Professional uniques are priced so their median efficiency equals the base unit's (all within ~10%). Levy uniques share the levy slot and are capped at +20% strength per company; Longbowmen were cut from +36% to +12%.

### D-050 · ✅ · Five targets corrected with reference data
Knights vs crossbows from 1.2–1.5 to 0.9–1.3 (CK3: crossbows counter heavy cavalry); Men-at-Arms vs light cavalry up to 1.7 (AoE2: Man-at-Arms strong vs scout cavalry); Men-at-Arms vs spears up to 2.1 and knights vs Men-at-Arms up to 1.25 (both pulled against the no-trap-unit rule); battle length "median 4–6, each 3–8" (ranged fights are short). New target O1: every core unit's overall efficiency is 0.85–1.2 (it caught crossbows as a trap unit at 0.66 and levy spears as the best buy at 1.34).

### D-051 · ✅ · Commanders and ransom
±5.2% damage per martial point from 5 (tuned so martial 8 vs 5 gives 1.15–1.3). Ransom defaults to 400 gold × martial, about one Knight company for a martial-7 commander.

### D-052 · ✅ · Starting treasury scaled to the new prices
Default gold 2,000, grain 600, timber 500, iron 250, horses 50 (France 2,600, Welf 2,400, Byzantium 2,800, Venice 3,500 + 800 timber). That's enough for about one professional company plus first buildings.

### D-053 · ✅ · How to change balance
Edit `units.json` → `python3 tools/combat_sim.py` → all targets pass → `python3 tools/build_docs.py`. Change balance-critical stats (`units-tables.md` §8) in steps of 3% or less. Changing a target needs a DECISIONS entry with the reason.

### D-054 · ✅ · Roadmap priorities (GDD §23)
v1: battle forecast, core standing orders, Evening format, basic notifications. v1.5: advisor, replays and reports. Multiplayer: Blitz/Classic formats, vacation mode and drop-in seats, push notifications. v2: the 1240 Mongol Invasion scenario first, then naval, mercenaries, random maps and modding. Reason: tackle the genre's most common complaints (pay-to-win, waiting, dropouts, snowballing, opaque outcomes) with features our deterministic, data-driven engine makes cheap.

### D-055 · ✅ · Battle forecast uses the real engine
The forecast runs the actual combat code with randomness off; there is never a separate "estimate" formula that could disagree with real battles. It shows only what the attacker can see (fog of war applies to unknown enemy armies).

### D-056 · ✅ · Standing orders
Conditional orders stored as data and evaluated during `advanceTo`. Core set in v1: retreat if attacked by a stronger army, siege stance on arrival, levies around harvest and winter, recruitment pause above an upkeep share. They exist so check-in play (especially on a phone or in multiplayer) isn't punished by bad timing.

### D-057 · ✅ · Match formats
Evening (single-player x168/x336), Blitz (multiplayer x10, ~3 real days), Classic (multiplayer x1, ~4 weeks). Same content and balance at every speed; only `GAME_SPEED` differs.

### D-058 · ✅ · Vacation mode and drop-in seats
Any realm can be run by a bot with a chosen personality. In multiplayer, a leaving player's realm goes to a bot, and a new player can claim a bot-held seat mid-match. This prevents dead nations, a common complaint in long multiplayer strategy matches.

### D-059 · ✅ · Monetisation rules
Never sell anything that affects a match (resources, speed-ups, units, stats, slots). Allowed: a one-time purchase or free base game, scenario/region packs, cosmetics, an optional supporter pass. Packs add new scenarios, not stronger options.

### D-060 · ✅ · Modding as a long-term goal
Because maps, scenarios, units, buildings and events are data with validators and a simulator, the same tools can be published for modders. Keep data formats documented and versioned (`schemaVersion`) with that in mind.

### D-061 · ✅ · Draft province shapes generated from seeds on a simplified coastline
`tools/build_shapes.py` turns `map/<id>/shapes_src.json` into polygons in `map.json`: land pixels go to the nearest seed (province seats plus extra seeds spread over each province's historical territory; off-map seeds for Iberia, Italy, Britain, Scandinavia, Baltic lands, Rus, the Pontic steppe, Anatolia and Provence/Savoy). Uses only numpy/scipy/matplotlib. Europe 1200: 69 provinces, ~2,000 vertices, 34 KB. Every land/pass link is a shared border and vice versa (0 mismatches). Refinement happens in the M3 editor.

### D-062 · ✅ · Geography decides province links
Drawing real shapes showed where the hand-made neighbour list was wrong. **Removed:** Moravia–Lesser Poland, Thuringia–Brandenburg, Zara–Bosnia, Great Plain–Vidin. **Added (land):** Franconia–Westphalia, Bavaria–Styria, Meissen–Saxony, Meissen–Greater Poland, Meissen–Franconia, Westphalia–Brabant, Rügen–Holstein, Greater Poland–Masovia, Esztergom–Upper Hungary, Great Plain–Serbia, Great Plain–Cumania, Ohrid–Thessaly, Epirus–Hellas & Morea, Carinthia–Croatia, Holstein–Pomerania. **Added (pass):** Bavaria–Carinthia, Tyrol–Venice, Tyrol–Lombardy, Lesser Poland–Upper Hungary (Nyitra), Silesia–Nyitra. **Added (strait):** Zealand–Schleswig (Little Belt; Funen belongs to Zealand). Lesser Poland–Greater Poland is kept. Asymmetry, buildings and balance checks still pass.

### D-063 · ✅ · Dev build served by GitHub Pages from `main`, repository root
Settings → Pages → "Deploy from a branch", branch `main`, folder `/ (root)`. `index.html` sits at the repo root; `.nojekyll` makes Pages serve every file as-is. No build step: the game is plain ES modules. **Repository made public (2026-12-20, Vlad):** GitHub Pages for private repositories needs a paid plan, so the repository is public instead of paying for Pro or moving to Cloudflare Pages early. Accepted consequence: commit author emails in the history are visible.

### D-064 · ✅ · Continuous integration on GitHub Actions
`.github/workflows/ci.yml` runs on every push and pull request: `npm test`, `python3 tools/validate_map.py`, and a check that `tools/build_docs.py` leaves `docs/` unchanged (generated docs are up to date). Reason: development happens on a phone, so the green tick or red cross next to each commit on GitHub is the easiest way to see that tests pass. No dependencies are installed.

### D-065 · ✅ · Layout switch: viewport width decides the layout, input type decides hover vs tap
`ui/layout.js` → `pickLayout({width, finePointer})`: PC layout at ≥ 900 CSS px, mobile layout below. The pointer type (mouse / touch) is reported separately. Reason: a phone browser in "desktop mode" reports a ~980 px viewport with a touch pointer and must get the PC layout (CLAUDE.md); interactions then still need tap equivalents for every hover.

### D-066 · ✅ · Engine core shape (M1, 2026-12-20)
- **Rules are passed in, not imported.** `createEngine(rules)` returns `{createState, advanceTo(state, time), applyOrder(state, order, time)}`; `rules` comes from `buildRules()` over the parsed `/engine/data` files. The host loads the JSON (`host/loadRules.js`: `fetch` in the browser, `fs` in Node). Reason: the engine does no I/O, runs unchanged in browser / Node / Workers, and tests can inject fixture data (the M3 5-province map).
- **Game time is integer game milliseconds since the match start** (time 0 = day 1, 00:00). Integers keep catch-up exact; unit conversions are in `engine/time.js`.
- **Clock constants live in a new data file `engine/data/time.json`:** economy tick 10 min, combat round 60 min, single-player speed presets x168 / x336 and the debug maximum x5000 (GDD §4).
- **`applyOrder` returns `{state, ok, ref | code + reason}`.** The state is advanced to `time` first, so it comes back advanced even when the order is rejected. Rejections are not written to `state.events` (a client could spam them). Checks, in order: envelope shape (exact keys, sizes) → known type → known, active player → order id not used before by that player → payload schema (strict, no extra keys) → the handler's game rules.
- **`time` is the host/server time; `issuedAt` is only the client's claim** and never moves the clock.
- **Order of resolution:** everything due at or before `time`, in time order; at equal times scheduled events (in creation order) come before the economy tick. An event scheduled for "now" by an order resolves in the same call.
- **RNG:** cyrb128 hash of `"<gameSeed>|<eventId>"` seeding sfc32 (`engine/rng.js`). `eventId` is always engine-assigned (`sch_12`, `tick_5`, `ord_3`, plus a label), never a player-chosen value such as `orderId`, so players cannot pick ids that give good rolls. The `gameSeed` is not in the event log and must never be sent to clients in multiplayer.
- **Immutability:** each call works on one private copy (structured clone); logged events are frozen records shared between versions, so the log isn't copied deeply on every call.
- **Accepted orders are remembered** (`state.appliedOrders["<playerId>/<orderId>"]`) so a resent order cannot apply twice. The local host keeps a journal of accepted orders with their times, enough to replay a match (X6).
- **M1 ships no gameplay order types.** The framework is tested with fixture orders in `tests/fixtures/testOrders.js`, passed to `createEngine` as extensions. Real orders are added to `engine/orders/index.js` from M3/M4 on.

### D-067 · ✅ · Combat engine and simulator (M2, 2026-12-20)
- **Final combat constants (unchanged by M2, all 29 targets pass in Python and JS):** `COMBAT_SCALE` = **2.573**, minimum hit 10, retreat at 30% HP, charge cancelled by ≥ 25% spears, screening weight 0.3 at ≥ 30% melee units, fort walls 0.33^(level/2), commander ±5.2% per martial point from 5, random ×0.9–1.1 per side per phase.
- **Cost-value weights (`economy.json` → `resourceValue`):** gold 1, grain 1, timber 1, iron 2, horses 10, manpower 0.1. Levies use their `balanceValue` (spears 900, bowmen 975) only in equal-cost tests.
- **Exact parity, not "within 2%".** `engine/combat.js` repeats `combat_sim.py`'s formulas in the same order, and the dev tools carry a CPython-compatible Mersenne Twister (`tools/pyrandom.js`), so seed *s* in JS is the same battle as `random.Random(s)` in Python. The parity test requires every battle and target to match to 1e-9 (in practice 1e-16). Reason: with different random generators the 100-seed medians drift ±3% per target from seed noise alone, so a 2% check would be flaky. The reference numbers are generated into `tests/fixtures/combat_reference.json` by `tools/build_combat_reference.py` (run by `build_docs.py`; CI checks it is up to date).
- **Game randomness stays `engine/rng.js`:** one stream per battle round, `seed(gameSeed, "<battleId>/r<round>")`, so catch-up gives the same battle. All 29 targets also pass with the game RNG (the simulator can switch to it).
- **Neutral commanders in the targets.** The simulator gives both sides martial 5 (×1.0), as `combat_sim.py` does. In the game a side without a commander deals ×0.9 (`noCommanderPenalty`).
- **Magic numbers moved into data, results unchanged:** non-siege damage to walls by fort level (`units.json` → `combat.fort.nonSiegeDamageByLevel`, was hard-coded `{3: 0.5, 4: 0.25}` in Python), the six core field units (`balance_targets.json` → `coreField`), and rams are recognised by tags (Siege without Ranged), not by id.
- **Battle API:** `createBattle` / `fightRound` (one game hour) / `simulateBattle` / `battleSummary` / `battleResolvedPayload` in `engine/combat.js`; plain-JSON battle objects with per-round data (charge, damage dealt, HP share, units left). A side below its retreat share loses; if both fall below in the same round there is no winner. River adds `features.river.defenderBonusAdd` to the terrain defender bonus.
- **Not used yet (later milestones):** `fortArmorBonus` (Naffatun, M7 sieges), `moraleLossMultiplier` (Teutonic Knights, M4 morale), `attritionMultiplier` (Druzhina, M6 supply), `capitalOnly` / `maxCount` (Varangian Guard, M5 recruitment). `combat_sim.py` ignores them too, so no target depends on them.

### D-068 · ✅ · Development moves to a PC (2026-12-20, Vlad)
Development now happens on a PC instead of an Android phone. Consequences:
- Local tools are fine: `npm test`, `npm run headless`, the Python tools and a local `python3 -m http.server` (CLAUDE.md, "Running it locally").
- The mobile layout is tested with browser device emulation, plus a real phone at least once per milestone that changes the UI. The game itself is unchanged: PC first, mobile supported (D-065 still holds, since players use phones in "desktop mode" too).
- Still no npm dependencies and no build step (D-014), and CI stays (D-064): the reasons are now simplicity and a visible check on every commit, not the phone.
- Every report ends with links to the dev build and the dev tools (CLAUDE.md, "Links").

### D-069 · ✅ · Loading a map + scenario into a match (M3 engine part, 2026-12-20)
- **The engine is bound to one world.** `buildWorld(rules, mapJson, scenarioJson)` (`engine/world.js`) checks that the map, the scenario and the rules fit together (ids, terrain / resource / feature / link vocabularies from the data files, mirrored links, owners, exactly one capital per realm, fort levels, units, start buildings, morale, wars) and returns a frozen world. `createEngine(rules, { world })` then refuses any state whose `mapId` / `scenarioId` differ. The deeper design checks (asymmetry, payback, polygons) stay in `tools/validate_map.py`. Reason: later systems (movement, supply, victory) need the map inside `advanceTo`, whose signature is fixed; one engine per match is cheap and matches "one Durable Object per match".
- **Two `createGame`s, one pure.** `engine.createGame({gameSeed, players})` (`engine/game.js`) builds the initial state with no I/O. The host's `createGame(mapId, scenarioId, seed, {players})` (`host/loadGame.js`) reads `map/<mapId>/map.json` + `scenario-<scenarioId>.json` (fetch in the browser, fs in Node), builds the world and the engine, and returns `{engine, world, state}`. Map and scenario ids must be plain ids, never paths.
- **Static stays in the world, dynamic goes into state (rule 6).** Realm names, colours, cultures, bot personalities, terrain, neighbours, strongholds and victory rules are read from the world. State holds:
  - `realms[id]`: `{id, status, capital, rulerId, resources}`. Treasury = scenario defaults merged with the realm's `startResources`.
  - `provinces[id]`: `{id, owner, fortLevel, fortHp, buildings, morale}`. `fortHp` starts at full (`fortHp()` from `combat.js`); the capital gets `defaults.startBuildings.capital`; morale = realm override → realm `startMorale` → scenario default.
  - `characters[id]` (`char_<n>`): rulers and commanders, `{id, realmId, role, name, age, martial, traits, status: "free", location: capital, armyId: null}`.
  - `armies[id]` (`army_<n>`): each realm's start army (`defaults.startArmy` + `startArmyExtra`) at its capital, and each minor's garrison (its own list or `default`) in its province: `{id, owner, location, units: {unitId: count}, commanderId: null, role: "field" | "garrison"}`. Unit counts are continuous, as in the combat engine.
  - `relations["a|b"]` (pair ids sorted): `{status: "war", since}` for each starting war; peace is not stored. A `WarDeclared` event (`cause: "scenario"`) is logged per starting war.
- **Minors are realms too.** Each `minor_*` owner gets a realm entry (`capital: null`, `rulerId: null`, empty treasury) and, in the world, `minor: true` and a name made from its provinces' names. They get no player.
- **Players:** the caller lists human players `{id, realmId}`; every other major realm gets a bot player `bot_<realmId>`. A realm can't have two players and minors can't have any.
- **Schema v2** (adds `relations`), with the first migration `storage/migrations/v1_to_v2.js` and `migrate()` in `storage/migrations/index.js`. The pinned headless fingerprint changed with it.
- **Test map:** `tests/fixtures/maps/tiny/` (5 provinces, 2 realms, 1 minor, all three link kinds, no polygons; scenario `duel`). Engine tests use it, never Europe. `validate_map.py --root tests/fixtures/maps` checks it in CI (no previews are written for fixture maps).
- **Closed 2026-12-26 (D-214):** 1: commanders get names and traits (M8). 2: commanders are assigned in play. 3: kept, France starts with the unit its scenario names. 4: alliances came with M10. *Noted then:*
  1. Generated commanders (`generated: true`) start with `name: null`, `age: null`, `traits: []`; M8 adds the name generator and random traits. Alternative: generate them now with placeholder data.
  2. Start armies have no commander (`commanderId: null`, so they fight at −10% until assigned). Alternative: the first commander leads the start army.
  3. `startArmyExtra` uses the unit ids as written (e.g. France gets `knights`, not its unique Chevaliers). Alternative: swap in the culture's unique unit where one `replaces` the base unit.
  4. `diplomacy.startingAlliances` must be empty until M10 (the engine refuses a scenario that has one rather than ignoring it).

### D-070 · ✅ · Shared-border province shapes and the SVG map renderer (M3, 2026-12-20)
- **Neighbouring provinces share exact vertices.** `tools/build_shapes.py` used to simplify each province outline on its own, so the two sides of a border came out slightly different (only 74 of 154 bordering pairs shared an exact edge): thin gaps and overlaps that show when zoomed in, points that belong to no province or to two, and no way to tell a realm border from a coast. The tool now traces every border once along pixel edges, splits it at junctions (3+ regions, or a diagonal touch), smooths and simplifies each piece once (Douglas–Peucker, 0.8 px in equal-scale pixel units, the old 0.02°), and builds both neighbours from the same pieces. It also reports the result: Europe 1200 has 159 province pairs with a shared border, 0 mismatches with the pixel adjacency, and no edge used by 3+ regions. Shapes look the same; vertices went from 1,980 to 1,201 (34 KB → 20 KB). Supersedes the size figures in D-061.
- **Stray fragments are cleaned up before tracing.** A detached piece of a region smaller than 12 px that touches other land (a nearest-seed artefact, e.g. a few pixels of Zara on the Italian coast) joins the land it touches most. Pieces surrounded by sea are islands and stay (Zealand, Rügen, Constantinople keep theirs).
- **Known tiny touch:** Great Plain and Vidin share about one pixel of border without a link (D-062 removed that link). Below `MIN_TOUCH` (3 px) it doesn't count as adjacency; the test allows it.
- **Renderer structure** (`ui/map/`): `projection.js` (the same equal-scale projection as `build_shapes.py`, frame from `background.frame` or the provinces' extent), `geometry.js` (paths, even-odd point-in-polygon hit-testing, borders from shared edges, label points), `mapSvg.js` (SVG markup as a string: pure and tested in Node) and `mapView.js` (puts it on the page; pointer input → province id). Province shapes are defined once in `<defs>` and drawn with `<use>` for the fill, the terrain hint and the hover/selection outline.
- **Hit-testing comes from the polygons, not from the element under the pointer:** screen point → SVG coordinates (`getScreenCTM`) → lon/lat → point-in-polygon. Same code for mouse and touch, and it keeps working once pan and zoom transform the map. A press that moves more than 8 px is a drag, not a click or tap.
- **Look:** sea and off-map land in muted parchment tones; provinces in their realm's colour mixed 50/50 with parchment (minors neutral); terrain hints as faint ink marks (trees, hill arcs, peaks, reeds, grass; plains none; unknown terrains none); realm borders solid ink, borders inside a realm dashed, coast with a shaded edge; seat dots, ringed capitals, names sized by province area; a faint paper grain. Only realm colours come from data; a colour that isn't `#rrggbb` falls back to neutral, and all text is escaped.
- **The map draws a view, not the state:** `mountMap(..., { view })` and `update(view)` read only owners and capitals. Today the view is the full state; from M9 it is `visibleState(state, playerId)`.
- **Dev page:** `index.html` now opens the Europe 1200 map full-window under a top bar with the clock (`?map=` and `?scenario=` pick another; `?debug=1` shows province ids). All realms are bots until the new-game screen (M12). The status bar names the province under the mouse or the one selected.
- **Closed 2026-12-26 (D-214):** map zoom and labels came with the later M3 items; the look waits for the phone check like everything else on a phone. *Noted then:* the colours and terrain marks are a first pass, to be judged on a real screen. Labels at full zoom-out are small (7.5–13 units) and overlap in dense areas; hiding labels by zoom level belongs with pan and zoom, the next M3 item.

### D-071 · ✅ · Map pan and zoom on PC (M3, 2026-12-20)
- **The camera is the SVG viewBox.** `ui/map/camera.js` (pure, tested in Node) holds the centre and a zoom from 1 (whole map fits) to 12 (the smallest provinces fill much of a PC screen). It keeps the view on the map: along each axis the view stays inside the map, or is centred when the whole map fits that way. Changing the viewBox lets the browser do the scaling, and hit-testing keeps working unchanged (screen → `getScreenCTM` → map → polygon).
- **Controls (PC):**
  - drag with the left mouse button to pan; a press that moves less than 8 px is still a click that selects;
  - the mouse wheel zooms around the pointer, which stays over the same spot (trackpad pinch arrives as ctrl + wheel and works too);
  - hold WASD or the arrow keys to pan at 700 px/s, with diagonals normalised;
  - `+` / `−` zoom ×1.5 around the centre, and `Home` shows the whole map. Keys are ignored in text fields and with Ctrl/Cmd/Alt, so browser zoom still works;
  - +, − and whole-map buttons sit at the bottom right (44 px in the mobile layout).

  One-finger drag also pans on touch screens; pinch-zoom came next (D-072).
- **Constant sizes on screen.**
  - Borders, coast and outlines use non-scaling strokes. The shared shape paths carry it, because `vector-effect` doesn't pass through `<use>`.
  - City markers, terrain marks (via `patternTransform`) and the label halo are resized whenever the zoom changes, not on every pan.
  - The paper grain moved from an SVG filter to a fixed CSS overlay. The filter would be redrawn on every pan frame.
- **Labels by zoom** (`ui/map/labels.js`): names stay 10–15 px on screen, and a name shows only once it fits inside its province on screen. That's 52 of 69 names at full view on a 1440×900 window and all 69 when zoomed in, with no pile-ups (replaces the fixed sizes of D-070).
- **Measured:** wheel zoom runs at about 22 ms per frame in headless Chromium (software rendering, 1440×900); a GPU browser should do better. To be checked on a mid-range phone in M12.
- **Closed 2026-12-26 (D-214):** the tooltip is D-074; the speeds stay, nothing in play asked for a change. *Noted then:* pan speed, zoom step and maximum zoom are first guesses, to be tuned by feel. The hover tooltip (the rest of this M3 item) is not done yet.

### D-072 · 🟡 · Map pinch-zoom on touch screens (M3, 2026-12-20)
- **Gestures in a pure module** (`ui/map/gestures.js`, tested in Node). It turns pointer events into four gestures: tap, pan, pinch and end. `ui/map/mapView.js` only maps them to the camera. Mouse, pen and touch share one path (Pointer Events), so the PC controls of D-071 are unchanged.
- **Two fingers zoom and pan together** (`pinchCamera` in `ui/map/camera.js`):
  - the zoom follows how far the fingers spread;
  - the map spot under the midpoint stays under the midpoint;
  - zoom limits and map edges hold as for the wheel;
  - each step is computed from the camera at the start of the pinch, so a long pinch can't drift.
- **Rules:**
  - A second finger turns any press or one-finger drag into a pinch, and a pinch never ends in a tap (no accidental selection).
  - Lifting one finger hands over to a one-finger pan from where that finger is, at the pinched zoom.
  - A third finger is ignored.
  - A cancelled pointer, or the window losing focus, ends the gesture with no tap.
  - The wheel is ignored while a drag or pinch is under way.
- **One camera update per frame** for drag and pinch (`requestAnimationFrame`). Phones send more touch moves than the map can redraw; wheel, keys and buttons stay immediate.
- The browser's own page zoom stays off on the map (`touch-action: none`, D-071). It still works on the top and bottom bars.
- **Not done:** double-tap to zoom. A tap selects at once, and double-tap would delay every selection by about 300 ms; to be added only if testing on a phone asks for it. The bottom-sheet province panel (the rest of this M3 item) is still to do.
- **Closed 2026-12-26 (D-214):** part of the one phone check before version 1 (D-209). *Noted then:* to be checked by feel on a real phone (the milestone's real-device check).

### D-073 · ✅ · Province info panel (M3, 2026-12-20)
- *Where it sits is replaced by D-106: it floats over the map.*
- **Opens on select** (click or tap), and follows the selection; × or `Esc` closes it and clears the selection. Picking a neighbour in its Borders list selects that province and centres the map on it. It refreshes while the game runs, and only touches the DOM when its content changed.
- **Where it sits** (wireframes `pc-main` / `mobile-main`): in the PC layout a 360 px side panel at the right, with the map shrinking beside it. In the mobile layout a bottom sheet of up to half the height, with the map shrinking above it rather than being covered, so the zoom buttons stay visible. The layout is chosen by `body[data-layout]` (`ui/layout.js`: width and input type).
- **Contents, only what the engine knows today:**
  - header: name, seat, owner (independent minors marked), Capital and Stronghold badges, the id with `?debug=1`;
  - land: terrain, climate, main resource, features, culture;
  - holding: morale, fort level and walls HP of the maximum, buildings;
  - troops here: armies with units and commander, and lords who lead no army;
  - borders: neighbours with owner colour, link kind and km.

  Production, supply limit, levy pool and building slots appear once the engine computes them (M4, M5); the panel says so and never estimates them itself (same rule as the battle forecast).
- **Code.**
  - `ui/panels/provinceInfo.js` is pure, tested in Node. `provinceInfo()` reads the static world, the rules and the visible state (`visibleState` from M9); `provincePanelHtml()` escapes every name and accepts only `#rrggbb` colours.
  - `ui/panels/provincePanel.js` mounts it. `/ui/panels` holds panels shared by both layouts; `/ui/pc` and `/ui/mobile` stay for layout-only pieces.
- **Climate in the engine:** `engine/terrain.js` `climateZone()` mirrors `maplib.climate` (explicit `climate` in `map.json`, else the latitude zones in `terrain.json`). A test checks it against the Python-generated `docs/maps/europe/1200.md` for all 69 provinces. `buildWorld` now keeps each province's `seat` and `climate`, and refuses an unknown explicit climate. The world isn't saved, so no migration.
- **Display names:** terrain, climate, resource, feature, culture and link ids are shown capitalised ("middle_eastern" → "Middle eastern"). There are no display names for them in the data yet; add some there if the ids read badly.
- **Closed 2026-12-26 (D-214):** the tooltip is D-074; the sizes stay; dragging the sheet is not planned for version 1. *Noted then:*
  - The sheet's handle is only a visual cue: dragging it to resize or dismiss is not built yet.
  - Panel width (360 px) and sheet height (half the screen) are first guesses.
  - The PC hover tooltip (the rest of that M3 item) is still to do.

### D-074 · ✅ · PC hover tooltip on the map (M3, 2026-12-20)
- **Content:**
  - the name with Capital and Stronghold marks, then the owner;
  - terrain, main resource and features;
  - morale and fort;
  - the number of companies in the province, or "No troops seen";
  - "Click for details".

  It's built from the same `provinceInfo()` as the panel (`provinceTooltipHtml()`). Everything in it is also in the panel, so touch screens, which have no hover, lose nothing (GDD §21: nothing only on hover). The wireframe's production, levy pool and supply limit lines come with M4/M5, like in the panel.
- **Behaviour** (`ui/pc/tooltip.js`, since D-105 `ui/parts/tooltip.js`):
  - it appears after 200 ms of hovering a province and then switches at once when the mouse moves to another one;
  - it follows the cursor 16 px below-right, flips left or up near the edges, and never leaves the map area (`placeTooltip`, tested in Node);
  - it hides over the sea, while dragging, when the mouse leaves the map, and over the selected province (the panel already shows it);
  - it refreshes while the game runs, touching the DOM only when its content changed;
  - it never takes pointer events, so clicks go to the map.
- **Mouse only:** it follows the map's hover, which only mouse pointers produce. A narrow window with a mouse still gets it.
- **Fix in passing:** a wheel zoom now updates the hovered province. Near the map's edges the view is clamped, so the map can shift under a still cursor.
- **Closed 2026-12-26 (D-214):** tooltips for armies and units exist; the delay stays. *Noted then:* the 200 ms delay and the content are first guesses. Tooltips for armies, units, traits and modifier breakdowns (GDD §21) come with those features.

### D-075 · ✅ · Shapes editor with a local helper (M3, 2026-12-20)
- **Choice (asked, 2026-12-20): a local helper, not a JavaScript port.** `tools/shapes/editor.html` edits `map/<id>/shapes_src.json` on the map. `tools/shapes_server.py` (Python standard library only) serves the repo and, on **Save & rebuild**:
  1. checks the source;
  2. saves the file;
  3. runs the real `tools/build_shapes.py <id> --write`, then `tools/validate_map.py`;
  4. returns the adjacency report.

  There is one copy of the shape algorithm, so there's no parity to maintain. The cost: saving works only locally (run `python3 tools/shapes_server.py`, open http://127.0.0.1:8001/tools/shapes/editor.html). On GitHub Pages the page can view and edit, and **Copy JSON** gives the file text to paste and commit by hand. **Regenerate docs** runs `build_docs.py` before a commit.
- **What can be edited:**
  - extra seeds of a province: move, add, delete;
  - off-map seeds: move, add, delete (each area keeps at least one);
  - coastline points: move, insert on the nearest edge, delete (each polygon keeps at least 3).

  Province seats come from `map.json` (they set distances too) and are not moved here. Coordinates are rounded to 0.01°, as in the files. The editor has undo and redo, M/S/C/D for the tools, and pan and zoom with the game's camera, gestures and projection code.
- **Saved files match the tools' own format:** `indent=1`, no trailing newline, coordinates as floats (`49.0`). An untouched source saves byte for byte; a test checks this for the helper and for the editor's `formatSrc`. A rebuild with no edits leaves every file unchanged; checked with git after an edit and its undo.
- **Safety:** the helper listens on 127.0.0.1 only. It refuses a wrong `Host` header (DNS rebinding), an `Origin` from another page, and non-JSON bodies, so a website can't make it write files. It checks the source with the same rules as the editor (`checkSrc` in `tools/shapes/editModel.js`, `check_src` in Python; a test compares the two). It writes only `shapes_src.json` itself; the tools write the rest as usual. Nothing is committed: review with git.
- **`build_shapes.py --report-json PATH`** writes the report as data (problems, links not touching, touches not linked, shared-border counts) for the editor. The text output is unchanged.
- **Tests:** `tests/tools/shapesEditModel.test.js` covers the edits, the checks, the real sources and the file format. `tests/tools/shapesServer.test.js` covers the helper's `--check` against JS, the save format, and the API refusals. The tests never run a real rebuild: CI has no scipy, and it would rewrite map files. The real rebuild was checked by hand in Chromium.
- **Closed 2026-12-26 (D-214):** a tool for the developer only; kept as it is. *Noted then:*
  - The page is crowded at full zoom on a phone (zoom in to edit); it's a PC dev tool first.
  - There's no live preview between rebuilds (a rebuild takes about 10 s).
  - Adding or renaming land polygons and off-map areas still means editing the file.

### D-076 · ✅ · New regions extend the Europe map, after v1 is playable (2026-12-20)
- **Choice (asked, 2026-12-20):** England / the British Isles, Iberia and the Rus principalities (or their c. 1200 counterparts) will be added by **growing `map/europe`**, not as separate region maps. One map keeps the cross-region wars and trade; separate maps stay possible for other eras or random maps.
- **When:** parked until the game is playable (after M12). v1 keeps the current map (D-002: 69 provinces, 73 since D-078) and playable cultures (D-003).
- **What it will take (no engine changes expected):** a wider shapes frame and coastline; new provinces with links (England needs a strait while there are no ships; Iberia needs southern France first; Rus joins Galicia and Cumania); new scenario realms re-checked for asymmetry, victory points and difficulty; DECISIONS entries for any newly playable culture.

### D-077 · ✅ · Real coastline from Natural Earth (M3, 2026-12-20)
- **Choice (asked, 2026-12-20):** the hand-drawn coastline (247 points for the whole map) is replaced by real data: **Natural Earth 1:10m land**, v5.1.2, public domain. `tools/import_coast.py <mapId> [--write]` downloads it once (pinned URL, checked by SHA-256, cached outside the repo; `--source FILE` to use a local copy), then:
  1. keeps the land polygons that reach the map frame and drops islands under 100 km² (`--min-island-km2`);
  2. simplifies them (Douglas-Peucker, 0.012° ≈ 1.3 km, `--tolerance`);
  3. cuts them to the frame and rounds to 0.01°, like the editor.

  It rewrites only `land` (and a new `coastSource` record) in `shapes_src.json`, in the editor's file format; seeds and off-map areas stay. Names: `mainland`, the old name when an old polygon's middle falls inside (Sicily, Zealand…), else `isle_` + the nearest seat or off-map area. Standard library only.
- **Europe now:** 63 land polygons, about 4,400 coast points; the provinces have 3,845 vertices (was 1,201) and `map.json` is ~290 KB (was ~110 KB).
- **`build_shapes.py`:**
  - The grid is twice as fine (`pixelDeg` 0.0125, ~1.4 km), so the shapes keep the coast's detail. A new scanline fill replaces matplotlib's point-in-polygon test, so a rebuild still takes ~10 s; on the old coastline it gives exactly the same shapes.
  - The pixel thresholds (stray fragments, tiny provinces, `MIN_TOUCH`) scale with the grid, so they keep the same ground sizes.
  - A seat within 2 pixels of the sea gets a little land disc around it (Venice in its lagoon, Zara, Constantinople…), so every city stays inside its own province. The report lists these seats.
- **Fixes the real coast needed** (0 mismatches after): extra seeds for Saxony on the Weser–Elbe coast (Holstein no longer reaches East Frisia), for Scania on Bornholm (it was split with Rügen), and for Dyrrhachium at Avlona (keeps its border with Epirus).
- **Renderer:** a province touching itself across a one-pixel channel is no longer reported as a border (`bordersOf`). The "unlinked border" test measures ground length, not pixels, so it doesn't depend on the grid.
- **Editor:** coast handles show only when at most 400 are on screen (zoom in to edit); a note explains why. The editor's limits rise to 200 land polygons and 20,000 points each. The dashed coast and seed lines now keep their width when zoomed.
- **Not changed:** province ids, seats, links, distances and game rules; the headless fingerprint is the same.
- **Closed 2026-12-26 (D-214):** regional borders came with D-080; the coast and small islands stay as simplifications. *Noted then:*
  - Inland borders are still drawn halfway between seeds, so they look geometric next to the real coast. Real regional boundaries (Natural Earth admin-1) are the next option. *(Done in D-080.)*
  - Lakes aren't shown, small islands under 100 km² are dropped, and the coast is today's (the Low Countries, the Po delta and the Venetian lagoon looked different in 1200).
  - Islands go to the nearest seed; some Aegean and Dalmatian islands may need seeds to land in the right province.

### D-078 · ✅ · Historical review of the Europe 1200 map; four provinces added (M3, 2026-12-20)
- **Why:** before the provinces get real regional borders, the map was checked against the situation around 1200. The findings are in `docs/reviews/europe-1200-history.md` (groups A–E).
- **Names and seats (A, asked):**
  - Prussia has no seat ("—", Truso was long gone); Rügen's seat is Rugard (Arkona fell in 1168).
  - The Welf province "Saxony" is renamed **Brunswick** (the duchy went to the Ascanians in 1180). The id stays `prov_saxony`, since ids are permanent.
  - Upper Hungary's seat is **Abaújvár** (Kassa is first recorded in 1230); Syrmia is renamed **Bács-Syrmia** and keeps Bács.
  - The realm is the **Duchy of Poland** (no crowned king between 1079 and 1295).
  - Istria keeps Pazin, which is right now that Istria isn't Venetian.
- **Land in the wrong province (B, asked):** seed fixes in `shapes_src.json`; key cities are now in the right province. Ancona (a bug from the real coastline), Bologna, Ravenna, Genoa and Turin are off-map Italy; Tours, Poitiers and Limoges are a new off-map area for the Angevin lands; Lyon and Clermont are off-map; Besançon is Swabia; Mainz, Worms, Speyer and Frankfurt are Franconia; Aachen is Rhineland; Passau is Bavaria; Volodymyr and Brest are Galicia; Elbing is Prussia; Corfu is all Epirus. Links changed to match: Swabia–Rhineland removed; Franconia–Lorraine and Masovia–Galicia added.
- **Four provinces added (D, asked):**

  | Province | Seat | Terrain, resource | Owner |
  |---|---|---|---|
  | Magdeburg | Magdeburg | plains, grain, river | HRE (Archbishop Ludolf backed Philip) |
  | Holland | Dordrecht | marsh, gold, river, coastal | minor (County of Holland, Dirk VII); takes in Utrecht |
  | Friuli | Cividale | hills, grain, coastal | minor (Patriarchate of Aquileia) |
  | Mecklenburg | Schwerin | plains, grain, coastal | minor (Obotrite princes) |

  Province ids are new, so old saves are unaffected (there are no saved games of this map yet). Links follow the new shapes: Venice now borders only Verona and Friuli; the passes Venice–Carinthia and Venice–Tyrol, and the links Venice–Istria, Holstein–Brandenburg, Holstein–Rügen, Holstein–Pomerania, Brunswick–Meissen and Westphalia–Brabant are gone. Treviso and Padua are in Verona (the Trevisan March).
- **Owners (C, asked):** **Thuringia → Welf** (Hermann I sided with Otto IV from 1199 to 1204) and **Istria → independent minor** (the March belonged to the Andechs counts). Venice keeps only its lagoon. *(Istria went back to Venice in D-079.)*
- **Kept as simplifications:** Flanders, Champagne and Burgundy stay French (they were vassals, not royal domain); Normandy stays a minor.
- **Closed 2026-12-26 (D-214):** the balance pass was D-079, and the bot matches since (D-160, D-205) judge the realms as a whole. Venice is played by bots only (D-209). *Noted then:*
  - Venice: 1 province, about 21 gold/h, a war army of 2. Its role (rich merchant republic) needs new numbers or another province.
  - The asymmetry check passes but now warns that France, Denmark, Venice and Bulgaria have only one timber supplier (Welf), since the HRE lost Thuringia's forests.
  - Victory points, difficulty ratings and minor garrisons for the new provinces (they use the default garrison).
  - Meissen's resource (silver, so gold) is a factual fix left for the same pass.

### D-079 · ✅ · Balance pass after the four new provinces (2026-12-20)
Follows D-078. Bots don't exist yet (M11), so this pass checks the data: realm profiles (§18a), victory-point shares, the military-economy table (`docs/units-tables.md` §9) and minor garrisons. No headless bot games yet.
- **Istria back to Venice (asked):** with Istria a minor, Venice had one province (about 21 gold/h, a war army of 2) and needed timber. The Welfs were then the only timber supplier for France, Denmark, Venice and Bulgaria. No historically sensible change of one or two provinces in the HRE, Hungary or Poland fixed this (all one- and two-province resource changes were searched). Istria's coastal towns (Pola, Capodistria) were sworn to Venice from the 1140s–1150s, so counting Istria as Venetian is a fair simplification. Venice again has 2 provinces (about 42 gold/h, offers gold and timber), and every deficit has at least 2 suppliers: the validator reports no asymmetry warnings.
- **Meissen: iron → gold:** the Freiberg silver strike (1168). HRE gold rises from 0.61 to 0.69 (still a deficit, so France–HRE stays a natural pair), its iron falls from 2.10 to 1.92 (still its surplus), and Poland becomes a second iron supplier (1.32).
- **Friuli's garrison:** 3 levy spearmen and 1 men-at-arms, like Lorraine (the Patriarch had real forces). Holland and Mecklenburg use the default garrison.
- **Unchanged:** victory points follow the rules (73 provinces, 144 VP in total; every new province is +1, none is a stronghold). Difficulty ratings are unchanged: the Welfs (5 provinces) stay hard, and the HRE (12) stays medium.
- **Tried and dropped:** making Erfurt (Thuringia) and Magdeburg trade cities ("rich") brings the Welfs' upkeep share from 56% to 53%, but lifts the map's gold average so Byzantium loses its gold surplus (1.29 < 1.3).
- **Closed 2026-12-26 (D-214):** judged by the bot matches since (D-160, D-205); starts are confirmed with D-209. *Noted then:*
  - The Welfs' starting army costs 56% of income in upkeep and 7.7 days to rebuild (targets 35–50% and 5–7 days); the HRE is at 52% and 7.2 days. Both were slightly out before D-078 too (53%/7.4 and 52%/7.3). To revisit with the M4 economy and the M11 bot games.
  - Venice and its allies: Venice holds 9 of 144 VP (6%), under the 10% each alliance member needs for an early alliance win. It was the same before D-078.

### D-080 · ✅ · Real regional borders from Natural Earth (M3, 2026-12-21)
- **Why:** with the real coastline (D-077), inland borders drawn halfway between seeds looked geometric. Many of today's regional borders descend from medieval ones (Bohemia's mountain border, the Drava, the Carpathians, Thuringia, Alsace).
- **Data:** Natural Earth 1:10m admin-1 states and provinces, v5.1.2, public domain. `tools/import_regions.py <mapId> [--write]` downloads it once (pinned URL, checked by SHA-256, cached outside the repo; `--source FILE` for a local copy), cuts the units to the frame, simplifies them (0.01°) and drops pieces under 20 km². It writes `map/<mapId>/regions_src.json`, one unit per line so a re-import gives a readable diff. Standard library only.
- **How shapes use it (`build_shapes.py`):** after the nearest-seed step, every unit is looked at as a whole:
  - a unit with **≥ 65%** of its land in one province (or off-map area) goes to it **whole**, so the border follows the unit's real outline;
  - a unit shared more evenly is **split by nearest seed** between the provinces holding ≥ 20% of it, so the old straight lines remain only inside big modern units;
  - a unit holding a province's seat always keeps that province;
  - **`assign`** in `regions_src.json` overrides both: a province id, `offmap:<area>`, or a list of provinces to split it between. The import keeps it.
  - `--units-json PATH` writes each unit's shares and where it went, to choose overrides.
- **Why a hybrid:** Natural Earth's units are uneven. France, Italy, Hungary, Romania, Croatia, Serbia, Bulgaria and Slovenia come in small units (départements, provinces, counties, municipalities) that fit well. Germany (16 Länder), Poland, Greece and Bosnia come in large ones, which have to be split.
- **Hand assignments (196), each for a historical reason:**
  - Salzburg → Bavaria (folded in); Baranya and Pécs → Transdanubia (Hungary proper, not Slavonia); Zeeland → Holland (it touches Flanders, as the disputed Zeeland did); Caraș-Severin → Great Plain (the Hungarian Banat); Mehedinți → Cumania; Koprivnica → Slavonia (the Drava line); the Ústí, Liberec and South Bohemia regions → Bohemia (the Ore Mountains and Bohemian Forest border); Blekinge and Halland → Scania (Danish).
  - Split by hand between the listed provinces: Bavaria (Bavaria, Franconia, Swabia: Augsburg is Swabian), Baden-Württemberg (Swabia, Franconia), Lower Saxony (Brunswick, Westphalia), Rhineland-Palatinate (Rhineland, Franconia, Upper Lorraine: Trier stays with Lorraine), Lubusz (Meissen, Greater Poland, Brandenburg), Bács-Kiskun (Great Plain, Bács-Syrmia), Southern Denmark (Schleswig, Zealand: Funen stays with Zealand), the Capital Region (Zealand, Scania: Bornholm stays with Scania).
  - Slovenia's 193 municipalities by area: Lower Styria → Styria, Prekmurje → Transdanubia, Carniola → Carinthia (folded in), the Gorizia and Karst area → Friuli, the coast → Istria.
- **Result:** 0 mismatches between shared borders and links; every key city stays in its province except Rijeka, which moves from Istria to Croatia (correct: it was Croatian). Inland borders are simplified more than coasts (1.6 px instead of 0.8 px), so the provinces have about 7,000 vertices and `map.json` is about 450 KB (was about 290 KB). A rebuild takes about 16 s (the rasterising now works on each polygon's bounding box).
- **Not changed:** province ids, seats, links, distances, owners and game rules; production doesn't depend on area.
- **Closed 2026-12-26 (D-214):** kept as simplifications; `assign` is edited by hand. *Noted then:*
  - Straight lines remain inside large modern units: Lower Saxony, Hesse, Saxony-Anhalt, Bavaria, Republika Srpska, the Lublin and Subcarpathian voivodeships, and the Greek regions. Rivers or more hand splits could improve them later.
  - The units are modern: a few borders (Poland–Germany since 1945, Belgium–Netherlands) are not medieval. Where that matters, `assign` fixes it.
  - The shapes editor doesn't edit `assign` yet; edit the file by hand and rebuild.

### D-081 · 🟡 · Terrain marks fixed to the land (M3, 2026-12-21)
- **Problem (seen on a real phone):** the terrain marks (trees, hill arcs, peaks…) were re-scaled on every zoom step so they kept the same size on screen. The pattern scaled around the map's corner, not around the fingers, so during a pinch the marks slid across the land: 30 different pattern scales in one pinch in Chromium's phone emulation.
- **Now the marks belong to the land.** The pattern tile is a power of two in map units, so the marks move and zoom with the map like the borders do. The tile changes size only when it gets too small or too large on screen (14–34 px, about 22 px aimed at); during a drag or pinch the bounds widen to 8–64 px, so a pinch normally changes nothing until the fingers lift. Measured on the same pinch: one change instead of 30; panning changes nothing.
- **A size change never moves a mark.** Each tile draws its glyph at the centre and the four corners; the half-size tile has a glyph everywhere the full-size one had, so a change only adds or removes marks in between (and resizes them).
- **Code:** `terrainTile` and `patternTransform(tile)` in `ui/map/mapSvg.js` (tested in Node), used by `ui/map/mapView.js`.
- **Closed 2026-12-26 (D-214):** part of the phone check (D-209). *Noted then:* marks now vary between about 14 and 34 px on screen as you zoom, instead of a fixed 20 px. To be judged on a real phone. If panning alone still shimmers on a phone, that's the browser redrawing the pattern, a separate fix.

### D-082 · 🟡 · Map moved on the GPU during gestures (M3, 2026-12-21)
- **Problem (seen on a real phone):** the map lagged while panning and pinching. Every step changed the SVG viewBox, so the browser repainted the whole map each frame. Since the real coastline and regions (D-077, D-080) the map has ~7,000 border vertices. A Chromium trace of a pinch and a pan in phone emulation showed ~4,600 ms of raster work for a 2.5 s gesture, about 13–15 ms per frame. Borders and coastline strokes were the biggest share (~5 ms per frame).
- **Now a gesture moves the picture already drawn.** While a finger is down, the SVG element gets a CSS transform (translate and scale), which the GPU applies without repainting. The map is drawn sharp again once, when the fingers lift. The same holds for the mouse wheel (redrawn 150 ms after the last step) and held WASD / arrow keys (redrawn on release); the zoom buttons and Home redraw at once.
- **The map is drawn with a margin** of 35% of the box's longer side around the visible area, so the edges stay filled while the picture moves. Mid-gesture the map is redrawn only when the margin runs out or a pinch magnifies the picture more than 2.5× (it would look blurry).
- **Measured on the same gesture:** raster work fell from ~4,600 ms to ~270 ms; a 216 px pan needs no redraw at all. The screen just before and just after the sharp redraw match (no jump).
- **Hit-testing uses the camera** (`screenToMap`) instead of the SVG's screen matrix, so it is right while the picture is moved too.
- **Code:** `overscanPx`, `overscanViewBox` and `gestureTransform` in `ui/map/camera.js` (tested in Node against redrawing), used by `ui/map/mapView.js`; `.map-area` clips the larger SVG.
- **Closed 2026-12-26 (D-214):** part of the phone check (D-209); speed is measured with D-083's budget. *Noted then:*
  - During a pinch the picture is scaled, so it gets slightly soft until the fingers lift.
  - The sharp redraw on release is still a full repaint; on slow phones it may show as one short hitch. Cheaper border strokes (dashed internal borders, the wide coast shading) would shorten it.
  - To be checked on a real phone.

### D-083 · ✅ · Performance plan: map layers, one update per frame, budget (2026-12-21)
- **Why:** D-082 made gestures smooth, but anything that changes inside the base map SVG repaints all of it. Measured in phone emulation at the same zoom: the map standing still costs 0.2 ms of drawing per frame; 30 moving army markers drawn **inside** the map SVG cost 25 ms per frame (worse than the original lag); the same 30 markers on a separate layer above it cost 0.7 ms. M5 adds moving armies, M11 adds six thinking bots.
- **Decided (the rules are in `docs/PERFORMANCE.md`):**
  - **A · Two map layers.** The base map changes only on rare events (owner changes, fog). Armies, routes, hover and selection, sieges and battle markers go on an overlay layer that follows the same camera and moves with the map during gestures. Built this way from M5; hover and selection move there with it.
  - **B · At most one screen update per frame.** The engine gives timestamps; the screen moves markers between them. Panels and texts update only when what they show changed.
  - **G · A performance budget and check** at the end of every milestone that changes the map or adds something that moves: Chrome DevTools in phone emulation with a ×4 CPU slowdown, plus a minute on a real phone; the result goes in the milestone's report.
  - **C · Engine and bots in a Web Worker from M11** (earlier if the check shows slow ticks). The worker sends the screen only `visibleState`, which also suits the future multiplayer server and rule 7.
- **Kept for later, only if a check fails:** a cheaper base map (plain borders, coarser outlines when zoomed out, no coast shading on phones) and a "low detail" setting for slow phones.
- **Rejected for now:** a Canvas or WebGL renderer. It reverses D-013 and means a large rewrite with no libraries; the game's scale (dozens of armies, 73 provinces) doesn't need it. Revisit only if SVG with these rules misses the budget.
- **Closed 2026-12-26 (D-214):** the check is scripted with a browser that is not a dependency of the game, so nothing needs to be added. *Noted then:* a scripted version of the check (Playwright) needs the developer's OK as a dev-only dependency; until then the check is the manual DevTools one.

### D-084 · ✅ · Province production per tick (M4, 2026-12-21)
- **Formula (GDD §6):** production per game hour = base × (1 + building bonus) × morale% × season factor × (1 − levy penalty), in `engine/economy.js`. Each economy tick (10 game minutes) pays a sixth of that hour.
  - **Base:** terrain × main resource × features, exactly as `maplib.production` (unrounded in the engine; the docs round to 2 decimals).
  - **Building bonus:** `productionPct × level` summed over the province's buildings (Farmland, Mine, Market Town, Trading Post, Port…).
  - **Morale%:** province morale / 100.
  - **Season factor:** `terrain.json seasons.production`. A penalty (multiplier < 1) is scaled by the climate's severity for that season, the same rule as movement (`maplib.scaled`): northern winters cut grain to 25% instead of 50%, mediterranean ones only to 75%. Bonuses (autumn harvest ×1.5) aren't scaled.
  - **Levy penalty:** 0 until levies exist (M6).
- **Season at a time:** seasons of `seasons.lengthDays` (7 game days) in `seasons.order`, starting from the scenario's `startSeason`. `SeasonChanged` events come with M6.
- **Choices made here (🟡):**
  - **Granary:** each level removes 25% of the winter grain penalty, applied after the climate scaling.
  - **Growing season:** the climate's `growingSeason` multiplies grain in every season (northern ×0.85, mediterranean ×1.1), which is what "multiplies yearly grain" amounts to.
  - **Minors bank nothing.** They never build or recruit (GDD §5, D-004), so their production isn't stored.
  - **Manpower** is produced like the other resources and accumulates in the realm's resources from 0 (no start value in the scenario).
  - **Resources are stored unrounded** (floats). Results are deterministic and a catch-up jump equals small steps; screens round for display.
  - **Later milestones:** the captured-province 30% output (M5), pillage and raid penalties (M5) and the levy penalty (M6) join the same function.
- **Mirror and tests:** `maplib.production_now` and `maplib.season_factors` mirror the engine. A test runs Python on every Europe province × 4 seasons × 3 building mixes × 2 morale levels (1,752 cases) and compares; another checks the base output against the generated `docs/maps/europe/1200.md`. Others pin the season order, climate scaling, Granary, building bonus, morale and levy scaling, the tick payout, the seasonal change in grain, and a catch-up jump across a season.
- **Measured:** 28 game days on the Europe map (4,032 ticks) take 1.6 s in Node, about 0.4 ms per tick, well inside the performance budget (D-083).
- **Starting income per hour at 70% morale in spring (Europe 1200):** Hungary 44.6 gold, Byzantium 43.2, France 27.9, HRE 27.6, Welf 23.7, Venice 15.3, Denmark 14.6, Poland 9.7, Bulgaria 8.7.

### D-085 · ✅ · Province morale: target and drift (M4, 2026-12-21)
- **Target** (`engine/morale.js`, numbers in `economy.json` → `morale`) = the realm's base morale + culture + distance + buildings, kept within 0–100:
  - **Base:** the realm's scenario `startMorale`, else `defaults.startMorale` (70); minors use the default. HRE (60) and Byzantium (55) stay more fractious than France.
  - **Lasting loyalty (developer's choice):** a realm's `moraleOverrides` entry sets that province's base for as long as the realm owns it, **in place of base, culture and distance** (buildings still add). The scenario values already weigh culture and distance (Croatian Zara 50 under Hungary); adding −15 and the distance penalty again would push Croatia to ~35. If another realm takes the province, the normal formula applies.
  - **Culture:** −15 if the province's culture differs from the realm's.
  - **Distance:** straight-line km from the province seat to the capital seat (as `maplib.km`): nothing up to 200 km, then −2 per 100 km in proportion, at most −15. Dyrrhachium (~800 km from Constantinople) gets −12.
  - **Buildings:** `moraleAdd` × level from `buildings.json`: Market Town +5, Church +8.
- **Drift:** each economy tick, morale moves toward the target at +1 per game hour up and −2 down, never past it. A Church slows losses by 25% per level (`moraleLossSlowerPct`). Production in a tick uses the morale at the start of that tick.
- **Not yet (later milestones add the systems):** war, garrison present, captured provinces and occupation (M5), raised levies (M6), ruler traits and succession crises (M8), revolt below 30% (later). They join the same target as extra parts.
- **Mirror and tests:** `maplib.morale_target` mirrors the engine; a test compares target and parts on all 73 Europe provinces. Others pin the distance rule, culture, buildings, the clamp, both drift rates, the Church, the tick and settling at the target.
- **Effect on Europe 1200 (start → target, gold per hour after 3 game days):**
  - Byzantium: average morale 58 → 53; Constantinople 70 → 75 (its Market Town), Bithynia stays 70, the far west falls to 43–49; gold 43.2 → 40.0.
  - HRE: Franconia 75 → 80 (capital Market Town), Swabia stays 80, the rest at the realm's 60 minus distance; gold 27.6 → 26.7.
  - Welf: Brabant (western culture) 70 → 50. Denmark: Rügen 70 → 55. Hungary's Croatian provinces keep their overrides.
  - Capitals rise to 75 with their Market Town; everyone else changes by ±1 gold per hour or less.
- **Closed 2026-12-26 (D-214):** confirmed with D-209 after the bot matches. *Noted then:* the numbers (−15 culture, the distance rule, drift rates) are first guesses, to be judged in play and in the bot-vs-bot reports (M11).
- **Measured:** 0.39 ms per tick on the Europe map with production and morale together.

### D-086 · ✅ · Construction: the Build, Demolish and CancelConstruction orders (M4, 2026-12-21)
- **Orders** (`engine/orders/construction.js`; rules in `engine/buildings.js`; numbers from `buildings.json` and `terrain.json`):
  - `Build {provinceId, building}` queues the next level of a building in one of your provinces.
  - `Demolish {provinceId, building}` removes a building (all levels) after `construction.demolishHours` (1 h), with no refund; its slot is freed when the work ends.
  - `CancelConstruction {provinceId, jobId}` removes a queued or active job.
- **Queue:** each province has one list, `province.construction` (new in save version 3, migration `v2_to_v3`). The first job is active, the others wait: at most 1 active + 3 waiting. When a job ends, the next starts at once.
- **Payment (developer's choice):** the full cost is paid when the order is accepted, even for a waiting job. Cancelling a **waiting** job refunds 100%; cancelling the **active** one refunds `cancelRefund` (75%). A level can't be cancelled while a higher level of the same building waits behind it (cancel that one first), so queued levels and their prices never go out of step.
- **Cost and time per level:** cost = base × 1.6^(level−1) × terrain construction multiplier, rounded half-to-even like `maplib.level_cost`; time = buildHours × 1.4^(level−1) × terrain multiplier.
- **Winter (developer's choice: exact across seasons):** work goes at 1/(1 + 0.5 × winter severity) pace during winter (continental ×1.5 time, northern ×1.75, mediterranean ×1.25) and at normal pace otherwise. The finish time is worked out once when the job starts, since the season calendar is fixed. Demolishing ignores winter and terrain.
- **Checks, each with its own rejection code:** `UnknownBuilding`, `UnknownProvince`, `NotOwner`, `MaxLevel` (built + queued levels), `PlacementNotAllowed` (extraction terrain rule, Port needs a coast), `NoFreeSlot` (each building type uses one slot; a newly queued type reserves it; Roads and fortifications use none), `QueueFull`, `NotEnoughResources`, `DemolishPending`, `NotBuilt`, `BuildingQueued`, `UnknownJob`, `LaterLevelQueued`.
- **Blocked construction (developer's choice: rule now, pausing later):** new jobs are refused with `ConstructionBlocked` while an army of a realm at war with the owner stands in the province. Sieges (M7) and pillage (M5) will join the same check, and will also pause work already under way.
- **Events:** `ConstructionQueued`, `ConstructionStarted` (with `finishAt`), `BuildingCompleted`, `BuildingDemolished`, `ConstructionCancelled` (with the refund).
- **Forts** are a separate M4 item (fortification ladder) and will use the same queue.
- **Mirror and tests:** `maplib.slots`, `placement_ok`, `level_cost` and `level_hours` mirror the engine (`level_hours` now reads the winter multiplier from the data instead of a hard-coded 0.5). A test compares them on every Europe province × building × level. Other tests cover the finish time across season changes, payment, the queue, slots, max level, placement, every rejection, the enemy-army block, both refunds, demolish, determinism and a catch-up jump across winter.
- **Closed 2026-12-26 (D-214):** a captured province loses its queue without refund (D-098, `engine/capture.js`); demolishing takes one hour in every season, kept. *Noted then:*
  - Capturing a province (M5) must decide what happens to its queue and the resources paid (lost, most likely).
  - Whether demolishing should also be slowed by winter and terrain.

### D-087 · ✅ · Upkeep and unpaid upkeep (M4, 2026-12-21)
- **What costs upkeep** (`engine/upkeep.js`; numbers from `buildings.json` and `units.json` → `economy.upkeep`), per game hour, paid every economy tick after production and morale:
  - **Buildings:** their `upkeep` × level (`upkeepGrowth` 1.0: the same for every level). Only trade and military buildings have upkeep (0.3–0.5 gold per level).
  - **Forts:** the current level's upkeep: 0.2 / 0.5 / 1.2 / 3.0 gold.
  - **Professional companies (developer's choice: included now, not with Recruit in M5):** 0.3% of the unit's value per hour, 70% gold and 30% grain. Starting armies pay from the first tick. Levies cost nothing until raised levies exist (M6, 1 grain per hour each).
  - **Minors pay nothing** (they bank nothing, D-084).
- **Can't pay (developer's choice: pay what you can):**
  - Each resource is paid as far as the stock allows; stocks never go below 0.
  - If anything is short, the realm is unpaid (`realm.upkeepUnpaid`, new in save version 3) until a tick is paid in full. Events: `UpkeepUnpaid` (with what was short) when it starts, `UpkeepPaid` when it ends.
  - While unpaid, the realm's forts lose 1% of their full HP per game hour (`fortifications.unpaidDecayPctPerHour`, new in `buildings.json`), down to 0. Its military buildings stop recruiting: Recruit (M5) will check the flag.
- **No upkeep warning event yet (developer's choice):** the resource bar can show upkeep against income; the validator keeps its 25% warning for starting buildings and forts.
- **Tests:** building, fort and army upkeep; realm totals; paying what you can; one event per change; fort decay and its floor at 0; recovery; one jump equals small steps; starting building and fort upkeep matches `maplib.realm_upkeep` on Europe 1200.
- **Europe 1200 at the start** (settled morale, gold per hour: income → upkeep, share):
  - France 28.0 → 12.0 (43%; its Knights are 9.3 of it), HRE 26.7 → 9.4 (35%), Welf 22.4 → 6.1 (27%), Denmark 14.2 → 6.4 (45%), **Poland 9.7 → 6.4 (66%)**, Hungary 44.9 → 8.5 (19%), Venice 16.2 → 5.2 (32%), **Bulgaria 8.9 → 11.2 (126%)**, Byzantium 40.0 → 11.8 (29%).
  - Over 7 game days nobody goes unpaid. Bulgaria's treasury shrinks by about 2.3 gold per hour (2,000 → 1,608 in a week), so it would run dry after about 5 weeks unless it trades, raids or disbands one of its two Light Cavalry.
  - Measured: 0.38 ms per tick on the Europe map with production, morale and upkeep.
- **Closed 2026-12-26 (D-214):** Bulgaria stays a hard start, played by bots only (D-209). *Noted then:* Bulgaria's and Poland's starting armies are heavy for their gold income. This is in line with "gold-poor realms feel it most" (GDD §7), but whether Bulgaria should start with one Light Cavalry, or more gold, is a scenario balance question for the bot games (M11).

### D-088 · ✅ · Strongholds and the fixed victory-point total (M4, 2026-12-21)
- **VP per province** are fixed by the scenario when the world is built (`world.provinces[id].vp`, total `world.vpTotal`): every province `victory.points.province` (1), plus `capital` (5) for a realm's scenario capital and `stronghold` (2) for a province listed as a stronghold. Europe 1200: **144 VP, 13 strongholds**. The tiny test map: 19.
- **VP stay with the province:** whoever holds it gets its VP. A captured capital or stronghold is worth the same to the captor, and building or losing forts changes nothing, so the map total never changes (GDD §20). `engine/victory.js` adds `realmVp` (VP per owner, minors included) and `vpShares` (share of the total). The early-win and alliance checks come with M10 and M12.
- **Strongholds must start as castles:** the world and `validate_map.py` refuse a stronghold whose starting fort is below `victoryPoints.strongholdMinFortLevel` (3, new in `buildings.json`), as GDD §20 describes them ("the castles that start at level 3+"). On Europe 1200 the 13 strongholds are exactly the 13 provinces that start at fort level 3 or more. VP values must be whole numbers ≥ 0, and `stronghold` must be true or false.
- **No state change:** VP are derived from the owners, so saves are unaffected.
- **Mirror:** `maplib.province_vp` mirrors the engine and `build_docs.py` now uses it. A test compares every Europe province with Python and the realm totals with the generated `docs/maps/europe/1200.md`.
- **UI:** the province panel shows the province's victory points under Holding.

### D-089 · ✅ · The fortification ladder: fort levels, walls and food (M4, 2026-12-21)
- **Building forts** (`engine/forts.js`): `Build {provinceId, building: "fortifications"}` queues the next fort level in the province's construction queue (D-086). Levels go one at a time, Palisade → Motte-and-Bailey → Stone Keep → Concentric Castle, with queued levels counted (`MaxLevel` past 4). Forts use no slot and have no placement rule. Cancelling refunds as for buildings, and forts can't be demolished (`CannotDemolishFort`); they are lost only by capture or razing (M5).
- **Cost and time (developer's choice: same as buildings):** the listed cost and time × the terrain construction multiplier, and slower in winter. A Stone Keep in the mountains costs 350 gold, 84 timber and 56 iron, and takes 33.6 h (50.4 h in continental winter).
- **Walls on upgrade (developer's choice: add the new stone):** when a level finishes, HP rises by the difference between the two levels' full HP; existing damage stays.
- **Repair:** forts repair 2% of their full HP per game hour (`repairPctPerHour`), up to full, including minors' forts. A realm with unpaid upkeep gets no repair and loses 1% per hour instead (D-087, now in the same fort tick). Sieges (M7) will stop the repair.
- **Food stock (new province field `food`, in days, save version 3):**
  - Full stock = the level's `foodDays` (1 / 2 / 4 / 6) × (1 + 50% per Granary level).
  - **Refill (developer's choice: free, gradual):** outside a siege it refills by one day every 6 game hours (`foodRefillHoursPerDay`, new in `buildings.json`), up to the full stock. A Granary or a fort upgrade raises the stock, and the upgrade adds the extra days at once.
  - Starts full in a new game. In a migrated v2 save it starts at 0 and refills in play, since a migration doesn't read the rules.
  - The blockade (M7) will eat it, with the 5% HP per hour starvation after it runs out.
- **Tick order:** production, morale, upkeep, then forts (repair or decay, and food).
- **Mirror and tests:** `maplib.fort_level_cost`, `fort_level_hours` and `food_max_days` mirror the engine; a test compares every Europe province × level and the food stock with 0–2 Granaries. Other tests cover the queue, slots, the upgrade with damage, the ladder and its cap, the usual rejections, repair, the food refill and Granary, and a catch-up jump. The province panel shows the food stock under the fort.
- **Measured:** 0.45 ms per tick on the Europe map with production, morale, upkeep and forts.
- **Closed 2026-12-26 (D-214):** confirmed with D-209. *Noted then:* the 6-hour refill rate is a first guess, to be judged with sieges in M7.

### D-090 · ✅ · Resource bar, build menu and the temporary realm picker (M4, 2026-12-21)
- **Playing as (developer's choice: picker in the top bar):** until the new-game screen (M12) the human plays one realm, picked in a "Playing as" dropdown in the top bar (default: the first playable realm, France on Europe 1200); `?realm=<id>` does the same. Changing it reloads the page as that realm. Every other realm stays a bot. Only realms marked playable in the scenario are offered.
- **Resource bar:** under the top bar, the realm's stock of each resource and its net change per hour (income − upkeep, from the same engine functions as the tick, at the current morale and season). A realm with unpaid upkeep gets an "Upkeep unpaid" badge.
- **Build menu (developer's choice: inside the province panel):** the player's own provinces get a Build section in the side panel (PC) / bottom sheet (mobile), after Holding:
  - slots used / total and the season;
  - the construction queue with progress, hours left and Cancel (showing the refund: 100% waiting, 75% active);
  - every building allowed here and the next fort level, with next-level cost, time (with the winter note), upkeep and expected payback, and a Build button;
  - built buildings with Demolish.
  - Buttons that the engine would refuse are disabled with the reason ("Need 20 more timber", "No free slot", "Queue full", …). Other realms' provinces show no Build section.
- **One rule source:** the UI asks the engine through a new `engine.checkOrder(state, order, time)`, which runs the same validation as `applyOrder` without changing state, so the menu can't drift from the rules. Clicks submit real orders through the host.
- **Payback:** cost value ÷ value of the extra output per hour (`economy.json` resource values), at the province's current morale and without season. `paybackHours` in `engine/buildings.js` mirrors `maplib.payback_hours`; a test compares every Europe province and economy building. Above `payback.poorInvestmentHours` (150 h, new in `buildings.json`) the menu marks it "poor investment"; buildings with no output (Church, Barracks, …) show no payback.
- **Hotkey:** B scrolls to the Build section and focuses the first Build button (PC); Esc still closes the panel.
- **Mobile:** 44 px buttons, the picker label hidden, and the dev links beside the title to keep the top bar to four rows.
- **Measured:** with the panel open at x5000, frames stay at 16.7 ms (p95 16.8) in Chromium, about 2.5 ms of script per frame.
- **Closed 2026-12-26 (D-214):** the threshold follows the prices since D-211; payback goes on ignoring seasons, and the tooltip is a guide, not a promise. *Noted then:* the 150 h threshold is a first guess; payback ignores seasons and future morale changes; the mobile top bar still takes about a fifth of a phone screen and may move into a menu later.

### D-091 · 🟢 · Debug realm overview (M4, 2026-12-21)
- **Debug only:** with `?debug=1` a "Realms" link appears next to the dev links; it or the O key opens the overview, and × or Esc closes it. Without `?debug=1` it doesn't exist. It shows every realm, so it ignores fog of war on purpose, like the rest of debug mode.
- **Table:** one row per major realm: provinces, VP and share of the total, average morale, and for each resource the stock and the net change (production − upkeep), gold upkeep as a share of gold income (red above 100%), queued construction jobs, and an "unpaid" flag. Per economy tick (10 game minutes) by default, per game hour with one click. The player's realm is marked.
- **Breakdown:** clicking a realm (the player's is open at first) shows, per resource, the stock, production, upkeep split into buildings, forts and armies, the net, and a **"next tick (engine)"** column. That column runs the real engine one tick ahead on the current state (a dry run, nothing is kept), so it shows what will really happen, including stocks that can't go below 0 and buildings that finish. Below it, every province with its morale and production after morale and season, sorted by gold.
- **One rule source:** the numbers come from the engine's own `realmIncome`, `realmUpkeep`, `productionByProvince`, `realmVp` and `advanceTo`; the UI computes nothing itself. A test checks that the dry run equals one `advanceTo` tick and the formula's net × tick length.
- **Performance (D-083):** while open it rebuilds at most every 250 ms of real time (with a trailing update after a burst), and touches the DOM only when the text changed. At x5000 with the overview open, frames stay at 16.7 ms in Chromium.
- **Layout:** a floating panel over the map on PC; on phones it fills the play area, the table scrolls sideways, and buttons are 44 px.

### D-092 · ✅ · Recruit, Merge and Split (M5, 2026-12-21)
- **Scope (developer's choice):** this step adds `Recruit`, `CancelRecruitment`, `Merge` and `Split`, on armies standing in a province. `Move` and `Redirect` come with the pathfinding item, since a move needs travel times (terrain, season, links, roads) that the engine doesn't compute yet.
- **Recruit {provinceId, unit}** (`engine/orders/recruitment.js`, rules in `engine/recruitment.js`):
  - Professionals only; levies come from the levy pool in M6 (`LevyUnit`).
  - **Roster (developer's choice: the realm's culture):** core professionals plus the realm's own culture's uniques. A unique that `replaces` a core unit takes its place (France recruits Chevaliers, not Knights: `ReplacedByUnique`); one with `base` is an extra choice (the HRE keeps Knights and adds Teutonic Knights). Other cultures' uniques are refused (`WrongCulture`). Resolved units now carry `replaces`.
  - **Where:** the province must have the unit's building level (`unitRequirements`, `BuildingRequired`); `capitalOnly` units only in the capital.
  - **Queue (developer's choice: 1 + 3):** one company in training and up to 3 waiting per province, separate from construction (both run at once). `buildings.json` → `recruitment` now holds `activePerProvince: 1`, `queuePerProvince: 3` and `cancelRefund: 0.75` (it had only `queuePerProvince: 1`, meaning "one queue").
  - **Cost:** the full cost and the unit's manpower are paid when the company is queued, like construction (D-086). Cancelling a waiting company refunds everything, the one in training 75%.
  - **Time:** the unit's `buildHours`, less 10% for each level of its building above the requirement. Seasons don't slow training.
  - **Unpaid upkeep (D-087):** new companies are refused (`RecruitingStopped`); companies already queued (and paid) still finish.
  - **When done (developer's choice: join):** the company joins the realm's first field army standing in the province, or forms a new army there without a commander. Its upkeep starts with the next tick (D-087). Events: RecruitmentQueued, RecruitmentStarted, UnitRecruited, RecruitmentCancelled.
- **Merge {armyId, intoArmyId}:** both the player's field armies in the same province; every company joins the target and the other army is removed. If both have a commander, the target keeps its own and the other becomes free in the province; otherwise the target takes the commander. Event ArmiesMerged.
- **Split {armyId, units}:** the listed companies form a new field army in the same province, without a commander; at least one company must stay. A new payload field type `counts` (ids → whole numbers ≥ 1, at most 32) validates `units`. Event ArmySplit.
- **Saves:** version 4; migration `v3_to_v4` gives every province an empty `recruitment` list. The pinned headless fingerprint changed with the version number; the game result is unchanged.
- **UI:** the province panel of the player's own provinces has a Recruit section above Build: the companies in training with progress and Cancel, and every roster unit with cost, manpower, training time and upkeep; disabled buttons say why ("Needs Training Grounds 2", "Need 47 more manpower"). R jumps to it on PC, like B for Build. Merge and Split get their UI with army selection on the map (next items).
- **Measured in play:** France must first build Training Grounds 2 in Paris (its start level is 1) and wait for manpower (it starts at 0, +6.5 per hour) before its first Men-at-Arms; iron (250 at the start, +2.1 per hour) runs short after one or two companies.
- **Closed 2026-12-26 (D-214):** a captured province loses its recruitment queue (D-098). Kept: companies in training finish while upkeep is unpaid, only new orders stop. France's unit: see D-069. *Noted then:* whether capture should keep a province's recruitment queue (decided with capture, later in M5); whether training should pause, not just stop new orders, while upkeep is unpaid; France's starting army still lists Knights rather than Chevaliers (D-069).

### D-093 · ✅ · Movement: travel times, pathfinding, Move and Redirect (M5, 2026-12-21)
- **Travel time** (`engine/movement.js`, mirrors `tools/maplib.py` `speed_in`, `link_hours`, `attrition`): crossing a link takes half its km at the speed inside each of the two provinces (unit class × terrain × season scaled by climate severity) times the link's season factor (pass, strait). An army moves at its **slowest unit** on each link, so knights alone and knights with levies can take different routes. A Road removes part of the terrain and season penalty (`construction.road.penaltyReductionPerLevel`), never a bonus. `link_hours` now takes the two road levels too; the generated tables use 0, so they are unchanged.
- **Roads help their owner only** (🟡): an enemy marching through your Roads gets no help from them. Simple to explain, and it makes roads a defensive asset; the alternative (roads help everyone) can be switched later in one place (`roadFor`).
- **Where an army may go (developer's choice):** its own provinces, provinces of realms it is at war with, and independent minors (which can be attacked any time). Realms at peace block the way: routes go around them. Allies (military access) come with alliances in M10. At the start of Europe 1200 France can therefore reach only its own land and the minors next to it.
- **Route (developer's choice: timed when each step starts):** the route is the fastest by total time (Dijkstra; ties go to the lower province id, so it is deterministic), with each link timed in the season the army would start it. When the army actually starts a link, that link's time is fixed from the season and roads at that moment, so a long march into winter slows down as it goes and the ETA shown at the order is an estimate for later steps.
- **Move {armyId, provinceId}:** the player's own field army, standing still (`AlreadyMoving` otherwise), to a province it can enter (`CannotEnter`) with a route (`NoRoute`). Garrisons don't march (`NotFieldArmy`). The army stays in its province until the current link ends, then enters the next one (`ArmyArrived`, with `final` on the last). Events: ArmyMoveOrdered (route, etaAt), ArmyArrived.
- **Redirect {armyId, provinceId} (developer's choice: turn back or go on):** a moving army can be sent elsewhere from where it is on its link. The new route may start from either end: back to the province it came from (taking as long as it has already marched) or on to the one it was heading for, whichever reaches the new destination sooner. Event ArmyRedirected (route, etaAt, turnedBack).
- **Blocked on the way:** if the next province can no longer be entered when the army gets there (e.g. peace was made), it stops where it is (`ArmyMoveBlocked`). The meeting of armies and battles come with the next items.
- **Moving armies** can't be merged or split, and newly recruited companies don't join them (they form a new army). Merge and Split refuse with `ArmyMoving`.
- **State:** armies carry `move: null` or `{dest, path, leg, scheduleId}`; `leg` is `{a, b, fromFrac, toFrac, startAt, endAt}` (position 0 = at a, 1 = at b). Saves stay version 4 (v4 isn't released yet); the `v3_to_v4` migration also adds `move: null`.
- **Route preview** (`previewRoute`, for the right-click item): every step's arrival time and season, and the weather attrition the army would suffer in each province it enters (0 at home; unit multipliers such as the Druzhina's apply). Supply warnings come with supply in M6.
- **Data:** the classes hurt by summer heat (heavy infantry and cavalry) moved from code into `terrain.json` → `climate.summerHeatClasses`, read by both the engine and `maplib.py`.
- **Fix to D-092:** `maxCount` (the Varangian Guard's 3) is now enforced by Recruit, counting companies in armies and in recruitment queues (`MaxCount`).
- **Speed:** a route on the full Europe map takes about 0.06 ms.
- **Closed 2026-12-26 (D-214):** kept: roads help their owner only (D-209). *Noted then:* roads for the owner only; the ETA at the order doesn't foresee a season change on later steps exactly (it does in the route choice, but each step is fixed when it starts).

### D-094 · ✅ · Armies on the map: overlay layer, markers, selection and a basic move (M5, 2026-12-21)
- **Overlay layer (D-083):** a second SVG (`svg.map-overlay`, built by `buildOverlaySvg`) above the base map, with the same viewBox and size, moved with it by the same transform during gestures. It holds the hover and selection outlines (moved out of the base map; they reuse its province shapes), route lines and army markers. It takes no pointer events: army markers are hit-tested from their positions, like provinces from their polygons, so mouse and touch behave the same.
- **Markers (developer's choice: shield + company count):** a shield in the realm's colour with a dark outline and the number of companies, ink or white text for contrast, the same size on screen at every zoom (22 × 26 px). Its tip stands on the province's seat (city dot). Real coats of arms can replace the shield later (GDD §2).
- **Where (`ui/map/armies.js`, pure and tested in Node):** a standing army stands on its seat; a moving army is drawn on the straight line between the two seats of the link it is crossing, at the fraction the engine's leg gives for the current game time, so it moves every frame between the engine's timestamps (D-083 rule B). Several armies standing in one province fan out side by side (26 px apart, in id order) so each can be clicked (developer's choice). **Garrisons have no marker**: the fort and the panel's "Troops here" show them (developer's choice).
- **Routes:** a dashed line from each of the player's own moving armies through the rest of its path to its destination; the selected army's line is stronger. Other realms' routes aren't shown (they would reveal plans; fog comes in M9).
- **Selection (developer's choice: basic select and move now, so marches can be tried before the next item):**
  - Click or tap a marker: the army is selected (gold outline) and the panel shows its province with an **army section on top**: name ("Army 1" until commanders, M8), owner, companies, where it is or where it is marching and when it arrives.
  - Select another province while an army is selected: the army section offers **Move here** (or **Redirect here** for a marching army) with the march length, or the engine's reason it can't ("you are at peace with its owner"). The verdict comes from `engine.checkOrder`, like Build and Recruit.
  - **PC:** right-click a province to march the selected own army there at once. **Mobile:** tap the province, then Move (44 px button).
  - Esc or Deselect drops the army first, a second Esc closes the panel; tapping the sea clears both.
  - The panel shows only numbers that change rarely (arrival time of a march, length of a proposed one), so it isn't rebuilt every few frames while the game runs and taps don't land on a replaced button.
- **Next items:** the route preview on screen with ETA, attrition and supply warnings, and the battle forecast (right-click item); notifications.
- **Performance check (D-083 rule G), Chromium phone emulation (Pixel 7), CPU ×4, x5000:** France's army marching with the map still: 2.2 ms of drawing per frame (1.4 ms of it is the clock and resource bar ticking, as before); marching while pinching and panning: 3.1 ms per frame. Budget 4 ms: **pass**. Longest task 63 ms, at the sharp redraw when the fingers lift (budget 100 ms). Markers stay on their cities within 0.2 px through zoom and drag. A real-phone check is still to do.
- **Closed 2026-12-26 (D-214):** fog hides what a realm can't see (D-136); the shields stay until there are coats of arms. *Noted then:* shield size at full zoom-out (busy on a phone with nine realms); whether other realms' armies should show their routes once fog exists; marker look until coats of arms exist.

### D-095 · ✅ · Route preview before a march (M5, 2026-12-21)
- **What (GDD §21: "right-click moves or attacks; shows route, ETA and supply warning"):** with one of the player's armies selected, the proposed march is shown before it is confirmed.
  - **PC:** hovering a province draws the route on the map (a dotted gold line from the army's shield through every province to a dot at the destination), and the tooltip starts with "Right-click: Move to X", the march length, the number of steps and any warnings, above the usual province summary. Right-click confirms (D-094). Where the march isn't allowed, the tooltip says why and no line is drawn.
  - **Mobile (and PC after a click):** the province in the panel is the target: the same line on the map, and the army section's Move / Redirect option lists the march length, the provinces on the way with the time to reach each, and the warnings. Move confirms.
- **Warnings (from the engine's `previewRoute`):** weather attrition in each province outside the realm's land, with its % per hour and season; a season starting on the way (speeds change); leaving the realm's land, naming the provinces. Supply warnings join with supply in M6; the battle forecast is a separate item.
- **Durations are rough on purpose** (`roughHours`: whole hours under two days, then days and hours), so the tooltip and the panel's buttons change rarely while the game runs (D-094).
- **Engine messages** for refused marches now name the province and the realm ("You are at peace with Welf Germany (Otto IV): your armies can't enter Brabant") instead of ids.
- **Cost:** the preview recomputes the route on every state change while an army is selected (about 0.06 ms a route on Europe). Performance check (Pixel 7 emulation, CPU ×4, x5000, army marching with a Redirect preview shown): 2.4 ms drawing per frame with the map still, 2.7 ms while pinching and panning; budget 4 ms: pass.
- **Closed 2026-12-26 (D-214):** fog decides what is shown (D-136); the wording stays. *Noted then:* whether the preview line should also show on hover for armies that are not the player's (enemy intent) once fog exists; whether "leaves your land" is useful or noise once alliances exist.

### D-096 · ✅ · Battles when armies meet (M5, 2026-12-21)
- **Trigger (GDD §10):** a battle starts when hostile troops stand in the same province. *Hostile* = realms at war, or a realm and an independent minor (minors can be attacked at any time); two minors never fight. Contact is checked when an army arrives in a province (`engine/orders/movement.js`), when a recruited company forms an army, and after a battle ends (`checkContact` in `engine/orders/battles.js`). Armies passing each other on the same link don't fight: they meet only in provinces (developer's choice, simplest; interception on roads could come with standing orders).
- **Who fights (developer's choice, 🟡):** field armies standing in the province (not on the move), and garrisons **only where the province has no fort**. A garrison behind walls doesn't come out: taking a fort is a siege (§14, M7), so a field battle is always fought in the open (`fortLevel: 0`). On Europe 1200 that means Prussia and Cumania's garrisons fight now; Normandy, Lombardy and the other fortified minors wait for sieges.
- **Sides:** the newcomer's realm attacks (side "a"); the troops already there defend, the province owner's first if several realms are present. All armies of one realm in the province fight as one side (units added up, best commander's martial; no commander −10% as in M2). With no alliances yet (M10), a battle has exactly two realms; a third realm present waits and fights the winner afterwards if hostile.
- **Rounds:** one round of the M2 combat engine (`fightRound`) every `time.json` `combatRoundMinutes` (60), the first one hour after contact, as a scheduled `BattleRound`. Each round's randomness is `seed(gameSeed, "<battleId>/round_<n>")`, so a battle is reproducible and a test replays it exactly through `createBattle` + `fightRound`. Terrain and river come from the province; morale is 1 until supply (M6) and traits (M8) change it.
- **Losses:** after each round every army of a side loses the same share of each unit type as its side did, so company counts become **fractional** (a company at 40% strength = 0.4; GDD §10 "continuous strength"). A unit type with less than `units.json combat.companyGoneBelow` (0.01) of a company left is gone after the battle; an army with nothing left is destroyed. How damaged companies recover is not designed yet (open below).
- **Reinforcements (developer's choice):** an army of either realm that arrives (or forms from a recruit) while the battle is on joins its side; its companies count towards the side's starting strength from then on, so the retreat threshold stays a share of everything that has fought. A marching army that reaches a province with hostile troops or its realm's battle **stops there** (`ArmyStopped`) and fights; it doesn't resume its march afterwards.
- **End:** when a side drops below its retreat threshold (30%, `retreatAtHpShare`), as in M2. The loser **retreats** to its realm's nearest other province by marching time (`ArmyRetreated`, `move.retreat: true`; it can still meet enemies on the way). If both sides break, both retreat. A garrison can't march and is destroyed when it breaks; an army with no way back to its realm's land is destroyed (`ArmyDestroyed` with reason `routed`, `noRetreat` or `battle`). A battle reaching `combat.maxRounds` (60) without a break ends with the attacker falling back (never seen in practice; a safety net). The winner holds the province; capture is the next item.
- **While fighting:** Move, Redirect, Merge and Split are refused (`InBattle`). Commanders of destroyed armies are freed in the province until M8 decides their fate (killed or captured, §11).
- **Events:** `BattleStarted`, `BattleJoined`, `BattleResolved` (the M2 payload with per-round data, plus `battleId`, `provinceId`, both sides' realms and armies, `winnerRealm`, `timedOut`), `ArmyStopped`, `ArmyRetreated`, `ArmyDestroyed`. Notifications read them later in M5.
- **State:** `state.battles` (schema v5, migration `v4_to_v5`): `{id, provinceId, startedAt, sides: {a, b: {realm, armies}}, combat, scheduleId}`; `combat` is the M2 battle object, including the per-round log.
- **On screen:** crossed swords over the province on the overlay layer (fixed size); armies in battle have a red outline, retreating ones a dashed outline. The province panel gets a **Battle** section (both sides, armies, companies, strength left with a bar, "breaks below 30%", round and the next round's time) and the tooltip a "⚔ Battle: X vs Y" line. The army section says "Fighting a battle in X" or "Retreating to X". Damaged companies show as "×2 (64%)", and an army's strength as a share.
- **Checks:** a test replays a whole battle through `createBattle` + `fightRound` and gets the same rounds; determinism and catch-up tests include a battle. In Chromium on Europe 1200, HRE's starting army marched on the Welf army in Brunswick, fought 4 rounds, broke and retreated to Magdeburg at 32% strength, on PC and in phone emulation. **Performance check (D-083 rule G)**, Pixel 7 emulation, CPU ×4, x5000, the last hour of the march, the battle and the start of the retreat: 1.3 ms of drawing per frame (budget 4 ms: pass), longest task 23 ms. A real-phone check is still to do.
- **Closed 2026-12-26 (D-214):** armies recover in their own and allied land (D-179), garrisons fight in city battles and armies meet on roads (D-097). Kept: whole companies are shown. *Noted then:* garrisons in forts not joining field battles until sieges; how damaged companies heal (in friendly land? a Reinforce order? with supply in M6); whether the attacker should resume its march after winning; whether armies crossing on a road should fight; shield count showing whole companies (damaged ones included).

### D-097 · ✅ · Positions on roads, battles where armies meet, garrisons in city battles (M5, 2026-12-21)
- **Why:** the developer asked for a Supremacy-style feel to war: armies that can stop short of a border and fight an incoming enemy on the road, and city battles where the garrison fights beside the army. This replaces parts of D-096 ("armies passing each other on the same link don't fight", "garrisons only where the province has no fort"). GDD §9, §10, §7 and §14 are updated.
- **Road points:** an army can stand at any point on the road (link) between two neighbouring provinces: `army.road = {a, b, f}`, f the share of the way from a by marching time (0 < f < 1). It counts as being in the province on its side of the border (`pointSide`: f < 0.5 → a; exactly halfway → the higher province id, so it doesn't depend on how the point is written). `army.location` is that province. Points closer than `ROAD_EPS` (10⁻⁶ of the road) to a city are the city.
- **Orders:** `Halt {armyId}` stops a marching army where it is (`ArmyHalted`). `Move` and `Redirect` take an optional road target, `toward` + `frac`: the point `frac` of the way from `provinceId` toward its neighbour `toward`. The engine refuses a target that isn't a road, a `frac` at either end, a side of the border the army may not enter, and a point the army already holds. From a road an army can go on or turn back at the speed of that road; a march to a road point goes straight along the road if the army is already on it, or through whichever city at its ends is faster (`planMove` in `engine/movement.js`, mirrored by `previewMove` for the preview).
- **Meetings:** whenever an army's motion changes (a new stretch of road, a halt), the engine works out when it will meet each hostile field army on the same road, strictly between the two cities, and schedules a `RoadMeet` (`engine/roads.js meetingsOf`, `engine/orders/march.js`). Positions are linear in time along a leg, so a meeting is exact: head-on, overtaking, or walking into an army standing there. When it fires, if neither army has changed course since (a motion signature), both stop at the meeting point (`ArmyStopped` with `road`) and fight there. Friendly armies and armies at peace pass each other. Armies already at the same point (a battle's loser walking away) don't "meet" again.
- **Who attacks:** the army that was marching; if both were, the one that set out last (then the higher army id).
- **Battles at a place:** a battle is at a city or at a road point (`battle.road`, `battle.provinceId` = the city or the road point's side). Its terrain and river are the province's. City battles: field armies standing in the city, plus the province's garrison **if its realm's field army is there** (it sallies out) or there is no fort. A garrison alone behind walls doesn't fight (siege, M7). Road battles: the field armies halted at that point. Armies of either realm that reach the battle (in the city, or marching onto the point) join their side.
- **After a battle:** losing field armies retreat to their realm's nearest province by marching time, from wherever the battle was (from a road they can walk to either end; from a city, not into that same city). A losing garrison with a fort **falls back behind its walls** (`GarrisonWithdrew`) and keeps its survivors; without a fort it is routed. The winner holds the place: in the city, or still holding the road.
- **Free garrisons (GDD §7):** every fortified realm province now starts with its free garrison of `fortifications.garrisonLevies` companies of `fortifications.garrisonUnit` (new key in `buildings.json`: `levy_spearmen`): 1/2/3/4 by fort level. They are created after the minors' garrisons, so existing army ids don't change. Finishing a fort level fills the garrison up to the new level's count (`GarrisonFilled`), creating it if it was destroyed. Garrisons cost nothing (levies have no upkeep until M6). Minors keep the scenario's garrisons. On Europe 1200 that adds one garrison per fortified realm province.
- **State:** schema v5 (still unmerged, so the same version): armies get `road` (null in a city or while moving); `army.move` gets `point` (the last stretch onto a road, or null). The `v4_to_v5` migration adds `road: null` and `point: null`; it doesn't add free garrisons to old saves (a migration doesn't read the rules), so an old save gets them as forts are upgraded.
- **On screen:**
  - **Roads:** faint lines between seats on the base map (drawn once): land solid, passes dashed, straits dotted.
  - **Aiming at a road (PC):** with an own army selected, the mouse over a road (away from its two cities) shows a crosshair and the route preview to that point ("Right-click: Move and hold the road from X to Y … stops on X's side of the border"). Right-click marches there.
  - **Aiming at a road (mobile):** tap a road, then Move in the army section ("Move here: the road from X to Y").
  - **Halt:** a Halt button in the army section while it marches, hotkey H on PC.
  - **Markers:** armies holding a road stand at their point on the line (several at one point fan out); battles on roads show their swords there.
  - **Panels:** the army section says "Holding the road to Y, on X's side"; the province's Troops list marks armies "on the road to Y", and its Battle section says "On the road to Y".
- **Checks:** 18 new engine tests (`tests/engine/roads.test.js`):
  - halting, and moving to a road point (straight, from a city, through the far city);
  - the refusals;
  - head-on, overtaking and blocking meetings at the exact point;
  - friendly armies passing;
  - reinforcements and retreat on a road;
  - the garrison staying behind walls, sallying out and falling back, or routed without a fort;
  - free garrisons filled by a new fort level;
  - Merge and Split on a road;
  - determinism and catch-up with a road battle.
  The D-096 battle tests keep their exact results (they take the new free garrisons out).
  In Chromium on PC (?realm=hre): 171 road lines, the road tooltip and crosshair, right-click to hold the road from Franconia to Rhineland, Halt, and the Brunswick battle where the Welf garrison sallies beside the Welf army (2 armies, 7 companies). In Pixel 7 emulation: tap a road, then Move and Halt (both 44 px tall). No console errors.
  Performance (D-083, Pixel 7 emulation, CPU ×4, x5000): army marching with the road lines drawn 1.7 ms of drawing per frame; city battle with the garrison 1.3 ms; battle while pinching and panning 1.9 ms (budget 4 ms).
- **Closed 2026-12-26 (D-214):** garrisons refill and come back after losses (D-179, D-180); roads stay inside their two provinces (D-204, D-207). The rest is kept as built. *Noted then:* how long a garrison takes to refill after losses (today only a new fort level fills it); whether an army holding a road should also stop enemies that only cross it at a city end; whether two hostile armies standing together in a city that is not theirs should still fight at once (today: yes); roads drawn as straight lines between seats, which can cross a corner of a third province; aiming at a road near its city on a phone (the last 12% at each end count as the city).

### D-098 · ✅ · Province capture, blockade pulled forward, occupy / pillage / raze (M5, 2026-12-21)
- **Why:** the M5 capture rule ("no fort, or fort at 0 HP, plus 1 game hour") would leave 71 of 73 Europe provinces uncapturable until sieges (M7). The developer chose to pull the **Blockade** stance of GDD §14 forward; Bombard, Assault, sallies and siege engines stay in M7. GDD §6, §7 and §14 are updated.
- **Occupier:** a province is occupied when hostile field armies stand in its city (not marching, not on a road, not in a battle) and none of the owner's own field armies are there. If armies of several realms qualify, the realm with the most companies occupies. A battle in the city pauses everything (contested). The occupation ends (`OccupationEnded`, reason `lifted`) when the occupier's armies leave or the owner's army arrives; a lifted blockade keeps the garrison's damage and food.
- **Blockade:** with a garrison present, the occupation is a blockade (`SiegeStarted`). The garrison eats 1 day of food per game day; the walls don't repair and the food doesn't refill (`fortTick` skips occupied provinces). With no food left (`GarrisonStarving`) it loses `fortifications.starvingLossPctPerHour` (5%) of its strength at that moment per game hour, and surrenders at 0 (`GarrisonSurrendered`). A Palisade (1 day of food) falls after about 21 game hours of blockade plus the hold hour.
- **Capture:** with no garrison (no fort, or after the surrender), an occupier that holds the city for `capture.holdHours` (1) takes the province (`ProvinceCaptured`). The province panel shows the expected time.
- **Carry-over (developer's choice):** buildings and fort stay. The old owner's construction and recruitment queues are lost with no refund (`lostConstruction`, `lostRecruitment` in the event). The new owner gets no garrison until it finishes a fort level. Output is `capturedOutputPct` (30%) for `capturedOutputHours` (24 h). Morale keeps its value and drifts toward the new owner's target (D-085; the old owner's scenario override no longer applies).
- **Production penalties:** a province keeps a list of penalties `{source, pct, until}`; running ones multiply (`outputFactor` in `engine/economy.js`, mirrored by `output_factor` in `maplib.production_now`).
- **Choice window (developer's choice):** Occupy is the default. For `capture.choiceHours` (24 h) the new owner may pick Pillage or Raze with the new `CaptureChoice {provinceId, option}` order (refused: `UnknownProvince`, `NotOwner`, `NoCaptureChoice`, `UnknownOption`; event `CaptureChoiceMade`). Loot, lost building levels, morale and penalties come from `buildings.json capture.options` (GDD §7). Raze's trust −5 is recorded in the outcome but has no effect until trust exists (M10).
- **Capital (developer's choice):** when a realm loses its capital, the capital moves to its province with the most victory points (ties: nearest by great-circle distance, then id) and moves back when the scenario capital is retaken (`CapitalMoved`, reason `lost` / `retaken` / `regained`). Morale distance follows the current capital. VP don't move: they stay with the provinces (D-088). A realm with no province left is **eliminated** (`RealmEliminated`, `status: "eliminated"`, `capital: null`); its armies stay until supply (M6) decides.
- **Minors:** captured like any province; their garrison starves the same way.
- **State:** schema v6 (migration `v5_to_v6`): provinces get `occupation` (`{realm, since, holdSince, starving}` or null), `penalties` ([]) and `captureChoice` (`{realm, until}` or null).
- **On screen:** a tower over a blockaded or occupied city in the occupier's colour (dashed ring while holding), on the overlay layer. The province panel gets a section "⛫ Siege" (besieger, food left, starving strength, expected fall time) or "⚑ Occupied" (time to capture), then "⚑ Captured" with Occupy / Pillage / Raze and each option's loot, lost levels, morale and penalty, then the running penalties ("Pillaged: output −30% until Day 13"). The tooltip gets a siege or occupation line; the capital dot moves with the capital. The construction block rule (D-086) now also covers an occupied province.
- **Checks:** 14 engine tests (`tests/engine/capture.test.js`): capture of a province with no fort and its timing, captured output and the penalty product, lost queues, a full blockade with the exact ETA, lifting a blockade, the owner's army preventing capture, the three options and the window expiring, capital moving and retaken, elimination, capturing a minor, construction blocked, determinism and catch-up. 4 UI tests, a v5→v6 migration test, and the production parity test with output penalties. In Node on Europe 1200, Hungary's army marched on Bosnia (fort 1): blockade at 196 h, starving at 220 h, surrender at 240 h, captured at 241 h. In Chromium on PC and in Pixel 7 emulation: the siege marker and section, the capture choice (Pillage 76×44 px on the phone), "Pillaged: output −30%" afterwards, no console errors. **Performance (D-083 rule G)**, Pixel 7 emulation, CPU ×4, x5000: siege running with the map still 1.3 ms of drawing per frame, siege while panning and pinching 2.3 ms (budget 4 ms: pass).
- **Closed 2026-12-26 (D-214):** a stormed fort gets a quarter of its walls back (`engine/capture.js`); raiding before a capture is D-099; the bots choose for themselves. Kept: an eliminated realm's armies stay on the map, and taking a province brings the realm back. *Noted then:* the free refill rate after a lifted blockade (D-089); whether a captured fort should keep its walls damaged; whether an occupier should be able to start pillaging the countryside before capture (the `Pillage` order item); what happens to an eliminated realm's armies; the 24 h choice window for bots (they will choose at once in M11).

### D-099 · ✅ · Raiding the countryside: the Pillage stance (M5, 2026-12-21)
- **Why:** the last war order of M5's economy side (GDD §7 "Raiding", D-040). Since D-098 an army standing alone in an enemy city blockades it automatically, so "an army that is not besieging can raid" needed a rule. The developer chose the four options below.
- **A stance (developer's choice):** `Pillage {armyId}` puts an own field army in raiding mode until `StopPillage {armyId}` (`army.raiding`; event `ArmyRaidStance`; refusals `UnknownArmy`, `NotOwner`, `NotFieldArmy`, `AlreadyRaiding`, `NotRaiding`). A raiding army **doesn't blockade or occupy** (`occupierOf` skips it): the garrison eats normally, the walls repair and nothing is captured. Stopping the raid lets the blockade start from scratch. The order is accepted while marching or fighting; it acts once the army stands still.
- **Moving (developer's choice):** the stance stays on while the army marches, 20% slower (`raiderSlowedPct`; link times ÷ 0.8 in `armyLinkHours`, so the route preview and ETA include it). It raids every hostile province where it stands still: in the city, or holding a road on that province's side. One order can sweep several provinces.
- **Where:** provinces of realms at war with the raider and independent minors (the battle rule `hostile`). A field army of the owner, or any non-hostile army, standing in the province stops the raid ("a reason to keep field armies at home"). Several raiding realms: the one with the most companies there raids.
- **Each economy tick of a raid** (`engine/raids.js raidTick`, after captures, before forts):
  - **Penalty:** the province gets a `raid` production penalty (`provinceProductionPenaltyPct` 50%) running until `penaltyLastsHoursAfter` (24 h) after the last raided tick. It multiplies with capture, pillage and raze penalties (D-098).
  - **Loot:** the raiders bank `lootPctOfProductionPerHour` (50%) of what the province would produce without the raid penalty: exactly the share the owner loses (`outputFactor(prov, time, "raid")`).
  - **Morale (developer's choice):** every `moraleStepHours` (12 h) of raiding, morale changes by `moraleChangePerStep` (−10), and it can't drift up while the raid penalty runs (`moraleTick`). Afterwards it recovers normally.
  - **Buildings (developer's choice):** every `buildingLevelLostEveryHours` (12 h), one level of a random building of `buildingCategories` (economy: Farmland, Lumber Camp, Mine, Horse Pastures, Market Town) is destroyed, through the seeded RNG (`tick_N/raid/<province>/<n>`), weighted by levels. A building with work queued is spared, so a finishing job can't skip a lost level.
- **Construction:** the D-086 block now also refuses new jobs while the raid penalty runs ("raided in the last 24 h", GDD §7). Work under way isn't paused.
- **Events:** `RaidStarted {provinceId, realm, owner, armyIds}`, `RaidMoraleLost {…, morale}`, `RaidBuildingLost {…, building, level}` (`building: null` when nothing is left to burn), `RaidEnded {…, hours, loot}`.
- **Data:** `buildings.json raiding`: `moraleChangePer12Hours` became `moraleChangePerStep` + `moraleStepHours`, and `buildingCategories` is new; `docs/buildings-tables.md` regenerated.
- **State:** schema v7 (migration `v6_to_v7`): armies get `raiding` (false), provinces `raid` (`{realm, since, loot, moraleSteps, strikes}` or null).
- **On screen:**
  - **Army section:** a Pillage / Stop raiding button beside Halt (hotkey P on PC, 44 px on phones) and, while raiding, the line "🔥 Raiding: loots enemy provinces where it stands, doesn't besiege, marches 20% slower".
  - **Province panel:** a "🔥 Raid" section (raider, loot so far, when the next morale drop and lost building come, no recovery or building until 24 h after), then "🔥 After the raid" with the running penalty ("Raided: output −50% until …"). Tooltip line "🔥 Raided by X".
  - **Map:** a flame in the raider's colour just right of the raided city's dot, on the overlay layer, fixed size, so a shield, siege tower or battle above the city stays visible.
- **Checks:** 10 engine tests (`tests/engine/raids.test.js`): the stance and its refusals, nothing in own land, loot equal to the lost share and banked, the penalty, morale steps with no recovery until 24 h after, seeded and weighted building losses (same seed, same losses; nothing left → `null`), queued work spared, no blockade while raiding and a blockade once stopped, slower marches, construction blocked after a raid, determinism and catch-up. 3 UI tests and a v6→v7 migration test. In Chromium on Europe 1200 (?realm=hungary), on PC (hotkey P) and in Pixel 7 emulation (Pillage button 99×44 px): the march to Bosnia shows 10 d 5 h instead of 8 d 4 h; on arrival the flame appears, no siege starts, the raid section shows the loot and the next losses, the tooltip says "🔥 Raided by Kingdom of Hungary"; Stop raiding starts the blockade while the raid penalty stays; no console errors. **Performance (D-083 rule G)**, Pixel 7 emulation, CPU ×4, x5000: raid with the map still 0.95 ms of drawing per frame, raid while pinching and panning 1.8 ms (budget 4 ms: pass). A real-phone check is still to do.
- **Closed 2026-12-26 (D-214):** trade is raided at sea (D-189 to D-203), and bots raid. Kept: a raiding army goes on raiding until it is told to stop. *Noted then:* whether work under way should pause in a raided province; whether a raiding army should stop raiding when it wins or loses a battle; raids on trade routes (M10); bots' raiding (M11, the raider personality); the balance of loot against upkeep, to be judged in bot games.


### D-100 · ✅ · Notifications from the event log, with single-player auto-pause (M5, 2026-12-21)

- **Decision:** notifications are a **UI view of the append-only event log** (rule 8): the engine emits nothing new. `ui/notifications/rules.js` turns each event into a notice for the player's realm, or none; `ui/notifications/view.js` shows them. Chosen with the user:
  - **Cards and a log:** important news pops up as a card over the map (top right on PC, under the top bar on phones, full width), at most 3 at once (urgent first, then news, then routine, newest first), each gone after 6 s real time or with ×. A card with a province opens it (select + centre). Every notice also goes into the **News** log behind the 🔔 button beside the realm picker, with an unread count (red when unread): newest first, the last 100; a floating panel on PC (hotkey N, Esc closes), a bottom sheet on phones that closes when an entry opens a province.
  - **Auto-pause (single player, host side only):** a switch next to the speed buttons, on by default, kept in `localStorage` (`medieval.autoPause`, a UI preference, not game state). It pauses the clock when **your** province is besieged, occupied, raided or lost, a battle with your army starts, or your realm falls. The card that stopped the clock says "Game paused". Never in multiplayer (rule 10).
  - **What is shown** (only events that involve the player's realm, plus world news every ruler would hear; fog of war, M9, will filter further):
    - **Urgent (red):** battle started (yours, pauses), battle lost, your province besieged / occupied / raided / lost (pause), garrison starving or surrendering, raiders burning your buildings, your army destroyed, upkeep unpaid, your capital moving, your realm eliminated (pauses).
    - **News:** battle won, a province captured (with "choose Occupy, Pillage or Raze"), your siege started, a siege on you lifted, raiders gone, upkeep paid again, your army retreating or blocked, other realms' capitals moving or falling.
    - **Routine (chosen by the user):** building or fort level finished, company trained, army arrived at the end of its march, your own raids (started, building burned, ended with the loot).
    - **Not shown:** echoes of your own orders (queued, moved, cancelled, merged…), each raid morale step, the capture choice.
  - The log starts empty when the page opens (old events aren't replayed); a new game starts a new log.
- **Why:** at x5000 a battle or a siege is over before you notice it on the map; the cards say what happened and where, the log keeps what scrolled past, and auto-pause gives single-player time to react, as GDD §23 X7 asks for v1 ("Event log → notification rules"). Keeping it out of the engine means multiplayer push (M16) can reuse the same rules on the server.
- **Checks:** 8 UI tests (`tests/ui/notifications.test.js`): who sees what for battles, sieges, occupations, raids, captures, upkeep and world news; which notices pause; routine notices for your realm only; silent order echoes; the cursor over the log (each event once, a new game starts over); card selection and log size; escaped HTML. In Chromium on Europe 1200 (?realm=hre), PC and Pixel 7 emulation: marching the HRE army into Brunswick, the clock stops at the battle with the card "⚔ Battle at Brunswick · Your army attacks Welf Germany (Otto IV). · Game paused" and the bell shows 2 unread; the card opens Brunswick; the log lists both notices and opens a province; with auto-pause off the game keeps running and shows "Defeat at Brunswick" and "Army 2 retreats"; the switch is remembered after a reload; tap targets 44 px on phones; no console errors. **Performance (D-083 rule G)**, Pixel 7 emulation, CPU ×4, x5000, raid running: 1.15 ms of drawing per frame with the map still, 2.57 ms while pinching and panning (budget 4 ms: pass). A real-phone check is still to do.
- **Closed 2026-12-26 (D-214):** season, call and trade notices exist. A filter per type is a wish for after version 1. *Noted then:* the 6 s card time and the 3-card limit; whether routine notices should be filterable per type (a settings menu, M12); an "upkeep heavy" warning before it goes unpaid (the user chose no engine warning in D-087; the resource bar shows falling stocks); season change, call to arms and trade-route notices arrive with M6 and M10; whether auto-pause should also stop for a battle of your ally (M10).

### D-101 · ✅ · Battle forecast in the route preview (M5, 2026-12-21)

- **Decision:** before a march into hostile troops, the route preview shows a **battle forecast** (GDD §23 X1, D-055). Chosen with the user:
  - **Where:** in the preview the player already sees before ordering: the PC hover tooltip (short: result, both sides, the effects that matter) and the army section's "Move here" option on both layouts (also losses by unit). Right-click and Move still order at once; there is no extra confirm step.
  - **Who counts:** the troops at the target **now**. The defending realm's armies there (field armies, plus a garrison that sallies out beside them, D-097), against the marching army and its realm's armies already standing there. If a battle is under way there, the forecast is the army **joining it** from the battle's current round. Hostile armies still marching to the target aren't counted; they are named in a warning ("1 enemy army is marching there (…), not counted").
  - **Certainty:** the expected result only, one run with randomness off ("Expected result with no luck either way"). No best/worst-case runs.
- **How:** `engine/forecast.js` `forecastBattle(rules, world, state, armyId, place)` is pure and builds **exactly the battle the engine would start** (same sides, same companies, same terrain and river, no fort bonus, same round limit, "a battle that drags on: the attacker falls back"), then fights it with `fightRound(…, null)`, the real combat code with randomness off. It never uses a separate formula. Besides the result it returns the modifiers that matter, read from the same rules the combat code uses: the defender's terrain and river bonus, each unit type's terrain multiplier, whether a cavalry charge lands, is stopped by spears or is impossible on that terrain, whether archers are screened by their line, and commanders (or none). To share those rules, `engine/combat.js` now exports `shareWithTag`, `screensBackLine`, `terrainMultiplier` and `defenderTerrainBonus`, which its own code uses too (no change to any result: the combat parity tests and the generated reference are unchanged).
  - Other cases: a fortified city held only by its garrison gives **"No battle: the garrison stays behind its walls"** with the garrison and the fort, and "your army will blockade it" (or "it won't blockade" while raiding, D-099). A battle between two other realms there gives "your army won't take part". Nobody hostile there: no forecast.
  - The UI words it (`ui/panels/forecast.js`): "You win / lose in about N h", each side's companies, losses and strength left, and up to 5 effects, the defender's terrain bonus first, effects that hit both sides alike said once ("Levy Bowmen fight at ×1.20 in hills (both sides)", "Neither side has a commander").
  - **Performance:** a forecast takes about 0.6 ms on the Europe map. The panel and tooltip refresh on every state change (each frame at x5000), so the UI remembers the last few forecasts and reruns one only when something it reads has changed (the armies in, marching to or beside the target, battles there, owner, fort, relations). In Pixel 7 emulation with the CPU slowed ×4 at x5000 and the forecast in the panel: 95% of frames within 16.8 ms, the same as without it (33 ms before the cache).
- **Fog of war:** the forecast reads the full state until fog of war exists (M9); it will then be given the player's `visibleState`, so it only counts troops the player can see (D-055).
- **Checks:** 7 engine tests (`tests/engine/forecast.test.js`): the forecast's companies match the `BattleResolved` start of the battle the engine then fights, and its result matches the combat code run with randomness off; the modifiers; joining as attacker and as defender, from the current round; a battle of other realms; a garrison alone behind walls; a garrison sallying out beside its army; approaching armies named, not counted; the state never changes. 5 UI tests (`tests/ui/forecast.test.js`). In Chromium on Europe 1200 (?realm=hre), PC and Pixel 7 emulation: hovering Brunswick shows "You lose in about 3 h", 4 companies against 7 (Welf army and garrison), "They defend in hills: 23% less damage taken"; Thuringia (only a garrison) shows "No battle: the garrison stays behind its walls … 1 company in the Palisade"; on the phone the same in the "Move here" option with losses by unit, Move button 44 px; no console errors. A real-phone check is still to do.
- **Closed 2026-12-26 (D-214):** the forecast knows fog, storming and sallies. Still open: the confirm step before a likely defeat, see D-214. *Noted then:* a confirm step for likely defeats if marching into a loss by mistake turns out to happen in play; a range (lucky / unlucky) if the single expected result misleads; counting armies that would arrive first once fog of war (M9) decides what may be seen; siege forecasts (time to starve or breach) with M7.

### D-102 · ✅ · Standing order "retreat to X if attacked by a stronger army" (M5, 2026-12-21)

- **Decision:** the first standing order of the core set (GDD §23 X2, D-056): **RetreatIfStronger**. Chosen with the user:
  - **When it fires:** on contact. When a hostile army reaches the army's city or road point and a battle would start with the army **defending**, it doesn't fight: it marches off to X at once, with no losses. The enemy holds the place; a garrison there stays behind its walls (no sally without its field army, D-097), so a fortified city is then blockaded (D-098). An army that is itself attacking, or joining a battle under way, never withdraws.
  - **What counts as stronger:** the battle forecast (D-101) on the battle about to start, the real combat code with randomness off. The army withdraws only if the forecast says its side loses, so terrain, unit counters, charge and the garrison sallying out beside it all count. An army that would win holds and fights.
  - **Target and lifetime:** X is a province of the army's own realm, picked in the province panel. The order stays after firing, until it is cancelled or replaced. If X is no longer the realm's, or is the province it stands in, or can't be reached, the army falls back to the realm's nearest province instead, like a normal retreat (D-096). With nowhere to go it stays and fights.
- **How:**
  - Orders `SetStandingOrder {armyId, kind: "RetreatIfStronger", provinceId}` and `ClearStandingOrder {armyId}` (`engine/orders/standing.js`). Refused: not your army, not a field army, not your province, the same order already set, nothing to cancel. Setting another province replaces the order. Events `StandingOrderSet`, `StandingOrderCleared`.
  - The check sits in `checkContact` (`engine/orders/battles.js`), before `startBattle`: `withdrawBeforeBattle` runs `forecastBattle` and sends each defending army with the order away with `depart(…, {retreat: true})`, emitting `ArmyWithdrew {realm, armyId, provinceId, road, dest, wanted, route, etaAt, enemy, reason}`. Anyone left (another army without the order) then fights as usual. Conditions are checked in `advanceTo`, as GDD X2 says, so bots (M11) and multiplayer get the same rule.
  - State: armies carry `standing` (null or `{type, provinceId}`). **Schema 8**, migration `v7_to_v8` adds `standing: null`. The headless fingerprint changes (942f4acb…) only because of the new field.
  - UI (`ui/panels/army.js`): with your field army selected, the panel of one of your provinces offers **"Retreat here if attacked by a stronger army"** with a Set button (the engine's `checkOrder` gives the reason when it can't be set); once set, the army section shows "🛡 Standing order: retreat to X …" with Cancel. Same on PC and in the mobile sheet (buttons 44 px). Notification (D-100): `ArmyWithdrew` is news for both sides ("Army 3 withdrew from Brunswick: a stronger army of … arrived: falling back to Westphalia, as ordered"); setting and cancelling are silent.
- **Checks:** 7 engine tests (`tests/engine/standing.test.js`): order validation; a weaker army withdraws with no battle and no losses and the order stays; without the order, or when it would win, it fights; X out of reach falls back to the nearest province; an attacker's order doesn't stop it attacking; the garrison stays behind its walls and the city is blockaded; determinism and catch-up. 3 UI tests (`tests/ui/standing.test.js`). Europe 1200 in Node: a strengthened HRE army marching on Brunswick makes the Welf army (ordered to Westphalia) withdraw at hour 146, reach Westphalia intact, and the HRE blockades Brunswick; without the order, the battle starts as before; with the HRE army as it starts, the forecast says the Welfs win and they fight. Chromium, PC and Pixel 7 emulation: Set on Bavaria, the order shown, no Set on enemy land, Cancel; buttons 44 px on the phone; no console errors. A real-phone check is still to do.
- **Closed 2026-12-26 (D-214):** standing orders for levies and recruiting came with D-167. The rest is kept as built. *Noted then:* more standing orders of the core set (blockade or assault on arrival with M7; levies after the harvest and in winter with M6; pausing recruitment over an upkeep share with M12); whether an army that withdrew should also leave a road point it was holding on the enemy's side; with fog of war (M9) the forecast will only count troops the defender can see.

### D-103 · ✅ · UI overhaul as its own milestone, M5.5, before M6 (2026-12-21)
- **Decision:** a separate UI milestone between M5 and M6, numbered M5.5 so that references to M6–M16 in code and docs stay right. Asked for by Vlad; findings, measurements and recommendations are in `docs/UI_REVIEW.md`, the target layout in `docs/wireframes/ui-v2.html`.
- **Why now:** M6–M10 each add UI (supply, sieges, commanders, diplomacy). The province panel is already four screens long, and rebuilding it later would mean redoing those parts too.
- **Choices confirmed by Vlad (2026-12-21):** windows float over the map (replaces D-073's shrinking map); holding a road takes Shift on PC or an explicit choice on mobile (changes D-097's input, not its rules); our own SVG icon set, about 40 icons; one medieval-style heading font stored in the repo. Each is built in its M5.5 task; GDD §21 is updated at the end of the milestone.

### D-104 · ✅ · Panels are updated in place (M5.5, 2026-12-21)
- **Problem:** panels replaced their whole HTML on every change. With something under construction that was about 13 times a second at the default speed, so the button was gone before the mouse came up: 0 of 10 clicks (90 ms press) gave an order.
- **Decision:** panels still build their HTML as a string (pure, tested in Node), and `patchHtml()` in `ui/dom/patch.js` changes only the texts and attributes that differ. Buttons and list rows are matched by their `data-*` attributes, so a button never becomes one with another order under the pointer. Used by the province panel, resource bar, tooltip, News log and debug overview. **Every new panel that refreshes while the game runs must use it.** Showing another province still replaces the whole panel.
- **Speed keys:** 1, 2, 3 pick the speed buttons from left to right (`ui/speedKeys.js`). GDD §21 says 1–4, but there are only three speeds, so 4 does nothing.
- **Checks:** 5 tests (`tests/ui/patch.test.js`). Chromium with construction running, 90 ms presses: 10 of 10 orders on PC at x168 and x336 and in Pixel 7 emulation at x168; focus stays on its button.

### D-105 · ✅ · Visual base: one theme, own icons, one heading font (M5.5, 2026-12-21)
- **Theme:** colours, sizes, fonts and the button types (main, secondary, danger, top bar) are defined once in `ui/theme.css`; `ui/styles.css` only does layout. New UI uses these, not one-off values.
- **Icons:** our own line-drawn SVG set in `ui/parts/icons.js`, replacing emoji, which look different on every device. The page holds one hidden sheet of drawings; `icon(name)` points to it. A test checks that every resource, building and unit has an icon.
- **Heading font:** Almendra (SIL Open Font License, licence file next to it in `ui/assets/fonts/`), latin and latin-ext, about 19 KB in total. Only the regular weight is stored: the bold file lacks letters such as č and š, so the browser thickens the regular one. Body text stays in the system font; map labels are unchanged.
- **Shared parts:** costs (what you can't afford is red), window heads, tabs and tooltips. Resource tooltips open on hover, keyboard focus or tap. Tabs are first used by the province window task.
- **Code split:** `ui/main.js` only starts the page; selection, orders, windows, clock and hotkeys have their own modules in `/ui`.

### D-106 · ✅ · Full-screen map, floating windows, one-row top bar (M5.5, 2026-12-21)
- **The map fills everything under the top bar and never resizes** (replaces the place in D-073). The province window floats at the left on a PC and over the lower half on a phone; News and the menu open at the right, one at a time.
- **Camera (`ui/map/camera.js`):** opening or closing a window moves nothing. Only when the selected province's city or name is under the window (or off screen) does the map slide, by the shortest way, 0.24 s (at once with "reduce motion"). The map can always be pulled past its edge by the window's size on the window's side, so border provinces can be uncovered; this doesn't depend on whether a window is open, or closing one would shift the map.
- **Opening view:** centred on the player's capital with the realm's provinces in view (at most zoom 4), leaving room for the province window on a PC. Home still shows the whole map.
- **Top bar:** realm shield and name (goes to the capital until there is a realm window), resources with the net per hour, date, season and VP, pause, two speeds, News, menu. One row from 900 px; on phones two rows, 89 px. From 10,000 a stock shows as "12.3k"; the tooltip has the full number. "Upkeep unpaid" hangs under the bar.
- **Choosing a speed also ends a pause**, by button or key, because the buttons are now a play and a fast-forward symbol.
- **Menu:** Playing as, auto-pause, controls (they replace the hints of the removed status bar), and a "Debug tools" switch for `?debug=1`, which phones can't easily type. x5000, Realms, tick, seed, Simulator and Headless exist only with it.
- **Measured (Chromium):** opening the capital's window moves the map 0 px (was 180). Map share of the screen with nothing selected: 89% in Pixel 7 emulation (goal ≥ 80%, was 68%), 94% at 1440 × 900. Orders still 10 of 10 clicks. x5000 while dragging, Pixel 7, CPU ×4: 14.8 ms of main-thread work per frame (16.0 before), longest task 62 ms (71 before): still over the 50 ms budget, to be looked at in the milestone's performance check.

### D-107 · ✅ · Province window with tabs and building tiles (M5.5, 2026-12-21)
- **Always in view:** name, owner, land, and four key numbers: morale, gold per hour (production before upkeep, the engine's `provinceProduction`), fort level with walls, VP. On a phone only the tabs stay while the sheet scrolls, and the sheet is always half the map, so the tabs don't jump.
- **Tabs:** Overview, Build, Recruit, Troops; Build and Recruit only for the player's own provinces. The window keeps the chosen tab for the next province; one without that tab shows its Overview. B and R open their tab, arrow keys move between tabs. Only the open tab is computed.
- **Build:** one tile per slot (built with level, in progress with a bar, empty), then fort and road, which use no slot. An arrow marks what can be upgraded now. Picking a tile shows its upgrade and Demolish; an empty one shows the new buildings, those that pay back first. Work in progress is on top, with Cancel.
- **What is folded:** poor investments (over `payback.poorInvestmentHours`) in Build, and companies that need another building or the capital in Recruit; open from the start if nothing else is left. What is only too expensive stays in the list, with the missing part in red: folding it would move buttons every time gold comes in. A reason that holds for the whole province ("Queue full") is said once.
- **Battle, siege, raid, capture choice** are in the Overview; the other tabs show a red strip that leads there. The selected army stays on top of every tab until it has its own bar (next task).
- **A double-click on Build gives one order,** because the next building moves into the ordered one's place: a second Build click within 0.3 s is ignored. (The browser's own click count was tried and dropped: it also counted quick separate taps on a phone, 7 of 10 were lost.)

### D-108 · ✅ · Army bar; orders go to provinces, roads on purpose (M5.5, 2026-12-21)
- **Army bar:** selecting an army opens its own bar (bottom centre on a PC, the bottom sheet on a phone) with its companies, what it is doing, and Move, Halt, Split, Merge, Pillage and Retreat to. The province window no longer opens by itself and no longer shows the army. On a PC both can be open; a phone shows one sheet at a time. Replaces the army section of D-094, D-097, D-099 and D-102. The Troops tab can select an army too.
- **Target (replaces D-097's input):** right-click, or Move (M) and then a click or tap, always means the **province**. An army's marker stands for the place it is at, so an army holding a road can be attacked or joined there. Holding a road takes **Shift** on a PC (right-click orders it, a click asks first) or **"Hold the road"** in the confirm card. Shift away from any road does nothing, so a miss never becomes an attack.
- **"Hold the road"** uses the spot picked if it is beside a road of the route, else the last road of the route, 45% along it: short of the border, so the army doesn't enter the target. The first version took any road near the tap, which on a phone meant long detours (3 d 15 h instead of 21 h).
- **Confirming:** right-click orders at once, because the tooltip already shows the route and forecast. Move asks first, in a card with the route, warnings and the battle forecast. After an accepted order the bar says so for 4 seconds; a refusal stays until the next action.
- **Split** takes whole companies and selects the new army. **Merge:** the other army joins the selected one, at once if there is only one, else after a choice. Both need the army to stand still (engine rule, D-092).
- **A command that can't be used stays pressable and says why,** since a phone has no tooltip.
- **Esc** goes back one step: the command, then the army, then the province window.
- **No engine or save change.** Styles avoid `:has()` in the play area: it cost about 1 ms per frame while armies move.

### D-109 · ✅ · Outliner and alerts (M5.5, 2026-12-21)
- **Outliner** ("Your realm", at the right on a PC, G hides it): Wars, Armies, In progress, Provinces. Every row goes to its place in one press; work opens the tab it belongs to. Provinces starts folded, and the whole list starts folded below 1200 px. What is open is remembered in the browser (an interface preference, not game state). On a phone it becomes the Realm and Armies tabs (mobile task).
- **Alerts** (round icons at the top): land under attack, upkeep unpaid, capture choice, idle armies, provinces where something could be built. Pressing one goes through its cases in turn. They are only for what can be acted on now: "could build" needs an empty queue **and** something affordable that pays back in reasonable time, and an army with a standing order, on a road, raiding or in foreign land isn't idle. What already happened stays in the News.
- **How often:** both are worked out at most every 0.4 s of real time while the game runs, and at once after an order or a selection.
- News cards moved to the left of the list, so they never cover it.

### D-110 · ✅ · Map modes and zoom detail (M5.5, 2026-12-21)
- **Modes:** Realms, War and peace, Terrain, Resources, Income. One button above the zoom buttons opens the list with a legend (V goes to the next one). Supply follows in M6. War and peace shows at a glance where you may attack: independents are always open, realms at peace are not.
- **Income** counts what each province makes now (season, buildings, morale, damage) in gold with `economy.json` resourceValue. Its steps split the map's provinces into fifths.
- **A mode only recolours provinces.** The colours change when an owner changes, and at most once a second while the game runs, so the base map still changes rarely (D-083).
- **Zoom detail:** while most of the map is in view, realms are named instead of provinces and roads are hidden; closer in, province names, then roads. Roads also show whenever an army is selected, because it can hold them. Independents get no name.
- **Names on the map** drop the title and the ruler: "Kingdom of France" is written "France". Full names stay in the windows.

### D-111 · ✅ · Tooltips (M5.5, 2026-12-21)
- **One kind of tooltip** for map, armies, resources, units, buildings, key numbers and buttons. Elements carry `data-tip="<kind>:<id>"` (explained by `ui/panels/tips.js`) or `data-hint="<text>"`; the browser's own `title` is no longer used, because it looks different everywhere and never shows on a phone.
- **What they add:** what a number is made of. Morale lists its parts and where it is heading, output its land, buildings, season and morale, units their numbers and ground, buildings their effect now and at the next level. All from the engine's own functions, never a second formula.
- **Touch:** a long press (0.45 s) on the map or on anything with a tooltip opens the same card and does nothing else; lifting the finger is then no tap. Things that aren't buttons also open theirs on a tap.
- **Not nested:** nested tooltips (Crusader Kings 3) stay out; they don't work on a phone and the windows already hold the detail.
- **Beside the window, not over it:** tooltips of the province window open next to it on a PC, so they don't cover the list.

### D-112 · 🟡 · Phone layout (M5.5, 2026-12-21)
- **Bottom tabs:** Map, Realm, Armies, News, Menu. Realm and Armies open the outliner's lists (D-109) as a sheet; Map closes everything. News and Menu left the top bar, so the date and the speed buttons have the first row to themselves.
- **Sheets** (province, realm lists, news) have three heights: head and key numbers, half, full. Drag the head; a flick goes one size further, pulling well below the smallest closes it, a tap on the head switches half and full. The head stays in place and only the content scrolls. The army bar keeps the height of its content.
- **One sheet at a time**, as before (D-108).
- **Held sideways** (under 900 px wide and at most 500 px high): the tabs are a strip at the left and windows open beside them at full height, because a bottom sheet would leave no map.
- **Realm names keep clear** of the army marker at their capital (adds to D-110).

### D-113 · ✅ · Refreshing the windows while the game runs (M5.5, 2026-12-21)
- **One part per frame:** province window and army bar at most every 0.1 s, top bar 0.25 s, lists and alerts 0.4 s, and never two in the same frame (`ui/chores.js`). Orders and selections still refresh everything at once, and when the game stops the rest catches up. The map itself moves every frame as before.
- **Reason:** the top bar worked out the realm's income every frame, which was a quarter of all work on a slow phone.
- "Could build" alerts look at three provinces per turn after the first look, so a large realm costs hardly more than a small one.
- **Result** (`docs/PERFORMANCE.md`, Pixel 7 emulation, CPU ×4, x5000, dragging): work per frame 16–17 ms before, 11–13 ms after; layout and style 2.7–2.9 ms before, 2.2–2.6 ms after. The longest-task limit of 50 ms is still missed now and then: 1 to 3 tasks of 51–79 ms in 22 s, much like before, mostly when the speed is switched and when the finger lifts. At x336, the fastest speed without debug tools, at most one of 50–54 ms.

### D-114 · ✅ · Levy pools (M6, 2026-12-22)
Four rules the design left open, confirmed by the developer:
- **Regrowth:** 1 company every 2 game days per province for 50 manpower, ×1.5 in Spring (`economy.json` `levies`). If a realm can't pay for all its pools, every one gets the same share. At 1 company a day France would need 200 manpower a day and earns about 154.
- **Disband:** in any own province, not in battle; survivors are back in their home pools at once.
- **Starting armies' levies** have no home: 1 grain per hour each, no production penalty. Otherwise every capital would start at −40%.
- **Captured home province:** its levies serve on without a home.

How it works (`engine/levies.js`, `engine/orders/levies.js`):
- `limit = terrain base × morale% + Farmland`; the pool regrows up to the limit less the companies raised from there, so a loss simply frees room that regrows. Raising needs whole companies.
- `army.homes` (`{province: {unit: companies}}`) follows Merge, Split (one home after the other, so a province's levies stay together) and battle losses (every home alike).
- The pool neither regrows nor can be raised while an enemy army is in the province. A captured province's pool and musters are lost.
- `RaiseLevies` covers one province; "Raise all" for the realm is the UI sending one order per province.
- Disband sends all of an army's levies home. To keep some, split them off first. Professionals can't be disbanded yet.
- Levies cost grain from now on, the starting armies' too; a fort's free garrison stays free.
- **State:** schema v9 (`v8_to_v9`): provinces get `levyPool` and `muster`, armies `homes`. Migrated pools start empty.
- The production and morale penalty: D-115.

### D-115 · ✅ · What raised levies cost (M6, 2026-12-22)
- **Rule (GDD §12, §13):** while any company of a province is mustering or serving, the province makes 40% less gold and grain, and its morale target is 10 lower (also in provinces with lasting loyalty). In Autumn the output loss doubles to 80%. The first company costs as much as all of them, as the design says. Numbers: `economy.json` `levies.whileRaised`; code: `engine/raised.js`, mirrored in `tools/maplib.py` (`levy_penalty`, `morale_target`).
- **"Raised in Autumn"** is read as "raised while it is Autumn", whenever the order was given: calling them up in Summer doesn't spare the harvest.
- **Gold and grain only.** Morale still lowers all output a little.
- **Getting home:** the lower morale also lowers the pool's limit, which would have cost levies just for serving. So survivors always fit back into their home pool, and a pool above its limit waits instead of shrinking. Only levies without a home are held to the limit.
- **Raids** loot from what the levied province still makes.
- One function, `provinceProductionNow`, now gives a province's output to the engine, the panel, tooltips, map mode and raids.
- **Measured (Europe 1200, every ready levy raised at the start of a season, 7 days, output in gold value):** 25–37% lost in Spring, 26–38% in Summer, 43–64% in Autumn, 23–37% in Winter; §22 aims at about 25–35%. France, Byzantium and Venice are highest because gold and grain are more of their output. With the levies' grain upkeep on top it is 39–61% outside Autumn. No numbers changed; the §22 targets become a check with the simulator task.

### D-116 · ✅ · Season calendar and SeasonChanged (M6, 2026-12-22)
- **Calendar** (`engine/seasons.js`): the season is worked out from the game time (`terrain.json` `seasons`: 4 × 7 days) and the scenario's `startSeason`, never stored, so saves don't change. `seasonInfo` gives the season, the next one, the year and when it starts and ends.
- **Event:** `SeasonChanged {season, previous, year}` is logged by the first system of the economy tick, on the first tick of the new season, so output of that tick already uses it. The first season of a match has no event.
- **Already in place and unchanged:** output (D-084), marching (D-093) and building time by season, terrain and climate.
- **Weather attrition:** the rates by terrain and climate exist and the route preview shows them, but armies don't lose HP yet. That comes with over-supply losses in the next M6 item, because the two add up.
- **News:** each new season is a card and a log entry, without pausing. Its text (output, marching on plains and in mountains, levies) is made from the data and gives the continental numbers.

### D-117 · ✅ · Supply limits, hunger and weather (M6, 2026-12-22)
- **Rules** (`engine/supply.js`, applied each economy tick by `engine/orders/supply.js`, mirrored in `maplib.supply_limit`, `supply_weight`, `attrition`): as GDD §13. Limit = (terrain + river + buildings) × season × ½ outside the realm's own land (`terrain.json` `supply.hostileMultiplier`). Loss per hour = 0.05% for each company over the limit (at home too) + weather outside own land. Every company of the army loses its share; levies' homes shrink with them, so their pools regrow.
- **Readings of the design:**
  - A realm's field armies in a province **share** the limit, so splitting on the spot doesn't help; spreading out does. Each realm has its own share.
  - Garrisons use no supply and lose nothing: they live off the fort's food. The "0 under blockade" rule therefore needs nothing extra until sieges (M7).
  - A marching army is fed by the province on its side of the border.
  - Troops in a battle are spared until it ends, because the battle keeps its own count.
  - Independent lands count as foreign (half). Allied land follows with alliances (M10), Logistician and Winter Campaigner with commanders (M8).
  - The climate scales the season's supply penalty like every other penalty (winter ×0.6 is ×0.4 in the north, ×0.8 in the mediterranean).
  - The Druzhina's bonus is for weather, not hunger.
- **An army worn down to nothing** is destroyed (`ArmyDestroyed`, reason `attrition`).
- **State unchanged:** nothing is stored, saves stay version 9.
- **On screen now:** the route preview warns with the loss per day in every province entered; the army bar says what an army is losing and why. The rest (province panel, hover, alerts) is the next M6 item.
- **Measured (Europe 1200):** a small army abroad loses 15% on plains, 29% in hills, 40% on steppe and 57% in mountains over a winter week (§22: 15 / 30 / 40 / 55). Ten companies of levies abroad in summer lose 26% a week on plains and 41% in mountains.
- **Closed 2026-12-26 (D-214):** damaged companies recover (D-179); Bulgaria's start is kept (D-209). *Noted then:* Bulgaria's starting army (6 supply) is over its hill capital's limit in Spring (4.5) and loses about 2% a day standing still. Damaged companies still never heal (open since D-096).

### D-118 · ✅ · Supply and season on screen (M6, 2026-12-22)
- **One source:** `provinceSupply(rules, world, state, pid, realmId)` in `engine/supply.js` gives a province's limit for a realm, what its field armies there use, the parts of the limit (`supplyParts`, which `supplyLimit` is now made of) and the weather's toll. The window, tooltips and map mode all read it.
- **Province window:** a Supply section in the Overview, in both layouts: companies fed, companies here, a warning when that is too many, and what the weather costs there. Its tooltip lists the parts. The province's hover and long-press card has one line.
- **Numbers are for the player's armies:** half outside own land, so the map mode shows where the player can go, not what the owner has.
- **Map mode Supply** (promised in D-110): fixed steps of 2, 4, 6 and 9 companies, the same all year, so the map visibly pales in winter.
- **Alert "Armies short of supplies":** only for hunger (0.5% a day or more, so a crumb over the limit doesn't nag), because the player can fix that by moving or spreading out. Weather losses alone show in the list of the realm, the army bar and the route preview.
- **Season indicator:** the season under the clock has a tooltip (hover or tap): what it does and when the next one starts.
- **State unchanged:** nothing is stored.

### D-119 · ✅ · Levy and winter targets in the simulator (M6, 2026-12-22)
- **What runs:** `seasonTargets` in `balance_targets.json`, by `tools/seasonTargets.js` with the real engine: in `npm run seasons`, as a second table in `tools/simulator.html`, and in the tests, so CI fails when a change breaks them. No Python twin: these need a scenario and the running economy, and the parts they rest on (production, penalty, weather) already have parity tests.
- **L1, levy cost 25–35%:** every realm of Europe 1200 raises every ready levy at the start of a season and keeps them for all of it; the cost is the production not made, in gold value, for the median realm. Measured: 31% Spring, 32% Summer, 30% Winter.
- **Reading of §22:** "costs 25–35% of income" is taken as **production lost**, because §12 lists the levies' grain as a separate cost. With the grain they eat the median is 50–53% (reported next to the target, not checked). To bring that total to 25–35% instead, the penalty would have to fall to about 25% **and** the grain to half.
- **L2, Autumn 45–65%:** new. §13 doubles the penalty at harvest, so the 25–35% can't hold there; measured 54%.
- **W1–W4, winter week abroad:** §22's 15 / 30 / 40 / 55% with 5 points either way, continental climate, an army that is fed. Measured 15 / 29 / 40 / 57%.
- **No numbers changed.**

### D-120 · ✅ · No free parking: others' land runs out, allies share one limit (M6, 2026-12-22)
Asked for by the developer: an army must not live off another player's province for free. Until now a small army stayed in enemy land without losses outside Winter.
- **Built, enemy and independent land:** a realm's field armies get their half limit for 3 days, then less each day, nothing from day 10 (`terrain.json` `supply.foraging`). Time counts per province and realm while any of its field armies is there, whatever its size, so splitting or swapping armies doesn't help. Away, it recovers half a day per day, so hopping between two provinces wears both down.
- **Own land** never runs out; a captured province starts fresh for its new owner. Each realm still has its own limit: an enemy army doesn't lower the owner's.
- **Sieges:** a Stone Keep starves in under 5 days, where the added loss is at most 1 point of strength. Longer blockades (big castles, Granaries) cost clearly more: 4 companies on plains in Summer, fed for good before, lose 12% by day 10.
- **Design only, allied land (M10):** host and guests share one limit; the host's armies are fed first, guests share the rest by need. Replaces "full limit for allies" in GDD §18a.
- **Not chosen:** feeding armies from the bordering own province. It needs supply lines, which are harder to show and for bots to handle.
- **On screen:** the province window and army bar say how long the food lasts, the supply tooltip shows how much is eaten. The route preview uses the land as it is now; it doesn't count recovery on the way.
- **State:** schema v10 (`v9_to_v10`): provinces get `foraged` `{realm: game ms}`, only for realms that ate there.
- The days are starting values to tune in play.

### D-121 · ✅ · Siege stances: Bombard and Assault (M7, 2026-12-22)
- **Orders:** `SiegeStance {armyId, stance}` (`blockade` or `bombard`) and `Assault {armyId}`, given through any army in the siege; they hold for the realm's whole siege. Refusals: `NotBesieging`, `SameStance`, `NoSiegeEngines`, `AlreadyBreached`, and those of every army order.
- **Bombard:** engines wear the walls down each economy tick, at the simulator's rate. The garrison goes on eating its food. The price of a breach is the walls themselves: the captured fort keeps 25% of its HP (GDD §7).
- **Only siege engines bombard.** GDD §14 says so, while §10 also gave a time for Men-at-Arms (~44 h). §14 is followed; the §10 figure stays as a simulator check.
- **Assault:** a battle with the fort's bonuses, by all besieging armies of the realm. A beaten garrison is destroyed, beaten attackers retreat as after any battle. A breach, before or during the assault, removes **every** fort bonus (§14).
- **Correction in both simulators:** engines no longer hit the garrison through standing walls (§10: "siege units hit the fort if there is one"). All 29 targets pass as before; none has engines in an assault.
- **Relief:** the garrison's field army arriving calls the assault off (`AssaultCalledOff`) and starts a field battle in the open, garrison included.
- **Fixed on the way:** starvation restored losses the garrison had taken in fighting, because it was worked out from its size when the food ran out. It now takes a share of what is left.
- **On screen:** the siege with Blockade, Bombard and Assault in the army bar; Assault asks first and shows the forecast (`forecastAssault`, the real combat code). Walls in the province window, news for breaches and assaults.
- **State:** schema v11 (`v10_to_v11`): `occupation.stance`, `battle.assault`.
- **Measured (plains, no luck, against the free garrison):** 4 Men-at-Arms fail at a Stone Keep, 8 take it and lose 23%, 12 lose 10%; after a breach 4 take it and lose 9%.
- **Garrison losses after a siege:** settled in D-122.

### D-122 · ✅ · Garrisons recover after a siege (M7, 2026-12-22)
Asked for by the developer: a garrison that repels a besieging army should recover over time, like the food stock.
- **Built:** outside a siege or battle, what is left of a garrison grows back for free, one company every 12 game hours (`fortifications.garrisonRefillHoursPerCompany`), up to the fort's free garrison, or the scenario's garrison for minors ("refill their garrison slowly", GDD §5, not built until now). It works after any end of a siege, and after a field battle beside its realm's army.
- **Pace:** a Stone Keep goes from almost nothing to full in 36 h; its food takes 24 h. Attacking again soon after a failed siege pays off. A first value to tune.
- **Same rules as walls and food:** nothing under siege; nothing while upkeep is unpaid.
- **A garrison that is gone** (surrendered, stormed) doesn't return: a captured castle still needs a finished fort level for a new one (D-098).
- **On screen:** the Troops tab says when the garrison is at full strength again.
- No change to the state shape.

### D-123 · ✅ · Allies besiege together (M7, 2026-12-22)
Asked for by the developer. Before, two realms at one castle never added up: only the one with the most companies besieged it.
- **One siege:** the armies of the leading realm and its allies count as one force, and all their engines hit the walls.
- **Leader:** the realm that began the siege; if they arrive together, the bigger contingent. It alone picks the stance and gets the province (loot, capture choice). A bigger ally arriving later doesn't take the lead, so nobody can steal a siege. If the leader leaves or is beaten, an ally still there leads on (`SiegeLeaderChanged`) without starting over.
- **Assault:** each realm sends only its own armies, because an ally shouldn't be able to spend your troops. Allies can join an assault under way, and the forecast then shows both together.
- **Realms that aren't allies** still don't add up, even when both are at war with the owner: only the stronger side besieges.
- **Alliances themselves come in M10.** `relationStatus` may now be "alliance" and `allied()` is the only place that reads it, but no order or scenario can set it yet, so in play nothing changes until M10. Tests set it directly. No change to the state shape.
- **Not included:** allies fighting a field battle side by side. A relief army fights one of the besieging realms at a time until M10's joint battles.

### D-124 · ✅ · Siege engines built on site (M7, 2026-12-22)
GDD §14 set the idea and `terrain.json` the terrain multipliers; these are the details it left open.
- **Orders:** `BuildEngine {armyId, unit}` and `CancelEngine {armyId, jobId}`, through any army in the siege. The finished engine joins the army that ordered it, or another of its realm's there.
- **Crew:** a commander, or 2 companies of Men-at-Arms (or the unique unit in their place) among the realm's armies at the siege, not in one army, so splitting an army doesn't matter. Weakened companies count. Checked when ordering, not again later.
- **Know-how:** a Siege Workshop of the engine's level in any province of the realm. Higher levels don't speed up building on site.
- **Queue:** one at a time per realm and siege, up to 3 waiting, like recruitment. Allies in a joint siege each have their own.
- **Refund:** 75% of the engine being built, all of the waiting ones, both when cancelling and when the siege ends for any reason. Losing everything on leaving would only punish players who forget to cancel first.
- **During a battle there** a finished engine waits until the fighting is over.
- **Speed (Battering Ram):** 9 h on plains, 7.2 h in forest, 12 h on the steppe; hauling one to the next province takes about 10 days.
- **State:** schema v12 (`v11_to_v12`): `occupation.works`.
- **Commanders** don't lead armies before M8, so until then only Men-at-Arms make a crew and the Siege Engineer bonus is tested but not seen in play.

### D-125 · ✅ · Sallying out (M7, 2026-12-22)
GDD §14 gives the idea (one combat round, then back behind the walls); these are the details it left open.
- **Order:** `Sally {provinceId}`, by the owner of a besieged castle. The garrison attacks every besieging army, allies included, in the open; raiding armies in the countryside are left alone.
- **Fought at once** when ordered, not over the next hour. Otherwise the siege would stand still meanwhile and a garrison could stretch its food by sallying, and an army arriving in that hour would need rules of its own.
- **Once per 12 game hours** (`fortifications.sallyCooldownHours`), a first value to tune.
- **The outcome:** besiegers who break (below 30% strength) retreat, which ends the siege. A garrison never retreats, it goes back behind the walls; one that is wiped out leaves the castle open.
- **Measured (3 Levy Spearmen on plains, no luck):** against 4 unguarded rams it loses 5% of its strength and destroys 0.3 rams; with 4 Men-at-Arms on guard it loses 54% and destroys 0.1 rams. No special bonus was needed: the screening rule of the combat code already does it.
- **Besiegers count as the defender,** so they get the terrain and river bonus, like any army attacked where it stands.
- **Independent provinces and bots** don't sally yet: that is a decision for the bots (M11). Nobody besieges the player before then either.
- **State:** `occupation.salliedAt`, added to schema v12, which isn't merged yet and has no saves.

### D-126 · ✅ · Standing siege orders (M7, 2026-12-22)
GDD §23 X2 asks for "blockade or assault on arrival"; these are the details.
- **One order per army,** `army.siegeOrder`: `blockade` (default, what armies did before), `bombard` or `assault` ("Storm" on screen). Order `SetSiegeOrder {armyId, siegeOrder}`, allowed at any time, also on the march or in battle. It lasts until changed, is copied by a split, and in a merge the army that stays keeps its own. Kept apart from `army.standing` (retreat from a stronger army, D-102), so an army can have both.
- **Bombard** starts as soon as the siege has an engine, so also when one is finished on site (D-124).
- **Storm** doesn't attack blindly: only when the forecast (the real combat code, no luck) says the realm's armies there win with at least 70% strength left (`fortifications.stormOrder`). Until then the army bombards, or blockades without engines. It looks when the siege starts and every hour after. All the realm's armies at the siege attack together, as with the Assault button.
- **Why 70%:** at 50%, 4 Men-at-Arms with 3 rams storm a Stone Keep at once and lose 44%; after breaching the walls first they lose 5%. A first value to tune.
- **The player's word goes first:** choosing Blockade or Bombard at the siege becomes the order of the realm's armies there, so the standing order never undoes it. Choosing Bombard keeps an order to storm.
- **Allies:** only the leader's armies decide the stance; each realm storms for itself (D-123).
- **On screen:** the army bar's "Retreat to" button became **Orders**, with both standing orders. The confirm card of a march to a hostile castle offers the three choices too.
- **State:** `siegeOrder` added to schema v12 (not merged yet, no saves). The headless fingerprint stays: that game has no armies.

### D-127 · ✅ · Siege timing targets and siege display (M7, 2026-12-22)
- **What runs:** `siegeTargets` in `balance_targets.json`, by `tools/siegeTargets.js`: a full castle on plains is besieged in the running engine until it falls or its walls are breached. In `npm run seasons`, in a table of `tools/simulator.html`, and in the tests. The assault target of §22 is combat target **F2** (Stone Keep, equal cost, no engines), in Python and JS, so there are now 30 combat targets.
- **Measured:** blockade of a Stone Keep 4.9 days (B1), with a level 1 Granary 6.9 days (B2, new), 4 rams breach in 9.0 h (B3), defenders trade 11.8 times better than an equal-cost assault (F2, needs 2).
- **B1, open for the developer:** §22 asked for 5–6 days, but §14 (4 days of food, then 5% an hour) can only give 4 days + 20 h + 1 h to capture. The rules stay as they are and the target accepts 4.5–6. To land inside 5–6 instead, starvation would have to slow down to 4% an hour (5.1 days).
- **Three ways to take a Stone Keep** (the goal of M7) are one test: starve it, breach and storm, storm over standing walls.
- **On the map,** the ring of the siege marker is the garrison's food, in eighths so the map layer rarely changes; it turns red while they starve. A cracked tower means breached walls. The province window shows food and walls as bars too, and the tooltip says both in words, so nothing depends on reading the ring.
- **Performance check, end of M7** (docs/PERFORMANCE.md, scripted: Pixel 7 emulation, CPU ×4, x5000, panning for 22 s; no real phone): with three sieges on the map 7–8 ms of work per frame, of which 1.3 ms style and layout. Longest task 59 and 68 ms in two runs, both as x5000 starts, plus one of 51 ms; none without sieges. So slightly over the 50 ms budget at the debug speed, as in M5.5.

### D-128 · ✅ · Characters, names and traits (M8, 2026-12-22)
- **Data:** `engine/data/traits.json` (the 12 traits of GDD §11 with their effects as numbers, which can't go together, and the ranges for new characters) and `engine/data/names.json` (given names and bynames for all 12 cultures). JSON like every other data file, not the `.js` file the milestone named.
- **Generator:** `engine/characters.js`. Each character is rolled from `seed(gameSeed, "<char id>/generate")`, so the same match has the same people and nothing else shifts when one is added. What the scenario gives (martial, age, traits) is kept. A name is only used twice once a culture has run out (about 200 each).
- **Ranges, a first guess:** age 22–50, martial 3–7 (room to grow to 10), 40% chance of a second trait. **Excluded pairs,** also new: Brave or Reckless with Cautious, Cruel with Just. Scenario characters may still have any pair.
- **The engine now refuses** scenarios with unknown traits, more than 2, a ruler's trait on a commander, martial outside 1–10, or a generated character of a culture without names. `tools/maplib.py` reads traits and cultures from the same files.
- **On screen:** the Troops tab lists the lords in a province with age, martial and what each trait does.
- **Not yet:** traits and martial change nothing until commanders lead armies and the effects are applied (next M8 tasks).
- **State:** no new fields, still schema v12: generated commanders have a name, age and traits where they had none.
- **Closed 2026-12-26 (D-214):** 40% it is, in both places (D-209). *Noted then:* §11 gives a Siege Engineer −25% build time, §14 and the data −40% (built in D-124). Left at 40%.

### D-129 · ✅ · Appointing commanders and giving them armies (M8, 2026-12-22)
- **`AppointCommander {}`:** 1,000 gold, a first guess: half the default ransom of a martial-5 commander (2,000), so a captive is worth buying back only for his place or his skill. He enters service at the capital at once, made up as in D-128.
- **Places:** 2, plus 1 per own province with Training Grounds 3, at most 4 (GDD §11). The ruler doesn't count; a captive keeps his place, the dead don't. Losing a Training Grounds sends nobody away, but nobody new can come.
- **`AssignCommander {characterId, armyId?}`:** in the army's province at once; elsewhere he **rides** there like one Light Cavalry company, on roads his realm's armies may use. Reason: moving at once would let the best commander appear in any battle on the map. Without `armyId` he gives up his command.
- **On the way** he leads nobody and can't be sent elsewhere. If the army has marched on, he catches up; if it has merged, he goes to the army it joined; if it is fighting, he waits until the battle is over; if it is gone, he stays where he was going, or returns to the capital if that isn't his realm's land.
- **Replacing** a commander leaves the old one free in the army's province. Marching and fighting armies can't change commanders.
- **What counts now:** martial in battle (the code was there since M5), the crew for siege works, and the Siege Engineer's building speed. The other traits follow in the next task, and the card says so.
- **On screen:** a line in the army bar with who leads and what it does, and a card with every lord and the Appoint button.
- **Data:** `appointment` in `traits.json`. **State:** schema v13, `characters[id].travel`.

### D-130 · ✅ · What traits do in play (M8, 2026-12-22)
- **In battle** the commander with the best martial leads the whole side, his traits with him (`sideOf`). Damage shares add up (Brave +10% and Cavalry Master +15% = +25% for knights in melee), then multiply the rest. The forecast runs on the same numbers and names the traits that matter.
- **Defender:** in any battle on his own realm's land, attacking or not.
- **Inspiring (my reading):** armies have no morale of their own, only the ×1 factor in the damage formula. +15 counts as 115 of a normal 100, so +15% damage. It is the strongest battle trait: 1.32× for a mixed army, 1.4× for levies alone. Turning it down needs only `armyMoraleAdd`.
- **Cruel (my reading):** "occupied provinces" are those he captures: morale drops 10 at once and then heals. His blockade eats food and starves the garrison 30% faster, for the whole besieging force.
- **Siege Engineer:** the best one there helps all engines, whoever leads.
- **Logistician, Winter Campaigner:** for their own army only. Winter Campaigner halves winter's penalty on terrain, passes and straits, and winter weather losses. A lord who rides alone has it too.
- **Just:** +5 on the morale target of every province while the ruler is free, also where a scenario fixes the loyalty.
- **Experience:** a victory counts for each commander on the winning side whose army is still there, assaults and sallies included; the count starts again with each point of martial. Raids and starved castles don't count.
- **Not yet:** the chances to be killed or captured (next task), and Ambitious demanding land (v1.5).
- **New target C2:** a battle trait on troops it suits is worth 1.05–1.35× between equal armies. Measured: Cavalry Master 1.15, Brave 1.17, Defender 1.30, Inspiring 1.32.
- **State:** still schema v13 (not merged yet): `characters[id].wins`, and `effects` on the sides of a battle.

### D-131 · ✅ · Capture, ransom, release and execution (M8, 2026-12-22)
- **When:** the army is destroyed (50% captured, 20% killed, GDD §11), or beaten and falling back (10% and 4%, my first guess). GDD §11 named only destruction, §10 also "routs". Destruction alone would almost never happen: armies break at 30% strength, and in a test of 60 battles each, an army outnumbered 2, 3 or 10 to 1 always got away. A battle nobody wins in time takes nobody.
- **Traits:** Brave ×1.5 on both chances, Cautious −30% on capture; together never above 100%. The dice come from the battle's and the commander's id.
- **Rulers** are captured, killed and executed like commanders; what follows is D-132.
- **Ransom:** the captor names a price (`Ransom` with gold), from 1 gold to twice the default of 400 × martial, or takes it back (without gold). The captive's realm pays exactly that price with the same order, and he is free at its capital at once. Nobody pays without agreeing.
- **Independent provinces** ask the default price at once, because nobody plays them; the gold leaves the game.
- **Release:** +5 on the morale target of all the captor's provinces for 3 days. **Execute:** −10 there for 3 days, and +10% damage in the victim's battles for 3 days, against anyone. My numbers. The same deed again starts the days anew, it doesn't add up. Trust from released captives comes with M10.
- **A captor without land** loses his captives; they go home. Peace alone frees nobody.
- **Bots (`bots/lords.js`):** the first bot behaviour, brought forward from M11. The host asks them every game hour: a standing army without a commander gets the best free one there, captives get the default price, and a ransom up to 1.25× the default is paid if 200 gold is left. Without this, no bot army would have a commander to capture and nobody would pay. Side effect: bot armies fight better than before (no −10% for lacking a commander).
- **On screen:** the captives are at court (D-133; at first a section in the list of the realm), an alert when a decision waits, and news of every step. Executing asks twice.
- **Data:** `captivity` in `traits.json`, `global.lords` in `bot_personalities.json`. **State:** still schema v13 (not merged): `characters[id].captivity`, `realms[id].deeds`.

### D-132 · ✅ · Ruler death, heirs, the succession crisis and revolts (M8, 2026-12-22)
- **Age:** all characters turn a year older each match year (28 game days). Only rulers die of age: from 45 on, at the start of each season, 0.2% plus 0.2 points per further year, at most 15%. So Enrico Dandolo (93) has about a 1 in 3 chance to die in a year, and most rulers of 1200 are safe for a whole match unless they fight. My numbers.
- **Heir:** GDD §11 left open when an heir is made up and when the best commander takes over. A ruler of 34 or more (a child of 16 born when he was 18) is followed by a made-up heir of 16–40; a younger one by his free commander with the best martial, who keeps his army and leaves his commander place free; without one, by a relative. The heir rules at once.
- **Crisis:** −15 on the morale target of all provinces for 3 days. Another death in a crisis starts the days anew.
- **Revolts:** once per day of the crisis, every province below 40% morale has a 20% chance. Never the capital, a province with a standing field army of its realm (the counter-move), or one under siege or with a battle. On the 1200 map a crisis endangers nearly all outer provinces of Byzantium, one of the Welfs, and nobody else's at the start.
- **What a revolt does** was not defined. It becomes independent (owner `minor_rebels`, on every map), the garrison goes over with the strength of an ordinary independent garrison, queues and the levy pool are lost, lords there get away to the capital.
- **Not built:** revolts outside a crisis below 30% morale (GDD §6). No milestone has them; the later "rebellions" item would.
- **Executing a ruler** costs the captor the same as executing a commander; the victim gets the crisis on top of his revenge.
- **Data:** `succession` in `traits.json`. **State:** no new fields; the crisis is one of the realm's `deeds` (`engine/deeds.js`), its daily checks are scheduled `RevoltCheck`s.

### D-133 · ✅ · The realm window: the court (M8, 2026-12-22)
- **What it shows:** the ruler (martial, traits, where he is, who would follow him, his chance to die of age), the commanders with their places, appointing a new one, and the captives. An own lord held by others is listed with his ransom beside him.
- **PC:** a window in the province window's place, opened by the shield in the top bar or C; the two replace each other. This is what the UI review (U2) planned for the shield; it no longer goes to the capital, which is one press away in the province list.
- **Phone:** the Realm tab has two pages, Affairs (crisis, wars, work, provinces) and Court. The shield opens Court.
- **Captives moved** out of the narrow list of the realm: its rows are links, and a ransom needs room for buttons. The succession crisis stays in the list, where the provinces at risk are links.
- **The heir shown** comes from the function the engine uses when the ruler dies (`heirOf`). A child or relative has no name before that.
- **Giving command** stays in the army bar, because it depends on the army.

### D-134 · ✅ · Commander targets played in the real game (M8, 2026-12-22)
- **What "#17" is:** the number comes from an older list of targets. The matchup itself (martial 8 vs 5 gives 1.15–1.3) has been C1 since the combat simulator, but only in the combat formulas.
- **New C3–C5** use the engine: a commander is put in charge by order, his army marches into an open plain and fights. Commanders there have no traits (C2 covers traits).
- **C3, his worth: 1.15–1.3**, the range of C1. It compares his battle with the same one under equal commanders, because a marching attacker arrives slightly worn and an even fight gives him about 0.94, not 1.
- **C4 and C5, my reading of "matter but don't dominate":** he wins at least 75% of battles between equal armies, and at most 25% against an army a tenth bigger. So 3 martial points are worth a little less than a tenth more troops. (Against an army a fifth bigger the check would not notice commanders three times as strong.)
- No game number changed.

### D-135 · ✅ · Fog of war: what a realm sees (M9, 2026-12-22)
**Confirmed by the developer:** two levels of detail (rough from the border, full only with an army there or scouting cavalry next to it), owner and fort level always known, and last-seen markers kept for 3 game days. This settles the milestone text, where armies outside vision were both invisible and shown as small, medium or large.
**How it is built:** `engine/vision.js`, `engine.visibleState(state, playerId)`: a pure view that shares the state's objects. Unknown facts are `null`, armies out of sight are missing, and `sight` says how well each province is seen. The state itself doesn't change, so no migration. Numbers are in `terrain.json` `vision`.
**Smaller choices:**
- **Buildings, morale, food, walls and garrisons need a full look**, not just the border. Planning a siege therefore calls for a scout.
- **An army without cavalry sees only the province it is in**, not the ones around it. Any light cavalry in it is enough to scout.
- **Own land hides nothing**, forest or not: the people there report.
- **Sizes:** small up to 5 companies (the starting armies of most realms), medium up to 14, large above.
- **Even in full view a realm's plans stay secret:** recruitment, levy pool, standing orders and an army's route beyond the road it is on.
- **Lords:** name, age, martial and traits are common knowledge; where they are is not.
- **Events:** a player gets those his realm takes part in, plus world news without details (conquests, revolts, dead rulers, moved capitals, fallen realms, seasons).
- **Allies' shared vision** comes with alliances (M10).
**Screen and bots:** switched over in D-136.

### D-136 · ✅ · The game screen plays under fog of war (M9, 2026-12-22)
**How it is built:** `host/playerHost.js` wraps the local host and hands out only `visibleState`: `getState`, `update` and the answers to orders. The UI has no other source; `tests/host/playerHost.test.js` enforces it (what the host returns, and that no UI file reaches for the real state). Orders are still checked against the real state. Bots decide from their own view too, so they play under the same fog.
**Smaller choices:**
- **Unknown is said, never guessed:** hidden numbers read "?" or "Unknown", with how to find out.
- **Army shields show dots instead of a number** for an army seen roughly: one small, two medium, three large.
- **Forecast:** no numbers against troops that can't be counted. It says how big the army looks, that a castle's garrison is unknown, or that an army may be waiting out of sight.
- **Map:** provinces out of sight are darker in the Realms map mode; the other modes keep their legend's colours. The Income mode marks provinces with unknown output.
- **Supply** of foreign land is shown from its terrain; its buildings may add to it.
- **Debug:** `?debug=1` starts with the fog on, so testing shows the real game. The menu's "Full map" switch lifts it at once, without restarting. The realm overview always shows every realm.
**Cost:** a view takes about 0.1 ms per frame on a PC.

### D-137 · ✅ · Last-seen markers (M9, 2026-12-22)
**Confirmed by the developer (with D-135):** faded, with its age, kept 3 game days (`terrain.json` `vision.lastSeenDays`), gone as soon as you see that the army has left.
**How it is built:** `engine/sightings.js`, `updateLastSeen(rules, world, lastSeen, before, view)`: pure, compares two views of one player. The memory is plain JSON and belongs to whoever hands out views (`host/playerHost.js` now, the server later), not to the game state: what one player remembers changes no rule, so there is no migration. Saves (M12) must store it, or the markers are lost on loading.
**Smaller choices:**
- **An army that marches out of sight** is marked where it crossed the border and counted in the province it entered: the province it left visibly doesn't hold it any more.
- **No marker** for garrisons, or for an army that vanishes in a province you still see: it was destroyed or merged there.
- **It keeps what you knew:** the companies if you had counted them, else the rough size.
- **Hostile armies last seen at the target** are warned about in the route preview, but not counted in the forecast.
- **A click or tap on the marker** opens that province's Troops tab: an army you can't see can't be selected.
- **Bots** have no memory yet; M11 can give them the same function.

### D-138 · ✅ · How relations and alliances are stored (M10, 2026-12-22)
- **State, schema v14:** `relations["a|b"]` is `{status: "war", since}` or `{status: "truce", since, until}`; a truce past its end counts as peace. `alliances[id]` is `{id, foundedAt, members: {realmId: {since}}}`. Migration v13 → v14 adds an empty `alliances`.
- **Each member's own joining time is kept** next to the founding time. The early-win rule needs an alliance at least 4 days old so that nobody joins the leader at the last minute; with the founding time alone, a newcomer to an old alliance would get round it. The victory task decides how to use it.
- **An alliance of one ends.** A realm without provinces leaves its alliance.
- **Limit:** the scenario's `maxAllianceSize`, else a third of the realms, at least 2 (`world.maxAllianceSize`).
- **Starting alliances** now work in scenarios (checked by the engine and `validate_map.py`: size, known realms, one alliance each, no war among members). Europe 1200 has none.
- **Public:** every player knows all wars, truces and alliances (`WarDeclared`, `AllianceFormed`, `AllianceLeft`, `AllianceEnded`).
- **Not yet:** no order makes or ends an alliance, and being allied only matters for joint sieges (D-123); the next M10 items bring the rest.

### D-139 · ✅ · Diplomacy orders (M10, 2026-12-22)
All hours are in `engine/data/diplomacy.json`; orders in `engine/orders/diplomacy.js`, what they do on the map in `engine/orders/warpeace.js`. The GDD left these open:
- **War starts at once,** with no warning time. Armies of the two realms that already stand together fight, the declarer attacking; armies marching toward each other meet.
- **Peace sends armies home.** Battles between the two sides stop without a winner, and every army in the other's land, or about to enter it, marches to its nearest own province. It may cross any land, even of realms at peace with it (it could be stuck otherwise), but can't halt there. The same way out is open to an army whose surroundings change hands.
- **Peace for the alliance** ends all wars between the proposer's and the accepter's alliances, so one member can end an ally's war. Simple, as the GDD words it; if it feels unfair, each ally could be asked.
- **Separate peace** is marked when an ally stays at war with the same enemy; **oath-breaking** when notice is given while an ally defends in a war younger than 24 h. Both are only recorded in events until trust exists (next item).
- **Offers and calls** lapse after 24 h; an unanswered call counts as declined. `DeclineProposal` (not in the GDD's list) refuses an offer or takes it back.
- **Calls:** a defensive call goes out by itself on a declaration of war. Accepting it is defence: the attacker's allies aren't called. Joining an attack is an attack: the victim's allies are.
- **Inviting:** any member may; no vote. Two alliances can't merge.
- **After leaving or being expelled:** a truce of 72 h with each former ally, and 24 h without new allies (the old ones may take the realm back). A realm left alone when its alliance ends may ally at once.
- **Expelling** needs more than half of all members, so it is impossible among two.
- **Secret:** offers and calls are seen only by the two realms concerned, notices and votes by the alliance. Wars, peace and alliances are public.
- **State, schema v15:** `proposals`, `calls`, `attacker` on wars, notice and votes on alliance members, `leftAlliance` on realms.
- **Not yet:** no buttons (the UI item), and bots don't answer offers until M11.

### D-140 · ✅ · Trust (M10, 2026-12-23)
- **One public score per realm,** `realms[id].trust`, 0–100, starting at 50; independent lands have none. Numbers in `diplomacy.json` `trust`.
- **Affinity is between two realms, the score isn't.** "Adjusted by scenario affinities" is read as: a realm's score counts 5 points more or less per point of affinity in the eyes of the other one (`trustToward`). France and the Hohenstaufen start at 60 for each other, the Hohenstaufen and the Welfs at 35. The public score itself is the same 50 for all.
- **From the GDD:** defensive call declined or unanswered −15, offensive call accepted +5, separate peace −10, oath-breaking −30, razing a province −5 (its number was in `buildings.json` but did nothing until now).
- **My numbers:** defensive call honoured +10, captive released +5, a former ally attacked within 24 h after the truce −15 (either side of the old alliance; also when joining someone else's attack).
- **Oath-breaking** also lowers the morale target of all one's provinces by 10 for 2 days, like the other deeds (D-131).
- **No drift back to 50:** the GDD names none. A bad name lasts until better deeds mend it.
- **Kept trade contracts** follow with trade. Bots use trust from M11; players see it in the diplomacy panel.
- **State:** added to schema v15, which isn't merged yet and has no saves.

### D-141 · ✅ · What allies gain (M10, 2026-12-23)
Military access, shared vision, one supply limit and joint battles, as in GDD §18a. The open points:
- **Who fights along:** an army at the place whose realm is allied with a side's leader **and at war with every realm on the other side**. An ally who declined the call to arms stays out, and nobody ends up fighting a realm he is at peace with. If two allies would exclude each other, the defender's comes first.
- **Leader:** the realm that attacked, or the province's owner (else the first realm there) in defence. The best commander among all armies leads the troops (as before within a realm). Losses are shared by company; the captives go to the leader of the winning side.
- **Relief:** a garrison sallies out beside an ally's army as it does beside its own, and an ally's army calls off an assault. Storming stays each realm's own choice (D-123): allies are never pulled into an assault.
- **No shielding:** a guest who isn't at war with the besieger doesn't stop a siege, occupation or raid. Before, any army there that wasn't the owner's enemy did, so an ally outside the war could have made a castle untouchable.
- **Supply:** the host's armies take their share of the limit first; guests share the rest by need, and get nothing if the host needs it all. The owner notices nothing. Allied land isn't eaten bare (D-120 is for others' land). Two allies besieging in enemy land still have a limit each.
- **Weather** costs a guest half (`terrain.json` `supply.allied.weatherMultiplier`).
- **Shared vision:** everything an ally sees, his own land and armies included, with where his armies are marching. Not shared: stocks, recruiting, standing orders, news.
- **When the alliance ends,** guests march home as after peace (D-139), or after the battle they are in.
- **Separate peace in a joint battle** stops that battle; whoever is still at war there starts a new one at once.
- **Retreat** still goes to the realm's own nearest province, now also through allied land.
- **Forecast:** counts the allies who would fight along, and now also a garrison that would come out to help the marching army (it left out even one's own before).
- **State:** no change; a side's realms are read from its armies.

### D-142 · ✅ · Trade between allies (M10, 2026-12-23)
`engine/trade.js` (routes), `engine/orders/trade.js` (orders, contracts, shipments); numbers in `economy.json` `trade`. The GDD left these open:
- **Routes run from capital to capital,** because a realm has one shared stock and no goods in single provinces. Alternative: between the two nearest provinces; then neighbours could hardly be cut off and carriage would cost next to nothing.
- **Land and sea mix:** the shortest way by km over land links and legs between any two Ports of the realms and their alliance (a sea leg counts 1.3 × the straight distance). A route by land to a Port, over sea and on by land is fine.
- **Everything travels,** gold too: both sides' goods take the journey and suffer the loss.
- **Carriage loss:** 5% per 500 km up to 25%; then a level 2 Port at either end takes 25% off the sea part, and the Trading Posts on the way 15% per level, at most 60%, off the whole.
- **Closed provinces:** lost to a non-ally, or with an enemy in the city (siege or occupation). A mere raid doesn't close one.
- **Contracts** send every 6 hours. Cut off, they wait with their remaining shipments, checked every tick; goods already on the way arrive.
- **Who can't pay** misses that shipment, and neither side sends. No penalty but the lost trust bonus.
- **Trust +3** for both when a contract of 3 days or more runs to its end, for whoever missed no shipment. Only one contract at a time per pair counts, gifts and cancelled contracts don't.
- **Gifts** need no consent, for any resource (the GDD names gold). Manpower can't be traded.
- **Limits:** 28 days, 5 contracts per pair, one open offer to each ally.
- **Alliance over:** contracts end with it, 24 h after notice; an expelled realm's at once.
- **Fallen realm:** goods on their way to it are lost.
- **Secret** between the two realms, also from the third ally.
- **State:** `trades` and `shipments`, added to schema v15 (not merged yet, no saves).
- **Not yet:** the fair rate (next item) and the trade screen (UI item).

### D-143 · ✅ · Fair exchange rate (M10, 2026-12-23)
- **Capital-to-capital trade routes** (D-142) were confirmed by the developer.
- **Fair value** of a resource in gold = the map's average gold output per province ÷ its average output of that resource, from base production (land only: no buildings, morale or season). The averages are the ones `realm_profiles` compares realms with; `fair_values` in `tools/maplib.py` mirrors it and a test compares both.
- **Europe 1200:** grain 0.88, timber 1.92, iron 3.61, horses 9.36 gold.
- **Fixed for the whole game,** so players can learn it. Alternative: prices that follow what is produced or in store now; it would leak what others have, and swing with the seasons.
- **Not `resourceValue`** (`economy.json`: timber 1, iron 2, horses 10), which stays for costs, loot and balance: so iron and timber are worth more in trade than in building costs. Changing it would move the unit balance.
- **Only a suggestion:** any rate may be agreed. `fairPrice` fills in the other side of an offer, `dealFairness` says how good a deal is; the trade screen and the bots (M11) will use them.

### D-144 · ✅ · Who wins, and the end of the match (M10, 2026-12-23)
`engine/victory.js`, checked every economy tick; `ui/panels/victory.js`. The GDD left these open:
- **Newcomers (open since D-138):** only members who have been in the alliance for 4 days count, for the early win and at the year's end. A newer one competes alone: he neither helps the alliance, nor blocks it with the 10% rule, nor wins with it. Alternative: a newcomer resets the whole alliance's clock; then taking in an ally late would cost everyone the win.
- **The 10% minimum** holds for the early win only, as the GDD says.
- **An ally can win alone:** whoever holds 50% wins alone, also from inside an alliance, but an alliance that qualifies in the same moment goes first. So a strong ally is a risk. Alternative: allies can't win alone.
- **The year is over** after `victory.matchYears` (new in the scenario, 1) × 28 days.
- **Ties:** more provinces win; if still equal, both win.
- **Independent provinces** and rebels never win; a fallen realm is ranked last, and a member who fell has left the alliance.
- **After the end the match stands still:** `state.result` (schema v15) is set, time passes without effect and every order is refused (`GameOver`). Alternative: play on after a victory; can be a single-player option later.
- **Screen:** "Victory and ranking" in the menu shows the ways to win and the ranking at any time (owners and alliances are public); at the end the same window opens by itself with the result.
- **Tiny test map:** its thresholds are out of reach on purpose, so that tests of other rules play on after a capture.
- **Not yet:** a screen for a player whose realm falls before the end, and statistics (M12).

### D-145 · ✅ · Diplomacy and trade screens (M10, 2026-12-23)
- **Place:** the realm window has three tabs, Court, Diplomacy and Trade (PC: C, F, T; the shield opens Court). On a phone they are pages of the Realm tab beside Affairs. `ui/panels/realmPages.js` serves both layouts, so they can't drift apart. D was taken by moving the map.
- **Waiting for an answer** (calls to arms, offers, one's own offers) stands on top of Diplomacy, with what each answer costs or earns in trust. The tab shows the number due, a red bell alert stands for calls, and a hand for offers. War declared on the player and calls to arms also stop the clock when auto-pause is on.
- **Second press** for declaring war, leaving and voting to expel: the card says what follows (who is called, the truce, a broken oath). Peace and alliance offers need the other side's yes, so one press is enough.
- **Realm profiles** ("lacks", "plenty of"): `realmProfile` in `engine/profile.js`, the same as `realm_profiles` in `tools/maplib.py` at the start (a test compares them), but for the land held now. Land and owners are public, so it reveals nothing.
- **Trade builder:** starts with what the player has most of and the partner least, and the other way round, at the fair rate. "Fair" means within 5% of it. Buttons, not text fields: no keyboard on phones. Steps: 10 and 100 for one delivery, 0.1 and 1 per hour for contracts.
- **Debug switch "Bots accept every offer"** (`host/friendlyBots.js`, only with `?debug=1`): bots don't answer offers before M11, so without it peace, alliances and trade couldn't be tried in play.

### D-146 · ✅ · Bot framework: turns, personalities and reasons (M11, 2026-12-23)
- **Shape:** `bots/index.js` builds one bot's view (`visibleState`) and asks a list of behaviours, each a function `(bot) => [{type, payload, why}]` in its own file. The list's order is the priority: the first behaviour gets the gold first. Orders go through `applyOrder` like a player's. A refused order is skipped and logged.
- **Turns:** each bot still thinks once per game hour (`thinkEveryHours`), but the bots now take turns spread evenly over the hour instead of all at its start. The work of eight bots no longer falls into one frame, and a later bot sees what an earlier one did, as with human players. The times are fixed, so frames and speed change nothing.
- **Personality:** `personalityOf` (`bots/personality.js`) lays the scenario's `botPersonality` over the defaults. The rules refuse weights outside 0..1 or without a default, and `buildWorld` refuses unknown personalities.
- **Every order has a reason** in plain words (`why`), so the thought log (§18 "Explainability") can't fall behind the behaviour. The host keeps the last 60 per bot outside the game state, and only `?debug=1` shows them: Realms (O), click a realm.
- **No memory:** a bot decides from what it sees now. If scouting needs more, it can use `updateLastSeen` as the player's screen does (D-137).
- **Bot code is checked for purity** like the engine's: no clock, no dice, no map ids, no imports from `/host` or `/ui`.

### D-147 · ✅ · The bots' economy (M11, 2026-12-23)
- **Building (`bots/builder.js`):** at most one order per bot and game hour, one work per province at a time. The bot takes the affordable building that repays its cost soonest, up to 200 h (and never later than the end of the match). The gain comes from the engine's own production rules over the coming week, at the morale the province is heading for. So Churches and Market Towns count for the morale they add, a Granary for Winter's grain, upkeep is taken off, and a resource the realm lacks or uses up is worth ×1.5.
- **Kept back:** a small stock of everything, 400 gold × aggression more for soldiers, and one slot per province for a military building.
- **Levies (`bots/levies.js`):** called up when an enemy field army is seen in or next to the realm's land, from the provinces around it, until there are 1.2 × its companies. A called province gives everyone, since one company costs it as much as all. In Autumn and Winter, or with less than 48 h of gold left, only for an enemy inside the land.
- **Sent home** once a day when that reason is gone, so an enemy moving in and out of sight doesn't call them up and dismiss them by the hour. Starting levies have no home and would mostly be lost, so an army with both is split first.
- **Not yet:** military and trade buildings, forts and roads; raising levies for the bot's own campaigns; bringing home levies that stand abroad. These belong to the military and build planning items. Until then bots pile up gold.
- **Measured** (nine bots, Europe 1200, a whole year, two seeds): 67–80% of slots used (target 60–90%, §22), gold income ×1.6–2.2 (Bulgaria lowest), nobody in debt at the week marks, no order refused. A think takes about 1 ms for the largest realm.
- **Closed 2026-12-26 (D-214):** judged in the bot reports (D-160 and later) and confirmed with D-209. *Noted then:* all numbers are first guesses (`bot_personalities.json` `builder`, `levies`), to be judged in the 100-game report.

### D-148 · ✅ · The bots' armies (M11, 2026-12-23)
- **Campaign force:** an army takes only as many companies as lose at most 0.15% an hour to hunger and weather at the target (less in Winter, by `winterCaution`), best soldiers first. The others are split off, guard home or open a second front. Without this, large armies never left: foreign land feeds about 2–5 companies.
- **Targets (`bots/general.js`):** (victory points + 1) × zeal ÷ hours for the march, the siege and the capture; zeal is `expansionFocus` for independent provinces, `aggression` for realms. The force must beat what is seen there by 1.8 − 0.8 × `riskTolerance`, and all armies together must match the enemies near the land. Forecasts are the real combat code. What the bot can't see it guesses (size, or 4 companies in an open independent city).
- **Sieges** use the default order for now, a blockade. An army leaves a province that wastes it (0.45% an hour) unless the castle has half a day of food left, and in Autumn if it has levies along.
- **Defence:** the nearest army that wins by the forecast marches against an invader. If none does and the capital is next to it, an army goes to stand beside the capital's garrison. No attacks while an enemy is inside the land.
- **War:** every 6 hours from day 2, not in Winter, with nothing else in reach and fewer than one war running, an attack on the weakest neighbour (land it holds, or troops seen) at odds of 2.0 − 0.9 × `aggression`. Bots with `aggression` below 0.3 never declare. A human realm is judged like any other.
- **Campaign levies:** at war with a neighbour in Spring and Summer, 0.6 × `aggression` of the provinces send theirs.
- **Soldiers (`bots/barracks.js`):** upkeep up to 30% + 30% × `aggression` of the gold income, +15% at war, reached over 10 days. The unit is the one that leaves the army best off in a simulated battle of equal value against the enemies seen, on the commonest terrain across the border. One company that sees far comes first. Missing buildings are ordered, mostly in the capital, which keeps 3 slots for them; D-147's slot in every other province is given up.
- **Forts (`bots/castles.js`):** border provinces and the capital up to level 1 + 3 × `castleFocus`, one work at a time.
- **One purse, one order:** all behaviours of a think share what is left to spend and which armies already have an order.
- **Measured** (nine bots, Europe 1200, a whole year, three seeds): 17–19 provinces change hands, the first on day 4–5, 4–6 of them between realms; no order refused. Most realms use 53–84% of their slots, but the Holy Roman Empire (Hohenstaufen) only 35%: gold is short with 17 provinces. Losing realms (Bulgaria, the Welfs) can't pay their upkeep in the second half of the year. One war a year is declared by a bot (France on the Welfs, around day 15); before that they are busy with independent provinces.
- **Closed 2026-12-26 (D-214):** judged in the bot reports (D-160 and later); the items named here were built. *Noted then:* all numbers are first guesses; seeds differ little, so games look alike. Judge both in the 100-game report. Siege stances, relief, engines, raiding, alliances and peace when losing are the next items; selling surplus timber and iron comes with trade.

### D-149 · ✅ · The bots' sieges (M11, 2026-12-23)
- **Storm or wait (`bots/sieges.js`):** every hour a bot compares what an assault costs by the forecast (the real combat code) with what waiting for the surrender costs: hunger and weather, plus 0.2% of its strength per hour for the time. It storms if that is cheaper, and costs no more than 20% + 30% × `riskTolerance`. The standing siege order (D-126) stays at its default: the bot decides by itself each hour.
- **Engines:** built at the siege if each brings the breach at least 12 h nearer than the castle's fall, and the assault through the breach would be worth it. If the gold isn't there but comes in while the engine still helps, the bot puts its gold aside. Armies leave their engines at home when they set out: they are too slow.
- **Know-how:** a Siege Workshop at war, or when besieging a Motte-and-Bailey or stronger.
- **Besieged:** a garrison sallies if it breaks the siege, or keeps half its strength and costs the besiegers 1.6 − 0.8 × `riskTolerance` times its own losses, or if the castle falls within 6 h and no army is on its way.
- **Relief (`bots/general.js`):** the capital first, then the castle that falls first. The nearest army that wins goes. If none does, but those who can be there within 120 h win together, they meet at the strongest one first.
- **Engine fix:** an enemy army marching away blocked building, raising and refilling levies in the province it had left until it reached the next city. Now it counts on its side of the border, as everywhere else (D-097). Otherwise a refusal could also give away an army its owner can't see.
- **Measured** (nine bots, Europe 1200, a whole year, three seeds): 12–15 assaults, all won, on Palisades, Motte-and-Baileys and at most one Stone Keep; 6 surrenders; 20–23 provinces change hands (17–19 before), 7–9 of them between realms; no order refused.
- **Closed 2026-12-26 (D-214):** judged in the bot reports (D-160 and later) and confirmed with D-209. *Noted then:* in those games no bot built an engine or sallied. A ram costs 900 gold and a realm at war rarely has that; lone garrisons lose more than they inflict. Both work in the tests. Bulgaria is down to one province by the end. To be judged in the 100-game report.

### D-150 · ✅ · Bots appoint commanders and send them to armies (M11, 2026-12-23)
- **Riding first (`bots/lords.js`):** an army of 4+ companies standing without a commander gets the best one who can be there within 120 h: an idle lord, or one leading fewer than 4 companies. Until now a bot only used lords in the army's own city.
- **Appointing:** if no lord is idle and an army without one is worth 6,000 or more, the bot buys a new commander, with 200 gold left. An average commander is worth 11% more damage than none (×1 against ×0.9) before his traits, so from about that size he is worth the 1,000 gold as much as the soldiers it would buy. From half the price on, the bot buys nothing else first; without this, soldiers always came before him.
- **Places:** with all taken (captives keep theirs), a Training Grounds is raised step by step to level 3, where one stands already.
- **The ruler never leads:** his death would start a succession crisis (D-132). An idle ruler with a high martial is wasted, which could be a matter of personality later.
- **Measured** (nine bots, Europe 1200, a whole year, three seeds): one appointment per game, by Byzantium on day 13, after it raised its Training Grounds; no order refused. Other realms' second armies stay below 6,000, or they have a lord idle. Provinces changing hands: 22–24 (20–23 before).

### D-151 · ✅ · Bots plan their buildings, choose what to do with captures, and raid (M11, 2026-12-23)
- **Goods nobody needs (`bots/builder.js`):** realms ended the year with 20,000–30,000 grain and timber and no gold, because every good counted at full price. A good in store above its `glut` (grain 4,000, timber 1,500, iron 1,200, horses 200), and not being used up, now counts a quarter. To be looked at again when bots trade.
- **Specialising:** if a province has fewer free slots than kinds of building, only those that earn most there once fully grown may take one.
- **Holding the land (`bots/works.js`):** from day 5, once a day and with 300 gold left: a Granary in castles of level 3 or more facing an enemy, or the Road that saves most on marches from the capital to all border provinces together (24 h at least). Tried first: four times a day from the start, which cost realms too much early gold.
- **Chokepoints (`bots/castles.js`):** where a pass or strait leads into another realm, a castle is built one level higher, and first among equals.
- **Captures (`bots/spoils.js`):** loot against what is ruined × the chance of keeping the province, judged by the armies nearby. New weight `plunder` (0.2 usually, raiders 0.8–0.9). Razing costs trust, minded by `honor`. Land that was the realm's in the scenario is always occupied.
- **Raids (`bots/general.js`):** from `plunder` 0.5 on, an army with nothing to conquer raids a hostile province next door for 48 h and goes home. The Pillage stance itself is the memory: an army that has it is a raider until it is home.
- **Fix:** an army that had just been disbanded could still be picked to merge into.
- **Measured** (nine bots, Europe 1200, a whole year, three seeds): no order refused; 19–20 provinces change hands, 5–6 between realms (22–24 and 8–11 before); 0–4 captures pillaged per game, none razed. Gold income after a year against the start, seed 1, with both builder rules / without the slot rule / without the glut rule: France 2.8 / 2.8 / 2.4, Hohenstaufen 2.8 / 2.5 / 2.5, Hungary 1.6 / 1.6 / 1.5, Venice 3.9 / 3.9 / 3.7, but Welf 0.3 / 0.3 / 0.8 and Byzantium 1.05 / 1.3 / 1.05, whose wars went differently. One seed only.
- **Closed 2026-12-26 (D-214):** judged in the bot reports (D-160 and later); bots raid by land and from the sea (D-203). *Noted then:* no raid happened in those games. The raiders (Denmark, Hungary) run out of independent neighbours by about day 20 and are at war with nobody; the raid itself is tested.

### D-152 · 🟢 · Bots know their own realm (M11, 2026-12-23)
- **What:** `landProfile` joins `realmProfile` in `engine/profile.js`: how well each unit class fights on the realm's own land, terrain, climate, and the passes and straits that lead to someone else's land. `bots/self.js` puts both together as `bot.self`. A test compares them with `realm_profiles` and `home_terrain_fit` in `tools/maplib.py` on Europe 1200.
- **Always fresh:** the design says "at game start, and again when borders change". It is worked out from the land held now, once per think and only if a behaviour asks, so bots still remember nothing.
- **Public facts only:** owners and terrain, which every player sees through the fog.
- **Used so far:** building (goods the land lacks) and castles (chokepoints), which had their own versions; bots play exactly as before. Home-terrain fit and climate wait for the next items: army composition and campaign timing, then alliances and trade.
- **To see it:** the debug realm overview shows "How it sees its realm" for every bot.

### D-153 · ✅ · Bots pick soldiers for the land and time their campaigns (M11, 2026-12-23)
- **Recruiting (`bots/barracks.js`):** the trial battles are fought on the two commonest kinds of land across the border (enemies' land and invaded provinces count double), weighted by share, instead of only the commonest.
- **Who marches (`party` in `bots/general.js`):** those with the most fighting value on that land for the supply they eat. Soldiers whose terrain multiplier is below 0.75 stay home if at least four companies still go; scouts come along anywhere. Raised levies stay if Autumn would begin before the province is taken, because they'd be called home for the harvest.
- **When (`bots/campaign.js`):** a campaign's losses to weather and hunger are added up season by season, march and siege, with Winter counted (1 + `winterCaution`) times. Above 15% × (1 + `riskTolerance`) it doesn't set out. No attack, raid or gathering crosses a mountain pass in Winter; marches home and against invaders still may. An army abroad leaves in time if Winter would catch it before the castle falls. No war is declared in the last 3 days before Winter.
- **"Attacks after the harvest" (GDD §18):** Winter follows the harvest, so there is no separate rule: professionals may campaign in Autumn if they finish in time. Summer is preferred because marches are fastest and the land feeds most then.
- **Winter quarters (`bots/quarters.js`), not in the design:** most losses turned out to happen at home, where bots kept everyone in one city that couldn't feed them. An army losing more than 0.04% an hour there is split and marches to own provinces up to 72 h away that feed it. Tried and dropped: letting companies come back only where one more would fit as well; more marching, no fewer losses.
- **Measured** (nine bots, Europe 1200, a whole year, seeds 1–3, before → after): strength lost to weather and hunger, in gold, 30,200 / 34,200 / 35,000 → 21,900 / 17,100 / 13,700; winter passes crossed 1 each → 0; provinces changing hands 19 / 20 / 19 → 20 / 14 / 14, between realms 5 / 6 / 6 → 7 / 3 / 3; no order refused. No army left soldiers home for bad terrain, and none had to flee from Winter, in those games: both rules are tested only.
- **To watch:** split armies attack less. The balance report over 100 games will show whether bots are too peaceful.
- **Speed:** trial battles are now fought with companies rounded to halves, and their results reused while the bots run. Average time per think, three games side by side: 3.6 ms → 2.6 ms, with nearly the same games.

### D-154 · ✅ · Bots choose allies and answer calls to arms (M11, 2026-12-23)
- **Allies (`bots/diplomat.js`):** from day 1 on, once a day and each realm at its own hour, a bot scores every realm it could ally with and offers an alliance to the best one above `propose`. Score: goods that complete each other if a route would be open (the same complementarity as `tools/maplib.py`, compared by a test), a common enemy or at least a common neighbour, affinity, trust, less for land both want and for a side holding 35% of all VP; `allianceSeeking` sets how much it wants allies at all. If the other realm has allies, all of them are judged. The same score answers offers, a player's too.
- **Calls to arms:** a call to defence weighs honor and trust, a call to attack aggression and whether the enemy is in reach. Own wars, an enemy in its land, unpaid upkeep and bad odds count against. It always answers, never lets a call lapse. Once a day it calls allies who border an enemy of its own. After a no it waits 4 days before asking the same realm again.
- **War:** the target's allies count for 60% of their strength.
- **Found on the way (`bots/levies.js`):** a bot under attack called up levies by the grain in store alone, not counting what it was losing already, and never sent them home when hungry: the Welfs starved for ten days. Now the running loss counts, and with upkeep unpaid and grain running out the levies go home, enemy or not (about 240 → 14–36 hungry hours in the first 14 days, seeds 1–3).
- **Debug:** with "Bots accept every offer" on, the bots' own answers are left out.
- **Measured** (nine bots, Europe 1200, a whole year, seeds 1–3, before → after): alliances 0 → 3 each (France + Hohenstaufen; Hungary + Poland + Byzantium; Venice + Welfs + Denmark); provinces changing hands 20 / 14 / 14 → 17 / 18 / 24, between realms 7 / 3 / 3 → 6 / 7 / 11; no order refused.
- **Not built:** opportunists leaving an alliance at a bad moment (GDD §18 point 5). Peace offers, trade and coalitions are separate M11 tasks.
- **To watch:** the same alliances formed and the same one won in all three games: the scores depend almost only on the scenario at the start. The 100-game report will show whether that needs some chance.

### D-155 · ✅ · Bots trade with their allies (M11, 2026-12-23)
- **How well supplied (`bots/merchant.js`):** stock ÷ a wanted stock per resource, after 48 h of contracts and of losses. Income doesn't count: bots spend it as it comes, and with it nobody seemed short of gold (1–5 deals a year instead of 9–15).
- **Wanted stock is fixed numbers** (`global.trade.target`), not worked out from build plans as GDD §18 says: bots choose one building at a time and have no longer plan.
- **Offers:** once a day a 4-day contract (long enough to earn trust) for what the realm lacks most, paid with what it has 1.5 times the wanted stock of. Price: fair rate × (1 ± 10%) by `tradeEagerness`. What an ally can sell is guessed from his land, his stock being secret. A refused pair of goods isn't offered to him again for 3 days.
- **Answers:** within 10% × `tradeEagerness` below the fair rate or better, if the goods can be spared for the whole contract and it has less than 5 times the wanted stock of what it gets. One deal an hour, so each is judged with the last one counted.
- **Contracts:** the next shipment is put aside; levies count the grain that trade brings or takes. Cancelled when the route stays cut for 2 days, after 2 missed shipments of its own, or when it starves for what it sends. The engine finds new routes by itself (D-142).
- **Ports:** bots never built any, so allies without a land route (Venice and the Welfs, Hungary and Byzantium) couldn't trade. Now a bot builds one if that would open a route; the ally builds his own.
- **Measured** (nine bots, Europe 1200, a whole year, seeds 1–3): 9 / 11 / 15 deals, 1 cancelled, no order refused, average think 3.0 ms (2.9 before). The usual reason to say no is that gold can't be spared: every realm is short of it while grain and timber pile up by the thousand.
- **To watch:** that glut. Trade can't sell what nobody lacks. For the 100-game report.

### D-156 · ✅ · Bots join forces against the side that is winning (M11, 2026-12-23)
- **Leader (`bots/coalition.js`):** the realm or alliance with most VP, from `leaderThresholdShare` (35%) on. Ownership and alliances are public, so every bot sees the same leader, a human included.
- **What it changes, each × `balanceOfPower`:** others are worth more as allies, calls to arms against the leader are answered far sooner, and a bordering bot thinks of war on it with more will, counting its allies and everyone who already fights the leader. It may have one war more than usual for this. Bots with `balanceOfPower` 0.5 or more start no other war meanwhile.
- **No joint order "form a coalition":** alliances (at most 3 realms) and wars already are the means. Two alliances fighting the same leader don't become allies.
- **Tried and dropped:** preferring the leader's land when choosing what to attack. It changed no result in three years of play.
- **Measured, normal start** (nine bots, a year, seeds 1–3): Hungary, Poland and Byzantium pass 35% on day 10–12; the Hohenstaufens declare war the same day and Bulgaria joins. Wars started or joined against that alliance: none before, 4 now in each year. Captures 24/24/26 (18/19/23 before), between realms 11/11/13 (6/7/10). **The leader isn't weakened:** it still wins every year, with 39/40/40% of VP (38/39/40% before), because the second alliance passes 35% too and is attacked by the third.
- **Measured, one realm given 36% at the start:** with the rule on it finds no ally and ends at 36–38%; with it off, France got one ally and Hungary and Byzantium two each (35–38%), and the Hohenstaufens, alone, grew to 38% and 43%. Seed 1 for all four, seed 2 as well for the Hohenstaufens and Hungary.
- **Limits:** it isolates a single strong realm, but does not bring a leader down. A second alliance near 35% can become the leader for the third one, which then attacks it (Denmark and Venice against the Hohenstaufens, day 12).
- **To watch:** whether 35% should be higher once an alliance of three reaches it so easily, for the 100-game report.

### D-157 · ✅ · The game runs in a Web Worker (M11, 2026-12-23)
- **Why (D-083 C):** nine thinking bots and the economy ticks shared the screen's thread: at x5000 on a simulated slow phone 4–5 frames in 20 s took over 50 ms.
- **Parts:** `host/session.js` holds the real game (engine, bots, clock: the unchanged `playerHost.js`) and answers messages; `host/worker.js` runs it in a Web Worker; `host/gameHost.js` is what the UI talks to, with the same methods as before.
- **One question per frame, one at a time.** The screen shows the last view it got. If a think takes long, the game waits a moment, the screen doesn't. A hidden tab asks nothing and catches up on return, as before.
- **Only changes are sent** (`host/delta.js`): the top-level parts of the view that differ. Between economy ticks that is mostly the game time. A whole view is 35–50 KB.
- **Orders answer with a promise,** a few milliseconds later; by then `getState()` shows the outcome. Pause and speed show at once.
- **The page keeps its own engine to read with:** rules, forecasts and "why can't I" checks run on the player's view, as in multiplayer. The real state never reaches the page unless `?debug=1` asks for it.
- **No worker allowed** (old browser, strict page rules): the same session runs in the page, with a warning in the console. A crash of the game stops the screen with an error, as before.
- **Measured** (Pixel 7 emulation, CPU ÷4, x5000, first game day, dragging the map, two runs each): frames over 50 ms 4–5 → 0 (longest 82–111 ms before); work on the screen's thread per frame 7.6–7.9 → 4.5–4.9 ms. Start of the game: about the same (0.3 s, 0.6–0.8 s on the slow phone).

### D-158 · ✅ · Vacation mode: a steward rules the realm (M11, 2026-12-23)
- **Two orders** (`engine/orders/steward.js`): `HandOver {personality}` and `TakeBack {}`. Who rules is part of the state (`players[id].steward`), so it is saved, replayed, and works the same on a later server. Schema v16.
- **The steward is a normal bot:** same view, same orders, given as the player, with the personality the player chose instead of the scenario's. The engine takes any personality; the menu offers four (`stewards` in `bot_personalities.json`): Steady, Cautious, Merchant, Bold.
- **Full powers:** he may declare war, join wars and make alliances. The menu says so. Limits (such as "no new wars") are a possible later option.
- **One ruler at a time:** the player's own orders are refused meanwhile (`StewardRules`, checked by the host: to the engine both are the same player). Otherwise the two would undo each other's orders.
- **Clean hand-back:** a bot remembers nothing between two thinks, so no plan is left half done. What would still act without the player is undone: the steward's open offers are withdrawn, and armies get back the standing order and raiding stance they had before him. Marches, sieges, building, training and contracts go on: they are paid for or under way, and the player can stop them.
- **Secret:** other players don't see that he is away, nor the events.
- **On screen:** a part of the menu, and a strip under the top bar with "Take back" while he rules.
- **Not here (M16):** a realm going to a bot when a player leaves for good, and claiming a bot's seat.

### D-159 · ✅ · Bots make peace; personalities by culture (M11, 2026-12-23)
- **One score, `peaceWish` (`bots/peace.js`),** decides both when a bot asks for peace and what it answers, to bots and humans alike. For: land lost to the enemy's side in this war, a stronger enemy, his army in our land, unpaid men, other wars, days in which nothing was won or lost. Against: won land, a siege of ours in his land, aggression, a winning side as the enemy (D-156). Numbers in `bot_personalities.json` `global.peace`.
- **Only what everybody knows:** captures, wars and alliances are public; strength is the bot's usual guess (D-148).
- **It asks once a day,** in the war it wants out of most, and waits 2 days after a refusal. Asking takes a stronger wish (0.3) than agreeing (0.2), so that a war both are tired of ends.
- **Peace for both alliances** if an ally of either side fights in the war: no separate peace, no lost trust. The rules let any member do that (D-139), so a bot can end a war its human ally is in too.
- **A bot that wants peace calls no more allies into that war.**
- **Culture personalities:** a realm without a `botPersonality` in its scenario takes its culture's (`byCulture`, all 12 cultures with names). Europe 1200 sets one for every realm, so nothing changes there; new scenarios may leave it out. `"default"` asks for the plain one.
- **Measured** (nine bots, three seeds, a full year): 3–11 pairs of realms make peace (0 before), on days 8–19. Provinces changing hands 19–26 (24–26 before), between realms 6–13 (11–13). The same alliance as before wins every game.
- **Closed 2026-12-26 (D-214):** kept: no terms in version 1. Terms are a wish for after it. *Noted then:* no terms (land or gold for peace) in v1; numbers are first guesses for the 100-game report.

### D-160 · ✅ · Full-year bot test and the 100-game report (M11, 2026-12-23)
- **Test:** `tests/tools/botGames.test.js` plays Europe 1200 for a year with nine bots (about 25 s): somebody wins, no order is refused, the state stays sound.
- **Report:** `npm run botgames` (`tools/botGames.js`, `tools/bot_games.js`) plays 100 matches on all cores, about 13 minutes on four, checks `botGameTargets` in `balance_targets.json` and with `-- --write` writes `docs/maps/<mapId>/<scenarioId>-bots.md`. Not in CI: too long, and it fails today.
- **Fair share** of a realm: the wins of the average realm in the same matches. With three winners a match and nine realms that is a third of the matches.
- **Result, 3 of 5 targets met.** All 100 matches finished with a winner, always at year end. Byzantium + Hungary + Poland win 95 (97 with two draws); the Welfs and Venice never win. The same three alliances form in 98 matches, because the ally scores depend only on the scenario. No solo wins. Four orders in the first run were refused: two behaviours of a bot took the same last building slot (fixed in `bots/index.js`); the report is from the run after that.
- **Trials, not built** (24 matches each, a scratch copy):

| | Today | A: chance | B: at most 2 allied | A and B |
|---|---|---|---|---|
| Different sets of winners | 4 in 100 | 13 | 1 | 9 |
| Most wins ÷ fair share (at most 2) | 2.85 | 2.22 | 4.5 | 3.75 |
| Realms that never win | 2 | 1 | 7 | 1 |
| Winner's share of VP (median) | 40% | 39% | 29% | 29% |

  A adds up to ±0.3 to the ally score of each pair of realms, the same all match long, drawn from the match's seed. B sets `maxAllianceSize` 2.
- **Recommended:** A, then look at what is left: the Hohenstaufens win 71% with it and Bulgaria never does.
- **Leader threshold (D-156):** 35% stays for now. Every winner passes it, and lowering or raising it can't help while the alliances are the same each time.
- **Glut:** the median realm ends with thousands of grain and timber and a few hundred gold. A matter for the economy numbers, open.
- **Not measured by these matches:** the two §22 targets about trade speeding up the first Knights, and three complementary allies against an equally strong solo realm.

### D-161 · ✅ · Chance in how bots choose allies (M11, 2026-12-23)
- **Rapport:** how well two rulers get on is drawn once per match and pair, evenly from −0.45 to +0.45, and added to the ally score (`alliance.rapport`). The same for both sides and all match long. The thought log names it ("our rulers get on well"). It also counts towards a human's offers and those made to him.
- **Fair and repeatable:** drawn with `engine/rng.js` from the match's seed, so the same seed plays the same match. A bot gets `chance(id)`, never the seed.
- **Strength by trial,** 40 matches each: 0.3 / 0.45 / 0.6 give 17 / 21 / 24 different sets of winners and 2.55 / 2.37 / 2.49 times the fair share for the realm that wins most.
- **100 matches, before → after:** targets met 3 → 4 of 5; sets of winners 4 → 34; sets of alliances 3 → 83; realms that never win 2 → 0; most wins ÷ fair share 2.85 → 2.31 (at most 2 wanted). Provinces taken from other realms 10 → 6 a match (median), wars 7 → 4.
- **A new seed for every game:** the page always started with seed 1, so every game would have had the same friends. Without `?seed=` it now takes a random one, shown in the debug tools.
- **Dropped orders:** the host drops a bot order that the bot's own orders just before it made impossible (a war declared, a commander sent off). Only orders wrong from the start count as refused (`host.refused`). Matches play out the same.
- **Closed 2026-12-26 (D-214):** solved by D-182 and D-205: the Empire is no longer the favourite. *Noted then:* the Hohenstaufens win 72%. They start with 21 VP in the middle of the map and France, their old friend, is their ally in about half the matches. The player can't see rapport on screen.

### D-162 · ✅ · Realm balance comes later, through the scenario (2026-12-23)
- The user decided: the remaining imbalance of D-161 (the Hohenstaufens win 72 of 100 bot games) is not tuned in the bots. It is settled later by adding more realms and rebalancing starting victory points and province counts.
- Until then the target "at most twice the fair share" in the bot report stays as it is and fails.

### D-163 · ✅ · The new-game screen, and what difficulty means (M12, 2026-12-23)
- **Difficulty (the user's choice):** it changes how the player's own realm starts and nothing else. Easy 175% of the starting stocks and +15 morale, Hard 50% and −15 (`engine/data/difficulty.json`; the numbers are first guesses). Bots play the same and get no bonus. Turned down: bots that play better or worse, production bonuses, no setting at all.
- **It is a start, not a handicap:** morale drifts back to its usual level and the stocks get spent. Measured with a bot playing France (four games each): on day 4 it has 17 building levels on Hard, 20 on Normal and 27–28 on Easy; at the year's end about 27, 39 and 48. The provinces it holds then differ no more than by chance (5–8 on every level).
- **In the state:** `players[id].difficulty`, null for bots; schema v17. The engine refuses an unknown level, and any level for a bot.
- **The page opens on the screen (the user's choice),** with the first realm, later the last choice, picked already. A realm is picked in the list or on the map. With `?realm=` in the address the game starts at once.
- **Speed (X3, Evening format):** Normal (x168, about 4 hours for a year) or Fast (x336, about 2).
- **Which maps there are:** a page can't look into a folder, so `tools/build_docs.py` writes `map/index.json`; a test compares it with the files. With only one scenario there is nothing to choose, so its name is shown.
- **`intro` in the scenario's realms:** a text for the player. `designNotes` stay for us.
- **Menu:** "New game" replaces "Playing as" and asks for a second press, because the running game is lost until saving exists. Play again on the end screen leads to the same screen.

### D-164 · ✅ · Saving and loading (M12, 2026-12-23)
- **Where:** IndexedDB in the player's browser, on that device only; localStorage where IndexedDB is not allowed. If neither works the game runs on, says "Not saved" in the menu, and asks again before anything that would lose the game.
- **Who writes:** the game's side of the line (`host/session.js`, in the worker). A save holds the real state, seed included, so the screen only ever gets its head: realm, day, difficulty, when it was saved.
- **What is saved:** the state, the armies last seen (D-137), the speed and the player's id. Bots remember nothing between two thinks, so there is nothing of theirs to save. A test plays a week with and without a stop: the views are the same. Debug switches and what is open on the screen are not saved.
- **Autosave:** every 30 seconds of real time if something happened, when the page is hidden or left, and before going to the new-game screen. One per match, written over; the last 5 matches keep theirs. A full-year game is about 630 KB.
- **By hand:** "Save game" in the menu, as many as wanted, kept until deleted. The browser is then asked not to clear them by itself.
- **Loading** is on the new-game screen: Continue for the last unfinished match, and the list. A loaded game starts paused, with its speed and its news log. The x5000 of the debug tools becomes Fast without them.
- **"New game" no longer asks twice** (D-163): the match is saved first. The debug switch loads the same match again instead of starting over.
- **Refused, with the reason:** a save of a newer version, of another map, or of a map whose provinces or realms have changed.
- **Old saves:** `tests/fixtures/saves/v<N>.json` holds one real save per schema version from v17 on; a test loads and plays each. A version that isn't merged yet may still be replaced. A test fails if the current version has none.

### D-165 · ✅ · Losing, the end screen, and pausing when away (M12, 2026-12-23)
- **When a realm has lost (the user's choice):** with its last province, as the engine already did (D-098). GDD §20 said "lose your capital and fall below 3 provinces"; it is corrected. Turned down because realms that start small would fall after one defeat.
- **When the player's realm falls** the victory window opens by itself, with the statistics so far. The match goes on: he can watch, start a new game, or with an army still in the field take a province and rise again.
- **Statistics** (`engine/record.js`): victory points over the year for every realm, and what the player's own realm did. Both are worked out from the event log, so the state and the saves don't change. Changes of owner are public news, so the chart gives nothing away; other realms' deeds stay unknown, also after the end. In a shared battle the losses of the whole side count.
- **The chart** can be opened during the match too. The player is blue, the winners (or whoever is ahead) orange, the rest grey: nine realm colours can't be told apart. The two colours passed the check for colour blindness. All numbers are in the readout under the pointer or finger, and in a table.
- **Away from the page (the user's choice):** hiding the page (another tab or app, a locked phone) pauses the game, then saves it. It stays paused on return. Before, it caught up on the missed time at once: an hour away was a game week.

### D-166 · ✅ · Hints for the first game (M12, 2026-12-23)
The milestone only says "tutorial hints (levies, supply, sieges)"; the form is my choice.
- **One small card at a time**, when its subject comes up, instead of a guided tour: nothing is locked, and a player who knows the game isn't held up. Siege, captured province, hunger, supply abroad and idle levies come before the first steps (goal and clock, build, march, levies).
- **A hint goes for good** when the player does what it teaches, or presses "Got it". Its button leads to the right window. "No more hints" and the menu's switch turn them off; switched on again they start from the first.
- **Kept in the browser** (`localStorage` "medieval.hints"), not in the game or the save: they belong to the person, so a second game doesn't repeat them.
- They read only the player's own view, and numbers come from the data files. No hints under a steward, after the realm has fallen or after the end.
- On screens up to 1340 px wide a news card hides the hint until it goes.

### D-167 · ✅ · Standing orders of the realm (M12, 2026-12-23)
X2 names three: re-raise levies after the harvest, disband levies in winter, pause recruitment above N% upkeep.
- **The player picks the season.** The harvest is Autumn, so "after the harvest" and "in winter" are the same moment: both at once contradict each other. So "raise" and "send home" each take a season, e.g. home in Autumn (when a levy costs double) and raised again in Winter. Both in the same season is refused, and so is a season that won't begin again in the match.
- **Going home:** only levies called up in the realm's provinces, which have room in their pool. Homeless levies (the starting ones) stay, because many would be lost. An army abroad, marching, fighting or facing an enemy follows as soon as it can, until the season is over.
- **Raising** happens once, when the season begins, with every company that is ready; not where an enemy army stands. Where the chosen levy's building is missing, another kind is raised.
- **Limit on upkeep:** a share of the gold the provinces make (without trade), counting buildings, forts, armies and companies in training. Orders to recruit are still accepted and paid, and wait; they start by themselves when there is room. 10–150% in steps of 5, 50% proposed: at the start realms pay 19–66%, Bulgaria 128%. First guesses (`economy.json` `realmOrders`).
- **Private:** no other player, allies included, sees them. Bots don't use them, and they rest under a steward.
- **State:** `players[id].realmOrders`, schema v18. An army's own orders (retreat, siege) stay in the army bar; the page only lists them.

### D-168 · ✅ · Performance check of v1 (M12, 2026-12-23)
- **Result:** the budget holds at the speeds a player has (x168, x336), on an emulated slow phone and on a PC zoomed right out, also in a 15-day-old game. Table in `docs/PERFORMANCE.md`. Only x5000 with the full map (debug) is slightly over: 4.3 ms of drawing per frame against 4.
- **One change:** place names that don't fit at a zoom are taken out of the page (`display: none`) instead of made invisible. Browsers lay out all the text of an SVG again at every zoom, seen or not. Sharp redraws over 50 ms: 6 of 72 before, 1 of 72 after (longest 60 and 57 ms).
- **Not covered:** a real phone, and a PC with a graphics card.

### D-169 · ✅ · Resources, buildings, capitals and roads on the map (M12.5, 2026-12-23)
From the developer's ideas; options in `docs/QOL_REVIEW.md`.
- **Under a province's name:** its main resource as a coloured coin (the colours of the Resources map mode), then its fort and buildings as tiles with their level from 2 on (`ui/map/badges.js`, `badgeLayer.js`).
- **Detail by zoom:** nothing beside the realm names, then the coin, then the tiles once they fit the province in two rows. Both can be switched off in the map mode window; the choice stays in the browser.
- **Fog of war:** forts are public, buildings out of sight aren't shown (D-136).
- **Capitals are gold stars.** Armies in one stand 7 px higher, so that it shows.
- **Built roads** are bold paved lines from the city half way to each neighbour, because the engine speeds up that half; a line paved all the way has a road at both ends. Level 2 is wider. Not drawn over straits. The Road building has no tile. Plain ways are darker and thicker than before.
- **Speed:** marks exist only near the visible part of the map, and icons are drawn in place, not as `<use>` copies: the longest redraw after a zoom on the emulated slow phone went from 125 to 98 ms (82 without marks, budget 100).

### D-170 · ✅ · Selecting several armies (M12.5, 2026-12-23)
- **Shift + left-drag** draws around armies; a more or less straight pull selects a rectangle. The loop button does the same without Shift, for touch screens. Shift + click adds or removes an army. Only the player's own field armies are caught. Plain dragging still moves the map.
- **Group in the army bar:** Move (or right-click), Halt, Merge. Everything else is for one army at a time.
- **The engine knows no groups.** Every army gets its own order, one after the other; a refused one is named and the rest go. So nothing changes in the state, the saves or for a later server.
- **Merge** joins those in the same place, into the one with a commander, else the largest.
- **They don't wait for each other:** each marches at its own speed. The bar shows the first and last arrival, and warns when they attack apart. *Since D-171 they arrive together unless that is switched off.*

### D-171 · ✅ · Armies that arrive together (M12.5, 2026-12-23)
Suggestion Q1, chosen by the developer.
- **The rule:** Move and Redirect may carry a time of arrival (`arriveAt`). The army waits where it is, a marching one halts there, and it leaves just in time. A time it can't keep, or land where it may not stay, means: leave at once. It is any player's order, checked like the others; the engine still knows no groups.
- **While it waits** it is an army that stands there: it defends, besieges, eats and can be attacked. Halt drops the plan, a new order or a retreat replaces it. If at the time of leaving it is fighting or the land is closed, it stays and the news say so.
- **The marching time is fixed at the order.** The season on the way is counted, rather early than late; a road built or slower companies joining meanwhile are not.
- **The group:** a switch "Arrive together" in the army bar, on at first, kept in the browser. The slowest army leaves at once and the others are given its arrival. Armies already on their way there count: selecting them with others and sending all to the same place makes them meet.
- **Forecast:** for all of them together, by the real combat code. They fight side by side from the first round.
- **State:** `army.wait`, schema v19. Other realms, allies included, don't see it. Bots don't use it yet; standing orders leave a waiting army's levies alone.
- *Not chosen:* marching slower (an army would be exposed on the road for longer), and gathering in one place first (the player can do that by hand).

### D-172 · ✅ · Tab, double-click and the middle button (M12.5, 2026-12-23)
Suggestions Q7 and Q11, chosen by the developer.
- **Tab** goes to the next idle army, **Shift + Tab** to the next province where something worth it could be built. They step through the same lists as the round alert buttons, which do this on a phone. Without one a short card says so.
- **The browser's own Tab** (moving through buttons) stays while a menu, the news or the victory window is open, or when a button already has the keyboard focus.
- **Double-click or double-tap** one of your armies: all of yours in the open part of the map are selected, as it was at the first click.
- **Middle button:** dragging moves the map, also over armies and while the loop button waits. A middle click does nothing.

### D-173 · 🟡 · The pace of a match (M12.6, 2026-12-23)
From the developer: armies move too slowly, too little happens, but building is very quick.
- **The cause is not the clock.** A median road takes about 57 game hours, a farm 4. A faster clock speeds up both.
- **So a new game has a pace:** Classic (as before), Swift (marches ×2.5, building time ×2), Blitz (×5, ×3). Numbers in `time.json` `paces`. The same for every realm, fixed for the match, `state.pace`, schema v20. Old saves are Classic.
- **Not changed by it:** production, recruiting, sieges, combat, morale, supply, seasons and the length of a match. Demolishing takes as long as before.
- **Swift is preselected** on the new-game screen (`newGamePace`); the engine's own default stays Classic, so tests, balance targets and the bot report keep their meaning.
- **Also a third speed, x672:** a match in about an hour. Key 3; the debug speed moved to key 4.
- **Bot games, 24 each:** battles 14 (Classic), 35 (Swift), 45 (Blitz); provinces taken between realms 4, 12, 11. The most frequent winner wins 2.15, 2.09 and 1.96 times its fair share (goal: at most 2). Blitz leaves a few more building slots empty (58%, goal 60).
- *Not chosen:* faster marches for everyone in all games, which would make terrain, supply and the season on the way matter less without a choice.

### D-174 · 🟡 · Slower in enemy land (M12.6, 2026-12-23)
From the developer; Supremacy 1914 does it too, far more strongly.
- **The rule:** speed ×0.7 (`terrain.json` `movement.enemyLand`) in provinces of a realm at war with the army's realm. It multiplies terrain, season, roads and pace. The half of a road inside own land is at full speed.
- **Decided when an army starts a leg:** land that changes hands meanwhile counts from the next leg.
- **Not in independent provinces.** Tried first: early conquests took so long that Bulgaria's bot was in debt by day 5–10 in every seed.
- **Bot report, 100 games at Classic:** all 5 targets met. The most frequent winner (the Empire) went from 2.31 to 1.96 times its fair share. The slower attacker is the only rule that changed.
- **Shown** in the route card, already counted in the arrival time. Bots plan with the same arrival times.
- **A side effect:** in one seed of three, a bot under attack (France) was short of grain on days 7–9 because its levies stayed out longer. It recovers by itself. The test now allows one such realm in the first week instead of none.

### D-175 · ✅ · A draft of the whole of Europe (M12.6, 2026-12-23)
The developer asked to look into Europe from Portugal to Sweden and Kievan Rus.
- **A new map, `europe_full`,** beside the current one, which doesn't change. 173 provinces: the same 73 with the same ids, and 100 new ones. 19 realms, 10 of them new. Marked "draft" in the new-game list.
- **Why not extend `europe`:** its saves, balance and bot report stay valid, and a smaller map stays the better first game.
- **Reproducible the usual way:** same tools, coast and regional borders as D-077 and D-080, with coarser shapes (pixel 0.02° instead of 0.0125°) so that the page stays fast.
- **State, sizes, what is missing:** `docs/EUROPE_FULL.md`. It passes the validator and 20 bot games run to the end, but it isn't balanced (3 of 5 targets) and nobody has checked its history closely.

### D-176 · 🟡 · Taxes: low, normal, high (M12.7, 2026-12-24)
R1 of `docs/MECHANICS_RESEARCH.md`, picked by the developer.
- **One level for the whole realm:** low (gold ×0.7, morale target +10), normal, high (gold ×1.3, morale target −10). Numbers in `economy.json` `taxes`. Order `SetTaxes`, at most once in 24 game hours. State `realms[id].taxes`, schema v21. Everyone can see them.
- **Gold changes at once, morale drifts.** So high taxes pay now and cost later: morale scales all production, not only gold.
- **Independent provinces have none.**
- **Bots** decide once a day (`bots/treasurer.js`): high when gold runs out or a war needs it, low with gold to spare or people close to revolt.
- **A steward** may change them; taking the realm back restores the player's level.
- *Not chosen:* taxes per province. More clicks for the same decision.

### D-177 · 🟡 · Forced march (M12.7, 2026-12-24)
R2 of the research.
- **A switch on an army:** speed ×1.5, and it loses 0.2% of its strength an hour while it moves (times the pace's march speed, so a road costs the same at every pace). Numbers in `terrain.json` `forcedMarch`.
- **Only in own and allied land.** Elsewhere the army goes at its usual speed and pays nothing. Fits D-174: fast at home, slow abroad.
- **It ends** on arrival, on a halt, in battle and on a retreat, so nobody forgets it.
- **Shown before the order:** the march card gives both times and the strength it costs. Key Q.
- **Bots don't use it yet.**
- *Not chosen:* a loss of morale as in Supremacy: our armies have no morale of their own.

### D-178 · 🟡 · Too large to rule (M12.7, 2026-12-24)
R3 of the research.
- **The rule:** a realm rules 1.5 times a fair share of the map's provinces with ease (Europe 12, the draft of all Europe 13). Every province more lowers the morale target of all its provinces by 1.5, at most by 20. Numbers in `economy.json` `morale.size`.
- **No realm starts above it,** on either map: it is a price of conquest, not a handicap.
- **Shown** on the Court page before it bites, and in the morale tooltip.
- **It doesn't hold the leader back in bot games.** 100 matches at Classic (with D-176 in the same run): all 5 targets met, but the most frequent winner wins 1.96 times its fair share, exactly as before. It is now France (64 of 100), which ends with 7 provinces, far below the limit of 12: it wins through its alliances, not its size. Only the Empire, Hungary and sometimes Byzantium grow past 12, and then by a few.
- **At Swift, 42 matches:** 1.93 times (before, 2.09 in 24 matches): too few to call it an effect.
- **Kept all the same** as a brake on a player who conquers a lot, which bots don't. Whether it does that is for the playtest. The share of wins needs another answer, on the side of alliances.

### D-179 · 🟡 · Damaged armies recover in own and allied land (M12.8, 2026-12-24)
Asked for by the developer; closes the point left open in D-096 and D-117.
- **The rule:** a field army standing in its own or an ally's land wins back strength, never in enemy or independent land. Professionals 10% of their full strength a game day, for free; levies 20%, out of the levy pool of the province they are from, so nobody serves twice. Half as fast at an ally's. Numbers in `economy.json` `recovery`.
- **Not** on the march, in battle, beside an enemy army, over the supply limit or with upkeep unpaid.
- **What is remembered:** `army.lost` holds the strength lost per kind of unit, not the original size: recruits, mergers, splits and disbanding then stay right by themselves. A kind of company that was wiped out doesn't come back.
- **Old saves** (schema v22) don't know what was lost: their armies count as full with what they have.
- **Bots** recover by the same rule, but don't yet go home to rest on purpose.
- **Bot games** (100 at Classic, with D-180 and D-181 in the same run): all 5 targets met, but the first only just: the most frequent winner (the Empire, 64 of 100) wins 2.00 times its fair share, against 1.96 before (France, 64 of 100); the limit is 2. Battles 16 a match (18 before), provinces changing hands between realms 4 (5 before), 17 in all as before. Small differences, no sign that recovery freezes the map. Numbers kept.
- **Measured at Swift** (100 matches each way on the same seeds, averages, ± is a 95% interval): all 5 targets met, but conquest between realms is harder. Provinces taken from another realm 12.4 → 9.7 (−2.7 ± 1.3), battles 41 → 37, all captures 26 → 23; the most frequent winner 1.83 → 1.87 times its fair share. **Recovery causes it, not the new garrisons:** with D-179 and D-181 but without D-180 the same 9.7 are taken; repairs are few (under 2 a match). Armies win back 30% of the strength they lose, nearly three quarters of it levies. At Classic the same comparison shows 5.3 → 4.9 (−0.4 ± 0.6), which may be chance.
- **Tried and taken back: levies at 10%** (2026-12-24), measured on the same seeds, 100 matches each:
  - *It doesn't bring conquest back.* Swift: provinces taken from another realm 9.7 → 9.1 (−0.6 ± 1.0), battles 37 → 36. Classic: 4.9 → 5.0 (0.0 ± 0.3). Armies win back 24% of what they lose instead of 30%.
  - *One target fails at Swift:* France wins 69 of 100, 2.16 times its fair share (limit 2; 60 and 1.87 with 20%). Classic meets all 5 (the Empire 62 of 100, 1.96 times). The bot report in `docs/maps` is for Classic.
  - *So the speed of the levies isn't what makes conquest harder.* Back to 20%, by the developer's decision. If defending feels too easy in the playtest, find out first what else in recovery slows conquest.
- *Not chosen:* paying for professionals (the developer preferred free but slower).

### D-180 · 🟡 · A new garrison after 24 quiet hours (M12.8, 2026-12-24)
- **The rule:** a fort without the garrison it could have gets a new one after 24 quiet game hours in a row, then it grows one company every 12 hours like any other (D-122). An enemy army, a siege, a battle or unpaid upkeep starts the time again.
- **Why:** before, only a finished fort level brought one (D-098), so a captured castle of the highest level could never have a garrison again.
- **Independent provinces too.** Other realms don't see when a garrison comes.

### D-181 · 🟡 · Repairs at half price (M12.8, 2026-12-24)
- **The rule:** building levels lost to raiders or a pillage are put up again for half the price and time, by whoever owns the province then. The province remembers how high each building stood (`ruins`).
- **No new order:** a `Build` of such a level is a repair by itself, so the bots repair too.
- **Razed buildings are gone for good,** and so are demolished ones. Otherwise a conqueror could take the 40% loot and rebuild at half price.
- **Walls** stay as they were: free, 2% an hour.

### D-182 · 🟡 · Bots resist the leading side sooner (M12.8, 2026-12-24)
The question was how alliances should share a victory, since France, Hungary and the Empire each win nearly 6 in 10 bot matches.
- **What decides a match:** who is allied with whom. The winner is the alliance with the most points on day 1 in 84 of 100 Classic and 73 of 100 Swift matches. At Swift the winning alliance starts with 44 points on average and gains 10.
- **The victory rules stay.** Ten other ways to score the year's end, worked out on the same 200 finished matches (points gained, points per member, a discount for large alliances, a 10% minimum for each member and others), were no clearly fairer, most of them less fair. The bots didn't play for those rules, so this is an indication.
- **Decided:** `leaderThresholdShare` 0.35 → 0.30. Replaces the 35% of D-156 and D-161.
- **Measured at Swift** (100 matches each on the same seeds, averages): provinces taken from another realm 9.7 → 12.2 (+2.5 ± 1.0), about as many as before armies recovered (12.4, D-179); battles 37 → 43. The most frequent winner (France) 1.87 → 1.81 times its fair share, which may be chance. Building slots used 60 → 59%, just under the target of 60.
- **Measured at Classic** (100 matches on the same seeds): all 5 targets met. Provinces taken from another realm 4.9 → 5.7 (+0.8 ± 0.4), battles 17 → 18; the most frequent winner 2.00 → 1.85 times its fair share (now Hungary, 60 of 100); slots 61% as before. Bulgaria wins least often, 6 matches (13 before).
- *Not chosen: a limit on the points an alliance may hold when it forms.* With a third of all points the most frequent winner wins 2.04 times its fair share, with 30% 2.13 times, and there is less conquest (8.3 and 8.1).
- **Closed 2026-12-26 (D-214):** solved by D-205. *Noted then:* fairer winners. To look at next: the friendship between France and the Empire (allied at the end of about half of all matches) and the starting points.

### D-183 · ✅ · One page to build and recruit in every province (M12.5, 2026-12-24)
Suggestion Q3 of `docs/QOL_REVIEW.md`, chosen by the developer.
- **What:** a fifth page of the realm, "Build". Pick a building, "Repairs", the fort or a company; it lists the own provinces with cost, time and payback, each with its button. No new order and no new rule: the same `Build` and `Recruit`, checked by `engine.checkOrder`.
- **Order of the list:** soonest repaid first; companies by training time. A province that only lacks resources keeps its place with a disabled button, so the list doesn't jump while the stock grows. What isn't possible for another reason is folded, with the reason.
- **Keys:** B and R open it when no province window is open; with one, they keep their old meaning.
- **Left out:** levies, which already have "Whole realm" on the Recruit tab.

### D-184 · ✅ · Number groups; the speeds move to F1–F3 (M12.5, 2026-12-24)
Suggestion Q5, chosen by the developer.
- **What:** Ctrl (or Cmd) + 1–9 keeps the selected armies, the number selects them, and again moves the map there. The list of armies shows the number. Armies that are gone, or have joined another, drop out.
- **Kept in the browser,** for the last game played, not in the save: it is an aid of the interface and no order.
- **By the key's place,** not its character, so it works on keyboards whose digits need Shift.
- **PC only.** On a phone the loop button and the double tap stay.

### D-185 · 🟡 · Sea zones and lanes; the naval layer comes into scope, one stage at a time (2026-12-24)
Asked for by the developer after a review of naval rules in other games. Five stages: 1 sea lanes and trade (this one), 2 warships and trade raids, 3 blockades, 4 landings in hired ships, 5 balance and the big map. Stages 1 to 3 are played before stage 4 is decided.
- **Before:** two Ports were joined by a straight line, even across a continent. 70% of the sea routes in 12 bot matches joined a northern to a southern Port over land. Such a route can't be seen, guarded or cut.
- **Now:** `map.json` has `seas`: zones, the coasts on them and the lanes between them. Europe 1200 has 12, the draft of all Europe 31. Goods sail zone by zone; the map shows the lanes, and the player's own trade in gold.
- **The lane round Spain** joins the Channel and the Ionian Sea, for goods only. It counts as 2,400 km, about half its real length. Without it the share of allied pairs that can trade would have fallen from 67% to 42% (8 bot matches).
- **Speed:** ships 12 km/h, caravans 8 as before. The quickest way is chosen, no longer the shortest.
- **Winter at sea** by the kind of waters: open (the north and the Black Sea) or sheltered.
- **Bots** don't trade when the goods would be more than 14 days on the way or arrive after the match.
- **Measured** (100 matches each, averages against D-182): Classic meets all 5 targets, the most frequent winner 1.85 → 1.97 times its fair share (now the Empire, 64 of 100; limit 2); provinces taken from another realm 6 → 5, trades agreed 17 as before. Swift meets 4 of 5: the winner 1.81 → 1.86 times (France, 61 of 100), building slots used 59% as before, just under the target of 60. Differences this small may be chance. The commonest winner is close to the limit: look again before stage 3.
- **Saves:** schema v23. Old sea routes are looked for anew at the next tick; if there is none, the contract waits.

### D-186 · 🟡 · Independent harbours take a toll (2026-12-24)
- **The rule:** an independent coastal province lets goods change between land and sea and keeps 10% of them, unless somebody besieges it. It needs no Port building. Goods can't cross independent land, and rebels let nothing through.
- **Why:** realms without a coast could otherwise never use the sea. Attacking such a harbour now has a price.
- A route pays a toll only when there is none without, even if it would be quicker. Bots build a Port of their own when it saves a toll.

### D-187 · 🟡 · Ports earn harbour dues (2026-12-24)
- **The rule:** 1.5 gold/h per level for every ally the owner trades with through the Port, if those contracts are worth at least 5 gold/h together. Without the minimum, tiny contracts would pay for themselves.
- Taxes, morale and seasons don't change the dues; an enemy in the city stops them.

### D-188 · ✅ · Fewer bot matches (2026-12-24)
Chosen by the developer: the full run took over an hour after every change.
- **The rule:** no bot matches for interface changes; 12 Swift matches after a change to rules, bots, scenario or numbers; the full 200 (100 Swift, 100 Classic) once before a merge.
- **The price:** a small shift in balance shows only before the merge, and then it isn't clear at once which change caused it.
- The ordinary tests run every time, as before.

### D-189 · 🟡 · Warships and the Shipyard (2026-12-24)
Stage 2 of the naval layer (D-185), chosen by the developer before the sea trade is merged.
- **The Shipyard** stands on the coast beside a Port and has two levels. It uses a slot, so a harbour province gives up something else for ships.
- **Three ships in a triangle:** Raider beats Cog, Cog beats War Galley, War Galley beats Raider. Waters and winter shift it. Specialities for the Norse, Italian and Byzantine cultures.
- **The same combat code** as on land (`rules.sea` in place of `rules`), so the forecast, the simulator and the parity test cover it. 9 sea targets (N1 to N9) in `balance_targets.json`, all met.
- Ship upkeep is 0.2% of the value per hour. Ships are paid off only in an own Port, for nothing.

### D-190 · 🟡 · Fleets move from zone to zone and have one task (2026-12-24)
- **No steering:** a fleet is sent to a zone or a Port and guards or raids there until told otherwise. Few zones and standing tasks keep the sea from needing constant care.
- **Orders of their own**, not army orders: a fleet has no province, no supply and no commander.
- **The lane round Spain** stays for goods only: a fleet that vanishes from the map for days can be neither seen nor met.
- A fleet whose Port is lost puts to sea.

### D-191 · 🟡 · Battles at sea (2026-12-24)
- Hostile fleets in the same zone fight if at least one is on guard. Two guards can't both hold a zone.
- **Raiders slip away** before a battle they would lose, if they are faster than every hunter there. Against slow Cogs a guard drives raiders off; to catch them it takes galleys or Raiders.
- Half of a battle's cost is sunk for good (`sunkShare`), the rest repairs in Port at 20% a day.

### D-192 · 🟡 · Raids on trade (2026-12-24)
- **The rule:** each raiding ship takes 5 to 10% of every hostile cargo that passes its zone, all raiders there together at most 30%, once per cargo and zone. Half goes to the raider's realm, half is lost. Only in war.
- One notice for the first catch, then one a day, so a raid doesn't flood the news.

### D-193 · ✅ · Fleets on screen, and bots at sea (2026-12-24)
- **On the map** ships are drawn on the overlay layer with the owner's sail and a number; a black pennant means that it raids. The army bar shows the selected fleet. PC: right-click a sea or a Port. Phone: tap the fleet, Move, tap the target, then Guard or Raid.
- **Ships are ordered** on the Recruit tab and on the Build page ("Ships").
- **Bots** (`bots/admiral.js`, numbers `admiral` in `bot_personalities.json`): at war with a realm on the same seas they build a Shipyard and ships for up to 10% of their gold income, raid where hostile goods pass, guard where their own do, and go home to repair or at peace. They try the ships against the hostile fleets they see with the real combat code.

### D-194 · ✅ · Bots are bolder at sea (2026-12-24)
Asked for by the developer: in three matches bots had caught goods once and fought no sea battle.
- **They guess where enemy goods sail:** from the sea nearest to an enemy's capital to those of its allies, by the shortest lanes. Alliances and capitals are known to all, so this is no cheating. Before, they only went where an enemy had a coast.
- **They hunt** hostile fleets they see and would beat, not only where their own goods pass.
- **More money:** ships may take 20% of the gold income in war (10% before) and 5% in peace while the realm trades by sea.
- **No heaps of Raiders:** three take the full share of a cargo, so after that, or once they were raided, bots build fighting ships.
- **Measured** in 4 Swift matches (seeds 1, 2, 4, 5): raids were reported 8, 0, 22 and 0 times (0, 0 and 3 before, seeds 1, 2 and 4), no refused orders. Still no battles: two fleets of raiders leave each other alone.
- **Room for a Shipyard:** Venice never built a ship, because its Port's town filled every building slot first. A realm on the coast without a Shipyard now keeps room for one, and for its Port, in one town. Ships also need only 200 gold left in the chest instead of 500.

### D-195 · 🟡 · Blockades close Ports (2026-12-24)
Stage 3 of the naval layer, from the approved plan. Rules in GDD §10a; numbers in `ships.json`, `engine/blockades.js`.
- **A third task, not a side effect of guarding:** closing a Port is an attack, so the player chooses it.
- **3 ships** (`holdShips`), counted as hulls, allies' included. Fewer would let one cheap Raider shut a capital.
- **Per Port and sea:** a Port on two seas needs a fleet on each. Goods that only cross the zone pass, or raiding would have no purpose.
- **A blockading fleet can't avoid battle,** unlike two raiders. That is what makes fleets meet.
- **Fighting holds a blockade that stood, but can't begin one,** so it doesn't flicker during a battle.
- **State:** `state.blockades`, brought up to date each economy tick, schema 25. The view shows closed Ports of your own, your allies and the seas you see, and `portsSeen`: which towns on seen seas have a Port.
- **Bots** blockade where they have the ships, first where they besiege, and sail to relieve closed Ports of their own and their allies.

### D-196 · 🟡 · An open Port feeds a besieged castle (2026-12-24)
Its stock lasts twice as long (`openPortFood` 0.5) while its Port is open on some side. This makes coastal castles harder to starve than before, unless the besieger brings ships. Bombarding and storming are unchanged.

### D-197 · 🟡 · Ships close straits (2026-12-24)
3 ships on guard or blockading close the straits on their zone to armies of realms at war with them. Raiders don't: they come and go. Marches look for another way; an army already on its way waits before the strait. Armies going home from land they may not stay in are exempt, so nobody is trapped.

**Measured, stages D-194 to D-197 together.** 4 Swift matches (seeds 1, 2, 4, 5): 17 sea battles started, 7 blockades, 31 to 36 ships built per match, no refused orders; nearly all battles are between Venice and Hungary. Short check of 12 Swift matches: 3 of 5 targets met; Bulgaria never won (as in the last short check) and 58% of building slots used (goal 60%, 59% in the last full Swift run).

**Full run before the merge** (100 Swift matches, against the run with sea trade only): 4 of 5 targets met, as before. The most frequent winner has 1.67 times its fair share (1.86 before). 59% of building slots used, which misses the goal of 60% as before. 13 provinces taken between realms, unchanged; no refused orders.

**Correction (2026-12-25):** this entry also gave Classic numbers (5 of 5 targets, 1.85 times). They were wrong: the run reused a result file from before sea trade (D-182), so no Classic match was played with warships and blockades before that merge. The first Classic run with them is the one in D-203. `bot_games.js` now says when it takes matches from a file.

### D-198 · 🟡 · Armies cross the sea on hired ships (2026-12-25)
Stage 4 of the naval layer, from the approved plan. Numbers: `transport` in `ships.json`; code: `engine/voyages.js`, `engine/orders/voyages.js`.
- **No transport ships to build or manage.** Other games had to add automatic transport because moving armies by hand was tedious. The price is gold per company, and the need for a Port.
- **It needs a Port to embark, none to land.** That makes Ports worth building and worth closing: a blockaded Port lets no army out.
- **At sea an army is in `state.voyages`, not in `state.armies`,** so no rule about armies on land (battles, sieges, supplies, sight) can meet it by mistake. `state.embarks` holds crossings that haven't sailed. Schema 26.
- **On screen** the march card compares the road and the ship, and either can be chosen. By itself it proposes the ship if no road leads there, or if it takes at most three quarters of the time and no hostile fleet is known on the way. This is only a proposal of the interface; the engine has separate orders (`Embark`, `RedirectVoyage`).
- **Others see** an army at sea only in the seas they watch, and never where it is going.

### D-199 · 🟡 · Escorts and interception (2026-12-25)
- **An army at sea has no defence of its own:** 12% sunk per hostile ship, at most 60%, then it is turned back. So a few ships are a real danger, but a landing that fails doesn't cost the whole army.
- **A fourth fleet task, Escort,** not a side effect of guarding: a guard should stay where it was put. Any own fleet that fights the hunters protects the army too.
- **Turned back means let go:** the same fleet doesn't sink it a second time on the way home.

### D-200 · 🟡 · Landing on an open shore is a disadvantage (2026-12-25)
**Replaced by D-202.** The defender takes 1/1.25 of the damage (`landingDefenderBonus`) in the battle that begins with the landing, on top of the terrain. The forecast counts it. Like the river bonus it isn't in `combat_sim.py`: no unit target depends on it.

### D-201 · ✅ · Bots land, escort and defend (2026-12-25)
- **They land** on hostile coasts that don't border on their land, compared with targets by land by worth per hour (× `landingWorth`), if the crossing takes at most 120 h and 150 gold stay in the chest. Not when they see a fleet waiting on the way.
- **They escort** with fleets that reach the army within 24 h, hunt armies they see at sea, and march to a coast where a landing is under way.
- **Measured** in 4 Swift matches (seeds 1 to 4): 2 to 5 landings in each, by Denmark, France, Byzantium, Hungary and Venice; about half of those on an open shore took the province; one was intercepted; no refused orders.
- **Venice is not weaker** since warships came, though it won less often at Swift in that run (24 to 15 of 100). It ended with as much land and as many victory points as before, and its allies did worse. In the full run with landings it wins 27 of 100 at Swift and 29 at Classic (28 with sea trade only). An earlier version of this note also named a drop at Classic; that came from the wrong file (see D-197).
- **Short check** of 12 Swift matches: 3 of 5 targets met, the same as in the last short check (Bulgaria never won; 58% of building slots used, goal 60%). The most frequent winner has 1.75 times its fair share, and no order was refused. The full run is due before the merge (D-188).
- **Speed:** the emulated slow phone stays at 60 frames per second with armies and fleets at sea.

### D-202 · 🟡 · An army coming ashore fights at half strength (2026-12-25)
The user's wish: landing armies should do considerably less damage while they disembark. Replaces D-200. Numbers: `ashoreHours`, `ashoreDamage` in `ships.json`; code: `engine/ashore.js`.
- **Half the damage for 12 h** off an open shore, only in that province. It counts when the army attacks and when it is attacked.
- **Other games:** Civilization V halves the damage of melee units attacking from the water; Crusader Kings 3 gives 30 days of "recently disembarked"; Hearts of Iron 4 takes about 70%, less from marines. In Crusader Kings 3 players got rid of it by splitting and merging, so here both keep it (`mergeAshore`).
- **Weighted by strength:** in a battle of several armies only the share just off the ships is slowed. Like other effects outside the unit rules it isn't in `combat_sim.py`: no unit target depends on it.

### D-203 · 🟡 · Seafaring cultures (2026-12-25)
The user's idea: an advantage for cultures that raid coasts. `transport.seafarers` in `ships.json`: Nordic and Baltic.
- **Half the price, half the landing time, 75% of their damage ashore, boarding on any coast where they stand, and 50% more loot from coastal provinces.**
- **Why boarding without a Port matters most:** before, raiders who landed on a hostile coast couldn't leave again, so raids from the sea didn't work for anybody. The raiding stance now also holds during a crossing.
- **Models:** in Crusader Kings 3 raiding belongs to some cultures and faiths, and the Norse land cheaper; the Danes of Total War: Attila get more from raids and sacking. In the 12th century Danish fleets and Baltic Slavs raided each other's coasts.
- **Playable seafarers in 1200:** Denmark; on the draft of all Europe also Sweden. The new-game screen and the Court page name the advantage.
- **Bots** of these cultures compare the road and the ship for each raid and go home by ship. In 7 watched Swift matches Denmark raided a coast from the sea in 3. Two faults showed up and are fixed: raiders ignored the garrison of towns without walls, and left at once where another realm was besieging the town.
- **Short check** of 12 Swift matches with D-202 and D-203: 4 of 5 targets met (58% of building slots used, goal 60%), the most frequent winner has 1.85 times its fair share, no refused orders.
- **Full run** (100 matches each, with warships, blockades and landings):
  - Swift: 4 of 5 targets met, as before. The most frequent winner, France, has 1.79 times its fair share (1.67 before landings); 59% of building slots used; 13 provinces taken between realms.
  - Classic: 4 of 5. **The Empire wins 69 of 100, 2.08 times its fair share (limit 2).** The last valid Classic run, with sea trade only, had it at 64 of 100 and 1.97. A step of 5 in 100 matches can be chance, but it has been close to the limit in most runs, and which stage added to it isn't known. Since before sea trade (57 of 100) it is more often in an alliance of three: 67, then 79, now 82 of 100. 60% of building slots used; 7 provinces taken between realms; no refused orders.

### D-204 · ✅ · Roads are drawn on land (2026-12-25)
The user's wish: land routes shouldn't cross water on the map, now that sea lanes do.
- **Generated, not drawn by hand:** `tools/build_ways.py` finds the shortest way over land for each road whose straight line crosses water and writes its bends to `ways` in `map.json`: 17 of 171 roads on Europe, 47 of 400 on the draft. Everything on a road follows them (armies, routes, trade, improved roads, clicks): `ui/map/ways.js`.
- **Only a drawing:** distances, times and positions (share of the road) are unchanged, so no save or balance is touched.
- **What still crosses water:** the straits, with a dotted ferry on the water, and a few kilometres where a province lies on islands or a lagoon (Rügen, Venice; on the draft also Dyrrhachium to Epirus). `validate_map.py` and a test check it.

### D-205 · ✅ · Bots are wary of allying with strong realms (2026-12-25)
With landings the Empire won 69 of 100 bot matches at Classic, 2.08 times its fair share (limit 2, D-203). Its land had hardly grown: it was in an alliance of three in 82 of 100 matches, most often with France.
- **The rule:** an ally is worth less the further its victory points are above those of an average major realm (`alliance.strong` × `balanceOfPower`). Before, size only counted once a side held 30% of all points; the Empire starts with 15%. It counts for every realm, a player's too, and needs no change to saves.
- **Measured** (100 matches each on the same seeds; the number is how often the most frequent winner wins against its fair share):

| | Classic | Swift |
|---|---|---|
| Before | 2.08 (Empire), 4 of 5 targets | 1.79 (France), 4 of 5 |
| **Wary of strong realms** | **1.45 (France), 5 of 5** | **1.67 (France and Poland), 4 of 5** |
| No friendship between France and the Empire | 1.85 (Hungary), 5 of 5 | not measured |
| 1,000 gold and 2 Men-at-Arms more for Bulgaria and the Welfs | 2.11 (Empire), 3 of 5 | not measured |

- **The Empire** wins 24 ± 12 fewer matches of 100 at Classic and 27 ± 12 at Swift; the Welfs win 21 and 23 (7 and 12 before).
- **The price:** a little less war at Swift, on average 42 battles a match (47 before) and 10.7 provinces taken between realms (12.2).
- **Less happens at sea between bots** (corrected with 32 Swift matches each way on the same seeds; the first 16 alone had shown 26 → 10; ± is a 95% interval): reports of raids 17 → 8 a match (−9 ± 7), ships afloat 10.0 → 7.6 (−2.4 ± 1.5). The goods taken, 295 → 158 a match (−137 ± 177), may be chance. Sea trade is the same (0.87 → 0.85 contracts at a time).
  - *Why, probably:* bots have fewer alliances (7.3 → 6.0 allied pairs at a time, −1.3 ± 0.5), so fewer are drawn into wars (5.0 → 4.2 pairs at war, −0.9 ± 0.75) and fewer build ships. Not, as first thought, less trade overseas.
  - *The older problem:* raiding was thin before too: no raid at all in 14 of 32 matches (18 now). In 16 matches with the new bots, raiders on station had enemy goods in their sea 15% of the time and nowhere at sea 72% of the time (8% in another sea they could reach, 5% out of reach). They mostly wait for trade that doesn't exist.
  - In the first 6 days a bot built a Port for an ally overseas in 4 of 8 matches (8 of 8 before).
- **Still open:** building slots used at Swift are 59% (goal 60%) as before; Bulgaria wins only 6 of 100 at Swift and 14 at Classic; Poland now wins 55 at Swift.
- *Not chosen:* without the friendship Hungary takes the Empire's place; better starts for the two weakest change next to nothing.

### D-206 · 🟡 · Raiding fleets plunder enemy coasts (2026-12-25)
The user's go-ahead, after D-205 showed that raiders on station had no enemy goods anywhere at sea 72% of the time.
- **The rule:** a fleet on Raid also takes part of what each hostile realm's province on its sea produces: half its share of a cargo (`fleet.coastShare`), so 5% per Raider, at most 15% for a province however many raiders and seas there are. The owner never gets it, the raiders keep half (`raidKept`).
- **Left alone:** manpower, harbour dues (blockades are for those), independent towns, buildings, morale and land.
- **What stops it:** peace, or a battle: a fleet on guard, blockade or escort there fights raiders or chases them off.
- **Exact and visible:** the loss is part of `provinceProductionNow`, so the income shown, the tooltip and what comes in agree, in the owner's view too. It is worked out from where fleets are, so the shape of saves is unchanged.
- **Reports:** the first once 3 of a resource are taken (`raidReportFrom`), so nobody reads "took nothing", then once a day as before.
- **Bots** already valued hostile coasts when choosing where to raid. New: a hostile coast in reach is reason enough for more than two ships.
- **Measured** (16 Swift matches each way on the same seeds, averages, ± is a 95% interval): goods taken by raiders 124 → 1,063 a match (+939 ± 663); matches without any raid 8 → 3. Ships built, wars, sea trade and how many fleets raid are the same. The bots now raid with effect, but don't fight for the sea more: ships on guard are as few as before.
- **Short check** (12 Swift matches): 3 of 5 targets. Bulgaria never won and 59% of building slots were used (goal 60%). No order refused.
- **Full run** (100 matches at each pace, same seeds as D-205): the balance hardly moves. Swift 4 of 5 targets as before (59% of building slots used, goal 60%), the most frequent winner 1.67 → 1.71 times its fair share (Poland, 56 of 100). Classic 5 of 5, 1.45 as before, and every realm wins as often as before. Conquest and battles are the same at both.
  - Byzantium, with the longest coast, wins 35 → 31 at Swift (−4 ± 3.9). With nine realms compared at two paces, one such result can be chance; at Classic it is 36 as before.

### D-207 · ✅ · One road joins two bordering provinces only (2026-12-25)
The user's rule, for every map: a route is a line between two bordering provinces and never cuts through a third.
- **Before:** 39 of 171 roads on Europe and 71 of 400 on the draft ran through a third province, some for more than half of their length.
- **Now:** `tools/build_ways.py` checks every road and bends it where the straight line leaves its two provinces, crosses their border more than once or crosses water: 55 roads on Europe, 118 on the draft. It also notes where each road crosses the border (`border` in `ways`).
- **Guarded:** `validate_map.py` and a test fail if a road breaks the rule. Up to 4% of a line is allowed, for places where the shapes leave no other way: Flanders to Holland, and on the draft also Narbonne to Provence, touch a neighbour for 2 to 3 km.
- **Built roads were drawn wrongly:** to the middle of the line, while the border was more than a tenth away from the middle on about half of the roads. So they stopped short of the border or ran past it. The engine's rule was right all along: a Road speeds up its own province's half. The first half is now drawn up to the border and the second half after it, for armies, battles and clicks too.
- **Look (the user's wish):** a built road is one bold black line, wider at level 2, without the pale core.
- **Only a drawing:** distances, times and saves are unchanged.

## D-208 🟡 Border forts (2026-12-25)
The user's wish: forts on province borders that buy time, manned by armies, three levels, no slot, useless when empty, with a view across the border, and a refuge for armies coming home.

- **Where:** on the road to a neighbour by land or pass, at 0.4 of the way (the border is at 0.5), so that two forts facing each other don't overlap on the map. Position is kept with the fort, so a later change of the number moves no fort in a save.
- **Manned means an army standing at that point** (positions on roads, D-097). No new kind of army place, no garrison: the existing meeting and battle rules do the rest.
- **Buys time in two ways:** attackers need 6, 12 or 24 hours (Classic) before the fighting begins, and the province behind goes on building and raising levies while the fort holds.
- **Bonus +25, +50, +75%**, less than castles (+25 to +150%), because it comes without walls to breach or starve. In a test with equal troops, 3 companies beat 4 only in a level 3 fort, and no level saves 3 against 5.
- **A stormed fort loses a level.** Otherwise a border would change hands with its forts intact, and a lost battle would cost nothing.
- **Zones of control left out:** a fort bars only its own road, not the neighbouring ones. The one road between two provinces (D-207) makes that enough.
- **Looked at** (through search summaries): [Civilization VI](https://civilization.fandom.com/wiki/Fort_(Civ6)), where a fort helps only the unit in it; [Imperator: Rome](https://www.gamepressure.com/imperator-rome/forts-and-control-zone/z8c2a2), with border lines of forts; [Supremacy 1914](https://www.playsupremacy.com/en/forums/1914/1914-news-updates/release-notes-2024-09-04-f0f043d8), with fortress levels; [Medieval II: Total War](https://forums.totalwar.org/vb/archive/index.php/t-90411.html), with watchtowers that see far.
- **Bots:** they weigh a manned fort on their way with the forecast. They don't build or man any (the user wants no more bot work for now), so forts favour the player.
- **State:** `province.borderForts`, `job.toward`, `battle.fort` (schema v27).
- **Checked:** the full run of bot matches (100 Swift, 100 Classic) came out identical, match by match, to the same seeds before D-207 and D-208. Bots build no border forts, so this says nothing about how forts change a game between players who use them.

## D-209 ✅ Where version 1 ends (2026-12-25)
The user approved `docs/V1_PROPOSAL.md` with all recommendations.

- **No new features until version 1 is out.** Left: the user's three matches, a real phone, a second browser, and fixing what they show. A full run of bot matches only if that changes rules or numbers.
- **After version 1, in this order:** council goals with the advisor; rally points and marches with stops; all Europe as a second map (until then a draft in the menu); event cards; battle stances and reports; Ages last. One round for bots (border forts, coasts, forced marches) only if the matches show they need it.
- **Realm starts stay (D-078, D-079, D-162).** The labels follow the bot matches instead: France and Poland *hard* → *medium*, Bulgaria *medium* → *hard* (Bulgaria is played by a bot, so its label isn't shown yet). "More realms" is left to the all-Europe map. The draft map's labels stay until it is measured.
- **Siege Engineer: 40% faster (D-128).** The game did this already; GDD §11 now says so too.
- **Stone Keep:** starves in about 5 days, as measured (D-127).
- **Kept:** one ally makes peace for the whole alliance (D-139, to be watched in the matches), a strong ally can win alone (D-144), Roads help their owner only (D-093).
- **New hints for the first game (D-166):** raiders off the coast, the sea (Ports, crossings, Shipyards), and border forts when at war with a neighbour by land.
- **The name (D-018)** is decided before the game is shared widely.

## D-210 ✅ A drawing error doesn't stop the game (2026-12-25)
Found by the user on day 2 as Poland: the game froze, and its save didn't open.

- **Cause:** since D-207 every road has an entry in `ways`, but a straight one has no `via`. Drawing the player's own trade (`ui/map/seaLanes.js`) didn't expect that when the trade went against the direction of the entry. The game and its saves were fine; only the picture failed. A test now sends a trade along every road of both maps, both ways.
- **Why nothing was said:** an error while drawing ended the frame loop. Now the other parts of the screen are still drawn, the clock and the autosaves go on, and a message says what happened (`ui/trouble.js`). If the game itself breaks, it stops and says so.
- **Why the checks missed it:** bot matches draw nothing, and the browser checks were short and had no trade between allies.

## D-211 🟡 Faster marches, dearer buildings, cheaper professionals (2026-12-25)
From the user's first match: armies too slow, buildings too cheap and fast next to professional companies.

- **Marches:** Swift ×2.5 → ×5, Blitz ×5 → ×10. Building times keep their pace (×2, ×3); Classic is unchanged. A typical road takes men-at-arms about 17.5 game hours at Swift. The pace is read from the data, so running matches speed up too.
- **Buildings:** every price ×1.5 (forts, border forts and landmarks too), ordinary buildings take ×1.5 as long. A level-1 economy building pays back in ~54 h instead of ~36.
- **Professionals:** every price ×0.6, and so their upkeep, which follows from the price. Levies and ships are unchanged.
- **Not in 3% steps:** all professional prices, the levies' comparison value and the simulator's budget were scaled by the same factor, so no unit became better value against another. The simulator meets all targets.
- **Short check (12 Swift matches):** no refused orders, 48 battles and 12 provinces taken between realms per match, as before. **Building slots used fell to 49.5%** (target 60%, 59% before): the expected effect of dearer buildings. The target is not changed; that is for the user to decide.
- **Full run (100 matches each, against the run before D-209):** no refused orders, no realm that never wins. Medians per match:

| | Swift before | Swift now | Classic before | Classic now |
|---|---|---|---|---|
| Battles | 43 | 60 | 22 | **11** |
| Provinces taken between realms | 11 | 14 | 6 | **3** |
| Most frequent winner, against its fair share (limit 2) | 1.71× | 1.56× | 1.45× | 1.61× |
| Building slots used (target 60%) | 59% | **49%** | 60% | **48%** |

- **Closed 2026-12-26 (D-214):** solved by D-213. *Noted then:* Classic has half the fighting it had. It got the new prices without the faster marches; the cause has not been looked into.

## D-212 ✅ Clearer fog, and a PC screen that isn't empty (2026-12-25)
- **Fog:** a layer of its own over provinces out of sight (dark, hatched, a heavy edge). It is redrawn only when sight changes.
- **Overview:** Europa Universalis IV, Crusader Kings III and Supremacy 1914 keep the realm's pages, alerts and the ranking always on screen. Ours fills the left side while no window is open there. The round alert icons hide meanwhile, because it says the same in words. Phones have the bottom tabs for this.
- **Small map:** from 1400 px width. It draws the big map's own shapes; moving the view moves only a frame.

## D-213 ✅ The bots' guesses follow the prices (2026-12-25)
D-211 made professionals 40% cheaper, and Classic matches lost half their battles.

- **Cause:** bots measure armies by their value, which comes from the price. Four fixed numbers in `bot_personalities.json` kept the old prices, above all `intel.companyValue` (what a company is worth in an army seen only roughly). Unseen armies looked about 1.7 times too strong, so bots didn't attack.
- **Fix:** all four × 0.6: `companyValue` 660, `investValue` 2,400, `appointFrom` 3,600, `unseenPower` 1,200. A test fails if prices change without them.
- **Measured, 100 Classic matches on the same seeds, averages per match** (before D-211 / after it / with the fix): battles 21.9 / 12.8 / **19.5**; provinces taken between realms 6.0 / 3.4 / **6.1**; all provinces changing hands 19.4 / 16.4 / **19.1**.
- **Not changed by it:** building slots used stay at 48% (target 60%); the goal is 45% since D-214, the effect of dearer buildings.
- **Measured, 100 Swift matches, averages per match** (before D-211 / after it / with the fix): battles 42 / 59 / **77**; provinces taken between realms 10.7 / 14.2 / **22.0**; realms eliminated 0.07 / 0.19 / **0.44**. Most frequent winner 1.71× / 1.56× / 1.66× its fair share; no refused orders.
- **Open:** Swift now sees twice the conquest it had before D-211. Whether that is too much is for the user's match to say; the first number to turn down would be Swift's `marchSpeed` (5).

### D-214 · ✅ · Building goal 45%, and the old open notes closed (2026-12-26)
- **Goal (the user's choice):** a typical realm fills at least **45%** of its building slots by the end of a bot match, instead of 60% (`balance_targets.json` B4; at most 90% as before). The 60% dates from when buildings were cheap; since D-211 a realm has to choose between buildings and companies. With the 100 Classic and 100 Swift matches of D-213 (47.5% and 49%) the target is met. Only the goal changed, not the game, so no matches were played.
- **Decision log:** 40 "Open" notes inside older entries are closed, each with what settled it; the old text stays behind *Noted then*.
- **What is really still open:**
  1. The user's matches: danger and pace at Swift (D-213), prices (D-211), taxes, recovery and the limit of 12 provinces, the sea, one ally making peace for all.
  2. The check on a real phone and in a second browser (D-209).
  3. The name (chosen the same day: Restless Crowns, D-018).
  4. A question before you march into a likely defeat (D-101): only if it happens to the user in a match.
  5. After version 1: filters for notices, peace terms, and the list in `docs/V1_PROPOSAL.md`. The multiplayer server (D-016) waits for M16.
- **All-Europe map:** its history is reviewed in `docs/reviews/europe_full-1200-history.md`. Nothing on the map changed; the corrections wait for the user's yes.

### D-215 · ✅ · All Europe becomes the second map now; its history corrected (2026-12-26)
- **Earlier than planned (the user's choice):** D-209 put this map after version 1. It is finished now, in four steps: history, links and sea, balance, finish (M12.9). No other new features before version 1; notes from the user's playtest come first. `europe` doesn't change and stays the default.
- **Seats:** the 8 of the history review. Only names: no point on the map moved, so distances, roads and climate are the same. Ingria has none ("—", like Prussia).
- **Owners:** Smolensk and Pereyaslavl independent, Kozelsk to Chernigov, Spoleto & Ancona to the Pope with Rome, Cherson to Byzantium. 50 independent owners instead of 51. Kiev has 3 provinces (5 before), Byzantium 12 (11 before). What stays simplified is listed in the scenario.
- **A river in Podolia (the user's choice):** with 3 provinces Kiev had no surplus to trade, which D-025 forbids. The Southern Bug and the Dniester run there; now Kiev has a small surplus of grain (1.33 times the average, 1.3 needed). *Not chosen:* Turov independent too, which would leave Kiev 2 provinces. The margin is thin: any later change of grain on this map can break it, and the validator will say so.
- **Names for independent owners:** a scenario can name them (`minors.names`), because Rome with Ancona would have been "Latium & Spoleto & Ancona". Used for the Papal States and the Principality of Chernigov. Without a name nothing changes, so `europe` is the same.
- **Saves of the draft can't be loaded any more:** the list of owners differs, and the game says "the map has changed since this game was saved". No migration, because the next steps change this map again. Saves on `europe` are not affected.
- **Terrain, resources and forts reviewed,** nothing changed yet: `docs/reviews/europe_full-1200-terrain.md`.
- **Short check** (12 Swift matches, 12 minutes): all to the end, no refused orders, 3 of 5 targets. France is on the winning side in 6 of 12 (2.6 times its fair share, limit 2), Castile never. Kiev wins 2 and ends with 7 provinces (5 to 9). Twelve matches show no more than a direction; step 3 measures properly.

### D-216 · ✅ · All Europe: coasts, resources and forts corrected (2026-12-26)
The user took over every recommendation of `docs/reviews/europe_full-1200-terrain.md` (reasons and sources there). Only `europe_full` changes.
- **Coastal now:** London (Narrow Seas and Channel), Yorkshire (North Sea and Narrow Seas), León and Old Castile (Bay of Biscay). They can build Ports. Their shapes always reached the sea; only the mark was missing.
- **Bergen** lives from stockfish: gold instead of iron. **Provence** has the Rhône.
- **Forts:** one level more for Languedoc, Biscay, Algarve, Ladoga, Cherson, Spoleto & Ancona, Estonia, Ulster and Munster; Ingria has none.
- **Cherson's culture** is Byzantine, so its morale no longer suffers for a foreign culture (the distance to Constantinople still counts).
- **Left alone:** nine doubts, e.g. hilly Sicily, which would break the rule that no realm is self-sufficient.

### D-217 · ✅ · All Europe: 19 sea crossings, and two new provinces on the long roads (2026-12-26)
Chosen by the user from the proposal in `docs/EUROPE_FULL_LINKS.md` (distances, hours, reasons). Only `europe_full` changes.
- **Crossings:** a dotted crossing stays where the water is at most about 60 km wide. Three wider ones stay too: Normandy–Wessex and Leinster–Wales hold England together, Mallorca–Valencia because the engine needs a neighbour for every province. Nine are gone; armies hire ships there (D-198).
- **`prov_berestye`** (marsh, timber, river, Palisade; with Galicia and Volhynia) replaces the roads Masovia–Turov (537 km) and Galicia–Masovia (519 km). **`prov_yelets`** (steppe, grain, river, Palisade; with Ryazan) replaces Don Steppe–Ryazan (605 km).
- **Neighbours that follow from the new shapes:** Galicia–Turov, Lithuania–Turov and Severia–Ryazan no longer touch; Lesser Poland–Volhynia does.
- **Name:** the owner of Galicia, Volhynia and Berestye is called "Galicia–Volhynia" (`minors.names`, D-215) instead of three joined names.
- **Left:** Cumania–Great Plain (490 km), the same as on the current map.
- No id changes; the map has 175 provinces. Saves of the draft from before no longer load.
- **Short check (12 Swift matches, seeds 1–12):** all finished, no order refused, 68 provinces change hands per match. 3 of 5 targets: Denmark wins 5 of 12 (2.11× its fair share, limit 2), Aragon and Vladimir never. Too few matches to judge; step 3 measures it.

### D-218 · ✅ · Bulgaria is playable on all maps (2026-12-26)
The user's wish; changes D-003 and D-005 for this realm.
- **On both maps** (`europe` and `europe_full`), marked *hard*: it starts at war with Byzantium, which has 10 and 12 provinces against its 4. In 40 Swift bot matches on `europe_full` it was wiped out in 6, more than any other realm.
- **Units:** the core roster. The Balkan culture still has no unique units.
- **Nothing else changes** for matches: no start, rule or bot, so no bot matches are needed.

### D-219 · ✅ · All Europe: fairer starts, and Venice is playable (2026-12-26)
Chosen by the user from `docs/REALMS_AND_SEA_PROPOSAL.md` (sections 1 and 2). In 40 Swift bot matches realms with 2–4 provinces won 4.3 on average, those with 11–12 won 11. Only `europe_full` changes, apart from the scenario format.
- **Nine new provinces,** each split from a larger one: Ovruch and Torchesk (Kiev), Minho and Évora (Portugal), Segovia (Castile), Lleida & Tortosa (Aragon), Lovech (Bulgaria), Quarnero (Venice, islands that were in Hungary's Croatia), Prosek (independent, from Thessalonica). 184 provinces now. No id changes; `prov_porto` stays the id of Coimbra, the new one is `prov_braga`.
- **Bohemia and Moravia** are the independent Kingdom of Bohemia, so the Empire starts with 10 provinces. Henry of Kalden, Philip's marshal, takes King Ottokar's place as its commander, with the same skill.
- **Starts now:** Venice 3, Portugal 4, most 5, Sweden 6, the Almohads 7, the Empire 10, Hungary 11, Byzantium and England 12.
- **Venice is playable** here, with a Port and a Shipyard in its capital from the start. On the current map it stays with the bots.
- **Scenario format:** a realm may have `startBuildings.capital`, added to the scenario's default. Checked like the default, mirrored in `tools/maplib.py`. No change to the game state or saves.
- **Quarnero** is reached by strait from Istria and Croatia (narrow water, D-217).
- **Saves** of the draft from before no longer load.
- **Short check (12 Swift bot matches, seeds 1–12):** all finished, no refused orders, slots 46%. France and Byzantium won 5 each (2.07× the fair share, limit 2×), Venice and Kiev 2; Bulgaria and Vladimir never. Venice ended with 6–8 provinces. Poland ended with 5–6 provinces, against about 10 before; the reason is not known yet. Too few matches to change balance numbers on; the longer measurement was left out at the user's wish.

### D-220 · ✅ · Clear sea routes and port icons (2026-12-26)
Section 3a of `docs/REALMS_AND_SEA_PROPOSAL.md`, on both maps. Display only: distances, sailing times, orders and saves are as before, so no bot matches.
- **Routes:** solid lines between the seas, a dot where they meet, and a dashed line from each sea to every coast on it.
- **Port icons:** one where a dashed line meets the land. Light: no Port, or none seen. Dark: a Port. The red blockade mark now sits on the icon. A click, tap or order on an icon counts for its province.
- **Ships, armies at sea and the player's own trade** follow the same lines. A fleet in a Port lies just off its icon.
- **Zoomed out** the icons and dashed lines are hidden, as the province names are. The names of the seas lie above the land and move above, onto or below their dot, wherever they cover least land.
- **Generated:** `tools/build_shores.py` finds the point on the shore and a line that stays on water (`seas.shores` in `map.json`): 38 coasts on the current map, 127 on All Europe, 2 and 5 of them with a bend. The validator checks them; the shapes editor rebuilds them.
- **Performance** (emulated Pixel 7, CPU slowed 4×, All Europe, 8 s of dragging and zooming, two runs each): 54 and 54 frames per second, 54 and 56 before; longest pause 78 and 101 ms, 136 and 115 before. The spread between runs is larger than the difference.

### D-221 · ✅ · Roads down to the shore, and a map to look at without the game (2026-12-26)
The user's wishes. On both maps.
- **Coast roads:** the line of a sea route goes on from the port icon to the town. For the engine it is a road `{a: province, b: sea zone, f}`: the first half is land, the second water, as the halves of other roads lie in two provinces. Armies can march down and hold the shore, never beyond it (`engine/coasts.js`).
- **Generated** by `tools/build_shores.py`: length and bends of each (`km`, `land` in `seas.shores`), on the piece of land where the town stands, at most 12 km outside the province over inlets. 38 on the current map, 127 on All Europe, 15 to 255 km. Some port icons moved from islets to the mainland or away from the town. The validator checks them.
- **Moving armies:** one that boards is drawn walking down to the port icon, one that has landed walking up to the town. The times are as before.
- **`map.html`:** the maps as a game starts with them, to zoom, search and tap, drawn by the game's own code but with no clock, bots or save. A copy is updated with every change to a map.
- **Saves:** the state has no new fields (still version 27).

### D-222 · ✅ · Coastal forts, and bots that use forts (2026-12-26)
Section 3b of `docs/REALMS_AND_SEA_PROPOSAL.md`, on both maps.
- **Changed from the proposal:** a coastal fort works while an army stands **in** it, not while one is anywhere in the province. It is then the same rule as for border forts (D-208), and the user wants armies to go there.
- **The rule:** the levels, costs, storming hours and defence bonus of border forts. Who holds a coast road meets landers there, before the city; beaten landers go back to their ships; winners stand on the shore. The disorder of coming ashore starts after the storming hours, else the fort would let it run out.
- **Bots build** forts (`bots/outposts.js`) only towards realms they are at war with, and a new one only while an idle army is at hand for it. A first version built one per army: most stood empty and cost more realms their upkeep.
- **Bots man them** with armies that have nothing better to do, if they can hold up what they see coming; go to the fort on the shore when a landing is on its way; send help to a fort being stormed; and leave when too many come, the war ends, or others wait to join them. An army that sees a strong enemy only from inside its fort stays, or it would go in and out for ever.
- **Bots that land** judge the battle on the shore if they see it held, and march on to the city after winning it.
- **Test changed:** "hardly any debts" looked at one hour of one week. It now counts all seven evenings (at most 5 realm-days of 63). In 8 weeks of play there are 7 realm-days of debt, 8 before the change.
- **Short check** (12 Swift bot matches on each map, seeds 1–12): all to the end, no refused orders, 3 of 5 targets on both. Poland wins too often: 6 of 12 on All Europe (2.48× its fair share, limit 2×; 4 before), 9 of 12 on the current map (2.38×; 8 before, 2.06×). Never: Venice and Aragon; Venice and Bulgaria.
- **What changed with the forts:** on All Europe realms take fewer provinces from each other (3.3 per match, 9.9 before), and Bulgaria ends with 9 provinces instead of 3 or 4. On the current map it is about the same (23.3 and 20.6). Twelve matches show a direction, no more.
- **In four matches looked at closely** forts were manned on about a tenth of the days they stood, and stormed twice; both held.

### D-223 · ✅ · All Europe balanced through its scenario (2026-12-26)
Step 3 of the plan for this map. Only `scenario-1200.json` of All Europe changed; the rules, the bots and the current map are untouched.
- **Why Poland won too often:** through its allies, not its strength (12 to 14 VP). Over 64 matches it stood in a full alliance of four in 41, a typical realm in about 23. No friendship or grudge held anyone back from it, and Hungary counted as a friend.
- **Changed:** Poland's bot character is `balanced_castles`, not `defensive`. Poland and Hungary are rivals over Galicia (−1, was +1). New friendships (+1): Aragon and Hungary, Byzantium and Vladimir, the Empire and Venice. New grudge (−1): France and Denmark. Every realm without a sum of its own (France, the Welfs, Venice and Byzantium have one; the Welfs' 2,400, once a bonus, is now 100 below the rest) starts with 2,500 gold, 500 more, because the target for used building slots was missed by a hair.
- **Tried and dropped:** a friendship of France and Venice; France then won 7 of 12.
- **Measured** (24 Swift matches, seeds 1–24, same data): 5 of 5 targets. Sicily wins most, 8 of 24 (1.75× its fair share, limit 2×); Poland 6; no realm never wins; slots 48%; no refused orders. The second trial, without the Hungarian rivalry and the gold, stood at 2.07× (Poland and France) and 44%.
- **Not proven:** 24 matches leave room for luck, and changes were tuned on the same seeds. The full 100 + 100 before merging decide.
- **Too peaceful?** Before the forts nearly all land taken between realms was Byzantium's from Bulgaria. It is 7.7 provinces per match now, 3.3 in the short check of D-222 and 9.9 before the forts. Hardly any realm starts a war of its own: 1.7 declared per match, against 6 or 7 on the current map. Left as it is.

### D-224 · ✅ · All Europe is finished as a second map (2026-12-26)
Step 4 of the plan. The current map stays the default for new games.
- **Name:** "All Europe, 1200", without "(draft)": the validator passes, the docs are generated and more than 20 bot matches finish (CLAUDE.md, multi-map rule 6). The full runs before merging are still to come.
- **Difficulty labels** follow the 24 matches of D-223: easier = large, or it grows and starts in safety; harder = it hardly grows, or it can lose nearly everything. Changed: France, Kiev medium (were harder), Vladimir medium (was easier: safe, but it hardly grows), Hungary easier and Castile harder (were medium). Bots are not people: a guide, not a measurement.
- **Intros** match the map as it is: the Empire is no longer the largest realm, Byzantium also holds Cherson, and the newer realms are told where they can grow.
- **Realm names when zoomed out** (both maps, `ui/map/realmNames.js`): no name lies on another; one in the way shrinks or moves a little, at most half its land's width and 22 px. Small realms get a name too, if there is room. Straits part a realm's land, so England's name is no longer in the Channel. Names of seas give way to those of realms, and are left out on the small map of the new-game screen on a phone.
- **Performance:** `docs/PERFORMANCE.md`. No slower than before, but dragging up close runs at 42 frames per second against 57 on the current map.

### D-225 · ✅ · Code review and clean-up (2026-12-26)
The user asked for a thorough, honest review with the clean-up done. Findings, what is left and what was not read: `docs/reviews/code-review-2026-12-26.md`.
- **No rule, number or bot changed.** One match per map ends in exactly the same state as before; saves stay at version 27.
- **Structure:** the parts that lie over the base map left `ui/map/mapView.js` (`unitLayer`, `routeLayer`, `worksLayer`, `pick`, `keyPan`, `markerSet`); `ui/main.js` only starts the page and wires `chooseGame`, `room`, `armyControl`, `hotkeys` and `debugTools`. Reason: both files did too much to be changed safely.
- **One place each:** an army's fields (`newArmy`, `engine/state.js`), `ownProvince` (`engine/orders/validate.js`), `isMinor`, `companiesOf`, text helpers (`ui/format.js`).
- **A rejection can carry facts** (`needs`), so that the interface need not read them out of the English reason.
- **Settings nothing read are gone** from `buildings.json` and `economy.json`. Two unit abilities nothing reads stay, because building or dropping them is a decision about the game: `moraleLossMultiplier` (Teutonic Knights) and `fortArmorBonus` (Naffatun).
- **New guards:** `tests/bots/consistency.test.js` (nothing in the state points at what is gone) and a list in `tests/engine/vision.test.js` of all a player knows of a stranger out of sight.
- **Changed test:** the guard on who may use the full map names the new files; just as strict.

### D-226 · ✅ · Three small interface tasks: smoother dragging, sea names, hints on phones (2026-12-26)
The user asked for all three. Only drawing changed: no rule, number, bot or save.
- **Only what is in view is on the base map** (`ui/map/inView.js`): provinces, towns and names outside the drawn area are taken out, and the coast and borders are put together from the pieces in view. It changes only when the map is redrawn anyway (D-083). Nine views compared pixel by pixel with the old version: identical. Numbers: `docs/PERFORMANCE.md`.
- **Sea names give way to port icons** (`clearSeaNames`, `ui/map/seaLanes.js`): at each zoom a name takes the first of its places without an icon on it, above, on or below its point, else beside it. Before, 14 names of All Europe lay under an icon at the opening zoom; now none in the views checked. A name can therefore change its place when you zoom.
- **Hints on phones are one line** (title and "Read") until tapped: 3 to 5% of the screen instead of 19 to 27%. "Got it" is only on the opened card, so that nobody dismisses a hint unread. On the PC nothing changed.

### D-227 · ✅ · Interface review: icons, unit cards, windows of one length, one word for each thing (2026-12-26)
Asked for by the user; findings and word list in `docs/reviews/ui-review-2026-12-26.md`.
- **Province window:** land as a row of icons (`ui/parts/landIcons.js`), each with a tooltip on hover, focus or tap. Fixed height on PC, the same Overview sections for every province. Neighbours are folded and have no distances: the route preview gives the marching time.
- **Build and Recruit:** tiles with the details of one below. Poor investments stay in reach, last and marked.
- **Unit cards** (`ui/parts/unitCard.js`) in armies, fleets and the Troops tab.
- **Building texts** hold at most 60 characters (tested): what it is for. Numbers are in the tooltip, made from the data.
- **New-game screen:** shows the real map, so it zooms on any map. `openingView` in `/host` gives the first state without armies, because no UI file may create a game (D-136).
- **Words:** fort, storm, recruit, raid; "pillage" only for the choice after a capture. Order types keep their names (`Assault`, `Pillage`): they are in saves.

### D-228 · ✅ · A selected army or fleet can be dragged to its target (2026-12-26)
As in Supremacy 1914. **Only a selected one**, so dragging the map across an army still moves the map. While dragging, the route shows as for a right-click, and near an edge the map moves along. Letting go orders the march at once with a mouse; on a touch screen it opens the same card as a tap on the target, because a finger covers what it points at. Back on its own spot, Esc or a second finger cancels. It gives the same orders as a right-click: no new rules, so no bot matches.

### D-229 · ✅ · Battle reports with unit cards (2026-12-26)
Asked for by the user, as proposed in the interface review.
- **What:** every battle the player took part in has a report: storms, sallies and battles at sea too. Both sides beside each other (the player's first) with what came and what was left as unit cards, the ground and what it did for the defender, what became of the commanders, and the strength round by round.
- **Where:** from the card on the map, the News and the Overview's latest news, which used to lead to the province. "Show on the map" in the report goes there now.
- **How:** `ui/panels/battleReport.js` reads the event log (`BattleResolved`, `SallyFought`, `SeaBattleResolved`), which has held every round since M5. So nothing changes in the rules or the saves, and battles of older saves have a report too. Only realms that took part see the numbers.
- **Left for v1.5 (GDD §15):** the animated replay. The report is where it would go.

### D-230 · ✅ · Today's icons and visuals are placeholders (2026-12-26)
*The style is chosen: D-245.*
The user wants real art and a real art style later. Until then:
- No more work on single icons: own icons for unique units wait for the real art; the gold edge tells them apart.
- Everything drawn keeps going through one place (`ui/parts/icons.js`, the variables in `ui/theme.css`, `ui/parts/unitCard.js`), so that art can be exchanged there without touching the windows. Art for one map goes to `ui/assets/maps/<mapId>/`, and the game must still work where a picture is missing.
- Open: the style, and where the art comes from (drawn, bought, or free with a licence that allows it).

### D-231 · ✅ · The rest of the interface review: shields, Court, Build, new game (2026-12-26)
Asked for by the user; the art plan (D-230) is deferred.
- **Shields for realms** in place of coloured squares, wherever a realm is named (`realmShield` in `ui/parts/icons.js`, one place to put coats of arms later). Legends of the map keep squares: those are colours, not realms.
- **Court:** name, age, martial skill and traits as small marks; what they do is a hint (hover, or tap on a phone) and is read out by screen readers. Taxes in icons. With two commanders and all warnings 764 px instead of 1197 on a PC, 721 instead of 1169 on a phone. The numbers under the realm window's head are icons, as in the province window.
- **Build tab:** fort and road stand first among the buildings, in one group; forts towards own and allied land come last; five tiles in a row on a phone. 552 px instead of 792 on a phone, 558 instead of 630 on a PC.
- **New game:** texts of similar length with room kept for two lines, so the list above hardly moves; own list box; goods with icons.
- Only drawing and texts changed (also the pace texts in `time.json`), so no bot matches (D-188).

### D-232 · ✅ · Two unit abilities: Teutonic Knights hold out, Naffatun hold border forts (2026-12-27)
Both were in the data before D-067 but nothing read them (D-225). The user chose to build them.
- **Teutonic Knights** (`retreatShareMultiplier`, before `moraleLossMultiplier`): a side made up only of them retreats at half the usual strength, 15% instead of 30%. In a mixed side it shrinks with their share, counted in health and from everything that has fought there, reinforcements and allies included; companies lost still count, so the threshold doesn't rise while they die. It multiplies the commander's own threshold (*Cautious*: 22.5% instead of 45%).
- **Naffatun** (`borderFortArmorBonus`, before `fortArmorBonus`): +20 to both armours for their own companies while their side holds a border or coastal fort. Not in castles: recruited units are never in a garrison.
- **Same code everywhere:** `retreatShare` in `engine/combat.js` and the same in `tools/combat_sim.py`, with three more reference battles (a border fort among them). The forecast and the battle window read it too.
- **Saves:** the threshold is worked out from what a battle already holds, so the state has no new field and needs no migration. A battle saved half-way goes on with the new rule.
- **Balance:** all 40 targets pass with unchanged stats and prices.
- **Short check:** 12 Swift matches on each map end exactly like the same seeds without the abilities: no crash, no refused order. The reason is that the bots don't recruit either unit: none in four matches looked at closely (two per map), nor any Knights. So matches say nothing about their balance; that rests on the combat simulator. Only the Almohads (All Europe) can recruit Naffatun.

### D-233 · ✅ · The full bot matches on both maps (2026-12-27)
The 100 + 100 matches per map that D-188 asks for before merging, on the version just before D-232 (which changes no match, see there). Reports: `docs/maps/europe/1200-bots.md` and `docs/maps/europe_full/1200-bots.md` (Classic).
| | Most frequent winner (limit 2×) | Never wins | Slots used | Refused orders |
|---|---|---|---|---|
| All Europe, Swift | the Empire 32 of 100, 1.63× | none | 47% | 0 |
| All Europe, Classic | Venice 29, 1.42× | none | 50% | 0 |
| Current map, Swift | France 50, 1.54× | none | 47% | 0 |
| Current map, Classic | France 48, 1.45× | none | 48% | 0 |
- All 20 targets are met; no solo victories, and every match runs to the end of the year.
- **Weak spot, not a target:** at Swift on the current map the Welfs are wiped out in 33 matches and Bulgaria in 25 (Poland 4); Bulgaria wins 5. At Classic nobody is wiped out and Bulgaria wins 12. On All Europe only the Welfs are, in 14 Swift matches.
- **Still peaceful on All Europe:** 1.8 wars declared per match at Swift and 1.4 at Classic, against 7.3 and 7.7 on the current map.
- Nothing was changed because of these results.

### D-234 · ✅ · All Europe starts without wars (2026-12-27)
Chosen by the user: All Europe is to be a calm sandbox with an equal start for everyone, also for multiplayer later, at the price of historical accuracy. The smaller 1200 map keeps its two starting wars and stays as it is. Future historical scenarios (the Reconquista, the Wars of the Roses) may start with wars again.
- **Changed:** `startingWars` of All Europe is empty; the introductions of the Empire, the Welfs, Bulgaria and Byzantium no longer promise a war. The grudges stay, so the rivals are still likelier to fight. A test guards both maps.
- **Why it came up:** on the current map, 50 Swift matches without the starting wars wiped out the Welfs 8 times instead of 15 and Bulgaria 10 instead of 16 (same seeds). That was a trial on a copy only.
- **Short check** (12 Swift matches, against the same seeds of D-233): no crash, no refused order, nobody wiped out. The Welfs end with 11 provinces (median; 4 before), Bulgaria with 9.5 (9 before).
- **Side effect:** in the median match no province changes hands between realms any more (7 before); 0.8 wars declared per match (1.4 before). All land is taken from independents.
- **Open:** England won 6 of 12 (2.65× its fair share, limit 2×); France and Portugal never. Too few matches to act on. The results of D-233 for All Europe describe the scenario with the wars; measure again after the map work.

### D-235 · ✅ · Bots have a drive to win (2026-12-27)
Asked for by the user: bots should be more aggressive, with an inner drive to win. Before, All Europe had 0.8 wars per match and in 9 of 12 matches no land changed hands between realms.
- **The drive** (`bots/ambition.js`, numbers in `ambition` of `bot_personalities.json`): it closes a share of the gap between a bot's aggression and 1. It grows with the time of the match, with how far its side is behind the strongest one in victory points, and once no independent land is left at its borders. The leader keeps the base only; a player's steward has none.
- **War on the best prize, not on the weakest:** a bot also counts the help of its own allies who border the target (`helpShare`); before, it compared its army alone with a neighbour and all its allies, so war was hardly ever possible. Of the neighbours it is strong enough for, one whose side is ahead comes first (`rival`).
- **Both maps**, because the bots are the same. No starting wars on All Europe (D-234).
- **Measured** (12 Swift matches per map, the map of D-236): All Europe 5.8 wars per match and 9.2 provinces taken between realms (before: 0.8 and 2.1); none in 2 matches of 12 (before: 9). The most frequent winner has 1.83 times its fair share. Current map: 6.6 wars and 27.4 captures (before: 6.2 and 23.2); Poland wins most (2.06 times), as before (2.38).

### D-236 · ✅ · All Europe: crossings of at most 50 km, Artois, Scotland and Norway (2026-12-27)
From the user's comments on the test copy, each approved there.
- **Crossings without a Port** cross at most 50 km of open water (`OPEN_WATER_KM` in `tools/build_ways.py`, checked by the validator on maps with seas). Gone: Valencia–Balearics, Uppland–Finland, Normandy–Wessex, Hellas–Crete, Leinster–Wales, Småland–Gotland, Tuscany–Corsica, Estonia–Tavastia. Calabria–Sicily now runs over the Strait of Messina and Constantinople–Bithynia over the Bosporus. This replaces the three exceptions of D-217.
- **Islands without neighbours:** the Balearics, Crete and Gotland have no road at all; armies reach them only on hired ships. The engine and the validator allow that for provinces on a sea zone.
- **Artois** (Arras) is a province of its own, out of Flanders, French. It has the Channel coast and the crossing to London.
- **Scotland** is playable: Lothian (capital), Fife (Perth), Moray, Galloway, under William the Lion; at peace with England, but hostile. The crossing to Ulster now starts in Galloway. Connacht, Munster and Ulster have stronger garrisons.
- **Norway** is playable: Vestland (capital Bergen), Viken, Trøndelag, Oppland (Hamar), under Sverre. Viken and Oppland, where the Baglers were strongest, start with low morale. Bergen starts with a Granary (level 2), or the first army would go hungry in the mountains. Hålogaland lies north of the map's edge.
- **Names without "&":** Hellas (both maps), Devon, Ancona, Lleida; the ids stay. The validator refuses "&".
- **Saves** of All Europe from before no longer fit the map: it has 188 provinces and 21 realms. The current map only has a new name.
- **Sources** (search summaries): Artois as Isabelle of Hainaut's dowry of 1180; Saint-Omer and Aire back to Flanders in 1200; the Baglers' support in Viken and their hold in Hedmark; Hamar's bishopric since the 1150s; Roland and Alan of Galloway; Perth as royal burgh beside Scone. John's 200 soldiers for Sverre in 1201 come from Sverre's saga; Bishop Nicholas, a leader of the Baglers, fled to Denmark in 1199.

### D-237 · ✅ · Routes fork instead of crossing, and resources are spread better (2026-12-27)
From the user's comments, approved as listed in `docs/ROUTES_AND_RESOURCES_PROPOSAL.md`. Both maps.
- **Forks:** where two routes from one town would cut through each other, one follows the other up to that place and forks off (`tools/untangle.py`, the last step of `build_shores.py`). Sea routes of one town swap ports, or two to the same sea join before it. Roads, crossings, coast roads and the sea routes to them are covered; the validator refuses any that cross. The long lanes between seas are not: they may still cut a crossing or a dashed sea route.
- **Drawing only:** armies march from town to town as before. The place of the border on a road and the length of a coast road are measured along the new line.
- **Removed crossings:** Jutland–Zealand and Rügen–Zealand. Ships still go there.
- **Current map:** Croatia's shore now lies on the Lower Adriatic and Zara's on the Upper Adriatic; before, their sea routes crossed.
- **Resources:** 9 provinces on the current map and 18 on All Europe. Mecklenburg stays grain on the current map: with horses there, Hungary had no surplus left.
- **The rule** is checked by the validator: a realm of up to 5 provinces lacks one or two resources, a larger one exactly one (`maxDeficitsSmall`, `maxDeficits`, `smallRealm` in the scenario's `asymmetry`).
- **How well founded:** choices for balance that suit the terrain. Searches support bog iron in Finland and iron working in Rus and Novgorod. The Harz mined mainly copper, lead and silver, so iron in Saxony is a stretch. No source was found for Burgundy, Franconia, Lithuania, Ovruch or Prussia.
- **Saves:** schema 28. An army on a removed road stands in its last town, a battle there is called off, and Croatia's and Zara's coastal forts face the new sea. Saves of the current map go on; 137 states made with the version before, with armies on those roads, load and play on.
- **Measured** (12 Swift matches per map, D-235 to D-237 together): no refused orders. Current map: all five targets met; Denmark wins most (8 of 12, 1.89 times its fair share); the Welfs and Bulgaria were each wiped out in 5 (before D-235: 3 and 1). All Europe: 4.8 wars and 7.6 captures between realms per match; the most frequent winner has 1.68 times its fair share; only Portugal never won. The full runs come before merging (D-188).

### D-238 · ✅ · All Europe is the main map (2026-12-27)
Chosen by the user: development and testing concentrate on All Europe, the smaller 1200 map is secondary.
- **Meaning:** balance, bot matches, performance checks and new features are for `europe_full`. `europe` must keep working (tests, validator, 12 Swift matches before a merge), but its balance targets no longer hold anything up. The weak Welfs and Bulgaria there stay as they are.
- **Tests:** the tests that let bots play for days or weeks now do so on All Europe, and the levy, season, siege and commander targets are measured there. The one whole match stays on the smaller map: on All Europe it alone takes minutes, and the 12-match check covers it. Shapes, climate and first steps are checked on both maps. `bot_games.js`, `season_sim.js` and the simulator page take All Europe unless told otherwise.
- **Found by that:** Sweden and Norway have no independent neighbour by land since D-236, so new players there got no "Take new land" hint. It now names the independent coast their ships reach soonest. And the mainland around Fredericia was drawn as part of Zealand; it belongs to Schleswig now, on All Europe (the smaller map still has it).
- **Not changed here:** the map that is offered first for a new game (changed in D-239).
- Replaces for the full runs of D-188: 100 Swift and 100 Classic on All Europe only.

### D-239 · ✅ · One land for every scenario: the smaller 1200 map is cut out of All Europe (2026-12-27)
Chosen by the user: All Europe is offered first for a new game, and the smaller map takes over its updates.
- **Cut-out:** `map/europe/cut.json` lists 80 provinces; `tools/cut_map.py` copies them with their terrain, resources, borders, roads, seas and coast roads out of `map/europe_full/map.json`. Land around them is drawn as off-map land. The smaller map has no shapes or regions source of its own any more. The validator refuses an outdated cut-out, and `tests/tools/cutMap.test.js` compares both.
- **Same scale:** the frame carries `scaleLat`, the middle latitude of the big map, so that a road is as long and turns at the same place on both.
- **New on the smaller map:** Artois, Berestye, Volhynia, Quarnero, Lovech, Prosek and Crete (73 → 80 provinces, 144 → 151 victory points). Berry is not on it: with a sixth province France would lack two resources, which D-237 allows only up to five. One sea lane "round Spain" exists only here (`links` in `cut.json`), because the way is off the map.
- **Its scenario:** land that both maps show starts with the same owner and fort (tested). So Bohemia is independent, Henry of Kalden leads the Empire's army in place of Ottokar, and Venice is playable with a Port and a Shipyard. Normandy stays independent, because England is not on this map. The two starting wars stay, as do its own difficulty labels.
- **Iron:** only the Empire can sell it there (validator warnings for Denmark, Hungary, Venice and Byzantium). Left as it is: the map is secondary, and independent Bohemia, Volhynia and Prosek have iron to take.
- **Saves** of the smaller map from before no longer load; the game says that the map has changed (as in D-217).
- **Another year,** such as 1250, is another `scenario-<year>.json` on the same `map.json`: realms, rulers, owners, forts, capitals, garrisons, wars, affinities and victory points. The land stays; two things can still touch it: a border of that year that runs through a province, and the rule that every realm lacks one or two resources, which depends on who holds what.
- **Two misdrawn pieces on All Europe:** part of Lombardy lay cut off inside Piedmont (Novara, Vercelli, Biella and the Aosta valley now join it to Lombardy, which also carries its pass to Savoy), and Glamorgan was drawn as Devon (now Wales).
- **Short check** (12 Swift matches on the smaller map, before the two misdrawn pieces were corrected, which moves no link or distance): all finished, no order refused, 4 of 5 targets. Bulgaria now typically ends with 8 provinces instead of 1; the Welfs are still wiped out in most matches.

### D-240 · ✅ · All Europe: the Lombard League and Genoa (2026-12-27)
From the user's comment on the map page: too much of Italy was independent, so Sicily had no rival there. Approved there.
- **Lombard League** (Lombardy as capital, Piedmont, Romagna): playable, hostile to the Empire. Milan is now a stronghold with fort level 3.
- **Republic of Genoa** (Genoa, Savona, Corsica, Bonifacio): playable, a Port and a Shipyard from the start, a rival of Venice.
- **Two new provinces beyond what was approved:** Savona (from Genoa) and Bonifacio (from Corsica). With only Genoa and Corsica the bot had filled all 11 building slots after a week. More land alone did not cure that, nor did another personality; what did was dropping the larger treasury first given to Genoa (3200 gold, 700 timber). It now starts like everyone else and fills 17 of 21 slots after a week (seeds 1 to 3). The test's limit of 90% is unchanged; Genoa stays the realm that fills its slots fastest.
- **Papal States:** still independent, with stronger garrisons in Latium and Ancona.
- **Simplified:** the League was an alliance of cities. Genoa had held Bonifacio since 1195, but Pisa claimed the rest of Corsica; no source was found for Genoa's hold on Savona in 1200, which had its own commune since 1191.
- **People:** Giacomo Oldani is named among Milan's consuls of 1200 and Malapresa of Lucca as Genoa's podestà of 1200 (Italian Wikipedia; sources differ between Rolandino and Orlandino). Enrico Pescatore was a Genoese privateer, count of Malta by 1203. Ages are guesses.
- **Measured** (12 Swift matches): no refused orders, 3 of 5 targets. The League typically ends with 6 provinces, Genoa with 5, Sicily with 7 as before: its size has not changed. Novgorod won 6 of 12 (3.07 times its fair share, limit 2); Aragon, Sicily, Vladimir and Scotland never won. Not tuned now, because more realms are proposed (`docs/REALMS_PROPOSAL.md`).
- **Saves** of All Europe from before no longer load. The smaller map shows only Lombardy and Verona of this and stays as it is.

### D-241 · ✅ · Ports lie where the coast is nearest to the town (2026-12-27)
From the user's comment on the map page: Bruges had its port 57 km to the west instead of 16 km to the north.
- **Cause:** `build_shores.py` looked for a point near both the town and the sea zone, kept 22 to 44 km away from the town and away from borders. All 131 ports of All Europe were reviewed: 54 lay more than 40 km further off than the nearest coast, now 4.
- **Now:** the nearest coast wins. The way over water counts a fifth, so a province on several seas still gets a port towards each. Water between town and port counts against a place. Ports stay at least 14 km from the town, if they can: the road needs room for a fort.
- **The four left:** Sicily to the Ionian Sea (nearer places made its sea route cross the way to Calabria), Bithynia to the Black Sea, Moray to the Western Isles, Scania to the Kattegat. All four have a nearer port to another sea.
- **Crossing routes:** if two sea routes still cross after forking, the tool moves one of the ports. A crossing on foot no longer follows a sea route over water.
- **Croatia** lies on the Lower Adriatic instead of the Upper, because its nearest coast is south of Zara. D-237 had this on the smaller map, and the cut-out of D-239 lost it.
- **In the game:** coast roads are shorter, so armies reach the shore sooner; their length is measured as before. Sailing times don't change.
- **Aiming at a coast road:** the margin around the town was a share of the whole line out to the sea, so short coast roads could not be clicked any more. It is now a share of the road itself (`ui/map/roads.js`).
- **Saves:** schema 29. On the smaller map an army on Croatia's old coast road stands in Knin, and one at sea on the way there sails on. 112 states made with the version before load and play on. Shared code with v28: `storage/migrations/movedRoads.js`.
- **Measured** (12 Swift matches): no refused orders, the same winners as before the change (3 of 5 targets, see D-240).

### D-242 · ✅ · All Europe: seven more realms (2026-12-27)
From the user's comment on the map page and their yes to `docs/REALMS_PROPOSAL.md`. Independent provinces fall from 54 to 40, realms rise from 23 to 30.
- **New realms, 4 provinces each:** the Papal States, Galicia–Volhynia, Chernigov, Serbia, Croatia and Dalmatia, León, Bohemia. Verona joins the Lombard League. All start at peace and are marked *Harder* until the balance is measured.
- **13 new provinces** (the proposal guessed about 11): Campagna, Spoleto, Peremyshl, Novgorod-Seversky, Zeta, Toplica, Hvosno, Split, Hum, Asturias, Zamora, Plzeň, Znojmo.
- **Hungary** keeps Slavonia and falls from 11 provinces to 9. Duke Andrew, until now its commander, rules Croatia.
- **Data changed so that every realm lacks something:** Upper Hungary gives timber instead of gold, or Hungary would lack two resources; Galicia (Halych) lies on the Dniester and has a river. León and Serbia proper no longer touch the sea; Asturias and Zeta do. The seats of León, Ancona and Severia (Kursk) now stand at their real places.
- **Resources of the new provinces** are chosen to fit the terrain and that rule, not from sources.
- **Too large to rule (rule change):** the limit is 1.5 fair shares of the map. With 30 realms that fell from 12 provinces to 10, so Byzantium and England lost morale from day 1. It is now never lower than the largest realm's start (12 here). The smaller map is not affected.
- **First hint:** Portugal, the Almohads, Sicily, León and Bohemia have only realms around them and no free coast in reach. Their "Take new land" hint now says so and sends them to Diplomacy.
- **History, simplified:** Igor Svyatoslavich held Chernigov from 1198 to 1201 or 1202, his cousin Oleg after him. Pedro Fernández de Castro served León in the 1190s and 1204; no source was found for 1200 itself. No source was found for a papal commander, so those are generated. Vukan is Stefan's commander here, although he fought him. Ages are guesses where sources give none.
- **Smaller map:** its land follows (88 provinces, 159 victory points). Croatia and Dalmatia are independent there too. Its bots were not measured again.
- **Saves** of both maps from before no longer load; the game says why.
- **Measured** (12 Swift matches after each round, final data in the third): no refused orders, 3 of 5 targets each time. With all seven: France most often on the winning side (4 of 12, 2.79 times its fair share, limit 2), 12 of 30 realms never. With about 3 winners per match, 12 matches can't show every realm winning, so nothing was changed. Hungary typically ends with 10 provinces (15 before), Kiev 7 (11), Sicily 6 (7). Realms take 20 provinces from each other per match, against 12 after round 1. Wiped out: Portugal in 2 matches, France, Bulgaria and Bohemia in 1 each. Dragging the map on an emulated phone: 49–52 frames per second, against 51–52 before. The full run decides.

### D-243 · ✅ · The engine computes a match in half the time (2026-12-27)
Measured first (profile of whole All Europe matches). The rules and every result stay the same.
- **What cost most:** copying the state at every step (14%); per bot turn, going through every order ever accepted and the whole event log, which only grow (about 20% late in a match); searching all armies again for every province in every tick; working out again what the land gives.
- **Changes:** a plain copy of the state in place of `structuredClone` (3 times as fast; the state is plain JSON without shared parts); a view of the log goes on where the last one stopped; accepted orders are grouped by player once; tick systems group the armies by province (`armiesByProvince`, passed on as `among`); base production, the map's average and sight ranges are kept per world, which never changes.
- **Kept values are safe** because they hang on frozen data or on records that are replaced, never changed. The tests compare them with a fresh look (`vision.test.js`, `purity.test.js`).
- **Tried and dropped:** `for…in` over the armies. It was slower than `Object.values`.
- **Checked:** the state after every game day is identical to before, over three whole Swift matches on All Europe and 14 days on the smaller map. Three matches side by side took 162–167 s each, against 301–333 s; on the smaller map the computing time fell by about a quarter.

### D-244 · ✅ · No realm of All Europe starts with an army it can't feed (2026-12-27)
The user's decision. Serbia, Croatia and Bulgaria lost 1 to 2% of their army a day from the first hour: their capitals lie in mountains or hills and feed 2.7 (Serbia, Croatia) and 4.5 companies in spring.
- **Armies:** Serbia and Croatia start with 2 companies instead of 4 (1 Levy Spearmen, 1 Men-at-Arms), Bulgaria with 4 instead of 6 (the same and its 2 Light Cavalry). One company less, as first proposed, would not have been enough. Their levy pools are full as before.
- **Format:** a realm in a scenario may have its own `startArmy` in place of `defaults.startArmy`; `startArmyExtra` still comes on top.
- A test checks every realm of All Europe at the start. The smaller map keeps its armies.

### D-245 · ✅ · The art style: an illuminated manuscript with strong realm colours (2026-12-27)
Chosen by the user from three sketches of the same screen (`docs/wireframes/art-styles/`): parchment, ink and gold; "stronger realm colours" than in the sketch. It replaces the placeholders of D-230 step by step; first the map and the frames of the windows.
- **The land picture** (`tools/build_land.py`): light and shadow of the real mountains (open height data, credits in `ui/assets/maps/CREDITS.md`), stains in the paper and lines along the coasts, one transparent picture per map laid over the realm colours. It never changes in a match, so conquests recolour the map as before. Without it the map is only flatter. The validator refuses one drawn for other shapes.
- **Drawn as lines, sharp at every zoom:** mountains, hills, trees, marsh and steppe (`landMarks.js`, by the game's terrain, not by real height), and a band of strong colour inside each realm's borders (`realmEdges.js`; hidden in the other map modes, whose colours carry a meaning). Both only for what is in view (D-226). The repeating terrain patterns are gone.
- **Realm colours:** 68% of the colour over the parchment instead of 50%. The fog is brown instead of blue-grey and lets more colour through (46% instead of 56%, D-211).
- **Windows:** `ui/manuscript.css`, loaded last: light top bar, red ink for main buttons, icons and initials, ink borders with a gold line. Map names are in Almendra.
- **Still stand-ins:** the icons, unit and building pictures, coats of arms and army shields.

**Changed the same day (the user: "too dense and probably slow"):** a third as many marks, one drawing per province, prepared in idle moments. Scrolling over new land had become clearly slower and is back to the speed before D-245 (`docs/PERFORMANCE.md`).

### D-246 · ✅ · Coats of arms for all 30 realms (2026-12-27)
- **What:** every playable realm has a coat of arms, drawn in code in `ui/parts/arms.js` from shared emblems (lion, eagle, lily, castle and so on), all made for the game. They stand wherever a realm's shield stood: army shields, top bar, start screen, Diplomacy, ranking, province window, reports. `docs/COATS_OF_ARMS.md` tells which are of the time and which came later or are made up.
- **The rim keeps the realm's colour**, so a shield can still be matched to the land on the map. On the map the companies stand on a ribbon in that colour; army shields grew from 22 x 26 to 26 x 31 px to make room.
- **By realm id, like an icon:** a realm without arms (independents, new realms) keeps the plain shield. The windows know realms by colour, so two realms of a scenario may not share one (tested).
- **Realm names keep clear of the shields:** zoomed out, a name takes the place near its land that hides least of it under the armies standing in sight and the capitals' stars. If more than 15% would stay hidden it is left out: this happens mostly on phones. The player's own realm is placed first. The names are laid out anew on zooming, not when an army moves, so they don't jump about.
- **The windows seen with real matches:** victory, ranking and battle report stand on the same page as the other windows. The victory screen shows the winners' arms. Lists of several realms use the short names from the map (`shortRealmName`, now in `ui/format.js`). Trade names distance, time and losses first and the way after them. News says "fort" and "storm" as everywhere else.

### D-247 · ✅ · Pictures out of real manuscripts; units from an image generator (2026-12-27)
- **Decision (the user):** the windows show pictures out of medieval books in the Metropolitan Museum (public domain, CC0): the land in the province window, a scene in the battle report, and one at the end of a match. The pictures of the units will be made with an image generator, in the same style; until then the unit cards keep their icons.
- **Reason:** nearly all come from one book, the Cloisters Apocalypse (about 1330), so they look like one set; it is free, also commercially. As small unit pictures they are hard to tell apart, and crossbowmen and siege engines are missing.
- **How:** `ui/parts/pictures.js`; cuts in `tools/cut_pictures.py`; sources and the words for the generator in `docs/PICTURES.md`. The parts are cut so that saints, angels and beasts stay out as far as possible. The pictures only decorate, so they have an empty `alt`.

### D-248 · ✅ · Our own drawn portraits of troops and ships, until painted ones are made (2026-12-27)
- **Decision (the user):** unit cards show portraits drawn in code in ink and flat colour, like the two soldiers of the style page. Better pictures from an image generator come later (words for it in `docs/PICTURES.md`).
- **How:** `ui/parts/portraits.js` draws the eight basic units and the three ships as symbols of the page's sprite, so there is nothing to download; the colours are `--art-*` in `ui/manuscript.css`. A unique unit or ship wears the portrait of the one it comes from, with the gold border. `unitPicture` and `shipPicture` (`ui/parts/icons.js`) fall back to the icon. They stand on the unit cards (army and fleet bar, Troops, battle report) and on the tiles of the Recruit tab; small places keep the icons.

### D-249 · ✅ · An army goes to the point of the road you click (2026-12-27)
- **Asked by the user:** armies seemed to go only from town to town; they should stop anywhere on a road, as in Supremacy. The rules allowed that since D-097, but since D-108 only with Shift, which nobody found and a phone doesn't have.
- **Now** Move and a click or tap, a right-click, or dropping a dragged army **on a road** means that point. Replaces D-108's "always the province". The confirm card shows "Stop at this point" chosen and the town as the other choice; the mouse shows the route and its end before a right-click.
- **Against stray clicks** (the reason for D-108): the pointer must be on the line (9 px, a finger 15), 24 px off the towns, and the road at least 56 px long on screen. Else the province is meant, also when zoomed far out. Shift still picks only roads, from further away.
- **"Hold the road"** without a point picked stays as it was: just short of the border, or in a border fort there.
- **Fleets** still go from sea to sea or into a Port: a place half way between two seas isn't in their rules (D-193).
- No rule, bot or save changes.

### D-250 · ✅ · Lines at sea keep off the land; routes too close to each other fork (2026-12-28)
- **Asked by the user:** sea routes cut through land or ran along the beach, and some roads lay almost on top of each other (Brunswick to Mecklenburg and Brandenburg, Znojmo to Pozsony and Nyitra). A rule in km, for this map and later ones.
- **At sea:** a line never touches land. A lane between two seas stays 15 km off every shore, a route to a port 8 km (from 22 km out on). Where there is less room it keeps to the middle. Up to 30 km of a line may be nearer: straits and fjords. A port's first 3 km don't count, and 5 more km may be on land: only Venice's lagoon needs them. The numbers are in `tools/sea_ways.py`, which also finds the ways.
- **Side by side:** two routes from one place must be about 24 degrees apart, measured 20 and 40 km after they part, and never come nearer than 6 km again. Else one follows the other and turns off later (`tools/forks.py`). 185 pairs were too close; 11 are left, each only just over the line, where a fork would be worse.
- **The validator refuses both**, on every map. It finds 157 faults on the map as it was.
- **The Bosporus is open now.** The coastline data had closed it, so ships sailed over land. `channels` in `shapes_src.json` opens such a strait.
- **Two sea points moved** off the coast: the Danish Straits and the northern Black Sea.
- **A ship may cross a strait crossing on the water** (Messina, the Sound): one strait, two ways. So Sicily, Scania and Bithynia have their nearest port again.
- **In play:** armies still march from town to town in the same time. Sailing times follow the lane lengths: Kattegat to the Danish Straits 15% longer, Ionian to Aegean 13%, Cretan to Aegean 7%, Channel to Biscay 6% shorter, the rest within 5%. Coast roads: Sicily's to the Ionian 31 km instead of 124, Bithynia's to the Black Sea 30 instead of 101, Scania's to the Kattegat 22 instead of 59, Vestland's to the Norwegian Sea 59 instead of 18.

### Proposals waiting for the user (2026-12-28)
- `docs/GOLD_AND_GOODS_PROPOSAL.md`: steps A to C are built (D-252). Step D (feasts, mercenaries) waits.
- `docs/COMPETITIVENESS_PLAN.md`: steps after the SWOT analysis, from the ending of a match to spies, stories and multiplayer.

### D-251 · 🟡 · Full bot matches of 2026-12-28 on All Europe
- **What was measured:** 100 Swift and 100 Classic matches on All Europe and 12 Swift on the smaller map, all with the version before D-249 and D-250. The report is `docs/maps/europe_full/1200-bots.md` (Classic). Then 12 Swift matches with the new routes (D-250).
- **Targets:** no refused orders, every realm wins sometimes, 4 of 5 met at both paces. Missed: England wins 30 of 100 at Swift (2.38 times its fair share, limit 2), the Welfs 32 of 100 at Classic (2.44). The smaller map meets all 5.
- **Why these two:** alliances with the most points at the start tend to win. England starts with 21 points (most realms have 11 to 14) and is often allied with the Welfs (32 and 27 of 100, a friendship of +2 in the scenario). Byzantium has 23, but mostly stands alone.
- **Weakest:** Bulgaria is wiped out in 11 and Portugal in 8 of 100 Swift matches; nobody is at Classic.
- **The ending:** no match ends early. The side that leads on day 21 wins 96 (Swift) and 94 (Classic) of 100.
- **New routes:** 12 matches, no refused orders, as many wars, battles and conquests as before. England wins 7 of 12; too few matches to blame the routes.
- **Not changed:** the balance. The user decides.

### D-252 · 🟡 · Goods matter as much as gold; England and the Welfs a little weaker
The user approved steps A to C of `docs/GOLD_AND_GOODS_PROPOSAL.md` and the correction of D-251 (2026-12-28).
- **Why:** bots spent 111% of their gold income, but 34% of their grain, 30% of their timber and 12% of their iron. Gold decided everything.
- **Upkeep (A):** professional armies pay 45% gold and 55% grain (was 70 and 30), forts 40% gold and 60% grain, buildings 40% gold and 60% timber. Fleets as before. The level numbers are rounded to 0.1.
- **Prices (B):** the four field professionals cost 20 to 24% less gold and more iron, timber, grain or horses. Their value is the same, so the simulator's 40 targets still hold.
- **Yield (C):** gold and timber 20% less, iron 30%, horses 36%; also the gold of rivers, coasts and trade hubs 20%, or it would have counted for more than before. Grain and manpower are unchanged. With horses at 0.32 no realm lacks more than it may, so no province changed its resource.
- **Bots:** an army may cost a fifth less of the gold income (its food costs more now); nobody is trained, and no fort raised away from an enemy, while the grain in store would not last 10 days at the harvest of the poorer season ahead (soldiers bought on the autumn harvest starved in Winter); grain promised by allies doesn't count, because the contract can end; a realm that eats more than it grows doesn't spend its last grain on buildings. A building may take 225 h to repay (was 200) and a raid bring a fifth less, as everything yields less. High taxes are a cure for missing gold only, not for missing grain.
- **Screens:** building and fort upkeep shows every good; the alert and the message about unpaid upkeep name what is missing; the tax hint comes only when gold runs out.
- **England and the Welfs (All Europe only):** their friendship is +1 (was +2), and Normandy is no longer a stronghold, so England starts with 19 points (was 21). All other realms outside Byzantium have only their capital as a stronghold.
- **Kept out:** step D (feasts, mercenaries), so horses still have little use.
- **Measured:** share of income spent in two Swift matches (before the last change to the bots' food check): gold 111%, grain 62% (was 34), timber 54% (30), iron 34% (12), horses 5% (2). Twelve Swift matches: no refused orders, 3 of 5 targets; England wins 5 of 12, five realms never win. Too few matches to judge; the full runs follow overnight.
- **Known:** Novgorod, which has little farmland, can still run out of grain while its gold piles up, unless it finds an ally who sells.

### D-253 · ✅ · Every province by the sea has a way to it; one port can serve several seas (2026-12-28)
- **Asked by the user:** provinces with a coast but no sea route (Dalarna, Tavastia) and pairs of ports next to each other (Finland, Estonia). Both are rules for every map now.
- **By the sea means a port:** 13 provinces became coastal: Saxony, Westphalia, Brabant, Verona, Romagna, Midlands, Navarre, Teruel, Västergötland, Dalarna, Tavastia, Dnieper Steppe, Don Steppe (four of them on the smaller map). Like every coast they yield a little more gold and grain and have one more building slot. Vladimir and Beloozero only touch the edge of the map. The validator refuses a province with a shore on its mainland and no sea.
- **New sea:** the Sea of Azov, joined to the northern Black Sea through the strait of Kerch.
- **One port, several seas:** `tools/build_shores.py` weighs a second port against the way round to the sea, and never puts two of one province less than 60 km apart. 32 coastal provinces are on more than one sea; 16 of them have two ports, on coasts that face different ways (Jutland, Brittany, Calabria), the others one, whose sea route forks. The validator checks the distance.
- **Nothing crosses at sea:** where two routes have to meet, the one joins the other for a stretch and leaves it again (`Net.weave` in `tools/forks.py`). The validator refuses a crossing. A ship may still pass a road on the water: over a strait, or at a river mouth (the road from Flanders to Holland and Antwerp's route).
- **In play:** a shared port has one coast road and one coastal fort, named by the first of its seas (`ports` in the world, `portName`, `portSeas`). Whoever holds it meets enemies who land there from any of those seas, and a manned fort sees the seas next to all of them. A blockade still closes one sea at a time.
- **Saves:** still load. A coastal fort that stood on a second road next to the first stays, but can't be raised further.
- **Bot check** (12 Swift matches, before D-254): no refused orders, 3 of 5 targets met. France won 4 (2.7 times its fair share); Poland, Byzantium, Sicily, Novgorod, Norway and the Papal States never. No balance change: the full run decides.

### D-254 · ✅ · Landmark lakes and rivers; roads go round the lakes (2026-12-28)
- **Asked by the user:** more flavour, such as Lake Balaton and the Danube, and no road through a lake.
- **What:** 31 lakes and 50 rivers of All Europe, listed in `map/europe_full/waters_src.json`, taken from Natural Earth (public domain) by `tools/import_waters.py` into `waters` in `map.json`. The smaller map gets its part of them. Modern reservoirs are left out.
- **Roads:** for `build_ways.py` a lake is water, so roads lead round it: 33 roads and 6 coast roads used to cross one. The validator refuses a road with more than 1.5 km in a lake, and a town in one. Rivers don't bend roads: there are bridges.
- **Two towns moved to where they are:** Novgorod stood in Lake Ilmen (28 km north now), Ohrid just in its lake (5 km). Their roads are up to 10% longer or 16% shorter: Novgorod to Tver 319 km (was 291), to Ingria 144 (was 172).
- **Only drawn:** the rules don't know lakes and rivers. The `river` feature of a province, which counts in play, stays as it was and need not match a drawn river.
- **Speed:** names along a river slow every redraw even while hidden (48 → 43 frames per second up close on an emulated phone), so only the names in view are on the page, and rivers are cut into pieces (`inView.js`): 46 again.
- **Measured** (12 Swift matches, moved towns and new roads): no refused orders, 3 of 5 targets; France won 4 of 12 (2.79 times its fair share), nine realms never. Too few to act on.
- **On the map:** `ui/map/waters.js`; names from a zoom of 1.9 px per map unit on; mountains and trees keep off the water.

### D-255 · ✅ · Realm names fill their land; calmer roads and fog (2026-12-28)
- **Realm names** lie inside their realm's borders, as large as fits, and turn where the land is long and narrow (12 directions, up to upright). A name may cross water between two parts of a realm. A turned name has to be clearly larger to win over a level one. `ui/map/realmNames.js` looks for the places on a coarse grid (`landGrid.js`) once for each shape a realm takes; the zoom picks the one that is largest and clear of the shields. A name that can't be read inside its borders is left out, except the player's own. Replaces the rules of D-224 and D-246 that let names hang over the neighbours.
- **Built roads** look like those of an old map: level 1 a firm brown line, level 2 two brown lines with light between them. They get thinner when the map is zoomed out (were 3.6 and 5.6 px of black at every zoom).
- **Roads and fog:** the thin roads are a little darker (58% ink, was 42%; 1.8 px, was 1.6), the edge of the fog a little lighter and narrower (38%, was 50%; 5.5 px, was 7).

### D-256 · ✅ · The map remembers: battlefields, named armies, growing towns, seasons (2026-12-28)
- **Asked by the user:** package A of the flavour ideas. It changes no rule, number or bot.
- **Worked out, not stored:** everything comes from the player's view and its event log (`ui/annals.js`), so there is no new save version, and saved matches have it too.
- **Battlefields** (`ui/map/battlefields.js`): crossed swords where the player's own battles on land with 6 companies or more were fought, one mark for each place. Pointing at it tells the battles there, a click or tap opens the report, and the report leads to earlier battles at the same place. Not for battles at sea.
- **Named armies:** the player's armies are called after the town they were raised in: "Army of Paris", "2nd Army of Paris". A split army takes the place of the one it came from; a number set free is given again. The army's bar and tooltip name the battles it won ("Victor at Flanders and Upper Lorraine"); an army that joins another brings its honours. Of foreign armies only a number is shown, because more isn't known.
- **Towns** (`ui/map/towns.js`): drawn in four sizes by building levels plus twice the fort's level, with the fort as fence, wall, towers and keep, and a spire for a church. Of towns out of sight only the fort is known, so they look smaller. From afar the dots stay.
- **Seasons** (`ui/map/seasonLook.js`): snow in winter in the north and centre and on all mountains, white trees; sheaves on the plains and brown woods in autumn; some snow left on the heights in spring. A tint of gold over the fields was tried and dropped: it made blue and red realms grey and brown.
- **Speed:** dragging up close on an emulated phone 40 frames per second (was 41-42), 39-40 in winter, 41-42 in autumn.

### D-257 — The chronicle: the match as a book, one page a day
- **Date:** 2026-12-28
- **Decision:** a window tells the match day by day, and one more page looks back on the whole reign once the match is over or the realm has fallen (steps 7.1 and part of 7.4 of `docs/COMPETITIVENESS_PLAN.md`). It opens from the menu, the news, the overview, the victory window and with K; it never opens by itself.
- **What a page holds:** the player's battles (from 6 companies by name, with their reports), land won and lost, his wars and alliances, rulers and commanders, what was built and raised; apart from that the public news of the other realms; and where he stands against the day before. The last page: first conquest, greatest battle, most honoured army, most stubborn enemy, final place.
- **How:** `ui/chronicle.js` works it out from the event log as the player sees it, so nothing is stored, old saves have it, and the fog of war holds. A province that changes hands and returns within a day, and battles of one name on one day, are told once.
- **Why:** a match leaves a story behind instead of a list of messages. No rule, number or bot changed.
- **Open:** sharing the last page as a picture is not built.

### D-258 — The advisor: what a bot would do in your place
- **Date:** 2026-12-28
- **Decision:** a button "What should I do now?" (key I, the overview on PC, a round button beside the alerts elsewhere) names up to three things to do, each with its reason and "Show me", which goes there. It gives no orders. The menu switches it off.
- **How:** `advise()` of the player host asks the usual bot logic, with the personality of the player's realm, what it would order now. It gets the player's view like every bot, so it can't tell what he can't see. It runs in the worker and only when asked. `ui/advice.js` turns orders and reasons into plain words, adds the pressing alerts, and shows one of a kind (siege, march, alliance, building, …) before a second one. This is X5 of the design document.
- **Why:** new players don't know where to begin, and the bots already know what is sensible. No second set of rules to keep up, and it gets better with every improvement of the bots.
- **Limits:** its advice is as good as the bots. Small steps (standing orders, ending a raid) stay unsaid. A new kind of bot order needs a line in `ORDERS`.

### D-259 — The reign as a picture to keep or send
- **Date:** 2026-12-28
- **Decision:** the last page of the chronicle has "Make a picture of this reign": an upright picture (1080 x 1350, PNG) with the realm's arms, the painting of victory or defeat, the story of the reign and three numbers. The player sees it first, then saves it, or sends it where the device can pass on files.
- **How:** drawn on a canvas in the page (`ui/panels/reignPicture.js`), with the colours and letters of `ui/theme.css`; what stands on it is pure (`ui/reignCard.js`). No library, no server: the picture never leaves the device by itself. It names the game but no address and nothing about the player.
- **Why:** a match ends with something worth showing, and it costs nothing to run.

### D-260 — Council goals: two aims for every season, without a reward
- **Date:** 2026-12-28
- **Decision:** at the start of each season the council sets one goal about land and one at home, to be met before the season ends (step 3.1 of `docs/COMPETITIVENESS_PLAN.md`). They stand in the overview on PC, at the top of the Realm tab on a phone and in the advisor's window; a press goes where the goal can be met. A met goal is announced once. The chronicle tells which were set and met. The menu switches them off.
- **Land, the first that fits:** win back a lost province; take the weakest independent neighbour; take a province from an enemy at war; find an ally; take independent land across the sea; one more province from anyone; lose none. The same free province is asked for only once.
- **At home:** in the first season a number of buildings, then companies, a Port, a fort or a trade, each kind once before any comes again.
- **No reward:** a reward changes the balance. The plan's "small reward" waits for a balance package.
- **How:** `ui/goals.js` works them out from the scenario and the event log as the player sees it. Nothing is stored, saved games have them too, and a goal once set can't change. The amounts stand at the top of that file, not in `engine/data`, because no rule uses them.
- **Checked:** in three All Europe bot matches every realm got goals that fit it. Bots don't know of them; in the first season they met every goal at home and 37 of 90 about land, later clearly fewer. A person who aims for them should do better; how hard they are for one is untested.

### D-261 — Nothing written on the map lies on something else
- **Date:** 2026-12-28
- **Decision (the user's rule):** a province's name never lies on a town or castle. Names of rivers and lakes give way to both, and small lakes have no name. The order is: towns, province names, resource coins with the fort and building tiles, names of the waters.
- **How:** `ui/map/placeNames.js` works out, for each zoom, a spot for every name on its own land: its usual one if free, else the nearest. Room is kept for the largest town, so a name doesn't move when a town grows. Names keep off ports and off the garrisons of capitals where they can. The coins and tiles look for room around the name; if all of them don't fit, the coin stands alone. `ui/map/waters.js` takes the straightest free stretch of a river, or leaves the name out.
- **Lakes:** a lake below about 430 km² is never named (14 of 31 on All Europe), a larger one once it is as long on the map as its name. Water names appear at a slightly closer zoom than before (2.2 instead of 1.9 px per map unit), when they can be read.
- **Tested:** `tests/ui/placeNames.test.js` checks both maps at ten zooms, so a new province or town that causes an overlap fails the tests if no spot is found.
- **Cost:** a zoom step takes about 0.1 s longer on a phone slowed down four times; dragging is unchanged. The names of the waters are written 0.16 s after a zoom.
- **Not covered:** marching armies, and the marks of battlefields, may still lie over names: they come and go.

### D-262 — Bridges, a morale map mode, and a card for every company
- **Date:** 2026-12-28
- **Morale map mode:** a seventh mode with five fixed steps from red (below 25%) to green (70% and more), and grey where the player can't see. For finding where a Church helps. "Church / Monastery" is now just "Church" (the id was `church` already).
- **Bridges:** `ui/map/bridges.js` finds where the roads and coast roads cross the drawn rivers (335 places on All Europe, 164 on the smaller map). From 2.8 px per map unit up each gets a small bridge of a fixed size on screen. Order of precedence, continuing D-261: towns, province names, coins, tiles and forts, then bridges, then names of waters. A bridge without room is left out and appears further in, where the map is roomier. Where a road only runs along a river there is none. They are placed together with the water names, 0.16 s after a zoom, and only those in view are on the page.
- **Roster:** the army and fleet bars show one card per company or ship instead of "×4", the commander first, with a portrait in the drawn style of D-248 (a ruler wears a crown; the coat has the realm's colour). His card opens the choice of commander. The Troops tab and battle reports still count by kind: they show many armies in little room.
- **Strength:** the state knows how much is left of all companies of a kind together, not of each. So companies of a kind show the same share. Experience for single companies (planned by the user) needs a change of the state and a migration.
- **Not decided: a hard limit of 20 companies.** The design document had a soft limit that was never built. In six saved states of bot matches 2 of 743 armies have more than 20 companies (the largest 27). A limit is an engine rule (merging, mustering, recruiting, siege engines, bots), so it waits for the user's word after the full matches of 2026-12-28.
- **Cost:** on an emulated phone slowed down four times, dragging close up runs at 47 frames per second instead of 48 to 49; a zoom step takes about 0.01 s longer.

### D-263 · Longbowmen from a level 1 Archery Range; ships name their Shipyard (2026-12-28)
- **Asked by the user:** levy archers at Archery Range 1, because level 2 is prohibitive and every realm raises too many Levy Spearmen; and ships should ask for a Shipyard, not for "Port 1".
- **Longbowmen** (England, Scotland) needed level 2 and now need level 1. Levy Bowmen already needed only level 1, so nothing changes for the other realms. No stat or price changed; all 40 combat targets pass.
- **Why there are so many spearmen:** a province without an Archery Range can raise nothing else, and at the end of three bot matches 95 of 601 realm provinces had one. The change above does not touch that. Open: more ranges built by the bots, or another requirement.
- **Ships:** the rule was right (Raider and Cog need Shipyard 1, War Galley Shipyard 2, and a Shipyard needs a Port). Only the text was wrong: it named the first building missing, the Port. It now reads "Needs Shipyard 1, and a Port before it", and the ship's tooltip has a line "Built in".

### D-264 · No part of a province inside another (2026-12-28)
- **Asked by the user**, as a rule of the game's design, also where the exclave was real: part of Old Castile lay in Biscay (Treviño), of Valencia between Teruel and Cuenca (Ademuz), of Constantinople in Bithynia.
- **Rule**, in `tools/build_shapes.py`: a province is its largest piece and the one with its seat. Any other piece with more than 15% of its outline on foreign land joins the neighbour it touches most; below that it is an island and gets water between (Funen). An inland part on a neck of at most 25 km that lies mostly between others joins its neighbour too, unless it keeps two provinces apart that are no neighbours (Cumania at the Iron Gates). `validate_map.py` refuses a map that breaks the first part.
- **Changed on All Europe:** 16 detached pieces and 6 on a neck (Westphalia, Bács-Syrmia, Latium, Podolia, Ryazan, Torchesk), besides pieces of the land off the map: Gallipoli is Thrace's, Rhodes wholly Crete's, and a hole of 16,000 km² between Rostov and Vladimir is Rostov's. The smaller map follows as a cut-out.
- **Flanders–Holland is a strait now:** Zeeland's southern shore is Flanders', so the Scheldt lies between. Marches there are slower and there is no border fort on it. Moray got West Dunbartonshire from Fife, so that its road to Lothian stays on land. No other link, resource or start changed.
- **Lagoons:** the strong colour along a realm's borders (D-245) lay on the water of lagoons, because the shore of a lagoon turns the other way round than a coast. That was the red patch in Pomerania (the lagoon of Szczecin). It lies on the land now, on every map.

### D-265 · A green cross on recovering companies; border forts as drawings (2026-12-28)
- **Asked by the user.** A company or ship that is winning strength back shows a green cross in the upper right corner of its card; the upper left stays free for experience (D-262). The rules are those of D-179; levies show it only while a province of theirs has men left.
- **Border forts** were a dark square with a number. Now each level has its drawing: a watchtower, a blockhouse behind stakes, a stone keep. It has a fixed size on screen, so from afar it would reach across the border: it moves back along its road until it lies wholly in the province that built it. The fort itself, where an army stands, stays where it was.
- **Measured** for D-263 to D-265 together: 12 Swift matches, no refused order, 3 of 5 targets (France 5 wins, 3.26 times its fair share; 7 realms never won). Dragging on an emulated phone: 50 to 51 frames a second, as before.

### D-266 · PC first, the phone kept working (2026-12-28)
- **Decided by the user:** new features are designed for the PC. The mobile layout stays and must allow everything needed to play, in a simple form; extras and fine detail may be PC only.
- **Checks:** the phone once per larger package instead of with every change, and no polish for phones alone unless something is broken.
- **Why:** the large map and the unit cards need a large screen. The mobile layout is built and cheap to keep, and useful for quick looks if matches are ever played online over days.
- It changes nothing in the engine or for the bot matches, which run without an interface.

### D-267 · Small corrections to news, chronicle and battle marks (2026-12-28)
- **Armies of provinces without a town** (Cumania, Prussia, Ingria have "—" in the map data) are called after the province; the news said "Army of — arrived". The province window leaves the dash out too.
- **Chronicle:** more than two alliances among other realms on one day are told in one sentence; the player's own always in full.
- **Battle marks** come last: they take a spot beside the town or road clear of names, towns, ports, coins and forts. Marching armies may still cover names, since names would jump about otherwise.
- The limit of 20 companies per army is D-269.

### D-268 · The supply map mode follows the selected army (2026-12-28)
- With one or more own field armies selected, the supply mode colours each province by the strength they would lose a day there now: none, under 5%, 5 to 15%, more. Without a selection it shows the companies a province feeds, as before.
- It calls the engine's `armyLosses`, the same as the army bar, so both always agree. Counted: hunger, weather, allies' land, own armies already there, the commander (of a single army). Not counted: losses of a forced march, enemies on the way, the season on arrival.
- The colours only cover what the player can see: buildings and armies in the fog are not known.

### D-269 · An army holds at most 20 companies (2026-12-28)
- **The rule** (the user's): at most `armies.maxCompanies` = 20 (units.json), the commander extra, for players and bots. Built before the night's matches instead of after them, with the user's consent, so that they measure it.
- **Counted at full strength:** a damaged company takes up a whole place, as its card in the army bar does; otherwise a recovering army could grow past the limit.
- **Merge** is refused if both don't fit. **Recruits, levies and siege engines** are never refused: those that don't fit form a new army beside it, so nobody pays for a company in vain. Levies of one muster stay together. **Split** always works.
- **Larger armies** of older saves keep their companies and recover, but take in no more. No state changed, so no migration.
- **Bots** merge only what fits, and count only that when they plan to meet. Engine: `engine/armySize.js`.
- **Measured** (12 Swift matches): no refused orders, 3 of 5 targets, France 3.26× and the same seven realms without a win as in the check before (D-264).
- A battle has no such limit: several armies fight side by side. Garrisons have their own size.

### D-270 · Supplies where an army is going (2026-12-28)
- The march preview already told the losses in each province on the way, in the season of arrival (D-117). Two things were missing and are told now: **by ship** what the army loses where it lands, and for **every way** that a season begins within 3 days of arrival which costs at least 1% strength a day more ("Winter begins about 2 days after it arrives").
- Interface only (`lossesThere` in `ui/panels/losses.js`); the numbers are the engine's.

### D-271 · ✅ · Matches take a fifth less time to compute (2026-12-28)
Goes on from D-243, again measured first. The rules, the bots' decisions and every result stay the same.
- **What cost most:** copying the state (524 times per game day, 193 of them for single bot orders) and clearing the copies away, about a quarter of the time; every behaviour of a bot working out its realm's income and upkeep again.
- **Changes:** `engine.applyOrders` gives several orders at one moment and copies once (`applyOrder` is the same with one); states share what is scheduled and what is on its way in a trade, so such a record is **replaced, never changed** (a raid at sea makes a new one); income and upkeep are worked out once per view (`bots/ledger.js`); recovery looks armies up by province.
- **Tried and dropped:** more memory for short-lived objects (`--max-semi-space-size`): no gain.
- **Checked:** the state after every game day is identical over two whole Swift matches on All Europe, 14 days on the smaller map, and two days going on from a late state. Whole matches took 222 and 196 s against 278 and 239 s, four side by side.
- **What is left** is spread thin: no single part above a tenth. The next real gain would be more processor cores.

### D-272 · Bots don't walk into lost battles (2026-12-28)
From the user's playthrough: bots left their fort and attacked a much larger army, and were wiped out.
- **Cause:** a field army in a city fights in the open, beside its garrison (GDD §10, D-097). Bots marched into such cities, or stayed there, without asking whether they would win.
- **Now** (`bots/caution.js`, with the real battle forecast and only what the bot sees): no march into or through a city where the army would lose; armies on their way there turn off; armies at home get the standing order "retreat if stronger"; no march to a border fort the enemy reaches first; no last sally while a relief army is coming.
- **Not changed:** that a garrison joins a relief battle in its city. That is a rule for everyone, not a choice of the bot.
- **Measured** on three saved All Europe matches, five days each: sides that lost clearly outnumbered (under 70% of the enemy's strength) fell from 76 of 202 to 55 of 156, and without garrisons being stormed, which have no choice, from about 60 to 40. The rest: enemies hidden from the bot or arriving later, landings from the sea, armies caught while fleeing.

### D-273 · Only allies and enemies in a realm's land (2026-12-28)
From the playthrough: a Castilian army marched through England without war or alliance.
- **Two gaps:** an army stayed for days in a province that a third realm had just taken; and the "way home" after a peace could lead across any realm's land.
- **Now:** every tick, armies in closed land are sent home. The way home uses the land they are in and land open to them, else ships; another realm's land only if nothing else leads home, without stopping. Beaten armies flee to a province without an enemy army first.
- **Left over:** an army with no way home by land or sea stays where it is (one case in three days of a late match).

### D-274 · Calmer map, riders, landings (2026-12-28)
- **Button** above the map modes (key X; on a phone the switches in the map modes window): buildings and old battlefields off or on, kept in the browser.
- **Riding commanders** are drawn on the way to their army. The road is worked out from the event he set out with; nothing new in the state.
- **An army that has landed** loses its ship on the map as soon as it walks from the shore to the town. This was only a drawing mistake.
- "Change commander" is written in full.

### D-275 · Marches avoid hostile land, and own ways with Shift (2026-12-28)
From the playthrough: Home Counties to Normandy led through enemy Artois.
- `findRoute` goes through the land of a realm at war only if the target is there or no other way exists (`hostile`), also if the detour is longer. The same rule holds for bots.
- **Screen:** a hostile way gives way to a ship; without one, a right-click opens the card instead of marching at once.
- **Own way:** `Move` and `Redirect` take `via`, up to 20 cities in order, each checked like a target. Shift + click sets them. Shift no longer picks roads: since D-249 a plain click does that. Ways by land only; PC only (D-266).
- **Saves:** `via` is an optional part of a waiting army's target; older saves simply have none, so no new schema version.


### D-276 · 🟡 · Full bot matches of 2026-12-29 on All Europe
- **What was measured:** 100 Swift and 100 Classic matches on All Europe and 12 Swift on the smaller map, with the version of commit 4d16872: goods and prices (D-252), the new ports, borders and the army limit, but **before** the playthrough fixes (D-272 to D-275). The report is `docs/maps/europe_full/1200-bots.md` (Classic).
- **Targets:** no refused orders. Classic meets all 5. Swift meets 4: the Empire wins 27 of 100, 2.1 times its fair share (limit 2). Every realm wins sometimes at both paces.
- **Against D-251:** England 30 → 19 of 100 at Swift; the Welfs 32 → 19 at Classic. France has 23 (Swift) and 26 (Classic, 1.93 times): high, but within the limit. The 3.3 times of an earlier check came from only 12 matches.
- **Weakest:** at Swift, Bulgaria is wiped out in 21 of 100 (11 in D-251), the Welfs in 12, Portugal in 9 (8). Bulgaria's land goes mostly to Byzantium, the Welfs' to France and the Empire, Portugal's to León and the Almohads. Nobody is wiped out at Classic.
- **The ending:** every match runs to day 28. The side that leads on day 21 wins 86 (Swift, 96 in D-251) and 93 (Classic, 94) of 100.
- **Goods:** share of its income a realm spends, 2 Swift matches: gold 109%, grain 62%, timber 54%, iron 34%, horses 4%.
- **Smaller map:** 4 of 5. Bulgaria won none of 12, the Welfs were wiped out in 8. Left alone (D-238).
- **The playthrough fixes** (12 Swift matches, commit 43c623c, against the same 12 seeds before): no refused orders, battles 102 → 66 (median), conquests between realms 18 → 13, wars 14 → 15. 3 of 5 targets, as usual with 12 matches: too few to judge who wins. The full runs above do not cover these fixes, so they are due again before the merge.
- **Not changed:** the balance. The user decides.

### D-277 · 🟡 · Sredets starts with a stronger fort
- **Why:** Bulgaria was wiped out in 21 of 100 Swift matches (D-276), its land going mostly to Byzantium. Sredets had only a level 1 fort and borders two Byzantine provinces, Philippopolis and Thessalonica.
- **Decision (the user, 2026-12-29):** Sredets starts with fort level 2 instead of 1. Nothing else changes; the Empire, barely over its limit at Swift, is left alone.
- **Both maps:** the smaller 1200 map gets it too, because its starting land must agree with All Europe (D-239).
- **Next:** the full matches on the night of 29 December cover this and the playthrough fixes (D-272 to D-275).

### D-278: Routes can be redrawn by hand (2026-12-29)
- **Asked by the user:** to redraw roads and sea routes on the map himself. Until now the tools drew every line, and a line changed by hand would have been lost with the next rebuild.
- **Editor:** "Edit routes" in `map.html`, on All Europe (the smaller map is cut out of it, D-239). Bends are dragged, added and removed, ports move along their shore. Routes that share a stretch move together unless that is switched off. A line that breaks a rule turns red and says why: over water or land, too close to land, cutting through or running beside another route, ports less than 60 km apart. The rules are those of the Python tools; a test compares both.
- **Nothing is saved on the page for others:** "Copy changes" gives a short text. `tools/apply_routes.py` checks it once more, refuses it if a rule is broken, and draws only these routes anew. Unfinished edits stay in the browser.
- **Kept for good:** `map/<id>/routes_src.json` holds the lines drawn by hand. `build_ways.py`, `build_shores.py`, `untangle.py` and `forks.py` leave them alone; the validator refuses a map that strays from them. Checked with a full rebuild with a road, a lane and the shores of Flanders fixed: they stayed, and no other route moved.
- **Balance:** roads count by their distance in the data, and lanes and coast roads keep their length when only bends move. **Only a port that moves** gets a coast road of another length, and with it another marching time to the shore.

### D-279: Random maps, round 1: paper maps (2026-12-29)
- **Decision (the user):** fully random maps, built in the four rounds of `docs/RANDOM_MAPS_PLAN.md`. Round 1 makes paper maps only: land, provinces, starting places, resources, terrain and how fair it all is. Nothing of it is in the game.
- **Where:** `tools/random_map/`, plain JavaScript modules without files, clock or `Math.random()`, so that a later "New random map" button can use them in the browser. Randomness goes through `engine/rng.js`; only `+ - * /` and square roots, so a seed gives the same map everywhere. All sizes and limits are in `recipe.json`.
- **Method:** land from smooth noise (one land, an inner sea, or two lands with a strait); 75 towns spread evenly, borders by the cheapest way with a natural wobble; ten groups of five provinces improved step by step; each resource missing for two realms and doubled for two, terrain and resources improved until the rule of GDD §18a holds. The yields are the engine's own (`baseProduction`), and the test checks the result with `realmProfile`.
- **Limits beyond the plan:** at most 5 independent provinces in one piece, and at most 2 that lie wholly inside one realm. Without them some realms had a whole empty corner or a free province to themselves. A realm is always one piece of land; a strait doesn't hold it together.
- **Result:** of 300 maps 105 keep every limit. Rejected mostly for geography (coast, border, land in pieces); the resources fail in 3 of 300. The page shows the four of each kind whose terrain suits the land best.
- **Not measured yet:** no bot has played these maps. Rivers will add grain and gold, so the resources have to be dealt again with them in round 2.

### D-280: Random maps: no free corners, no snakes (2026-12-29)
- **The user on the first twelve maps:** independent provinces gather at the edges, where one realm takes them without a rival, and some realms are long and thin with enemies on both sides. Maps 5 and 12 looked the fairest.
- **Measured on those twelve:** one realm had up to 6 independent provinces it alone reached first, others none; its share of the independent land went from 0.8 to 6. On every map 5 to 10 of the 10 realms had fewer than 6 borders between their own provinces (a chain of five has 4). Maps 5 and 12 had few such free provinces, but as many thin realms as the others.
- **New limits** (`fair` in `recipe.json`): at most 4 independent provinces in one group (was 5), at most 1 on the map in a group that only one realm touches; per realm at most 2 it reaches first, at most 1 of them with no other realm one step behind, and a share between 1.5 and 3.5. Realms: at least 6 inner borders, 3 own provinces beside the capital, and the border with rivals at most twice the inner borders.
- **The search** got two more moves (a realm settles elsewhere, a realm takes a province over from its neighbour), more steps and more freedom at the start; with the old one only 1 of 40 maps kept the new limits. Resources are dealt only on maps whose places are fair.
- **Result:** 29 of 260 maps keep every limit; the page shows twelve of them as maps 13 to 24 (`node tools/random_map/make_paper_maps.js --maps 260 --name 13`), so that they are not mistaken for the first set.
- **Kept:** independent provinces still lie mostly along the coast. That is fine as long as two realms can reach them; pushing them inland would take the rivals away from each other.

### D-281: The first finished random map: map 14 (2026-12-29)
- **The user** chose map 14 (seed 81) for round 2 of `docs/RANDOM_MAPS_PLAN.md`: one map to play in the test copy, to judge whether a made-up land looks as good as Europe. It is `map/random_14/`, marked "(trial)", with the scenario `equal`. Rounds 3 and 4 are not decided.
- **How:** `node tools/random_map/make_map.js --number 81 --id random_14 --name "Random map 14 (trial)"`, about half a minute. New pure modules make rivers and lakes (`rivers.js`), ragged coasts and borders (`shapes.js`), seas and lanes (`seas.js`), names, rulers and the scenario (`finish.js`, `names.json`). Then the Python tools for Europe draw roads, ports, coast roads and the land picture, and the validator checks it by the same rules.
- **On the equator:** the map's made-up degrees lie round 0, so lengths are true with no change to the game; every province has `climate: continental`, so weather is the same for all.
- **Rivers change the yields,** so the resources are dealt once more after them, starting from the paper map and changing as little as possible: 7 of 75 provinces differ from the sketch, and all limits still hold.
- **`madeUp` in map.json:** `build_land.py` makes the heights from the terrain instead of loading real ones. The heights are for looks only.
- **Alike for all:** forts, treasury, army, buildings, age, martial and traits of the people. Different by culture: names and unique units. Nine cultures have units of their own, so one comes twice. Coats of arms for `random_a` to `random_j` are made up.
- **No rule, unit, price or bot was changed for it.**
- **Bot check** (12 Swift matches): no refused orders, 5 of 5 targets. Every realm won at least once, from 2 of 12 (Kestshire, Granheim) to 7 of 12 (Al-Nasifa); fair would be about 3 to 4. No realm was wiped out. Twelve matches are too few to call it fair or unfair.

### D-282: Pictures of the buildings (2026-12-29)

- **Date:** 2026-12-29
- **Decision:** Every building has a small picture in the style of the troops' portraits (D-248): 15 buildings, border and coastal forts at each of their three levels, and the province's fort at each of its four levels. `ui/parts/buildingPictures.js` holds them; what they share with the portraits is in `ui/parts/ink.js`.
- **Where:** the tiles and lists of the *Build* tab, the realm's *Build* window and the buildings in a province's overview. The ship tiles of that window show the ships' portraits. Small lists, tooltips and the marks on the map keep the icons, which are easier to tell apart at that size.
- **Why:** the user asked for them. Our own drawings need no licence and no download, and painted pictures can replace them in one place.
- A building without a picture shows its icon, so new data needs no drawing. Rules, numbers and bots are unchanged.
- **Speed (measured):** with 13 pictures in an open *Build* tab at the fastest speed, on a processor slowed down four times, the page ran at 20 frames per second with the pictures shown and with them hidden (medians of 5 runs each, switched within one page). The pictures are drawn once in the page's sprite and never on the map; keep it so.

### D-283: No armies on the map page (2026-12-29)

- **Decision:** `map.html` and its online copy show no armies and no fleets, on the user's request. The page is for checking the land, and the shields covered towns, names and roads. The game itself is unchanged.

### D-284: Armies as figurines when zoomed in (2026-12-29)

- **Decision:** from the zoom where the towns are drawn, an army is a figurine on a base in its realm's colour, with its coat of arms and the number of its companies. Further out it stays a shield, and the one fades into the other. The user's idea; the study is in `docs/ARMY_FIGURINES_RESEARCH.md`.
- **Which figure:** the commander on horseback; without one, the unit with the most companies (of two with as many, the better trained). An army too far away to make out is a hooded man. Nine figures; a unit finds its own by its tags, so a new unit needs no drawing.
- **At sea** an army keeps its ship. Selected, fighting, retreating and last-seen armies are marked as before, now on the base.
- **Where:** `ui/parts/figures.js` (drawings and choice), `armyLook()` in `ui/map/armies.js` (zoom, size, room between armies), `ui/map/unitLayer.js`. Armies side by side stand wider apart, and a click on the head or the feet counts too.
- **Size:** made about 15% smaller the same day, on the user's request, so that crowded places are easier to read; the number of companies kept its size.
- **Speed (processor slowed four times):** the first version kept both drawings of every army on the page and cost about 15% while a match ran and 25% while zooming. Now the hidden one is taken out (`display: none`) except during the fade. Measured against the version before: running 39.5 frames per second against 41.5 (four runs each), dragging 40 against 40.5 and zooming 18 against 16.5 (two runs each). Keep it so. No unit, price, bot or rule changed.

### D-285: More pictures and icons in the windows (2026-12-29)

- **Decision:** after a review of all windows, on the user's request:
  1. **Faces** of rulers, commanders and captives at court, in the choice of a commander and on the commander's card (`ui/parts/people.js`): four beards and four colours of hair, chosen by the lord's id, so he keeps his face; from 52 on the hair is grey. A captive sits behind bars.
  2. **News** shows the coat of arms of the other realm, with the old icon in its corner (`otherRealm()` in `ui/notifications/rules.js`).
  3. **The advisor** shows the building, unit, ship or realm he speaks of.
  4. **Traits** have an icon beside their name.
  5. **Trade and Diplomacy** list what realms lack and have plenty of as icon and word, as the new-game screen does (`ui/parts/goods.js`).
  6. **Seasons** have a small picture in the overview and in the news.
- Words stay beside every picture. Map marks, the top bar, tooltips and short lists keep their icons.
- All faces are men's, as all rulers and the names of commanders in the data are. If a woman joins them, she needs her own drawing.
- Each drawing is in the page's sprite once. Rules, numbers and bots are unchanged.

### D-286: Armies on the same spot share one mark (2026-12-29)

- **Decision (the user's):** field armies of one realm that would mostly cover each other on screen (nearer than 70% of a mark's height, `ui/map/piles.js`) are drawn as one figurine or shield with "+1" for the others. The largest stands for them, so none behind it is larger; the number on it is its own companies, not the sum. The tooltip names the others with their companies.
- **It opens with a click:** while one of the armies is selected, they stand side by side and each can be clicked. It closes when none is selected.
- **Not put together:** armies of different realms, allies included; armies that fight or flee with those that don't; armies at sea, on their way to a ship, or only remembered.
- Zooming in opens a pile by itself once its armies are far enough apart. The loop and double click still catch every army in a pile.
- **Limit:** armies of different realms that are close to each other can still overlap.

### D-287: Fewer words in the windows (2026-12-29)

- **Asked for by the user:** review all windows for less text, with tooltips where they fit. The review, with words before and after: `docs/reviews/text-review-2026-12-29.md`.
- **Decision:** a window shows what is the case and what can be done. Explanations of rules sit behind a small "i" (`infoHtml` in `ui/parts/info.js`) or in the tooltip of the thing itself; both open on hover, keyboard focus and tap. Warnings, prices and reasons for a refusal stay visible.
- Traits and martial skill are chips with their effect as tooltip; goods are icons in Trade and Diplomacy; realms take one line; the News are grouped by day; the ranking of single realms and the list of keys are folded.
- **Reason:** the same rules were printed every time a window opened, and some facts stood there twice.
- Interface only: rules, numbers and bots are unchanged.

### D-288 — Tighter panels, a switch between armies and provinces, no paintings in the province window (2026-12-29)

The user's requests after the text review (D-287). Interface only, no rules or numbers.

- **Overview at the left:** keeps the pages of the realm, the ranking, the season, what needs attention, the advisor's button and the council's goals. "Latest news" and the chronicle's line are gone: the news have their own window (N), and the chronicle opens from there, from the menu or with K.
- **Armies and provinces:** "Your realm" at the right has a switch between two halves, also on the key **E**. Armies: wars, armies, fleets. Provinces: work in progress, provinces. A succession crisis shows in both. The choice is remembered. Besides, a flag in the province window selects the player's army standing there, and a castle in the army bar opens the province the army is in, on phones too.
- **Province window:** the painting of the land is gone (D-247 for this window only); the land icons stay. Paintings remain in the chronicle, the battle reports and the victory screen.
- **Tighter:** five tiles in a row in Recruit, Build and the realm's Build page, smaller margins, rows and headings. Build and Recruit are a little higher than the other two tabs. In Recruit the picked unit with its price and button stays at the bottom while the tiles scroll. On phones everything to tap keeps at least 44 px.

### D-289 · 🟡 · War, order and conquest weigh on morale; conquered land may revolt
Asked for by the user after taking Scotland too quickly as England. Numbers in `economy.json` `morale` (`war`, `army`, `conquest`, `revolt`), rules in `engine/morale.js`, `capture.js`, `revolts.js`.

- **Research.** Supremacy 1914 and Call of War set a conquered province to 25% morale and let it rebel below about 30%; every war lowers the highest morale a realm can reach, and enough troops in the city bring the chance of a revolt to zero. Europa Universalis IV: new land carries separatism that decays evenly, and an army standing there lowers unrest. Total War: conquest costs public order for some turns, and an army in the city gives up to about 20 back. Civilization VI: occupied cities lose loyalty, a garrison offsets it, war weariness fades in peace. Crusader Kings III: new land starts with low control, so it pays little and rebels sooner. No source gives a figure for "per war" that fits a match of 28 days: −5 is the user's.
- **Each war with a realm that still stands: −5 in every province, at most −20.** The limit keeps a realm attacked by a whole alliance playable. Wars with independents and fallen realms don't count.
- **Armies keep order: +1 per company, at most +20,** in the city or in a fort of the province. Garrisons and marching armies don't count, and neither do levies raised in that very province: they are its own people, and counting them would cancel the morale cost of raising them.
- **Conquest:** morale falls to 25% at most, and −30 weighs on the target, fading evenly over 7 days. From independents 40%, −15, 4 days, because taking them is the normal opening of a match. Land that was the taker's at the start is freed: no penalty. This also ends conquered land being happier than the old land: only the choices Pillage and Raze lowered morale before.
- **Revolts in conquered land:** while the penalty lasts, once a day below 25% morale the chance is 35%. Three companies in the city make it 0, one or two lower it. The province becomes independent with its garrison (as in D-132). Not during a siege, never the capital.
- **Fallen realms** are no longer listed as enemies. For the bots too: `warsOf` counts living enemies only. Before, one war with a realm that had fallen could keep a bot from ever declaring another (`maxWars` is 1), and bots offered fallen realms peace. The war itself stays on record, because a fallen realm's last armies may still win land back.
- **Bots** leave the three cheapest companies in restless land and go on with the rest; a small army waits (`bots/guards.js`).
- **On screen:** a section *Unrest* in "Your realm" and in the province window with the chance and the time, a warning at the top, and lines for wars, army and conquest in the morale tooltip.
- **Saves:** schema 30, `conquest` on every province; land taken before is at rest.
- **Measured** (12 Swift matches, the same seeds before and after): no refused orders, 2.3 revolts a match, 12 instead of 20 provinces taken from other realms, 62 instead of 100 battles (compared with matches from before the playthrough fixes; against the version just before it, 12 instead of 15 and 62 instead of 67: most of the change came from the bots' caution, D-272), 0.1 instead of 0.3 realms wiped out. France still wins most often (4 of 12). Twelve matches are too few to judge the balance.

### D-290 · 🟡 · Buttons say everything they do
- No button ends in "…" any more: Leave the alliance, Vote to expel, Declare war, Storm the fort, Build engines, Choose where to retreat, Execute, Send the picture. Those that need a second step still ask first. "Loading…" and the like stay: they say that something is going on.
- The sections Armies and Provinces in "Your realm" fold again; since D-288 they were held open although their arrow said otherwise.
- `docs/HORSES_PROPOSAL.md`: why horses pile up, and three steps against it. Nothing of it is built.

### D-291 · 🟡 · A fleet lies in one of a province's ports
Reported by the user: a Raider built in the Home Counties jumped from the port on the Narrow Seas to the one on the Channel when it got its orders.
- **Cause:** a fleet only knew its province. 15 provinces of All Europe have two ports; the picture showed the first, and the ship left from whichever the next sea needed.
- **Rule:** a new ship always lies in the port nearest to the city (by the coast road). A fleet that comes in lies in the port it came by, and leaves by the seas of that port: from the Home Counties' eastern port to the Channel it sails through the Narrow Seas. Fleets in different ports of a province can't merge. `fleet.port` (schema 30, with D-289); a fleet of an older save counts as lying in the port nearest to the city.
- **Later, perhaps:** a choice of port when building a ship (the user's idea).
- **The hooded figure** (an army too far away to make out) stood for one's own army while it walked from the shore to the city: it still counted as being at sea. It has its own figure now. An ally's army that boards no longer leaves such a figure behind either.

### D-292 · 2026-12-29 · Relief that lands in a fallen province lands slowly; recruiting has its own list

- **Seen by the user:** shortly after they took a province, an enemy relief army landed at its port and rushed to the city. It was no forced march. The landing (4 h in a friendly Port, 12 h on an open shore) was timed when the ships began their last stretch, so an army still at sea when the province fell kept the quick landing of a friendly Port.
- **Rule:** when a province changes hands, the landings under way there are timed anew. Still at sea: the whole landing as under the new owner. Already ashore: the rest of the way grows or shrinks in proportion, so the figure doesn't jump (`retimeLandings`).
- **Not changed:** a landing has a fixed time, however long the road from the port is. In a friendly Port (4 h) that is about 10 km/h on a typical coast road of 42 km, against 4 km/h for infantry. Walking it at the army's own speed would take about 15 h instead: a change of balance, left to the user.
- **Your realm:** the armies' half has a list "Recruiting" (companies, levies, ships, siege engines), also when it is empty; "In progress" in the provinces' half lists only what is built. The number behind a province counts what is built too. On a phone: the Armies and the Realm tab.

### D-293 · 2026-12-29 · Warnings, names in the ranking and army names are never cut off

- **Why:** the user wants no text that ends in dots (D-290). In the overview at the left, warnings ("Provinces that may revolt: send an ar…") and alliances in the ranking still did.
- **Now:** they take a second line. A warning names the first three places or armies and how many more there are; its tooltip has all of them. The same for lists of armies. Names in the heads of windows still end in dots if they don't fit.

### D-294 · 2026-12-29 · The port of a new ship can be chosen; unrest says how many guards are missing

- **Port (the user's idea, D-291):** `BuildShip` takes an optional `port`. In a province with two ports the Recruit tab asks which one, by the seas it serves; the one nearest to the city is preset. The choice stays with the ship on the slipway, and it joins a fleet that lies in that port. Bots use the preset port. The job on the slipway has the field only when a port was named, so old saves need no change.
- **Unrest:** every restless province says what is missing, for example "2 more companies in the city prevent it", in the list of the realm and in its window. The number comes from the engine (`revoltRisk().missing`).

### D-295 · 2026-12-29 · The realm's page for ships asks for the port too

- **Why:** asked by the user after D-294. Every province with two ports has the same choice in its row; the choice stays while the page is open, also when another ship is picked.

---

### D-296 · 2026-12-29 · One gesture gives a march, and its way can be read

- **Why:** the user found the Move button and the pathing clunky. Steps 1 and 2 of `docs/MOVEMENT_PROPOSAL.md`; screen only, no rule, bot or balance change.
- **One click after Move gives the order** on PC. The question stays on touch screens, and where the way leads through hostile land though neither the army nor its target is in it (D-275); an attack on an enemy province, also a deeper one, goes at once, with its way drawn in red. While the bar waits it is one line, with Quickest, By land and By ship.
- **Undo** (button or Z, 10 seconds): sends the army or fleet back to what it did before, with ordinary orders. It is not a rewind: an army that has walked for an hour walks back for an hour, and one whose ships are already paid for doesn't get the gold back.
- **A road is meant only within 5 px of the mouse** (9 before); everywhere else the province.
- **The way:** solid line with a rim and an arrowhead, gold while planning, the realm's colour with a light rim under way (it was lost on the realm's own land), red through hostile land, dashed at sea. At its end the time of arrival, and a mark for each new day. The boxes with the times lie over the armies. The ways of the other own armies are thin; hostile armies in sight show a short arrow.
- **Speed:** dragging the map on the emulated phone is as fast as before (47 to 50 frames per second, 48 to 49 before).
- **Also:** a selected army that marches to its ships or boards them shows the voyage before it and when it lands; several armies on the way to one place show when the last arrives. With *By ship* chosen a click near a road means the province, and where no ship can go the bar says why; before, the army went by land.
- **While aiming:** a click on open water or land outside the map says that no army can stop there, and where to click; the tooltip moves to another side of the mouse when it would cover the time of arrival; hint boxes are hidden until the order is given.
- **Arrival is told the same way everywhere:** "15 h · arrives Day 15 · 15:02", for armies, ships, fleets and groups. The tip for a landing on an open shore showed raw code instead of the fighting strength.
- **Laptop screens** (1200 to 1399 px wide): the army bar lies between the overview and the list of the realm, over neither; the realm's name in the top bar takes two lines and is left out below 1340 px instead of being cut.

### D-297 (2026-12-29): After a landing an army walks up to the city at its own speed
- **Decision** (the user: "Yes, let armies walk from friendly Ports at normal speed"): landing takes the walk up the coast road at the army's own marching speed, at least 4 h in a friendly Port and 12 h on an open shore. Before, every army was in the city after exactly those hours, however long the road and whatever it carried, which looked like a rush on the map.
- **How long it is now** on All Europe, Classic pace, half of all landings below the first and nine in ten below the second number: infantry 20 and 50 h in a friendly Port, 29 and 72 h on hostile land; cavalry 12 and 38 h; with a Trebuchet 55 and 172 h. That is what the same road costs an army that marches on it.
- **An open shore is never quicker** than a friendly Port: its 12 h stay as the least, and hostile land slows the march as everywhere.
- **Two ports:** an army takes the one that brings it into the city soonest, sailing and walking together.
- **Seafarers** (D-203) keep half price, boarding on any coast, the better order after landing and the loot. Their quicker landing is left only where the city lies within about 12 h of the water: nearly nowhere for infantry, sometimes for cavalry.
- **Boarding stays at 6 h.** An army that meets a held shore (D-222) still needs the whole time before it stands there.
- **Code:** `landingHours` (engine/voyages.js) takes the army and the sea it comes from; the season counts when the last stretch begins, so nobody jumps on the map when the season turns.

### D-298 (2026-12-29): Pack horses for armies
- **Decision** (the user: "Yes, build pack horses after tonight's results"): step 1 of docs/HORSES_PROPOSAL.md. A switch on every army: ×1.15 speed, a quarter less supply from the land, for 1 horse per company a day.
- **Rules:** `army.pack`, orders `PackHorses` and `StopPackHorses` (not in battle or at sea). It lasts until switched off. When a realm can't pay for an hour of all its pack horses, all its armies lose them at once (`PackHorsesSpent`), before the upkeep is paid: no soldier is unpaid because of horses. They count as upkeep, so the top bar and the realm overview show them. An army at sea keeps and pays for them.
- **Speed and supply** go through `armyLinkHours` and `armySupplyUse`, so marches, landings (D-297), forecasts, the supply map mode and the bots' plans all count them.
- **Bots** (bots/packs.js): for armies on the march, in others' land or short of food, while the horses in store beyond 60 last four days for all who have some; none at rest at home. The advisor can suggest it.
- **Interface:** a switch beside the forced march in the bar of an army and of a group. Other realms can't see it unless they see the army's companies.
- **Saves:** schema v31, older armies have none.

### D-299 (2026-12-29): The way of an army can be bent with the mouse
- **Decision** (the user: "Yes, build both after tonight's work, starting with path bending"): step 3 of docs/MOVEMENT_PROPOSAL.md. Pull the line over a town or a road: a stop with a numbered flag. Drag the flag to move it, click it to remove it, Esc lets go. "Add stop" does what Shift + click does, for the mouse and for fingers.
- **An army under way** gets the new way at once (Undo takes it back); if it would now lead through hostile land, the bar asks first. On a touch screen only a way being planned can be pulled, so that moving the map never sends an army elsewhere.
- **Rules:** a stop is a town or a point on a road, `{a, b, f}` (engine/stops.js). At a road point the army goes along that whole road, from whichever end is quicker, through no hostile land if it can. It doesn't halt or turn round there: only the last point is where it stops. No stops on the roads down to the shore.
- **By ship:** `Embark` takes stops too. If the last one is a Port open to the army it boards there, else in the best Port after the stops. With stops the way goes by land unless the last one is the Port it would sail from, or the player chooses *By ship*. Armies at sea can't have stops.
- **Saves:** schema v32: `army.move.via`, the stops still ahead. Bots set none.

### D-300 (2026-12-29): An army's number counts its companies, whatever their strength
- **Decision** (the user: a figurine showed 4 where the army bar showed 6 companies): every count on the screen, on the map, in lists and in the bars, for armies and fleets, is the number of cards (`headCounts` in ui/map/armies.js): what stands plus what it can still win back. The strength is said beside it in %.
- Another realm's damaged army is still counted by the strength you see: what it can win back isn't known. The rules (battles, supply, upkeep, the limit of 20) are unchanged.

### D-301 (2026-12-29): Fleets stop and meet between two seas
- **Decision** (the user: navies "should be able to move to any point of the sea route"): step 4 of docs/MOVEMENT_PROPOSAL.md. `MoveFleet` takes `toward` and `frac`: a point of the way from the sea `to` to the sea or coast next to it. On the map: click right on a sea route (5 px); elsewhere on water the sea is meant, as before.
- **A point belongs to the nearer sea** (`fleet.at`), so guarding, raiding, blockades, sight and battles need no rule of their own and have no gap. `fleet.spot` says where on the way it lies. Off a coast it belongs to that sea, also off a foreign one.
- **Meeting:** hostile fleets side by side on the same way stop and fight there; before, they sailed through each other. The same rules decide as in a sea: two raiders pass, a raider may slip away (then the hunter sails on), one that flees is let go. Others of both sides in that sea join in.
- **Bots** still sail from sea to sea; they meet and are met like anyone.
- **Left out:** stops on the way for fleets (as armies have, D-299), and armies on hired ships stopping between two seas.
- **Saves:** schema v33.
- **Found on the way:** since `3ed0269` the bar of a fleet under way failed to draw (a missing import). Fixed, with a test.

### D-302 (2026-12-29): Companies have their own strength and experience
- **Decision** (the user: experience with bronze, silver and gold chevrons for land and naval units, and passing strength on by dragging one card onto another, both like Total War): `engine/veterans.js`.
- **State:** the rules go on counting a kind of company together (`units`, `lost`). `army.men` / `fleet.men` = `{unit: [{id, hp, xp}]}` only says how that strength is spread, and exists once there was a battle or strength was passed on. `cardsOf` fits it to the numbers whenever they changed elsewhere, so it never adds or takes strength. Schema v34.
- **Experience:** 2 points for a battle won, 1 for one that isn't, × min(1, enemy's worth ÷ half of the own side's), so that hunting tiny armies teaches little; a sally counts half. Bronze 2, silver 5, gold 9. Per rank +5% damage and damage taken ÷ 1.03.
- **In combat** a side's `veterans` is the average rank of each kind of company, mirrored in `combat_sim.py`, with a veteran battle in the parity fixture and a new target V1 (equal armies, one all bronze, silver or gold: 1.05 to 1.5). Without veterans every battle is as before. Forecasts, on land and at sea, count experience.
- **`PassStrength {armyId or fleetId, unit, from, to}`:** fills the taker; experience is averaged by the men who change over.
- **Bots** gain experience and use it in their forecasts, but don't pass strength on.

### D-303 · 🟡 · Full bot matches of 2026-12-30 on All Europe
- **What was measured:** 100 Swift and 100 Classic matches on All Europe and 12 Swift on the smaller map, with commit 3ed0269: everything since D-276 (the playthrough fixes, Sredets' fort, the war and morale rules of D-289), but **before** the walk from the Port (D-297), pack horses (D-298), fleets on the way (D-301) and experience (D-302). The report is `docs/maps/europe_full/1200-bots.md` (Classic).
- **Targets:** no refused orders. Classic meets all 5 (France highest, 26 of 100, 1.88 times its fair share). Swift meets 4: the Empire wins 29 of 100, 2.21 times (limit 2; 27 in D-276). Every realm wins sometimes at both paces.
- **Weak realms:** at Swift, Bulgaria is wiped out in 0 of 100 (21 in D-276), the Welfs in 3 (14 with the same script), Portugal in 1 (10). Nobody at Classic.
- **Calmer:** Swift, median per match: battles 103 → 60, conquests between realms 22 → 12, wars 14 → 14, revolts 0 → 2. Classic: battles 36 → 29, conquests between realms 5 → 4. Most of it was already there in the 12 matches after the playthrough fixes (102 → 66 and 18 → 13, D-276), so the bots' caution (D-272) is the likelier main cause, more than the morale rules. Not proven: the two were never measured apart in 100 matches.
- **The ending:** every match runs to day 28. The side that leads on day 7, 14 and 21 wins 62, 76 and 89 of 100 at Swift (55, 67, 86 in D-276), 76, 85 and 89 at Classic (75, 83, 93).
- **Smaller map:** 5 of 5 in 12 matches; the Welfs were wiped out in 6. Left alone (D-238).
- **Not changed:** the balance. The user decides.
- **Check of the night's changes** (12 Swift matches with commit 8e917b7: D-297 to D-302, same seeds, against this night's version): no refused orders, battles 60 → 57 and conquests between realms 10 → 14 (medians), wars 13 → 15, revolts 3 → 2, horses left at the end 916 → 731 per realm. 3 of 5 targets, as usual with 12 matches. Aragon and Portugal were wiped out once each. The full runs do not cover these changes; they are due again before the merge.
- **Experience in 3 of those matches (D-302), at the end:** of 938 to 990 companies 45 to 57 were bronze, 0 to 12 silver, none gold. Few, because bots fight about 60 battles a match and don't pass strength on.

### D-304 (2026-12-30): The design document is checked against the game, once a day
- **Decision** (the user: "review Game Design document and update if necessary… once a day automatically"): the whole document was compared with the data and the code. Its rules were mostly right; the opening, map, realms, screens and roadmap still described the small first map.
- **Corrected numbers:** fort prices, the gold of rivers, coasts and rich cities, building slots, payback times, castles and victory points of both maps, alliance sizes. Rus realms do have a unique unit (a scenario note said they don't).
- **Test:** `tests/tools/gameDesign.test.js` compares the prices, map sizes, morale and experience numbers in the document with the data.
- **Daily:** a scheduled task compares the day's commits and decisions with the document in the evening, before the bot matches of the night, and changes only the document.

### D-305 (2026-12-30): Bots declare war more readily
- **Decision** (the user: "make the bots bolder"): matches had become calm since the bots avoid lost battles (D-272, D-303). `war.odds` 2.0 → 1.7 and `war.maxWars` 1 → 2: a bot starts a war with a smaller lead in strength, and may start a second one. How it fights stays: no worse battle than before is accepted.
- **Tried,** 12 Swift matches each on the same seeds, means per match:

| | Before | **A: readier for war** | B: accepts worse battles | C: both |
|---|---|---|---|---|
| Provinces taken from other realms | 14 | **24** | 15 | 23 |
| Battles | 59 | **79** | 65 | 79 |
| Wars | 15 | **25** | 15 | 30 |
| Realms wiped out, in 12 matches | 2 | **2** | 3 | 3 |

- **Lower limit added after the trials:** with 1.7 the boldest bots would have attacked a side just as strong as they are (a test found it). `war.minOdds` 1.1: never without a lead of a tenth, however bold.
- **Why A:** B changes little and C adds wars without adding conquests. No refused orders in any. 12 matches are too few to judge who wins: the full runs of the night do.

### D-306 (2026-12-30): Espionage, first the part that only informs
- **Decision** (the user: "I'd like to start working on Espionage game mechanic"): scout, shadow, survey and counter-spies as designed in the SWOT analysis (GDD §12a). No mission does damage yet. Schema v35: `state.espionage`, only the own entry is in a player's view.
- **Two agents for every realm,** large or small: confirmed by the user (2026-12-30).
- **Taken as proposed, for the user to change:** no sabotage against realms at peace, and the victim always learns of damage (both for the second part).
- **Secrecy:** an event names every realm that gets it, so the victim's event is separate and comes only when the agent was seen. A refused shadow order reads the same whether the army is hidden or doesn't exist, and a failed one doesn't say where it is.
- **Bots** scout enemy border provinces, follow armies they can't count and guard their capital, only in war. They don't use surveys: they would make nothing of them yet.
- **Counter-spies are upkeep** (`agents` in `realmUpkeep`), so unpaid upkeep stops them like everything else.

### D-307 (2026-12-30): Sabotage, the second part of espionage
- **Decision** (the user: "start the second part of espionage meanwhile"): unrest, arson and spoiled stores, with the prices and chances of the SWOT analysis (GDD §12a). Missions with `against` in `espionage.json` do harm; they go only against enemies, spoiled stores also against independents. Unrest and arson leave independents out: they earn nothing with either and would only be gold wasted.
- **The victim** gets `Sabotaged` without the sender's name; `AgentCaught` names him, only if the agent was seen.
- **Arson** needs to see the building, and a refusal reads the same whether it doesn't stand there or isn't known. Not one that is being worked on, nor one another building there needs, so nothing is left standing that couldn't be built.
- **Unrest** is kept among the province's `penalties` (source `unrest`, no cut in output), so saves needed no new version. It ends when the province changes hands.
- **Being on guard:** the penalty for a second mission within 72 h counts sabotage apart from scouting, or the scout that arson needs would spoil it. An agent who was seen puts them on guard against both.
- **Bots** sabotage only in war, after everything a scout or shadow could do, with their own limits (`spymaster.sabotage`).

### D-308 (2026-12-30): A match lasts two years, and you choose the length
- **Decision** (the user: "I was thinking that a 28-day match is too quick", "The story ends too early", "Yes, build the match length choice with 2 years as standard"): *Short* one year, *Standard* two, *Long* three, on the new-game screen (`lengths` in `time.json`). The clock stays as it is, so a match takes twice as long in real time.
- **Measured before:** four matches of two years and two of three. Battles 63 in the first year, 95 in the second, 94 in the third; the side ahead after year 1 won 2 of 6, while the leader on day 21 won 89 of 100 one-year matches.
- **How:** `state.years` (schema v36), set at the start; `matchEnd(rules, state)` is the only place that turns it into time. Older saves keep their one year. A scenario's `matchYears` is its standard and is now 2 in all three; the screen starts on the length with those years.
- **Known, not solved:** Winter is quiet (2 to 6 battles in a year's last week), so every match ends on a quiet week; hardly anything is built after year 1 (slots used 66%, then 68% and 71%). A stronger finish and something new for the second year are the next questions.
- **Bot matches** follow the scenario's two years (`--years` for others). A full run takes about twice as long.
- **Found while checking:** a save made after the first revolt of a match was refused ("the map has changed"), because the save check didn't know the rebels, who join a match only then. Fixed in `checkFits`; such saves load again.

### D-309 (2026-12-30): Rivers cross roads squarely
- **Problem** (the user): bridges looked as if they lay along their river. Counted on All Europe: 119 of 334 bridges met it at less than 45 degrees over the length of a bridge, 23 at less than 20.
- **Decision:** moving the bridge along the road doesn't help where road and river run side by side for a long way, so the **river** gives way: near such a crossing it is drawn with a small bend straight over the road. Where it wove over one road again and again, only the crossing it needs stays. Not the road: roads are shared at forks, armies walk on them, and their course is checked map data.
- **How:** `ui/map/crossRivers.js`, worked out from the map when it is opened, so it follows redrawn routes and works for every map. A bend keeps 5 map units from towns, on land and out of lakes; side rivers follow the river they flow into. A bridge needs at least 40 degrees now (about 17 before).
- **Result:** under 40 degrees only crossings hidden beneath a town are left, and at most 2% elsewhere (tested on all three maps). About 295 bridges instead of 334, because needless crossings went. Opening the map takes about 0.3 s longer on the development machine.
- Only drawing: rules, distances and bots don't know the rivers' courses.
### D-310 (2026-12-30): A Great Work for every realm
- **Decision** (the user, from `docs/YEAR_TWO_PROPOSAL.md` step 3 and the list in `docs/wireframes/great-works/`): each realm can build one Great Work, in three stages, in its home city. Eight kinds of benefit, spread over thirty realms of All Europe and the nine of the smaller map. The rules are in GDD §7, the numbers in `engine/data/great_works.json`, which work is whose in the scenarios (`realms[].greatWork`).
- **Price per province, goods in any mix:** a fixed amount of timber or iron shut out many realms in the matches measured. With 15 gold and 200 goods per province, 103 of 120 realms could have paid for all three stages within the first year.
- **No bonus to a good** (most realms have more than they use) and no victory points (the total on the map stays the same).
- **Same for all on random maps:** a realm without its own in the scenario builds the usual kind.
- **State:** `greatWorks[realm] = {stage, job}`, schema v37. Pure reads in `engine/greatWorks.js`; costs and times of a realm go through `realmCost` and `realmHours`, in the engine, the bots and the windows alike.
- **Bots** (`bots/greatWork.js`): from day 5, when gold for their soldiers and grain for upkeep stay behind, and only if the work is finished well before the end.
- **Comparing the kinds:** `npm run botgames -- --deal-works` deals the kinds anew among the realms in every match, with a dummy that gives nothing and realms that build none, and holds each realm against its own average (`tools/greatWorksCheck.js`). Balancing waits for its results.
- The drafts of culture landmarks in `buildings.json` are gone; this replaces them.
- **Short check** (12 Swift matches of two years): no refused order; 342 of 360 works finished, half of them by day 11, the earliest day possible for bots; every realm finished in at least 9 of 12. So the price keeps nobody out, but it is also no choice: whether it is too low is a question for the results of the full matches.

### D-311 (2026-12-30): A Great Work keeps the builders of its city busy
- **Why:** the user described the price of a Great Work as goods missing for armies and a city whose building queue stands still. Until now a stage went up beside everything else. When a typical realm should finish was left to me.
- **Decision:** a stage takes the place of the active construction in its city. It begins only when nothing is being built there (`BuildersBusy`), and what is ordered meanwhile waits, up to 3 as always, and starts when the stage ends or is given up. Three stages are 72 h at Classic, as long as four to six first levels of other buildings.
- **No fixed day to aim at:** it depends on a realm's wars and stores. The price stays until the full matches and the comparison of the kinds are in.
- Engine: `greatWorkUnderWay` and `buildersBusy` in `engine/greatWorks.js`; bots don't start buildings in that city either. No change to the state; in a save with both under way, both are finished.
- **Short check** (12 Swift matches of two years): no refused order; 346 of 360 works finished (342 before the change), the median on day 12.7 instead of 11.1, 238 instead of 286 by day 14. So blocking the builders slows bots down a little, but nearly every realm still finishes in the first year.

### D-312 (2026-12-30): Arrows between provinces and between armies
- **Decision** (the user): two arrows in the head of the province window and of the army bar go to the one before and after; the fleet bar has them too. They go round the player's own, in the order of the list at the right, and the map follows. The open tab stays, so Build or Recruit can be gone through province by province.
- **Keys:** comma and full stop for armies and fleets, with Shift for provinces (by the key's place on the keyboard).
- No arrows on what isn't the player's, on a group of armies, or with only one of a kind. Below the province's name, realm and city now have the whole width, so nothing of them is cut off.
- `ui/parts/stepper.js`.

### D-313 (2026-12-31): Full bot matches of two years, and the Great Works compared
- **What was measured:** 100 Swift and 100 Classic matches on All Europe, 60 Swift with the works dealt anew (`--deal-works`), 12 Swift on the smaller map, with commit 1c5f3b1: bolder bots (D-305), espionage (D-306, D-307), two years (D-308), Great Works (D-310, D-311). The report is `docs/maps/europe_full/1200-bots.md` (Classic). D-303 measured one-year matches, so totals per match can't be compared with it directly.
- **Targets:** 5 of 5 at both paces, no refused orders. Highest: the Empire at Swift (24 of 100, 1.92 times its fair share; limit 2), Kiev at Classic (24, 1.87 times). Every realm wins at least 4 times at both.
- **Livelier:** Swift, mean per match: battles 151, conquests between realms 57, wars 37, revolts 7. Classic: 52, 19, 27, 2.
- **The ending:** the side that leads on day 7, 14, 21, 28, 35, 42 and 49 wins 42, 45, 49, 51, 67, 80 and 94 of 100 at Swift, 56, 63, 72, 71, 71, 84 and 94 at Classic. Every match runs to day 56.
- **Weak realms:** at Swift the Welfs are wiped out in 25 of 100 matches (their land then mostly with France and the Empire), Bulgaria in 17 (Byzantium, Serbia), Aragon and Galicia-Volhynia in 10. At Classic: Bulgaria in 3, the Welfs in 1. The report's "Realms eliminated" counts every fall, and a realm can come back and fall again; the numbers here count matches.
- **Great Works:** finished by 2,869 of 3,000 realms at Swift (median day 12.7, 97% of these in the first year) and 2,999 at Classic (day 8.6). Galicia-Volhynia (80), the Welfs (85) and Bulgaria (86) finish least often at Swift.
- **The kinds compared** (180 realms each, victory points at the end against the dummy, one standard error 0.6 to 0.7): from -0.7 (court) to +0.3 (cathedral); none is proven. All real works together against no work: +0.2 ± 0.5 victory points, +0.1 ± 0.2 provinces. Two differences in wins (walls, lodge) pass two standard errors, about what chance gives among so many comparisons. So no kind is clearly too strong or too weak, and as a whole they have no effect that 60 matches can show. Effects below about one victory point could be missed.
- **Agents** in 4 Swift matches: 103 to 247 missions, mostly scouting. The most sabotages against one realm in a match: 3, 4, 3 and 8 (Sweden; goal: at most 6).
- **Smaller map:** 3 of 5 in 12 matches, France wins 11, Bulgaria none. Left alone (D-238).
- **Not changed:** the balance. The user decides.

### D-314 (2026-12-31): Great Works give and cost half as much again; Westphalia's fort
- **Why:** in D-313 nearly every realm finished its Great Work, and having one changed nothing that could be measured. The user wants a real choice: worthwhile, but paid for with armies and buildings.
- **Decision** (the user): benefits and price rise by about half. A stage costs 22 gold and 300 goods per province (15 and 200). Cathedral +6 morale (4), palace +10% gold (7), bridge +7% gold and 15% faster marches (5, 10; the +1 supply stays, it can't be split), walls 75% less upkeep and 22% stronger (50, 15), arsenal 30% less gold and 35% sooner (20, 25), lodge 45% cheaper and sooner (30), hospital 75% faster recovery and 15% less gold (50, 10), court +5 morale and conquered land calm 75% sooner (3, 50).
- **Westphalia starts with fort level 2** instead of 1, on both maps (D-239): the Welfs were wiped out in 25 of 100 Swift matches, their land mostly going to France and the Empire. Bulgaria is left as it is.
- Running matches: the new numbers count at once for works already built; forts stay as they are.
- **Next:** the comparison of the kinds again in the night of 31 December, 60 Swift matches.
- **Short check** (12 Swift matches, against the same seeds in D-313): no refused order; 328 of 360 works finished (346), median day 13.8 (12.7), 53% of these by day 14 (69%). The Welfs were wiped out in 3 of 12 (2), Bulgaria in 5 (3): too few matches to tell whether Westphalia's fort helps. 3 of 5 targets, as usual with 12 matches.

- **Comparison of the kinds** (60 Swift matches, dealt works, seeds 1001 to 1060, commit 862dffb, so without D-329; the same seeds as in D-313):
  - Finished by 1,532 of 1,800 realms (1,541 before), median day 14.0 (13.0), 51% of these by day 14 (70%). The higher price delays the work a little, but still hardly anybody goes without.
  - Against the dummy every kind is within -0.4 to +0.7 victory points (one standard error 0.6), all real works together +0.1 ± 0.5; against no work -0.3 ± 0.5 victory points and -0.1 ± 0.2 provinces. One of many comparisons (fewer wins with the cathedral, -6.5 ± 3.2 points of 100) just passes two standard errors, about what chance gives. So half as much again made no difference these matches can show, and no kind stands out.
  - Wiped out at least once: the Welfs in 22 of 60 matches (19 before), Bulgaria in 10 (18), León in 11 (9), Croatia in 9 (9). Westphalia's fort doesn't visibly help the Welfs; Bulgaria's change is within about two standard errors and nothing of its own was changed.
  - France is on the winning side in 23 of 60 (21 before), 3 times its fair share, with works dealt at random. The full Swift run of D-313 had nobody above 1.92 times.
  - **One refused order**, in seed 1005 (twice the same): a bot accepted a trade whose sender no longer had the goods. The refusal is right, and a bot can't see it coming, because an ally's stock is secret. No crash.
  - **Not changed:** the balance. The user decides.

### D-315 (2026-12-31): An alliance offer between allies disappears; what the new-player review fixed
- **Why:** in the new-player review (`docs/reviews/new-player-2026-12-31.md`) accepting one realm brought in its ally, whose own open offer stayed: it could be neither accepted nor ignored.
- **Decision:** when an alliance is joined or founded, every open alliance offer between two realms who are allies now is dropped without an event, as peace offers already were after a peace.
- **With it:** a save by hand no longer counts as an autosave, so what loads the autosave doesn't go back in time; the advisor and the hint don't tell an army to move on that marches already or starves out a fort.
- The other findings wait for the user's choice.
- **Short check** (12 Swift matches, against the same seeds in D-314): all 12 played out exactly as before, no refused order. Among bots such an offer changes nothing.

### D-316 (2026-12-31): Five findings of the new-player review built
- **Why:** the user chose findings 1 to 4 and 7 of `docs/reviews/new-player-2026-12-31.md`. Interface and texts only: no rule, balance or bot changes, so no bot matches.
- **Start screen:** one sentence on what the game is and how it is won. A scenario file may name realms for beginners in `firstGame`; they stand on top under "Good for a first game", and the first is chosen for someone without an earlier choice. All Europe names Hungary, England and Byzantium: rated Easier, and hardly ever wiped out in the full bot matches (Denmark, also Easier, fell more often). A scenario without the list looks as before. The validator checks that they are playable.
- **Recruit page of the realm:** the levies stand first and can be raised there. For companies no province can train, "Build first, for better soldiers" names each missing building once, in the province that lacks the least, with the order beside it.
- **Unused gold:** the advisor speaks up when gold grows and is above both 1.25 times the scenario's starting gold and 48 hours of income, and names what to buy: a company, the building one needs, or goods from an ally.
- **An offer of alliance** says who else is in it and whom they fight.
- **News:** alliances among others get no card over the map unless a neighbour joins, founds or leaves one, or an ally or enemy of the player is in it. They stay in the News.
- **Left for later:** finding 5, the four guides that speak at once, until the user has seen how these feel.

### D-317 (2026-12-31): Payback and taxes are shown with the morale they move
- **Why:** findings 1 and 3 of `docs/reviews/player-decisions-2026-12-31.md`. Morale multiplies everything a province makes, but the build menu left it out (Market Town about three times too long, no payback for a Church) and the tax buttons showed the gold of the first hour only.
- **How:** `engine/outlook.js`, pure reads. `buildingGain` is what a level brings per hour at the morale target, upkeep taken off; `settledIncome` is a realm's income at a tax level once morale has settled. Both use the engine's own production and morale rules.
- **Shown:** the payback in the build menu and on the realm's Build page; a building that never earns its upkeep says so; a Port shows no payback. The tax buttons show gold, the other goods against normal taxes, and morale, all once settled.
- **Unchanged:** `paybackHours` stays the plain figure that `maplib.py` mirrors and the generated tables use. Rules and bots don't read the new figures, so no bot matches.
- **Next:** findings 2, 4 and 5 (Knights, Trading Post, Reckless) after the results of the night's matches, by the user's decision.

### D-318 (2026-12-31): Reliability review: two crashes at sea, tabs, sleep and saves
- **Why:** `docs/reviews/reliability-2026-12-31.md`. The user asked for a review of what can break the game; small, clear mistakes are fixed at once.
- **Events own their data.** `emit` freezes a payload, so it must not share an object with the state that may still change. `SeaBattleStarted` shared the list of realms on a side; an ally joining in the same step crashed the match. All other shared objects (`paid`, `give`, `get`, `road`) never change after they are made.
- **Whole milliseconds:** a fleet turned about after setting out from a point of a way (D-301) got a fractional arrival time and crashed `scheduleEvent`; it is rounded up now. Armies and voyages already were.
- **One tab per autosave.** Each page remembers the autosave it last wrote or started from (`follow`, `storage/saves.js`) and never writes over one written since by another tab. Saves by hand are not affected.
- **The match clock never jumps:** `host/wakefulClock.js` counts at most 5 seconds between two looks at the real clock. Single-player only, in the host.
- **An autosave that fails** is told on the screen once; damaged and newer saves are refused in plain words.
- **No balance change**, so no bot matches: only steps that used to crash go differently.

### D-319 (2026-12-31): Look and consistency review, and two small jobs
- **Why:** `docs/reviews/look-consistency-2026-12-31.md`, asked for by the user, with the leftovers of the reliability and player decisions reviews. Small, clear mistakes are fixed at once; the rest waits for the user's choice.
- **Realm names in the news** are the short ones with an article where needed (`withArticle(shortRealmName())`), as in the chronicle. Windows about one realm keep the full name.
- **The realm's number of armies** counts those at sea (`allArmies`). **Supply** is the granary icon everywhere. **Levies before companies** on both recruiting pages.
- **A road says what it does in its province** (`roadText`): how much faster heavy infantry marches there in summer and in winter, from the engine's `speedIn`. The review's "does nothing on plains" was wrong: it helps there by 6 to 24% in winter and a little in spring and autumn, never in summer.
- **A game that doesn't answer** for 30 seconds (a worker that died without a word) is told on the screen, and the message goes when it answers again. Sleep doesn't count (`wakefulClock`).
- **A page that can't start** says to check the connection and reload.
- **No rule, bot or balance change**, so no bot matches.

### D-320 (2026-12-31): Findings 1 to 7 of the look and consistency review built
- **Companies are counted, strength is a percentage.** The forecast counts companies like the army bar (`companies`, damaged ones included, if the player can see them). The battle report no longer adds up strength as "6 of 6.3 companies": a finished battle records only the strength of each kind, so it shows the cards and the strength left. A sally tells the losses in percent too.
- **Peace in a war shared with allies:** the main button is the offer for all allies; the one that costs trust comes second and plain.
- **Recruit** is the name of the button on the realm's Build page (was Companies), as in the overview.
- **Digits in headings** come from the text font: Almendra's 1 looks like an I (`unicode-range` in `theme.css`).
- **A finished Great Work** is one line at the end of the Build pages (`finishedLineHtml`).
- **Icons:** the martial skill is a helmet, Recruit a spear and shield; crossed swords are left for war, battles and the trait Brave. The advisor uses the icons of the orders it names.
- **Map colours** of terrain and resources moved apart, checked for red- and green-blind players too: forest and hills, and timber and horses, had been almost the same to red-blind ones (difference 4, now 12 and 15).
- **No rule, bot or balance change**, so no bot matches.

### D-321 (2026-12-31): The last four findings of the new-player review built
- **One voice (5):** the hint card is hidden while the advisor is open, and the hint of the moment leads the advisor's list. What a bot would say on the same subject is left out, so the two can't disagree; only where the hint is general ("Build something") and the advisor names a building and a place, his words lead. An attack or unpaid upkeep still comes first. "Needs your attention" and the council goals stay as they are: they are lists, not advice.
- **Hints step back (6):** one that isn't followed for a day of the game makes room for the next and comes again after three days (`SHOWN_DAYS`, `REST_DAYS` in `hints.js`). It is remembered for the visit only. Calling up levies is explained only in a war.
- **Faster speeds (8):** a hint names them once, when an army marches and something is being built; it is learned by using one.
- **Intros (10):** Hungary's no longer has the king's brother holding land "against you", because All Europe starts in peace. Kiev's says that Minsk is free to take as well. The smaller map keeps its text: it starts with wars.
- **Texts and hints only:** no rule, bot or balance change, so no bot matches.

### D-322 (2026-12-31): Accessibility review; the keyboard frame is dark
- `docs/reviews/accessibility-2026-12-31.md` measures text, contrast, colours and keyboard against WCAG 2.2 AA.
- **Fixed at once:** the frame of the focused button is `--ink` instead of `--gold` (13.5:1 instead of 2.1:1 on parchment), and message cards don't slide in when the system asks for less motion.
- The other findings wait for the user's choice.

### D-323 (2026-12-31): Findings 1 to 7 of the accessibility review built
- **Keyboard:** with the window of the realm or of a province open, Tab goes into it and through its buttons (`hotkeys.js`). With none open it still goes to the next idle army. Shift + Tab outside a window still goes from province to province where one can build.
- **Large text:** a switch in the menu (`ui/textSize.js`, kept in the browser) sets the root font to 118%. The windows, the list of the realm, the army bar and the unit cards are measured in rem now (`--window-w`, `--list-w` in `theme.css`), so they grow with it, and with a larger font set in the browser. `room.js` works out the same widths for the map.
- **Windows at the left are 392 px wide instead of 372,** so that the names under the pictures fit at 11 px (they were 9.8).
- **Map modes:** Supply with an army and Morale run from red to blue, not to green.
- **Realm colours:** Hungary and the Almohads darker, Portugal and Serbia lighter, the Lombard League bluer. Neighbors that differed by 2 to 10 for red- or green-blind players now differ by at least 13. The coat of arms belongs to the colour in the scenario, so a save listed on the start screen from before shows a plain shield for these realms.
- **Tax levels** that can't be chosen yet keep dark numbers in a dashed frame. **The hint card** gets narrower beside the list of the realm.
- **No rule, bot or balance change**, so no bot matches.
- **Speed:** the size of the font is read once and kept (`remPx`): the map asks for the width of the windows at every frame of a drag.

### D-324 (2026-12-31): Speed review: a quicker start; the windows wait while the map moves
- **Rivers ready made:** `tools/build_rivers.js` works out the bent rivers (D-309) and keeps them in `map/<id>/rivers.json`, with a key made from the whole `map.json`. The page uses them only while the key fits, else it works them out as before (the route editor does so while routes are edited). A test refuses an outdated file. They are not in `map.json`, because the rules and the Python tools don't need them.
- **The start screen comes before its map** (`newGame.js`): the choices are drawn first, the map right after. The places of the realm names are kept by map data, so they needn't be found twice.
- **Measured** (All Europe, second visit, two runs each): start screen on a weak computer (processor slowed 4 times) painted after 1.4 to 1.8 s instead of about 5.3 s, its map after 3.8 to 5.0 s; the match after 4.2 to 4.5 s instead of 5.2 to 5.9 s. Without the slowdown the start screen comes after about 0.4 s.
- **While the map is dragged or zoomed the windows wait** (`chores.js` `busy`): only what has waited for 1.5 s is refreshed, and everything catches up when it stands still. Dragging an army doesn't count: its forecast stays live. The gain is small: 60 instead of 163 ms of their work in a drag of 4 s (weak computer, one run), and no difference in the frame rate. Most of the script work then is drawing the armies on the map.
- **Tried and dropped: the redraw after a zoom spread over several frames.** The pause stayed the same (about 0.25 s on the weak computer, before and after) and single steps got longer: most of it is the browser painting the map, which every step sets off anew. The test machine paints without a graphics card; on the user's PC zooming is smooth, so this is closed.
- No rule, bot or balance change, so no bot matches.

### D-325 (2026-12-31): Seven text sizes, and one copy of the interface's small helpers
- **Decision** (points 3 and 4 of the second code review): text in the windows uses only `--size-2xs` to `--size-2xl` of `theme.css`; 2xs (names on small tiles, counters) and 2xl (the title) are new. 51 places had one of 22 sizes of their own; each took the nearest. A test refuses new ones. Left out: the ranking's chart and the "i" in its circle, which are drawings with their own scale.
- **Helpers:** `safeStorage` (8 copies, one under another name) is in `ui/browserStorage.js`; two copies of `signed` and three ways to write a list now use `format.js`, so lists read "France, Poland and Venice" everywhere.
- **Checked:** 12 screens on PC and 4 on an emulated phone, before and after: nothing is cut off that wasn't before.

### D-326 (2026-12-31): The rarely seen windows, looked at and put right
- **Looked at** on PC with matches played by bots: a siege from both sides, a battle in progress, a captured province, captives held and an own lord held for ransom, peace, alliance and trade offers, a call to arms, victory, defeat, a fallen realm, two battle reports; victory also on an emulated phone. No errors.
- **Put right:** (1) a battle report wrote "×1.7/3", now "×3 (57%)" like the army bar: three companies at 57% strength; (2) the "Upkeep unpaid" sign lay over the head of open windows and stayed after the match and for a fallen realm; (3) after the end the overview still asked for actions and announced the next season, and the clock said "Day 57" of 56; (4) the number of waiting offers broke the row of tabs in two; (5) who holds a captured lord stands before the ransom.

### D-327 (2026-12-31): A test that plays in a real browser
- **Decision** (point 1 of the second code review, approved by the user): `tests/browser/play.browser.js` starts a match, opens every window, builds, raises levies, marches, saves and loads on a PC, and opens the main sheets on an emulated phone. Any error on the page or missing file fails it. It is a job of its own in CI, beside the other checks.
- **Dependency:** Playwright, exact version in `package.json`, for this test only. `npm test` and the game need no packages.
- **Why:** 13 files of the interface were never loaded by a test, and a button that lies under a window looks fine to the others.

### D-328 (2026-12-31): Sounds are tried on a page of their own first
- **Trial, not in the game:** `docs/wireframes/sounds/` plays sounds for eight occasions (ten sounds: battles and provinces have one for good and one for bad news), made in code by `synth.js` (horn, bells, lute, recorder, drum, hammer). No recordings, no licences, no package. The user listens and marks what to keep.
- **Checked by measuring only:** pitch within 2 cents, no clipping, no clicks from cut-off notes, loudness by occasion. How they sound is the user's call. Sound stays out of scope for v1 until the user decides otherwise.
- **First verdict (2027-01-01):** seven kept as they are: battle won, battle lost, province lost, building finished, new season, order, end of the match. Three made anew and waiting for a verdict: under attack is an alarm bell instead of a war horn, a captured province is a horn fanfare instead of bells, an offer is a messenger's hooves and a soft horn, because the lute was marked "sound like a message on a phone" (read as what was wrong with it).
- **Second verdict (2027-01-01):** all ten kept. They are still not in the game: the user decides that separately.

### D-329 (2026-12-31): Spears weaken a charge by their share; a Trading Post worth building; Reckless does something
- **Why:** findings 2, 4 and 5 of `docs/reviews/player-decisions-2026-12-31.md`, approved by the user.
- **Charge:** enemy spearmen take a part off it as big as their share of the units (`spearChargeStopShare` 1.0 in `units.json`), instead of cancelling it whole from a quarter of spears on. Value destroyed for value lost of Knights against an army with 35% spears: 0.57 (was 0.51), with 20%: 0.68 (0.59); against none 0.90 and against spears alone 0.37, as before. The gain is small: Knights stay a poor choice against spears. The forecast says how much the spearmen take off.
- **Trading Post:** +20% gold per level (was 5%), no upkeep (was 0.1 gold and 0.2 timber), 30% less carriage loss per level (was 15%, the limit of 60% stays). It pays back in about 205 h in the best eighth of the provinces and 515 h in the middle one (Market Town: 76 and 113 h), so it is a second gold building for rich provinces.
- **Reckless:** +20% damage dealt, +10% taken (was 15% each, which cancelled out): 1.15 times as good a trade, close to Brave (1.12).
- **Checked:** all 41 combat targets and the season, siege and commander targets hold, none was changed. See the next points for the bot matches.
- **Bot matches** (12 Swift, seeds 1 to 12, against the same seeds in D-314): no refused order, no crash, 3 of 5 targets, as usual with 12. France wins 4, seven realms never win. Battles 151 (153), conquests between realms 58 (65), realms wiped out per match 1.8 (2.3).
- **Bots don't use either change.** In three of these matches not one Trading Post stands at the end, and two Knights in all. The Trading Post has a plain reason: bots build only the categories `economy`, `stability` and `logistics` (`bot_personalities.json`, `builder`), and it is in `trade`, so they never could, whatever its numbers. The review's "not one in 603 provinces" therefore said nothing about its worth; its other argument, upkeep that eats the gain, holds. Letting bots build it changes the balance: left to the user.

### D-330 (2027-01-01): Bots may build Trading Posts
- **Why:** D-329 made the Trading Post worth building, but bots could never build it: its category was missing in `builder.categories` (`bot_personalities.json`). Approved by the user.
- **Decision:** the category `trade` is added. The usual rule decides where: only if it repays its cost within `maxPaybackHours` (225 h), which at the start holds in 23 of the 163 provinces realms own.
- **Ports stay as they were,** though they are in the same category: the builder's payback for one is 1,300 h at best, because it doesn't count harbour dues. They come from `bots/merchant.js`, as before. Four matches with Ports left out of the category gave the same recorded figures as with it.
- **Tried before** (4 Swift matches, same seeds, with and without): 42 of about 200 provinces had a Trading Post at the end (0 before), 14 of them level 2; 23 Ports in both; slots used 73% (70%).
- **Side effect:** the advisor and the steward think like the bots, so they may name or build Trading Posts for the player too.
- **Short check** (12 Swift matches, seeds 1 to 12, commit 224d36d, against the same seeds in D-329): no crash, no refused order, 3 of 5 targets, as usual with 12. Means per match: battles 149 (151), conquests between realms 57 (58), realms wiped out 2.0 (1.8). France is on the winning side in 1 (4), Bohemia most often (4), six realms never win (7). The Welfs are wiped out in 3 of 12, Bulgaria in 5. Too few matches to judge who wins: the full run in the night of 1 January does.

### D-331 (2027-01-01): Bots look ahead, and the last Winter is the end
- **Why:** findings 2 and 3 of `docs/reviews/bots-as-opponents-2027-01-01.md`, approved by the user. In open battles between realms the side that arrived lost 380 of 574, and in the match's last Winter bots rested for a Spring that never comes.
- **Causes, looked up battle by battle** (4 Swift matches, 172 lost battles): in about 50 the enemy was seen coming the other way on the same road, but bots only ever looked at towns; 58 were landings; in 9 the danger on the way to a border fort was known, but such armies were left out when others turn back.
- **Decision, foresight** (`bots/caution.js`, `bots/general.js`): an enemy coming the other way on the road an army is on or takes first counts like one in the next town. Armies on their way to a fort turn back too. Abroad, without own land next door, they make for the nearest own province. A landing must be a match for the enemies seen next door as well, and ships turn back (`RedirectVoyage`) if the coast is lost meanwhile.
- **Decision, the last season** (`lastSeason`, `resting`, `nextRest`, `inTime`, `warSeason` in `bots/campaign.js`): it is no season of rest. Bots may declare war until `war.daysAhead` before the end, call levies for a war and keep them, stay at a siege that ends in time, and take the losses that they would otherwise spare their men for. In every season they begin only what can be finished before the match ends. Earlier Winters are as before.
- **No new number.** Tried and dropped: a landing must match half (or 30%) of what the realm *may* have, unseen. At 50% landings against realms all but stopped (47 orders a match, then 4) and conquests between realms fell from 61 to 46; at 30% landings still lost 13 of 16.
- **Measured** (same 4 seeds, before and after, means per match): lost by the arriving side 43 and 38; marches to take land lose 5 of 25 open battles (12 of 31); conquests between realms 61 and 66. In the last week: open battles 2.8 and 10.2, sieges begun 1.5 and 9, conquests between realms 0.8 and 8, wars declared 0 and 1.
- **Still open:** landings go on losing most of their open battles (44 of 55), because nobody sees what waits behind a coast. They stay as they are: about three in ten took their target in the review.
- **Short check** (12 Swift matches, seeds 1 to 12, commit 8c2b7cf, against the same seeds in D-330; medians per match): no crash, no refused order, 3 of 5 targets, as usual with 12. Provinces changing hands between realms 66 (59), battles 142 (147), wars declared 44 (39), realms wiped out 3 (2). The Almohads are on the winning side in 5 (1), the Empire in 4 (0), France in 3 (1), Hungary in 1 (3); nine realms never win (6). Who wins has shifted; whether that lasts only the full run in the night of 1 January can tell. This change is meant to be in it.

### D-332 (2027-01-01): Realms with little honour sometimes betray an ally
- **Why:** finding 4 of `docs/reviews/bots-as-opponents-2027-01-01.md`: the design says so (§18), but no bot ever left an alliance. Approved by the user.
- **Decision** (`betray` in `bots/diplomat.js`, numbers in `bot_personalities.json` `betrayal`): once a day a bot with honor of at most 0.5 looks for an ally whose enemies are at least 1.3 times as strong as it. One roll per such ally in 7 days, with a chance of 0.25 × (1 − honor). It gives the usual notice of 24 hours, and pays with trust and morale where that breaks its oath.
- **Limits:** not in the first 7 days, nor within 4 days of joining, nor while its own side leads, nor when fewer than 4 days would be left after notice and truce. It takes none of those it left as an ally for 14 days.
- **Only real bots do it:** the steward and the advisor use the same code, but never betray in a player's name.
- **Tried:** twice the chance gave 19 betrayals in 4 matches, up to three by one realm. Too many for "sometimes".
- **Who, in 1200 on All Europe:** Venice, Genoa, Sicily, Novgorod, Denmark, Norway and Sweden.
- **Measured** (4 Swift matches, seeds 1 to 4): 12 betrayals, 3 a match, one of them breaking an oath. Battles and conquests in all about as before.
- **Short check** (12 Swift matches, seeds 1 to 12, against the same seeds in D-331; medians per match): no crash, no refused order, 3 of 5 targets, as usual with 12. Provinces changing hands between realms 66 (66), battles 134 (142), wars declared 46 (44), realms wiped out 2 (3). France is on the winning side in 6 (3), the Almohads in 1 (5): who wins swings too much to judge by 12 matches; the full run will tell.

### D-333 (2027-01-01): Line of sight, proposed
- `docs/SIGHT_PROPOSAL.md`, after a playtest note of the user: sight in kilometres for every army, fleet, town and fort in place of whole provinces, and turning away from a stronger enemy in sight. **Not decided, nothing built.**

### D-334 (2027-01-01): Line of sight in kilometres
- **Why:** the user's playtest note: as Sicily one saw as far as Romagna. Sight went by whole provinces, and a castle in the mountains added one more. Approved as in `docs/SIGHT_PROPOSAL.md`, with circles on the map and the distances proposed there.
- **Decision:** every town, army, fleet and manned fort sees a distance as the crow flies (GDD §5a). Inner half: counted; beyond: small, medium or large. Light cavalry counts as far as it sees. High ground sees a quarter further; forest, marsh and mountains hide an army from half the distance. Own and allied land stays open.
- **Towns:** what is inside one shows only to an army in its province from which the town lies in the counting circle, or to an agent. Before, an army anywhere in the province was enough.
- **At sea** (replaced the same day by D-336): in home waters (zones on own or allied coasts) every ship is still seen. Ports lie 194 km from the middle of their sea (median), so by distance alone a coast would no longer see who blockades it. Elsewhere fleets see 150 km.
- **Code:** `engine/vision.js`; `engine/places.js` finds where things stand on the same lines the map draws (`engine/ways.js`, moved there from the UI). `visibleState` hands out the circles (`eyes`). The state is unchanged: no migration.
- **Sieges on a coast** are seen from the sea, in the waters a realm has news from. Trade goes through independent harbours unless they are besieged; not knowing, bots and players would offer trades the engine refuses (found in 12 matches).
- **On the map:** `ui/map/fogLayer.js`, a canvas between the base map and the armies, so the base map isn't redrawn while circles move with marching armies.
- **New trait** Keen-eyed: his army sees 30% further.
- **The small map in the corner** still darkens whole provinces.

### D-335 (2027-01-01): Armies turn away before a much stronger enemy arrives
- **Decision:** the order "Retreat to … if a stronger army attacks" is also carried out when such an enemy is seen coming: the hostile armies heading for the army's town, or towards it on its road, together at least 1.5 times as strong (`vision.fallBackBefore`, by unit value) as the army and whoever would fight beside it: friends in that town or there before the enemy, and its garrison. Checked every hour. Off until the player gives the order; bots give it themselves.
- **Fair:** it counts only what the realm sees. An army seen from afar is taken for the smallest of its size, so it may stay too long, never leave for nothing.
- **An ordinary march,** not a retreat after a battle: it can be caught. It takes neither the road the enemy comes on nor one to or through a town where another enemy in sight is or arrives next, and stays if there is no other. In a border fort it stays too; the forecast on contact decides there.
- **Checked:** 12 Swift matches on All Europe with the last version of this rule (no crash, 2 refused trades). Armies turn away for a stronger enemy 98 times a match, and only 4 of those within 6 hours of the last time (290 and 118 before friends and garrisons counted). Conquests between realms 77 a match (73 before).

### D-336 (2027-01-01): Line of sight at sea
- **Why:** the user saw port icons half grey: the fog covered land only. Asked for sight at sea like on land, with a distance for shores. Approved: 100 km.
- **Decision:** ships are seen within 100 km of any shore of a realm or its allies (`vision.shore`), measured from the whole shore, and within the circles of fleets and towns. No more "every ship in home waters".
- **Why 100:** as far as a town without a castle. At the start a realm's shores see the middle of 41% of its own seas, where fleets wait (75 km: 28%, 150 km: 62%, which is as far as a ship sees).
- **Always seen:** hostile ships that close one's Port, plunder one's coast or bar a strait of one's land (`harmsCoast`). Without it one would suffer without knowing from whom, and marches over a strait would be refused without a reason.
- **Unchanged:** the news of a sea (`seaSeen`: closed Ports, passing goods, sieges on its coasts) still comes from every sea one's land touches or one's ships are in. `seaWatched` lists the seas whose middle lies in sight.
- **On the map:** the sea is dark and hatched, lighter than land so that routes and names stay readable, with a light band along the shores. A port icon is dark or light as a whole, as the sea there is.
- **Speed:** marching armies redraw the fog as fast as before (15 to 18 ms in a browser without graphics card); after a move of the map 42 ms (30 before).
- **Checked:** 12 Swift matches on All Europe against the same seeds without it: no crash, 2 refused trades (as before). Landings 165 a match (175), sea battles 11.4 (10.5), fleets sunk 1.4 (1.6), raids on goods 317 (339), conquests between realms 71 (77), realms wiped out 2.1 (2.2). The Welfs fell in 4 matches (4), France was on the winning side in 4 (4). Nothing in it stands out; 12 matches show no small differences.

### D-337 (2027-01-01): Fewer peace offers, no war without a target, and word of which allies will come
- **Why:** findings 5, 6 and 9 of `docs/reviews/bots-as-opponents-2027-01-01.md`. The user approved these three.
- **Peace offers:** after a refusal a bot waits `peace.againAfterDays` (2) as before; each further refusal by the same realm doubles that (2, 4, 8 days). It starts anew when a province changes hands between the two sides. How readily bots accept is unchanged: that is balance.
- **War:** a bot declares war only if one of its armies could set out at once for a province of that realm, judged like any attack (`appraise`), as if the war had begun. It takes the best prize of those. War against a side that is winning (coalition.js) is left as it was: there the aim is to stop it, not to take land.
- **Allies:** the Diplomacy page says beside "Call to arms" whether a bot ally will probably come, may come or will probably stay out, and why. The rule itself is unchanged. It moved to `bots/calls.js`, and the player host works the forecast out from the player's view (`callForecasts`, sent with the view like `lastSeen`), so it can be wrong where the ally knows more (its empty coffers, its own sight). Within `calls.unsure` (0.1) of the line it says "may or may not". A second formula beside the real one would drift away from it, and the UI itself never loads bot code (tested).
- **Checked:** 12 Swift matches on All Europe against the same seeds before (D-336): no crash, 1 refused trade (2).
  - Forecast: of 174 calls where it was sure, the ally did as told in 171. Of 85 "may or may not", 24 came.
  - Wars declared by bots: 17.2 a match (20.9). Those that took nothing: 33% (40%), and those without even a siege: 9% (16%). Conquests between realms 67 a match (71), peace made 14.5 (18).
  - Peace offers: 139 a match (170), pairs with eight or more 5.6 (8.7). Repeats after the shortest wait with no land taken in between fell from 772 to 342. It is less than hoped, because in most wars land keeps changing hands, and that starts the wait anew.

### D-338 (2027-01-01): Bots save for an engine on the way to a strong castle
- **Why:** finding 7 of `docs/reviews/bots-as-opponents-2027-01-01.md`: hardly any siege engines. Approved for castles of level 3 and 4; small ones fall soon enough to hunger or a storm.
- **Measured first** (4 matches): at the start of a siege against another realm's strong castle only 16% had the price of a ram and the 200 gold bots keep back, after about 20 hours of marching in which they could have saved it. 31% had neither a commander nor two Men-at-Arms, without whom no engine could be built.
- **Decision** (`bots/siegeTrain.js`, `sieges.trainFromFort`): while an army marches to such a castle, the price of the first engine is put aside, so that nobody else in the realm spends it. There, nothing is kept back as long as income covers upkeep.
- **Saving alone did nothing** (36 rams ordered in 4 matches, 37 before): the crew was missing. Training Men-at-Arms for it and sending commanders there first gave 65. D-339 then removed the need for a crew, and this workaround with it.
- **Left alone:** trebuchets: bots raise the Siege Workshop only to the level of the ram.
- **Why engines stay rare:** most sieges of strong castles are broken off within 10 to 15 hours, because a stronger army comes to relieve them or the besiegers are needed at home. A ram alone takes longer than that to breach a Stone Keep.

### D-339 (2027-01-01): Any army at a siege can build engines
- **Why:** the user asked why a commander or two Men-at-Arms were needed (D-039, D-124). No reason was ever written down. The know-how is the Siege Workshop, and the rule was the biggest obstacle for bots and one more thing for players to remember.
- **Decision:** the requirement is gone, for players and bots (`siegeOnSite.crewUnit` and `crewCompanies` removed). The Siege Workshop, price, time and queue stay as they were. A commander with the Siege Engineer trait still builds 40% faster.
- **Checked:** 12 Swift matches on All Europe with D-338 and D-339 against the same seeds before (D-337): no crash, 2 refused trades (1).
  - Rams ordered 16.8 a match (8.8), finished 12.4 (6.8). Castles of level 3 or 4 taken with engines 4.1 (2.7) of 19.1 taken in all (17.3).
  - Conquests between realms 69 a match (67), realms wiped out 1.9 (2.3).
  - The Welfs fell in 5 matches (5) and lost 50 provinces in all (52), 2 of them to besiegers with engines (2). France was on the winning side in 2 (2).

### D-340 (2027-01-01): Border and coastal forts closer to the border, and lookouts even when empty
- **Why:** the user found them too far from the border to see much beyond it, and empty forts not worth their price. They asked for both, and that forts facing each other and port icons don't overlap.
- **Place:** at 46% of the marching time between two towns instead of 40% (`borderForts.position`; the border is at 50%). On All Europe the median distance to the border falls from 19 km to 7. On a coast road that is the point where armies sent to a port stand anyway.
- **Saves:** a fort that stands keeps its old place, because armies may stand in it or be on their way there. New ones get the new place.
- **Sight:** a fort sees 120 km (`vision.fort`, more on high ground) for its owner and his allies, also with nobody in it. Everything else still needs an army in it: holding the enemy up, defence, and news of the seas beyond.
- **Drawing:** it stays on its own province's land and clear of port icons and other forts; where the road is too short for that, it steps beside the road. An army still goes to the point on the road. Checked with every possible fort built at once (1,011) at normal zoom: no two forts facing each other and no fort and port icon touch (57 of 443 pairs and 109 forts before). Zoomed far out a few still do.
- **Bots** still build forts only where an army is at hand to man them.
- **Checked** with 12 Swift matches against the 12 before it: no crash, 1 refused order (2 before), and nothing shifted beyond chance: provinces taken from realms 54 per match (52 before), realms wiped out 22 in all (23), the Welfs in 5 (7), Bulgaria in 6 (6). Twelve matches can't show small differences.

### D-341 (2027-01-01): A red dot marks the exact point of an army on its way; the fog without lines
- **The dot:** the user found that the figurine hides the route. An army on a road now fades towards its feet, its base is pale, its arms and number stand a little higher, and a red dot with a pale rim marks the exact point. Ships under way, fleets and hired ones, float a little above their route with the same dot on it. In towns and ports nothing changes. Marks seen from afar (shields) have the dot too.
- **The fog:** the user found the slanted lines over dark land and sea needless now that circles of light show what is seen. They are gone from the normal map. In the coloured map modes (morale, supply, income …) the lines stay: there the fog has no shade, because a darker colour would read as another value, so the lines are the only sign of what is out of sight.

### D-342 (2027-01-01): A lower army panel
- **Why:** the user found the army panel too tall, with much empty space at the top, unit names that say little, and sentences on losses and recovery that an icon could tell.
- **What changed:** on a PC the panel of an army of four is 192 px high instead of 310. One head line with name, size and what it does. Unit cards are pictures alone; the name is in the tooltip, as are all the unit's numbers. The line of the commander is gone: his card stands first as before, or an empty place with the penalty for having none; a click on either chooses. Pack horses and the forced march take one line, the commands have their words beside the icons.
- **Signs in the head** tell the rest in their tooltips: what it loses a day (red), recovery (green, with the days, or struck through when it can't recover), just off the ships, how long the land feeds it, raiding, its orders at forts and for a retreat, and honours. The number of a warning stays in plain sight, as D-287 asks. Cancelling a retreat order is under Orders.
- Fleets have the same cards. The phone keeps its taller buttons; its cards and signs are the same.

### D-343 (2027-01-02): Full bot matches with line of sight, calmer diplomacy and siege engines
- **What was measured:** 100 Swift and 100 Classic matches on All Europe, 12 Swift on the smaller map, with commit faeca82 (D-314, D-329 to D-339). Not in it: the forts closer to the border (D-340, a rule, checked with 12 matches). The report is `docs/maps/europe_full/1200-bots.md` (Classic). Compared with D-313.
- **Targets:** 3 of 5 at both paces (5 of 5 before), no crash. Two are missed narrowly: France is on the winning side in 27 of 100 at Swift (2.05 times its fair share, limit 2), the Empire in 26 at Classic (2.07 times). And bots gave 66 orders at Swift and 15 at Classic that were refused.
- **The refused orders** are trades nearly without exception: "no open route". Played again in four matches (27 refusals): each time the route ran through the harbour of Navarre, which was under siege where the bot couldn't see it. Harmless, but the offer is made again every day, and a player would meet the same refusal without the reason.
- **Course:** Swift, mean per match: battles 147 (151), conquests between realms 69 (57), wars 40 (37), revolts 7 (7). Classic: 57 (52), 23 (19), 25 (27), 2 (2). The side that leads on day 28 wins 51 of 100 at Swift, 64 at Classic.
- **France and the Empire:** the pair is strong, not France alone. At Swift they end as allies in 40 matches and win 18 of these; in the other 60 France wins 9 and the Empire 8, about a fair share (13%). At Classic: 10 of 34 together, 13 and 16 of 66 apart. They like each other by 2 in the scenario (`affinities`), the strongest liking France has.
- **The Welfs** are wiped out in 35 of 100 at Swift (25 before) and 12 at Classic (1). Their land goes mostly to France and the Empire at Swift, to England at Classic. At Swift they fall in 22 of the 40 matches where France and the Empire end as allies, in 13 of the other 60. Westphalia's fort (D-314) didn't save them.
- **Others:** Bulgaria falls in 23 at Swift (17) and 6 at Classic (3), mostly to Byzantium. The Almohads win least, 5 at Swift and 2 at Classic, but fall only once in 200 matches and keep their size: they are safe and join weak sides.
- **The strongest side** holds more than 12, 14 and 16% of all victory points on day 28 in 92, 53 and 8 of 100 matches at Swift, in 86, 24 and 0 at Classic (for finding 1 of the bot review).
- **Smaller map:** no crash, no refused order; France wins 9 of 12 (11), Bulgaria none. Left alone (D-238).
- **Not changed:** the balance. The user decides.

### D-344 (2027-01-02): Sounds in the game
- **Decision:** the ten sounds of D-328 are in the game, approved by the user. They are made in code (`ui/sound/synth.js`), no recordings and no package. Music stays out.
- **What is heard:** only the player's own affairs: an attack on his land, army or fleet (battle, siege, raid, landing, a declaration of war), a battle won or lost, a province taken or lost, a building or a stage of the Great Work finished, an offer or a call to arms, a new season, an order the engine accepted, and the end of the match. The list is in `ui/notifications/sounds.js`.
- **Never alone:** a sound hangs on a notice that is on screen too. Whoever plays without sound misses nothing.
- **No noise storms:** one sound at a time. Of several things at once the most pressing sounds: the end of the match, then an attack, then losses, then good news. A more pressing one breaks in, the others are dropped, not put off. The same sound rests 8 seconds, the knock for an order 3.
- **Switch and volume** in the menu, kept in the browser: on and medium at the start. Browsers allow sound only after the first click or key on the page. With the sounds off nothing is made.
- **Speed:** working out all ten takes one to two seconds, so a worker does it after that first click (`ui/sound/worker.js`). Where no worker may run the page does it itself, one sound after the other. Until then, or where a browser has no sound, the game is silent.

### D-345 (2027-01-02): The map function split into parts
- **Why:** `mountMap` in `ui/map/mapView.js` had grown to 729 lines (point 2 of the second code review). All its jobs shared the same variables, so a change to one could break another.
- **What it is now:** 134 lines that make the parts and connect them. The parts: `mapCamera.js` (every way of moving the map), `showPlace.js`, `provinceColours.js`, `seatDots.js`, `zoomDetail.js` (what the land shows at each zoom), `mapMarks.js`, `aim.js` (what is selected, and what an order would mean at a point), `lassoTool.js`, `carry.js` and `pointer.js` (who a press belongs to). Each keeps its own state; the others only ask it.
- **Nothing changes for the player.** Checked by playing the same input on the old and the new map, in the middle of a war: 138 steps with mouse, touch, wheel and keys on PC and phone; every drawing, the fog and every answer of the map were identical. Three faults planted on purpose were all noticed. The time of a redraw, an update and a mouse move is the same.
- **Tests:** `tests/ui/mapAim.test.js` covers aiming and dragging on their own, which was not possible before.

### D-346 (2027-01-02): Merchants bring word of closed harbours
- **Why:** nearly all orders refused in the full run (D-343) were trades with "no open route": the way ran through an independent harbour, mostly Navarre, that was under siege where the realm couldn't see it. Bots offered the same trade again every day, and a player was refused without being told why.
- **Rule:** every realm knows which independent harbours take no goods now, near or far (`harboursShut` in `visibleState`). It counts for trade routes alone: the map shows no siege there, and nobody learns who besieges the town.
- **The reason:** a refusal, the Trade page and a suspended contract name what is in the way for now: towns under siege, and Ports closed by ships (`routeHindrance`, `engine/trade.js`). Where there would be no way even without them, the rule is told as before.
- **No change** to the state, saves or balance numbers.
- **Checked** with 12 Swift matches on All Europe: no crash, and no trade refused for want of a route (2 in the same seeds of the last full run, 18 in an earlier check). One order was refused: a partner no longer had the goods. Trades agreed: 91 a match (85). Everything else differs no more than 12 matches do by chance.

### D-347 (2027-01-02): What the game is for
- **Decided by the user:** a hobby that may earn something back over time. A reasonable monthly income isn't expected. If a few hundred euros a month come in, the game may grow (scenarios, perhaps paid packs, multiplayer).
- **No cash grab from the beginning.** This goes beyond "no pay-to-win" (GDD §23.6).
- **Still a proposal, not decided:** the price, the free web demo, when packs may be sold and the income marks for expanding (`docs/RELEASE_PLAN.md` §3).

### D-348 (2027-01-02): Version number, "What's new" and saves as files
- **Approved by the user:** the first package for players from outside. Rules, bots and balance are untouched, and the state has no new shape.
- **Version:** `ui/releases.js` lists the versions, newest first, with a few sentences for players; the first entry is the version that runs. It starts at 0.9.0: 0.x are test versions, 1.0.0 is the release. It shows in the menu, on the start screen, in the message when something breaks, and is written into save files. Add an entry whenever a new version goes public.
- **"What's new"** is a browser dialog (`ui/panels/whatsNew.js`), because it opens over the start screen and the match alike. The start screen marks it "New" until it is opened, but not for someone without saves.
- **Save files** (`storage/saveFile.js`): JSON packed with gzip (48 battles: 2.2 MB of text, a file of 0.3 MB), ending in `.crowns`. The menu writes the running match, also where the browser can't keep saves; the start screen writes any save and loads files. A loaded file becomes a match of its own and never writes over a save.
- **A file is never trusted:** its size is limited, also unpacked; text that could be HTML is refused; what the list shows is worked out from the state. Old files go through the same migrations as saves.
- **Known and accepted:** someone who unpacks a file can read what the fog hides, and change a match. That harms nobody in single-player. Multiplayer must never accept such a file.

### D-349 (2027-01-02): "Send feedback" copies, it sends nothing
- **Decided by the user:** the button starts with "Copy" only. A way to open the text as an email follows once there is an address for the game (not the developer's private one).
- **What the text holds:** the player's words, the version, scenario, realm, day, provinces, victory points, settings, size of the screen, the browser, and the error if the window was opened from an error message. Nothing about the person. The window shows all of it before it is copied. `ui/feedback.js` makes it, `ui/panels/feedback.js` is the window.
- The match waits while the window is open and goes on afterwards, unless it was paused before. What was written stays until the page is left.
- The seed isn't in it: with the seed a match could be read ahead, so outside the debug tools the page doesn't know it. Whoever wants to show a match sends a save file.
- **No service, no stored data:** so no privacy page is needed for this. That changes with a form or automatic error reports.
