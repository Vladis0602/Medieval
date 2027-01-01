# Player decisions review (2026-12-31)

Which choices in the game matter, and which are always or never right? Investigation only: no rule, number or bot was changed.

**How it was measured**
- Building payback and taxes: worked out with the engine for every province the realms own at the start of All Europe, at the morale each settles at. "Real" counts all goods at their value, the morale a building adds and its upkeep.
- Soldiers and traits: the real combat code without luck, equal value on both sides, on plains, attacking.
- What gets used: three full two-year Swift matches between bots (seeds 401 to 403), 85 surviving realms and 603 provinces at the end.

**Limits:** bots show what bots choose, not what a player would. Three matches show what is never used, not fine differences.

## Findings, most important first

### 1. Church and Market Town are right almost everywhere, and the game doesn't say why
- At the end 87% of provinces have a Church and 85% a Market Town. The next is Farmland with 39%.
- Morale multiplies everything a province makes, so both pay back in about 113 hours at level 1. Farmland takes about 95.
- The build list shows about 351 hours for a Market Town and no payback at all for a Church, because it leaves out morale. A new player would skip the best buildings.
- Lumber Camp and Mine take about 500 hours in a typical province, and pay off only where timber or iron is the main resource (about 100 to 125).
- **Suggestion:** count morale in the payback shown (interface only). Whether the two should become less obvious is a balance question for later.

### 2. Heavy cavalry is hardly ever worth its price
- Knights at the end: 0.02 companies per realm, against 4.1 Crossbowmen and 3.4 Men-at-Arms. Only 2% of provinces have Stables 2.
- A charge is cancelled when a quarter of the enemy are spearmen. That was so for 212 of 317 sides (67%) in field battles.
- Value destroyed for value lost: 0.50 against an army with 35% spearmen, 0.91 against Crossbowmen and Men-at-Arms without spearmen, 1.57 against archers. Light Cavalry: 0.69, 1.24 and 2.20, at less than half the price.
- The balance targets pass because they average over many opponents. The armies really fielded nearly all bring spearmen.
- **Suggestion:** weaken the cancelling (part of the charge by share of spearmen instead of all or nothing), or make Knights cheaper. Needs the simulator and a bot check.

### 3. The tax buttons promise more than they bring
- High taxes show +30% gold. Once morale has fallen by 10, about +11% is left at the start of a match, and timber, grain, iron and horses fall by about 15%.
- Low taxes show −30% gold. In the end it is about −20%, with about 15% more of everything else.
- The choice itself is good: at the end 48 realms had normal, 21 low and 16 high taxes.
- **Suggestion:** show on each button what is left once morale has settled (interface only).

### 4. The Trading Post is never right
- Not one in 603 provinces. (Found on 1 January 2027: bots aren't allowed to build it at all, so this count proves nothing. The next point does.)
- Its 5% gold is eaten by its upkeep, so it never pays back. It cuts the losses of a trade route by 15%, but those are usually small: 7.5% would become about 6.4%.
- **Suggestion:** a clearly stronger effect on trade, or remove it from the game.

### 5. The Reckless trait does nothing in battle
- +15% damage dealt and +15% taken cancel out exactly: the result is the same as without the trait. Battles only end sooner.
- *Inspiring* is far ahead of the other battle traits: 1.23 to 1.43 times as good a trade, against 1.09 to 1.17 for *Brave*.
- **Suggestion:** Reckless +20% dealt, +10% taken. Leave Inspiring unless it feels too strong in play.

### 6. Siege engines rarely matter
- 472 sieges and 295 provinces taken, but only 16 engines built and 7 walls breached. No Siege Workshop 2, so no Trebuchet.
- Palisades and Motte-and-Baileys are stormed without a breach (148 assaults won). Stone Keeps are starved out or stormed; 24 of 32 successful storms there went through broken walls.
- 40% of provinces have a Stone Keep at the end, but only 4% a Concentric Castle, which is what the Trebuchet is for.
- **Suggestion:** leave it for now. Look again in the review of the bots, which may simply use engines too seldom.

### 7. Smaller points
- **Roads:** use no slot and cost little, but on plains (72 of 203 provinces) they do nothing in summer and make armies only 6 to 24% faster in winter. The build list now says what a road brings in each province (D-319). *(Corrected: this said "do nothing on plains".)*
- **Horse Pastures:** 2% of provinces; realms hold about 1,600 unused horses. This follows from finding 2.
- **Ships:** mostly Raiders (1.4 per realm; Cogs 0.3, War Galleys 0.3 with the Venetian ones).
- **Agents:** up to day 42 bots sent 220 scouts, 61 shadows, 23 arsonists and 10 to spoil stores, and never stirred unrest. Too few to judge the damaging missions.
- **Unused goods:** a typical realm sits on thousands of timber and iron, while gold is short. Known since D-252.

## What works well
- Crossbowmen, Men-at-Arms, Light Cavalry and levies are all used, and none beats every opponent.
- Levies against professionals is a real choice: levies cost no gold, but a third of the production while they are raised.
- Occupy, pillage and raze are all chosen (32 pillages and 13 razings after 295 captures).
- Forts are built to different levels, and border forts stand in many provinces.
- Taxes, see finding 3.

## Not looked at
- Great Works (measured on their own tonight), alliances, difficulty, the smaller map, and choices only a human makes, such as forced marches and ransom prices.
