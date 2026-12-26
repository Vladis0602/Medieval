# Fairer starts, Venice and sea routes (proposal)

2026-12-26, from the user's three wishes. **Built: Bulgaria as a playable realm (D-218), the provinces of section 1 and Venice (D-219).** Section 3a, routes and icons, is built too (D-220). Section 3b, coastal forts, is built with one change (D-222): a fort works only while an army stands **in** it, like a border fort, not while one is anywhere in the province, because armies can now march down to the shore (D-221).
Provinces change on the All Europe map only; sea routes and coastal forts would come to both maps.

## 1. Starting provinces
40 Swift bot matches say that it matters:

| Realms that start with | Average wins of 40 |
|---|---|
| 2–4 provinces (Portugal, Venice, Kiev, Aragon, Bulgaria, Castile) | 4.3 |
| 5–7 (nine realms) | 8.7 |
| 11–12 (Hungary, Byzantium, England, the Empire) | 11 |

**Several small realms do have several historical lands packed into one province.** Kiev's three are the clearest case:
59,000 km² on average, twice the map's median of 31,000.

| Realm | Now | Then | New province, split from | Why |
|---|---|---|---|---|
| Kiev | 3 | 5 | Ovruch, Torchesk (both from Kiev, 81,000 km²) | Ovruch was Rurik's own seat; Torchesk belonged to his son Rostislav from 1195 |
| Portugal | 2 | 4 | Minho with Braga (from Coimbra), Évora (from Lisbon) | Braga was the seat of the archbishops *; Évora the only strong place Portugal kept south of the Tagus in 1191. *(Corrected when building: the northern province was named Coimbra already)* |
| Venice | 2 | 3 | Quarnero: Krk, Cres and Rab (from Hungary's Croatia) | see section 2 |
| Castile | 4 | 5 | Segovia (from Old Castile, 58,000 km²) | a town with its own large territory since 1088 |
| Aragon | 4 | 5 | Lleida & Tortosa (from Catalonia) | conquered in 1148–49, with a law of their own * |
| Bulgaria | 4 | 5 | Lovech (from Tarnovo) | fortress that withstood Byzantium in 1187, before the truce |
| The Empire | 12 | 10 | none: Bohemia and Moravia become independent | Ottokar was a king of his own since 1198, though on Philip's side in 1200. He is a commander of the Empire today and would need a replacement |
| Byzantium | 12 | 12, but smaller | Prosek (from Thessalonica), independent | Dobromir Chrysos ruled Prosek and Strumica on his own until 1202 |

\* From general knowledge; the search found no source for it.

- **England (12) and Hungary (11) stay.** England wins less than its share. Hungary wins 14 of 40: watch it.
- Result: nobody starts with fewer than 3, most have 4 to 7. The map grows from 175 to 184 provinces. No existing id changes.
- Full equality isn't the aim: a small and a large start should play differently, but each should have a chance.
- Poland (5 provinces, 18 wins of 40) shows that the count isn't everything. The other balance changes of step 3 still come after this.
- Draft saves stop loading once more.

## 2. Venice as a playable merchant republic
- **Its holdings:** besides the lagoon and the Istrian towns, Venice had a hold on the Quarnero islands: the counts of Krk were its
  vassals since 1118, and Venetian families held Cres and Rab. The sources disagree on the dates. On our map Krk and Cres
  count as Hungary's.
- **Not Venetian in 1200:** Zara (lost in 1183, retaken in 1202), Ragusa (Byzantine until 1204–05), Crete and the Greek islands (after 1204).
- **Feasible:** yes, with 3 provinces. It already has the largest treasury (3,500 gold) and earns harbour dues from every ally it trades with.
- **Proposed start:** a Port and a Shipyard in Venice, so that trade begins on day 1. Scenarios can't yet give one realm its own
  starting buildings; that is a small addition to the scenario format. No new rules for "republics".
- **On the current map** it could be playable at once with its two provinces: it wins 27 of 100 bot matches there. New provinces there would
  break saves and need the 200 full matches again, so I'd leave that map's land alone.

## 3. Sea routes, port icons, coastal forts
**What Ports do for armies today** (own and allied Ports count the same):

| | In an own or allied Port | Elsewhere |
|---|---|---|
| Boarding | 6 h | not possible (Nordic and Baltic realms: any coast where they stand) |
| Landing | 4 h | 12 h on an open shore (6 h for Nordic and Baltic realms) |
| After landing | in order | 12 h at half damage (75% for Nordic and Baltic realms) |

Hours of boarding, landing and disorder are divided by the pace: at Swift by 5. A Port blockaded by 3 hostile ships lets nobody out.
So the advantage is there, but the map hardly shows it.

**3a. Routes and icons (display only).** Sketch on the current map:

![Sketch: solid lanes between seas, dashed lines to every coast, port icons on the shore](reviews/sea-routes-sketch.png)

- Solid lines between the seas, dashed lines from each sea to every province on it, and a port icon where a line meets the shore.
- The icon tells the state: outline (no Port), filled (Port), red (blockaded). Tapping it opens the province.
- Ships and armies at sea move along these lines, so what you see is the way they take.
- A straight clear line exists for 36 of 38 coasts on the current map and 120 of 124 on All Europe; the other six get a bend.
- Zoomed out, icons and thin lines step back so that names stay readable. No rule changes, so no bot matches.

**3b. Coastal forts (a new rule).** Border forts stand on roads today, and an army must stand in them. The sea has no road to stand on, so:
- One fort per line between a province and a sea, with the three levels and prices of border forts.
- **It works while an own or allied army is in that province.** Then landing enemies need the fort's storming hours on top before they
  are ashore, and the defenders get its bonus. Empty, it does nothing, like a border fort.
- Taken by storm it loses a level. A landing in an own or allied Port is not affected.
- Bots don't build border forts today and wouldn't build these either, so only players would gain. That should change in the same step or
  be accepted knowingly.
- It changes the rules on both maps: tests, new saves format, and the full bot runs before merging.

## 4. Order
1. The provinces of section 1 and Venice, then measure again (40 matches, about 45 minutes).
2. Routes and icons (3a).
3. Coastal forts (3b), after you have seen 3a.
