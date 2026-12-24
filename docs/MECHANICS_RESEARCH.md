# Mechanics worth borrowing

2026-12-23. What Supremacy 1914 (and Call of War), Total War, Crusader Kings 3 and Age of Empires do that would be cheap
here and make the game better. **Built so far: R1, R2 and R3** (M12.7, D-176 to D-178); the rest waits for the developer's pick. Two ideas of the developer's own were
built first: slower marches in enemy land (D-174) and the pace of a game (D-173).

**How sure is this?** Read from wikis, manuals, guides and forum posts, not by playing. Sources in §5; those marked † are
players' guides or posts, so take their exact numbers with care. "Here" columns are proposals, and their numbers are first guesses.

Size: **S** = less than a day's session, **M** = one session, **L** = several. "Balance" says whether the bot games must be run again.

## 1. The seven I would build, in this order

| # | Mechanic | From | How it would work here | Why | Size, risk |
|---|---|---|---|---|---|
| **R1** | **Taxes: low, normal, high** | Total War: taxes against public order | One switch per realm. High: more gold, and every province's morale target falls. Low: the reverse. Morale already drives production, so high tax pays now and costs later. | A real decision every week, with one button. War chest before a campaign, mercy after it. | S. Balance; bots need one rule |
| **R2** | **Forced march** | Supremacy 1914: +50% speed, −5% morale an hour. Total War: double range, but can't attack | A switch on an army: +50% speed, it loses strength every hour, and it can't use it in enemy land | Get to a siege in time, at a price. Fits D-174: fast at home, slow abroad | S. Bots can ignore it at first |
| **R3** | **Too large to rule** | Supremacy: morale falls as a realm grows past 6% of the provinces; distance to the capital | A small morale penalty for each province above a share of the map (we already have distance and culture) | The strongest realm wins almost too often in our bot games (1.96× its fair share, goal at most 2; 3.6× on the draft of all Europe). This holds the leader back without a hidden rule. | S. Balance: measure before keeping |
| **R4** | **Council goals** | Medieval 2: Council of Nobles missions with money. Supremacy: the advisor's missions† | At most two at a time: "Take Holland within 6 days: 300 gold", "Have three farms". Made from what the bot logic would do. | New players always know a next step; old players get variety. Joins hints (D-166) to the advisor (M13). | M. No bot work |
| **R5** | **War weariness** | Crusader Kings 3: war score with a ticking part, white peace. Europa Universalis 4: war exhaustion | Each week of war with nothing won or lost costs a little morale; winning a battle or city takes it away | Ends dead wars. Bots already weigh "days in which nothing happened" (D-154), so only the player's side is missing. | M. Balance |
| **R6** | **Holy and rich places** | AoE 2 relics and AoE 4 sacred sites: gold for holding them | 6–10 provinces get a named site (Cologne, Rome, Santiago, Constantinople): a little gold and +5 morale for the holder | Places worth a war, and history on the map. Mostly data, one icon. | S–M. Balance; overlaps landmarks (v1.5): do it as their first step |
| **R7** | **Mercenaries** | Total War: a pool per region that refills slowly. Crusader Kings 3: paid up front for a fixed term | Two or three companies per region, shared by everyone nearby. High price in gold, no manpower, there at once, gone after 7 days unless paid again | A use for a full treasury, and a way back after a lost battle | M. Balance; bots need a rule. Now listed for v2 |

## 2. Good, but later or only with something else

| # | Mechanic | From | Note |
|---|---|---|---|
| R8 | **Ambush** in forest, hills and marsh | Total War's ambush stance: the army can't move and is hidden | Belongs to battle stances (M13). Fog of war (`visibleState`) already hides armies. M |
| R9 | **Veteran companies** | Total War's chevrons | Every stack would need its own experience, and the parity test with the Python simulator grows. L for a small effect; commanders already gain experience (D-130) |
| R10 | **Spies** | Supremacy: reveal, sabotage, counter-spies | Start with one order: "scout this province for a day" for gold. M. Sabotage tends to annoy more than it adds |
| R11 | **Realm focus** | Total War edicts; Crusader Kings 3 council tasks† | One of four for the whole realm, changed at most weekly: farming, building, drill, order. Close to taxes (R1): take one of the two first. S–M |
| R12 | **Garrison costs less** | Medieval 2: free upkeep for town militia† | The first 1–2 companies in a fort cost half. Free garrisons (D-097) already do most of it. S, balance |
| R13 | **Tournament or feast** | Crusader Kings 3 activities | Pay gold: morale for 3 days, a chance of a better commander. Best as an event card (M15). S |
| R14 | **Revolts from low morale** | Total War, Supremacy | The code exists for succession crises (D-132). Open it to any province below 30%, as the design doc already plans. S, balance. Goes well with R1 and R3 |
| R15 | **Daily chronicle** | Supremacy's newspaper | Once a day one page: who took what, ranking, biggest battle. Only what everyone may know. Screen only. S–M |
| R16 | **One of two bonuses per Age** | AoE 4 landmarks | The best idea for Ages (M14): every step is a choice, not only a cost. No cost now, write it into M14 |
| R17 | **Smithy upgrades** | AoE 2 Blacksmith | A few realm-wide upgrades (+1 armour for infantry). Changes every unit target: only with Ages (M14). L |
| R18 | **Crusade** | Medieval 2 | One city is named, everyone may join for cheaper upkeep. Needs religion; v2 |

