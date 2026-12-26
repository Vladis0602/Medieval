# Version 1: proposal (2026-12-25)

Status: ✅ **approved with all recommendations on 2026-12-25** (D-209). M5 to M7 are done.

*Corrected after the approval: Venice and Bulgaria are played by bots only, so match 2 is Denmark or Byzantium, and only the labels of France and Poland are seen on the new-game screen. Bulgaria is playable since 2026-12-26 (D-218).*

**In short:** the features of version 1 are done, and more than planned (the naval layer, taxes, recovery, border forts). What's missing is proof that a person enjoys playing it. I propose to add **no new features until version 1 is out**: you play three matches, I fix what you find, and we tidy up.

**Finished means** (from `MILESTONES.md`, M12): a stranger opens the link, picks a realm and plays a whole match to a win or a loss, on PC or phone.

## 1. Must be done

| # | What | Who | Why |
|---|---|---|---|
| M1 | **Three full matches** (section 4) | You | Every rule was tested by bots and programs only. No bot can say whether it is fun or fair |
| M2 | **A real phone:** one match, or at least half an hour | You | So far only an emulated phone was tried |
| M3 | **A second browser:** Firefox or Safari, ten minutes | You | I have only tested in Chromium, the base of Chrome and Edge |
| M4 | Fix what M1–M3 find | Me | Real problems only; wishes go on the list for later |
| M5 | **Honest difficulty labels** (decision 2) | Me | Poland is marked *hard* and is on the winning side in 56 of 100 Swift bot matches; Bulgaria is marked *medium* and wins 7 |
| M6 | **First-game hints for the sea and border forts** | Me | The hints stop at land war, taxes and supply |
| M7 | Tidy the texts: README (still says "next is M3"), old notes in the game design | Me | First thing a visitor reads |
| M8 | Last full run of bot matches, only if M4 changes rules or numbers | Me | Our rule (D-188) |

M5 to M7 need no bot matches and don't depend on your playtest, so I can do them at once.

## 2. Can wait until after version 1

In the order I'd build them:
1. **Council goals with rewards,** together with the advisor: the best help for new players.
2. **Rally points** and **marches with stops.**
3. **The map of all Europe,** as a second map. It stays in the menu, marked as a draft. *Started early on 2026-12-26 by the user's choice (D-215) and no longer a draft (D-224); the other points still wait.*
4. **Event cards.**
5. **Battle stances and battle reports.**
6. **Ages,** last: they would lock units that everyone can recruit now, so all balance would have to be done again.
7. **Bots** that build border forts, guard coasts and use forced marches: one round for all of it, and only if your matches show that bots are too weak there.
8. Multiplayer, mercenaries, dynasties, religion, the Mongol scenario.

## 3. Decisions I need from you

| # | Question | My recommendation |
|---|---|---|
| 1 | Is sections 1 and 2 the right line? | **Yes, and no new features until then** |
| 2 | Bulgaria and the Welfs win rarely (7 and 22 of 100 at Swift). Change their starts? | **No, change the labels:** Bulgaria *hard*, Poland and France *medium*. A hard realm is a feature if the label says so. The planned "more realms" balance pass moves to the all-Europe map |
| 3 | Siege Engineer: builds engines 40% or 25% faster? | **40%.** The game already does this; only one line of the design says 25% |
| 4 | Stone Keep: starves after 4.9 days, the first plan said 5–6 | **Leave it.** The design was already changed to "about 5 days" |
| 5 | One ally can make peace for the whole alliance | **Keep, and watch it** in your matches. The alternative is to ask every ally |
| 6 | A strong ally can win alone, from inside the alliance | **Keep.** It makes strong allies a risk |
| 7 | Your Roads help only you, not your allies or enemies | **Keep.** Simple, and it helps the defender |
| 8 | The game's name | **Restless Crowns**, chosen on 2026-12-26 (D-018). Check the stores and trademarks before sharing it widely |

Bot wins show which realm ends on a winning side. They are only a hint at how hard a realm is for a person.

## 4. The three matches

At Swift, one match takes 4, 2 or 1 hours of play without pauses, at the first, second or third speed.

| Match | Play as | Look at |
|---|---|---|
| 1. Land war | France or Poland | Is Swift the right pace? Do high taxes tempt you? Does resting an army at home pay? Does a manned border fort buy enough time? |
| 2. The sea | Denmark or Byzantium | Are raids worth the ships? Do landings feel fair? Is the sea too quiet between bots? |
| 3. Conquest | The Empire or Hungary | Do you feel the limit of 12 provinces? Do the bots turn on you at a fair moment? |

Write down only three kinds of things: what **confused** you, what **bored** you, and what felt **unfair**.

## 5. The draft rules

There are **121** decisions marked 🟡, not about 60 as I said before: that number only counted the ones since diplomacy (D-140). All are built and in the game. My recommendation by group:

**A. Confirm now: 83.** In use for a while, and nothing in them needs a match to judge.
- **Map, screens, controls and saves (36):** D-070, 071, 073, 074, 075, 077, 080, 090, 094, 095, 100, 104, 105, 106, 107, 108, 109, 110, 111, 113, 118, 133, 136, 137, 145, 157, 164, 166, 169, 170, 171, 172, 183, 184, 193, 204
- **Economy, armies, battles and sieges (20):** D-069, 084, 085, 086, 087, 089, 092, 096, 097, 098, 099, 101, 102, 115, 116, 117, 119, 121, 127, 167
- **Commanders, rulers, fog and diplomacy (10):** D-129, 130, 131, 132, 134, 135, 138, 140, 141, 143
- **Bots (17):** D-146, 147, 148, 149, 150, 151, 153, 154, 155, 156, 158, 159, 160, 161, 194, 201, 205

**B. Confirm after your matches: 26.** These are the ones you have to feel.
- **Pace and realm (9):** D-173 pace, 174 slower in enemy land, 176 taxes, 177 forced march, 178 too large to rule, 179 recovery, 180 new garrisons, 181 repairs, 182 bots resist the leader
- **The sea (16):** D-185, 186, 187, 189, 190, 191, 192, 195, 196, 197, 198, 199, 200, 202, 203, 206
- **Border forts (1):** D-208

**C. Confirm after the phone check: 4.** D-072 pinch zoom, 081 terrain marks, 082 smooth map, 112 phone layout

**D. Settled by your answers in section 3: 8.** D-018 name, 078 and 079 realm starts, 093 roads, 128 Siege Engineer, 139 peace, 144 winning alone, 175 all Europe

Confirming doesn't lock anything: a confirmed rule can still change, it just stops being an open question.

## How to answer

"Approve all" is enough. Otherwise name what you'd change, for example: "Approve, but decision 2: help Bulgaria, and D-131 stays open."
