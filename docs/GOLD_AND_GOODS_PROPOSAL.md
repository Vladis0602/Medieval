# Proposal: make grain, timber, iron and horses matter as much as gold

2026-12-28. **A proposal; nothing in the game has changed.** It answers the point in the SWOT analysis that gold is always short while the other goods pile up.

**Steps A, B and C were built on 2026-12-28 (D-252).** No province had to change its resource: a slightly smaller cut for horses and an equal cut for the gold of rivers, coasts and trade hubs was enough. Step D waits.

## 1. What the matches show

What all realms together earned and spent, two whole bot matches at Swift pace on All Europe (seeds 21 and 22):

| Share of the income that is spent | Gold | Grain | Timber | Iron | Horses |
|---|---|---|---|---|---|
| Upkeep of armies | 34% | 29% | – | – | – |
| Upkeep of forts | 16% | – | – | – | – |
| Upkeep of buildings and fleets | 10% | 1% | – | – | – |
| Recruiting | 25% | 4% | 4% | 9% | 1% |
| Buildings, forts, ships, commanders | 26% | 0% | 26% | 3% | 1% |
| **Total** | **111%** | **34%** | **30%** | **12%** | **2%** |

(111%: a realm also spends the gold it starts with.)

A typical realm ends a match with about 450 gold, but 13,000 grain, 6,800 timber, 5,500 iron and 1,400 horses (medians of 78 matches). So your impression is right, and it is stronger for iron and horses than for timber.

**There are three causes:**
1. **Gold pays for everything that lasts.** 60% of it goes into upkeep, and only armies also eat grain. Forts and buildings cost nothing but gold to keep.
2. **Gold is the largest part of nearly every price.** A company of Men-at-Arms costs 630 gold and only 90 iron.
3. **We produce far more iron and horses than anything asks for.**

More gold for everyone would *not* help: it would buy more armies, and the goods would still lie around.

## 2. What I recommend

### Step A. Upkeep partly in goods
| Upkeep of | Today | Proposed |
|---|---|---|
| Professional armies and fleets | 70% gold, 30% grain | Armies 45% gold, 55% grain; fleets as today |
| Forts | gold only | 40% gold, 60% grain (the garrison eats) |
| Buildings | gold only | 40% gold, 60% timber (repairs) |

### Step B. Soldiers cost more goods and less gold
| Company | Today | Proposed |
|---|---|---|
| Men-at-Arms | 630 gold, 90 iron, 90 grain | **480** gold, **165** iron, 90 grain |
| Crossbowmen | 546 gold, 90 timber, 72 iron, 36 grain | **420** gold, **140** timber, **110** iron, 36 grain |
| Light Cavalry | 486 gold, 150 grain, 12 horses | **390** gold, **186** grain, **18** horses |
| Knights | 1218 gold, 150 iron, 24 horses | **930** gold, **234** iron, **36** horses |

The total value of each company stays exactly the same (iron counts 2, a horse 10). The combat simulator compares armies by value, so **all 40 combat targets are still met**; I checked.

### Step C. Mines, forests, pastures and gold towns yield a little less
Gold and timber 20% less, iron 30%, horses 36–40%. Without this step the cheaper soldiers make armies about 70% bigger.

### Step D. New uses for what is left
- **Feasts:** 1,500 grain and 20 horses for +10 morale over 3 days, once a week. The best use for horses, and the bots can learn it easily.
- **Mercenaries,** paid half in gold and half in iron and horses (step 6 of `COMPETITIVENESS_PLAN.md`).

## 3. What I tried

The same two seeds on separate copies, played by the bots of today:

| Share of the income that is spent | Gold | Grain | Timber | Iron | Horses | Professional companies on the map at the end (seed 21) |
|---|---|---|---|---|---|---|
| Today | 111% | 34% | 30% | 12% | 2% | 256 |
| A | 110% | 69% | 48% | 18% | 3% | 340 |
| A + B | 109% | 78% | 46% | 30% | 4% | 433 |
| A + B, only gold yields less | 111% | 72% | 42% | 27% | 3% | 368 |
| **A + B + C** | 111% | **70%** | **54%** | **40%** | **6%** | 392 |

(A was tried on seed 21 only, the others on both.)

- **Stocks at the end with A + B + C:** 4,900–6,700 grain instead of 13,700, 3,100–3,400 timber instead of 6,600, 2,700–2,900 iron instead of 5,500.
- **Gold stays scarce for the bots,** because they spend whatever they have. What changes is that a realm without iron or grain now feels it, and needs an ally who has some.
- **Armies still grow:** about half more professional companies. The levies stay the same, so the total is about 15% higher. Conquests hardly changed (seed 21: 54 today, 49 with A + B + C).
- **Not all solved:** horses still have too few uses. That is what step D is for.

Two matches show the direction, not the balance.

## 4. What it costs

- **Two realms break the resource rule with step C:** the Empire and France would each lack two resources instead of one. One or two provinces need another resource. A and B alone need no change on the map.
- **Bots:** they must keep a reserve of grain and iron, and offer them in trade at the new worth.
- **Screens:** upkeep must show several goods, not only gold.
- **Rules and tests:** production is mirrored in the Python tools; the design document, tables and tests follow.
- **One full overnight run,** because the balance changes.

**Goals to add** (bot matches, share of the income spent): grain 60–90%, timber 50–85%, iron 40–80%, horses at least 25%, with the five balance targets we already have.

## 5. What I don't recommend

- **An open market** where goods are sold for gold. It would solve the scarcity at once, but remove the reason to have allies, and trade between allies only is a pillar of the design (D-027).
- **More gold income.** Bigger armies, same problem.
- **Letting stores rot.** It punishes saving, but gives the goods no use.
