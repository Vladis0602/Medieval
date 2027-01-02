# Proposal: a second year worth playing

Status: **only step 3, the Great Works, goes on; steps 1, 2 and 4 are parked** (the user, 2026-12-30: they complicate the rules and fit a scenario better than the big map, whose existing game comes first). Step 3 is built (D-310). Asked for by the user after the two-year match became the standard (D-308).

## 1. What the matches show

Four new two-year matches on All Europe (Swift, every realm a bot, seeds 21 to 24), recorded day by day, and the six longer matches of D-308.

| | Year one | Year two |
|---|---|---|
| Buildings finished per match | about 960 | about 290 |
| Battles in the last week | 1 to 9 | 2 to 7 |
| Battles in a week from Spring to Autumn | 15 to 38 | 14 to 53 |

**What the typical realm has in store**

| | Gold | Grain | Timber | Iron | Horses |
|---|---|---|---|---|---|
| End of year one | 510–580 | 5,000–8,700 | 2,500–3,400 | 2,800–3,200 | 650–770 |
| End of year two | 540–850 | 1,800–12,600 | 6,400–9,400 | 5,700–7,300 | 1,200–1,600 |

1. **The match ends in its quietest week.** Bots keep their armies at home in Winter, for good reasons, and both years end with it.
2. **The race itself is open.** Whoever led after year one won only 4 of 10 matches. In the four new matches the final lead was 1 to 13 points, of 419 on the map. Nothing needs to shake up the ranking; the last days only need something to fight for.
3. **There is nothing new to build.** Year two only adds higher levels of the same buildings, while timber and iron pile up.
4. **Winning early is impossible.** It takes 50% of all points alone or 60% together. The strongest side in ten matches had 20%.

Four to ten matches show the direction, not exact numbers.

## 2. What I recommend

### Step 1. End with the harvest, not in the snow (small)
- The match ends on the **last day of the last Autumn**: day 49 instead of 56, about 7 hours at normal speed instead of 8.
- The last week then falls in the campaign season, when bots do fight.
- The bots' drive to win is at full strength from 40% of the match (day 22 of 56), so it doesn't rise any more at the end. I'd let it grow until the last week; the matches must show that this doesn't make them reckless.
- Short and Long lose their last Winter too (21 and 77 days). Matches already saved keep their end.
- *Instead, if you don't want to lose an hour:* go on to the end of the next Spring (day 63).

### Step 2. Three Crown Cities in year two (medium)
- On the first day of year two the game names **three cities**, far apart from each other. Each is worth **5 extra points** to whoever holds it at the end, as much as a capital.
- They are drawn from the map's strongholds by the seed of the match, so nobody can plan for them in year one and every map can use them.
- The map marks them with a crown; the news, the chronicle, the advisor and the council's goals name them.
- **Why it fits:** 15 points against a final lead of 1 to 13. The last weeks get three places everyone looks at, without taking anything from the leader.
- **Bots** count the 5 points when they choose what to attack and what to guard.

### Step 3. One Great Work for every realm (medium to large)
**All thirty with pictures, prices and history:** `docs/wireframes/great-works/index.html` (made by `build.mjs`, drawings in `works.mjs`). It replaces the nine drafts by culture in `buildings.json`.

- **One building per realm, once, in its capital.** Eight kinds of benefit, none for horses, iron, timber or grain, which most realms have too much of, and no victory points.
- **Price:** three stages, each 15 gold and 200 goods per province (at least four). The goods are any mix of grain, timber and iron, taken from what the realm has most of.
- **Why a mix:** every realm lacks one good. With fixed amounts (3,000 grain, 2,000 timber, 1,500 iron) only 29% of the realms could pay the whole price on day 28, and seven kept failing for want of timber or grain.
- **Can they pay?** From what lay in store in four matches (seeds 21 to 24, days 10 to 28), 103 of 120 realms could pay all three stages in year one, 87 of them by day 21. An estimate: it takes the stages out of the stores, but doesn't replay what the realm would then not have bought.
- **Worth, for a typical realm** (six provinces, 522 gold a day on day 21): 18 to 37 gold a day, so the gold is back in 7 to 15 days.

| Kind | Benefit | Gold a day |
|---|---|---|
| Royal Palace | +7% gold | 37 |
| Great Cathedral | +4 morale everywhere | 29 |
| Great Bridge or Canal | +5% gold, +1 supply, 10% faster marches at home | 26 |
| Great Walls | castles cost half their upkeep, 15% stronger | 23 |
| Arsenal | companies, engines and ships 20% less gold, 25% sooner | 23 |
| High Court | +3 morale everywhere, conquered land calms twice as fast | 22 |
| Great Hospital | recovery 50% faster, armies 10% less gold | 21 |
| Masters' Lodge | buildings, forts and roads 30% cheaper and sooner | 18 |

- **Weakest:** the Masters' Lodge, because most building is done before it stands. Watch it in the matches.
- **Capital:** a siege stops the work; while the capital is lost, the benefit is too.

### Step 4. A victory by conquest you can reach (small)
- A side with **30%** of all points for 3 days in a row wins at once. The strongest bot side in ten matches had 20%, so this is for a player who is clearly winning and doesn't want to wait.
- Everyone sees it coming: the news announces the first day.

## 3. What I no longer recommend

**The crowning countdown** of the competitiveness plan: a side that is far enough ahead for 3 days wins. I replayed that rule on the four matches (15% ahead, from day 35):

- All four would have ended between day 38 and day 46.
- In two of the four the crown would have gone to a side that later lost.

It would cut off exactly the part you wanted more of. Step 4 keeps its good side.

**Also left out:** Ages (they lock away units that are hardly used now), event cards (a large package of their own), more ordinary buildings (more of the same).

**Feasts** (grain and horses for morale) still make sense, but they aren't tied to year two. They fit after step 3, when we see how much grain is left.

## 4. Order and checks

| | Size | Changes balance | New save version |
|---|---|---|---|
| 1. End with the harvest | S | yes | yes |
| 2. Crown Cities | M | yes | yes |
| 3. Great Works | M–L | yes | yes |
| 4. Victory by conquest | S | hardly | yes |

- **Steps 1 and 2 first, together,** with one overnight run. Then you play one match.
- **Step 4** can go with them or later. **Step 3** gets its own run, because nine effects need tuning.

**How we know it worked** (100 bot matches)
- The last week has at least as many battles as the average week of year two.
- A Crown City changes hands in at least half of the matches after it was named.
- The leader after year one wins at most 60%.
- With step 3: at least two thirds of the realms finish their Great Work, and the timber and iron left at the end fall by a third or more.
- The five balance targets still hold.

## 5. Risks
- **The leader is punished twice** if a Crown City lies in his land and everyone attacks it. The three cities must lie in different regions, and none may be a capital.
- **Too much at once.** Step 2 adds one idea, step 3 another. That is why they come one after the other.
- **A Crown City inside a strong realm** may never be contested. If the matches show this, only strongholds near a border are drawn.
