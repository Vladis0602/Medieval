# Proposal: give horses a purpose

Status: **step 1 is built (D-298), steps 2 and 3 are proposals** (2026-12-29). Asked for by the user after playing: horses pile up and hardly anything uses them.

## What is wrong

Measured in one All Europe match of bots, days 1 to 14, and in the 200 full matches of D-276:

- **Only about 3% of the horses are used.** In 14 days all realms together trained 29 companies of cavalry, about 520 horses, and built about 30 Stables with 8 horses each, while about 27,000 lay in store.
- **Every realm has too many, not only the ones with studs.** At the end of a match the typical realm holds about 800 horses, enough for 45 companies of Light Cavalry. Nine in ten hold more than 250.
- **It isn't the speed of the game, it's gold.** The realms breed about 1,300 horses a day. Turning them all into Light Cavalry would cost about 28,000 gold a day, and all realms together earn about 15,000.
- **Nobody needs to trade for them.** When everyone has a surplus, no one buys.

So a cheaper Knight wouldn't solve it. Horses need uses that cost **no gold**, and there must be fewer of them, so that a realm without studs wants to buy.

## Three steps, in this order

### Step 1. Pack horses for armies (the main use)
A switch on each army: *Pack horses*. It costs **1 horse per company a day**.
- The army marches 15% faster and needs a quarter less supply from the land.
- It works for every army, not only cavalry, and costs no gold.
- All field armies using it would take about 300 horses a day, a quarter of what is bred today.
- History: medieval armies moved their food and tents on pack horses and carts.

### Step 2. Horses worth trading
- **Breed about half as many** (outside the steppe and the provinces with studs). Realms without studs then run short, and their neighbours have something to sell.
- **Horse fair:** a realm with a Market Town can sell horses to foreign merchants for a little gold, at most a fixed number a day. Proposed: 2 gold each, up to 60 a day. If every horse were sold this would add about 17% to all gold, so the daily limit matters.
- **Bots** offer horses to allies who are short, and ask for them before they build cavalry.

### Step 3. Horses at home (small)
- **Feasts:** grain and 20 horses for +10 morale over 3 days, once a week. This fits the new morale rules (D-289), where wars and conquests press on morale.
- **Horse teams:** Farmland level 3 costs some horses.

## Not recommended
- **Cheaper cavalry:** gold stays the limit, and the unit balance (all combat targets) would have to be tuned again.
- **Only cutting production:** the stores shrink, but horses still have no purpose.

## How to know it worked
In bot matches realms use 40 to 70% of the horses they breed, at least a third of the realms run short at some time, and at least one trade in ten includes horses. The five balance targets still hold.

## Work
Step 1 is medium: a rule, the battle and march forecasts, bots, the army bar and a conversion of saved games. Step 2 is medium, and changes the gold economy a little. Step 3 is small. Each ends with a short check of 12 matches; all together need one full run overnight.

The numbers are first drafts. They come from the two measurements above and were not tried in a match.
