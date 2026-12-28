# All Europe: links and sea (step 2)

2026-12-26. **Built as described here, with the user's yes (D-217).** Written before building: "now" and "today" mean the map before. Status of the map: [EUROPE_FULL.md](EUROPE_FULL.md).

The draft has 28 dotted sea crossings, drawn before armies could cross on hired ships (D-198), and four very long
roads over land. (The validator lists six links over 450 km; two of those are sea crossings.)

## How a crossing and hired ships differ
| | Dotted crossing | Hired ships |
|---|---|---|
| Needs | nothing | a Port of your own or an ally's to board in (150 gold, 120 timber); Nordic and Baltic realms board on any coast |
| Costs | nothing | 15 gold per company, half for Nordic and Baltic realms |
| Speed | half marching speed, slower in Winter | usually two to five times as fast on the longer crossings |
| Can be stopped | by 3 hostile ships on guard | by hostile fleets, which sink part of the army |

## Sea crossings: keep 19, remove 9
**Rule:** a crossing stays where the water is at most about 60 km wide, or where it is the only one that holds an island
or a realm together. Everything else is a voyage. Water: the narrowest place between the two shapes on the map (0: they
touch). Hours: heavy infantry at Swift pace; for ships from Port to Port, boarding and landing included.

| Crossing | Water, km | Crossing, h | Ships, h | Proposal |
|---|---|---|---|---|
| Jutland – Zealand | 0 | 22 | 12 | keep (also on the current map); removed later (D-237) |
| Schleswig – Zealand | 0 | 23 | 9 | keep (also on the current map) |
| Constantinople – Nicaea | 0 | 13 | 8 | keep (also on the current map) |
| Pomerania – Rügen | 0 | 19 | 12 | keep (also on the current map) |
| Devon – Wales | 0 | 41 | 15 | keep |
| Lothian – Ulster | 0 | 35 | 36 | keep |
| Calabria – Sicily | 6 | 47 | 19 | keep |
| Scania – Zealand | 7 | 8 | 14 | keep (also on the current map) |
| Corsica – Sardinia | 14 | 50 | 18 | keep |
| Flanders – London | 33 | 27 | 16 | keep |
| Rügen – Zealand | 35 | 18 | 9 | keep (also on the current map); removed later (D-237) |
| Finland – Uppland | 39 | 48 | 14 | keep |
| Estonia – Tavastia | 51 | 49 | none: Tavastia has no coast | keep |
| Corsica – Tuscany | 53 | 44 | 11 | keep |
| Crete – Morea | 59 | 57 | 11 | keep |
| Gotland – Småland | 60 | 25 | 13 | keep |
| Leinster – Wales | 79 | 35 | 9 | keep: England's way to its Irish land |
| Normandy – Wessex | 98 | 30 | 10 | keep: holds England's two halves together |
| Mallorca – Valencia | 110 | 43 | 11 | keep: Mallorca's shortest link; the game needs one per province |
| Apulia – Dyrrhachium | 71 | 33 | 11 | **remove** |
| Gotland – Östergötland | 90 | 23 | 14 | **remove** |
| Jutland – Viken | 115 | 57 | 14 | **remove** |
| Spoleto – Zara | 122 | 29 | 10 | **remove** |
| Brittany – Devon | 143 | 51 | 12 | **remove** |
| Gotland – Livonia | 144 | 54 | 15 | **remove** |
| Catalonia – Mallorca | 168 | 39 | 11 | **remove** |
| Sardinia – Sicily | 284 | 66 | 16 | **remove** |
| Mallorca – Sardinia | 332 | 85 | 35 | **remove** |

Every province can still be reached without ships, and no realm loses the way between its own lands.

**Not recommended:** removing every crossing wider than 60 km. The game refuses a province without a neighbour, so
Mallorca would need a change to the rules. Computer realms build their first Port only for trade with an ally, so a
computer England without such an ally could not reach Normandy at all.

## Long roads over land
| Road | km | Now, h | Proposal |
|---|---|---|---|
| Don Steppe – Ryazan | 605 | 35 | **New province Yelets** between them: 212 km to Ryazan, 404 to the Don Steppe |
| Masovia – Turov | 537 | 56 | **New province Berestye** (Brest) between them: 276 km to Masovia, 266 to Turov |
| Galicia – Masovia | 519 | 42 | The same province: now over Volhynia and Berestye |
| Cumania – Great Plain | 490 | 28 | Leave: the way along the Danube, the same on the current map |

- **Berestye:** marsh, timber, river, Palisade (level 1). Independent, together with Galicia and Volhynia, which Roman
  Mstislavich united in 1199. I found no source that names its lord in 1200 itself.
- **Yelets:** steppe, grain, river, Palisade (level 1). Independent, together with Ryazan: named in 1146 or 1147 as a fort
  of the Ryazan princes, though firm evidence of the town is only from the late 14th century.
- The map grows from 173 to 175 provinces. No existing id changes. Draft saves from before stop loading, as after step 1.
- The next longest roads, 435 to 446 km (Savoy – Swabia, Ladoga – Tavastia, Lithuania – Masovia, Cumania – Podolia,
  Cumania – Galicia), stay.
- Neighbours change where the new land lies between: Galicia – Turov, Lithuania – Turov and Severia – Ryazan no longer
  touch; Lesser Poland and Volhynia now do.

## Tried on a copy
The shapes, roads and map check were run on a copy of the project with both new provinces: every border matches its link, and
the map check passes.

![The two new provinces, Berestye and Yelets](reviews/europe_full-new-provinces.png)

Eight Swift bot matches, seeds 1 to 4 each. This shows that nothing breaks; it is far too few to judge balance.

| | Map of today | With the whole proposal |
|---|---|---|
| Finished, orders refused | 4 of 4, none | 4 of 4, none |
| Orders to cross by ship, per match | 26 | 29 |
| Provinces taken, per match | 65 | 67 |
| England at the end (starts with 12) | 15 to 20 provinces | 15 to 19 provinces |
| Mallorca, Sardinia, Gotland | taken in every match | taken in every match |
