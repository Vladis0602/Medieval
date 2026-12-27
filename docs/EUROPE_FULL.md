# All Europe: how the second map came about

**Status 2026-12-26 (D-215): way B of §4 is chosen, and the work has begun.** Step 1, history: done, with
[terrain, resources and forts](reviews/europe_full-1200-terrain.md) (D-216). Step 2, [links and sea](EUROPE_FULL_LINKS.md): done (D-217). Step 3, balance: done (D-219, D-223), 5 of 5 targets in 24 Swift matches; the full runs come before merging. Step 4, finish: done (D-224); the map is no longer called a draft.
**Since 2026-12-27 it is the main map for development and testing (D-238).** Finished as a second map in D-224. What follows is the study of 2026-12-23, kept for its reasons. Numbers in §2 and §3 are from that draft unless a date says otherwise, before ships, new prices, faster marches and wary bots. For the map as it is: [`docs/maps/europe_full/1200.md`](maps/europe_full/1200.md).

2026-12-23. The question: can the map cover Europe from Portugal to Italy, Sweden and Kievan Rus? **Yes.** A first draft
is in the game: *New game → Scenario → "All Europe, 1200"*. Data: `map/europe_full/`, tables and pictures:
[`docs/maps/europe_full/1200.md`](maps/europe_full/1200.md). Decision D-175. The current map is unchanged.

## 1. What is on the map

| | Current map | All Europe |
|---|---|---|
| Provinces | 73 | **203** (the same 73 and 130 new) |
| Links between them | 171 | 455 |
| Realms | 9 | **30** |
| Independent lands (owners) | 15 | 38 |
| Victory points | 144 | 421 |
| Area | Normandy to Constantinople | Lisbon to Vladimir, Sicily and Crete to Trondheim |

**New realms:** England (with Normandy, Anjou, Poitou and Gascony), Castile, Aragon, Portugal, the Almohads, Sicily, Sweden,
Novgorod, Kiev, Vladimir. Each has its ruler of 1200, an intro, a bot personality and, where history offers one, a famous
commander (William Marshal, Birger Brosa).
**Playable since D-236:** Scotland and Norway. **Since D-240:** the Lombard League and Genoa. **Since D-242:** the Papal States, Galicia–Volhynia,
Chernigov, Serbia, Croatia, León and Bohemia.
**Independent for now:** Wales, three Irish lands, Brittany, Toulouse, Auvergne, Savoy, Navarre, the
Balearics, Tuscany and Sardinia, Gotland, seven Finnish and Baltic lands, the smaller Rus principalities, the Cumans.

**Nothing new was needed in the rules.** The unit rosters for British, Iberian, Italian, Nordic, Rus and Middle Eastern
cultures, their names and landmarks were already in the data and see use for the first time.

## 2. Does it run?

| Check | Result |
|---|---|
| Validator, asymmetry rule (no realm self-sufficient) | passes; 1 warning about a long road, §3 |
| Shared borders and links | 0 mismatches |
| Whole matches, every realm a bot | 20 at Swift pace, all to the end, no order refused. 3 of 5 balance targets met, see §3. Since D-223: 24 Swift matches, 5 of 5 |
| Computer time for a bot match | about 180 s against 80 s for the current map, so in step with the number of provinces |
| Emulated slow phone at the fastest speed | 60 frames a second still, 54 while dragging and zooming (59 on the current map); longest pause 80 ms (budget 100) |
| Loading on it | 1.4 s against 1.3 s |
| Size of a save at the end | about 1.2–1.4 MB against 0.7 MB |
| Download of the map | 0.7 MB (before compression) against 0.45 MB |

Not tried: a real phone, and a long game played by a person.

## 3. What was missing before it was a real map

1. **History: done on 2026-12-26** against web sources ([owners, wars and seats](reviews/europe_full-1200-history.md)); 8 seats and 5 owners are corrected (D-215).
   [Terrain, resources and forts](reviews/europe_full-1200-terrain.md) are reviewed and corrected too (D-216).
2. **Balance.** Starts range from 3 provinces (Venice) to 12 (England, Byzantium) since D-219; before, from 2 to 12. In the 20 bot games the Empire was on the
   winning side 13 times, 3.6 times its fair share (goal: at most 2; the current map has 1.96). The Welfs and Portugal never won; the Welfs often lost nearly
   everything. Kiev and Poland leave more than half of their building slots empty. Good signs: 20 different sets of alliances in 20 games, 51
   provinces change hands and 61 battles in a match.
3. **Long roads in the east: done** (D-217). Two new provinces, Berestye and Yelets, stand on the longest roads. One over 450 km is left,
   Cumania – Great Plain (490 km), as on the current map.
4. **The sea: done** (D-217, D-236). A dotted crossing has at most 50 km of open water; elsewhere armies hire ships. The Balearics, Crete and Gotland have no other way in.
5. **No starting wars** since 2026-12-27 (D-234); before that only the two of the current map. France against England and Castile against the Almohads are marked as
   hostile, but nobody is at war on day 1. The history review found that this is right: both pairs were at peace in 1200.
6. **Alliances:** at most 4 realms (3 on the current map), a guess.
7. **Shapes** are coarser than on the current map, to stay fast. Names when zoomed out: done (D-224).

## 4. How to go on: three ways (B was chosen and is done)

| | Work | For | Against |
|---|---|---|---|
| **A. Keep it as an experiment** | none | Try it, collect what bothers you | Stays a draft |
| **B. Finish it as a second map** *(recommended)* | about 4 sessions: history review, balance and starting wars, east and sea links, 100 bot games | The small map stays the good first game; the big one is for long matches | Two maps to balance after every rule change |
| **C. Replace the current map** | as B, and all saves, tests and reports move | One map | Matches with 19 realms are long for a first game, and slow phones have less in reserve |

Between A and B: single regions as scenarios of their own (Iberia, the British Isles, Rus) are cut from this data cheaply. That is
the plan of GDD §23.4.

## 5. Working on it

The usual steps (CLAUDE.md, "Map data rules"), with `europe_full` instead of `europe`: `import_coast.py`, `import_regions.py`,
`build_shapes.py`, then `validate_map.py` and `build_docs.py`. The shapes editor opens it too.
`europe` is a cut-out of this map (D-239): after a change here run `python3 tools/cut_map.py`. Tarnovo, Thessalonica and Croatia
are smaller here, because Lovech, Prosek and the Quarnero islands are provinces of their own (D-219).