## 3. Looked at, not recommended

| Mechanic | From | Why not |
|---|---|---|
| **Open market with moving prices** | AoE 2 (price ±3 per 100 sold, 30% fee), Supremacy | Our design says trade only between allies (D-025, GDD §18a): shortages are the reason to make friends. A market removes them. Only with a decision of yours. |
| **Real-time tactical battles** | Total War | Another game. The battle report (M13) covers the wish. |
| **Marriages, claims, plots** | Crusader Kings 3 | Deep, slow and full of text; a match lasts one year. Event cards can hint at it. |
| **Boosts for money** | Supremacy | Ruled out by GDD §23.6. |

## 4. What the comparison says about our game

- **Waiting is the genre's weak spot.** Supremacy sells sped-up rounds as events. A 57-hour march beside a 4-hour farm made ours feel
  worse than it had to; hence the paces (D-173).
- **Slower in foreign land is standard.** Supremacy goes much further (about a third of the normal speed); Europa Universalis 4 has
  bonuses to "hostile movement". Ours is milder (×0.7) because we also have supply, terrain and winter, which already slow an attack.
- **Money has too few uses late in a game.** R7, R13 and R1 all answer that.
- **Clear goals keep new players.** Every game here has some kind of adviser with rewards; our hints stop after the first game.

*A good first package:* **R1 + R2 + R3**, three small ones, then one balance run for all of them (done, M12.7). **R4** next.

## 5. Sources

**Supremacy, Call of War:** [game mechanics](https://s1914.fandom.com/wiki/Game_Mechanics_102) † ·
[speed in conquered land](https://www.playsupremacy.com/en/forums/1914/1914-bug-reports/speed-of-conquered-territories-75b64d9d) † ·
[24x event](https://playsupremacy.com/en/news/1914-rush-for-europe-24x-announcement) ·
[mechanics update 2023](https://bytro.helpshift.com/hc/en/3-supremacy-1914/faq/288-game-mechanics-update---2023-01-10/) ·
[morale](https://supremacy1914.fandom.com/wiki/Morale) † · [player's manual](https://steamcommunity.com/sharedfiles/filedetails/?id=1749425523) † ·
[forced march](https://www.magicgameworld.com/supremacy-1914-units-guide/) † ·
[beginner's guide, advisor missions](https://www.levelwinner.com/supremacy-1914-beginners-guide-tips-tricks-strategies-to-conquer-the-world/) †

**Total War:** Rome 2 manual: [stances](https://r2encv2.totalwar.com/en/manual/single-player/0018_enc_page_campaign_play_military_stances/index.html),
[provinces and edicts](https://r2encv2.totalwar.com/en/manual/single-player/0044_enc_page_campaign_play_province_regions/index.html) ·
[Rome 2 forced march](https://guides.gamepressure.com/totalwarromeii/guide.asp?ID=22298) † ·
[Attila taxes and order](https://www.gamepressure.com/totalwarattila/settlement-management/z573d7) † ·
Medieval 2: [mercenaries by region](https://medieval2.heavengames.com/m2tw/info/general/mercs1/) †,
[council missions](https://gamesradar.com/medieval-ii-total-war-10/3), [manual](https://www.feralinteractive.com/en/manual/medieval2/latest/steam/),
[order and garrisons](https://www.twcenter.net/threads/about-misery-and-garrison.586643/) † ·
[experience](https://totalwar.fandom.com/wiki/Experience) †

**Paradox:** Crusader Kings 3 wiki: [casus belli and war score](https://ck3.paradoxwikis.com/Casus_belli), [army](https://ck3.paradoxwikis.com/Army) ·
[hired forces](https://www.magicgameworld.com/crusader-kings-iii-hired-forces-guide/) † · [council](https://www.gamewatcher.com/news/crusader-kings-3-council) † ·
[legitimacy, feasts](https://progameguides.com/crusader-kings/how-to-gain-legitimacy-in-ck3-crusader-kings-3/) † ·
Europa Universalis 4 wiki: [land warfare](https://eu4.paradoxwikis.com/Land_warfare)

**Age of Empires:** [AoE 2 market formula](https://simonsan.github.io/openage-webdocs/sphinx/doc/reverse_engineering/game_mechanics/market.html) ·
[AoE 2 Blacksmith](https://liquipedia.net/ageofempires/Blacksmith) · AoE 4: [landmarks](https://ageofempires.fandom.com/wiki/Landmark) †,
[sacred sites](https://ageofempires.fandom.com/wiki/Sacred_Site) †
