# New-player review, 2026-12-31

The first seven days of a match, played as someone who has never seen the game: All Europe, Hungary ("Easier"), Swift, PC 1440 × 900. At Normal speed that is about an hour of play; the first 30 minutes end on day 4. Part of the waiting was done at the debug speed. One playthrough by the developer's assistant, not by a real beginner: it shows what the screen says and leaves out, not how it feels.

## Verdict
The game carries a beginner well once a goal is clear: the march preview, the siege hint, the building list and the advisor's reasons are plain. The weak spots are at the two ends: **before the first click** (nothing says what the game is or which realm to take) and **after day 4** (thousands of gold in hand, no war, no soldiers to buy, and nothing says why).

## What works
- The march preview: arrival, hunger on the way, what is known of the defenders, "your army will besiege it".
- A first conquest within two days (Cumania), and it is one of the council's goals.
- The building list sorts by what pays back soonest and calls a poor investment poor.
- "Order given" with *Undo*; a captured province with its three choices side by side.

## Findings, most important first

Findings 1, 2, 3, 4 and 7 are built (D-316), 9 and 11 too (D-320), and 5, 6, 8 and 10 (D-321). Nothing of the list is open.

| # | What happens | Proposal | Size |
|---|---|---|---|
| 1 | **The start screen explains nothing.** No sentence on what the game is or how it is won; 30 realms, none recommended; France (Medium) is preselected while the "Easier" realms are scattered. | One line on top ("Rule a realm of 1200 for two years: conquer, trade and ally to hold the most victory points") and three realms marked as good for a first game, one of them preselected for someone without saved games. | Small |
| 2 | **No way to professional soldiers is shown.** On day 4, with 3,700 gold, *Recruit* shows eight grey companies. Why they are grey only shows after pressing one, then ten times over ("Needs Training Grounds 2" for each province). The levies, the only soldiers one can have, are not on that page at all. | Say it once above the grey ones ("Build Training Grounds 2 for Men-at-Arms") with a button to it, and list the levies there too. | Medium |
| 3 | **Goods pile up unused.** 3,100 gold on day 3, 4,600 on day 6. The advisor names one building at a time and doesn't say that the realm sits on its gold. | The advisor says so when stocks pass some days of income, and names what to spend it on. | Small |
| 4 | **An alliance is accepted blind.** "Papal States offers an alliance" doesn't say that Aragon belongs to it, and that both are at war with England. | One line under the offer: who else is in it and whom they fight. | Small |
| 5 | **Four guides at once.** The hint card, "What should I do now?", "Needs your attention" and the council goals speak at the same time, and don't always agree; the advisor opens on top of the hint card. | For the first days one voice: hide the hint card while the advisor is open, and let the hint of the moment lead the advisor's list. | Medium |
| 6 | **The hints lag behind.** "Build something" stays through a march; "Calling up levies" waits for days at peace. A hint goes only when followed or dismissed. | A hint not followed for a game day steps back and comes again later. | Small |
| 7 | **News of the first two days is not for the player.** 17 of the 26 messages on day 2 are alliances between far realms, each with a pop-up over the map. | No pop-ups for alliances among realms that are neither neighbours, allies nor enemies; they stay in the News. | Small |
| 8 | **The first war is slow at Normal speed.** The march to Cumania takes 43 game hours, 15 real minutes, with little to do meanwhile. | When everything is ordered, the hint card once mentions the faster speeds (F2 and F3). | Small |
| 9 | **"Companies" means two things.** The army bar shows 4 companies, each with its strength in percent; the battle report says "2 of 4 companies left" and "×0.7/2" for the same army. | The report counts as the army bar does: companies that still stand, with their strength. | Medium |
| 10 | **The intro says "Your brother Andrew holds Croatia and Dalmatia against you", beside "At war with: nobody".** All Europe starts in peace. | Reword the intro. | Small |
| 11 | **The Great Work heads the Build page** although it can't be paid for in the first days. | It moves below the buildings until its first stage is affordable or begun. | Small |

## Fixed at once
- **A save by hand could cost progress.** After *Save game*, the autosave counted as up to date though it was older. Turning the debug tools on or off then went back to it: the review lost an hour and a half of game time and nine building orders. A save by hand itself was always complete.
- **The advisor told a besieging army to move on.** With one day of food left in the fort, "Move on, or split the army" stood on top. Neither the advisor nor the hint says so any more to an army that starves out a fort or is already marching; the loss itself is still shown.
- **An offer from someone who is your ally already.** Accepting the Papal States brought in Aragon too, whose own offer stayed open: it couldn't be accepted, asked for an answer, and the advisor said to decline it. Such offers now disappear.
- "Need 1333 more goods" reads "1,333"; the menu's list of controls has the new keys for the army or province before and after.

## Not looked at
A lost battle, a war declared on the player, trade with an ally, the sea, winter, another realm, the phone.
