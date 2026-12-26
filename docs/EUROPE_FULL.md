# The whole of Europe: a study with a playable draft

**Status 2026-12-26 (D-215): way B of §4 is chosen, and the work has begun.** Step 1, history: done, with
[terrain, resources and forts](reviews/europe_full-1200-terrain.md) (D-216). Next: 2 links and sea, 3 balance, 4 finish.
Numbers in §2 and §3 are from the draft of 2026-12-23, before ships, new prices, faster marches and wary bots.

2026-12-23. The question: can the map cover Europe from Portugal to Italy, Sweden and Kievan Rus? **Yes.** A first draft
is in the game: *New game → Scenario → "All Europe, 1200 (draft)"*. Data: `map/europe_full/`, tables and pictures:
[`docs/maps/europe_full/1200.md`](maps/europe_full/1200.md). Decision D-175. The current map is unchanged.

## 1. What is in the draft

| | Current map | Draft |
|---|---|---|
| Provinces | 73 | **173** (the same 73 and 100 new) |
| Links between them | 171 | 400 |
| Realms | 9 | **19** |
| Independent lands (owners) | 15 | 50 |
| Victory points | 144 | 320 |
| Area | Normandy to Constantinople | Lisbon to Vladimir, Sicily and Crete to Trondheim |

**New realms:** England (with Normandy, Anjou, Poitou and Gascony), Castile, Aragon, Portugal, the Almohads, Sicily, Sweden,
Novgorod, Kiev, Vladimir. Each has its ruler of 1200, an intro, a bot personality and, where history offers one, a famous
commander (William Marshal, Birger Brosa).
**Independent for now:** Scotland, Wales, three Irish lands, Brittany, Toulouse, Auvergne, Savoy, Navarre, León, the
Balearics, nine lands in Italy, Norway, Gotland, seven Finnish and Baltic lands, the smaller Rus principalities, the Cumans.

**Nothing new was needed in the rules.** The unit rosters for British, Iberian, Italian, Nordic, Rus and Middle Eastern
cultures, their names and landmarks were already in the data and see use for the first time.

## 2. Does it run?

| Check | Result |
|---|---|
| Validator, asymmetry rule (no realm self-sufficient) | passes; 6 warnings about long roads, §3 |
| Shared borders and links | 0 mismatches |
| Whole matches, every realm a bot | 20 at Swift pace, all to the end, no order refused. 3 of 5 balance targets met, see §3 |
| Computer time for a bot match | about 180 s against 80 s for the current map, so in step with the number of provinces |
| Emulated slow phone at the fastest speed | 60 frames a second still, 54 while dragging and zooming (59 on the current map); longest pause 80 ms (budget 100) |
| Loading on it | 1.4 s against 1.3 s |
| Size of a save at the end | about 1.2–1.4 MB against 0.7 MB |
| Download of the map | 0.7 MB (before compression) against 0.45 MB |

Not tried: a real phone, and a long game played by a person.

## 3. What is missing before it is a real map

1. **History: done on 2026-12-26** against web sources ([owners, wars and seats](reviews/europe_full-1200-history.md)); 8 seats and 5 owners are corrected (D-215).
   [Terrain, resources and forts](reviews/europe_full-1200-terrain.md) are reviewed and corrected too (D-216). Step 2, links and sea: [proposal](EUROPE_FULL_LINKS.md), waits for the user's yes.
2. **Balance.** Starts range from 2 provinces (Portugal, Venice) to 12 (England, the Empire, Byzantium). Kiev has 3 since D-215 (5 before). In the 20 bot games the Empire was on the
   winning side 13 times, 3.6 times its fair share (goal: at most 2; the current map has 1.96). The Welfs and Portugal never won; the Welfs often lost nearly
   everything. Kiev and Poland leave more than half of their building slots empty. Good signs: 20 different sets of alliances in 20 games, 51
   provinces change hands and 61 battles in a match.
3. **Long roads in the east.** Six links are 477–605 km, e.g. Don Steppe to Ryazan. At Classic pace such a march takes a week. More
   provinces there, or roads, would help; at Swift it is bearable.
4. **The sea.** Armies have no ships, so 28 dotted sea crossings stand in for them (6 on the current map) : Channel, Irish Sea, Messina, Gotland, Sardinia, Crete ….
   England, Sicily and Scandinavia feel this most. Goods do sail: the draft has 31 sea zones with lanes (D-185). Landings are a later stage of the naval layer.
5. **Few starting wars.** Only the two of the current map. France against England and Castile against the Almohads are marked as
   hostile, but nobody is at war on day 1. The history review found that this is right: both pairs were at peace in 1200.
6. **Alliances:** at most 4 realms (3 on the current map), a guess.
7. **Shapes** are coarser than on the current map, to stay fast. Names of small provinces collide when zoomed out.

## 4. How to go on: three ways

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
The provinces shared with `europe` are a copy: a correction there has to be made here as well.
