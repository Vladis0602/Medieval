# Look and consistency review (2026-12-31)

**Point 8 (text sizes) was built the same day, with the second code review (D-325).**

Does the game look and read as if it were made in one piece? I loaded a match played by bots as England on day 29 (a war, an ally, trades, a fleet, armies landing) and photographed the start screen, every page of the realm window, a province with all its tabs, the army and fleet bars, the lists, news, chronicle, advisor, menu, ranking, a battle report and all map modes on PC (1440 × 900), then the main pages once on a phone (390 × 844).

**Overall:** the windows share one frame, one set of colours, buttons and headings, and the drawn pictures of soldiers, ships, buildings and people fit together. What stands out is mostly one thing shown in two ways.

## Fixed at once (D-319)
- The realm window counted 4 armies while the list on the right showed 6: it left out those at sea.
- The news wrote "an army of Kingdom of Portugal". It now says "Portugal" and "the Byzantine Empire", like the chronicle and Diplomacy.
- Supply had a sack in the province window and a granary on the map. Now it has the granary in both; the sack stood for "other goods" in the taxes as well.
- A province listed Companies before Levies, the realm's own page the other way round. Levies come first in both.
- A trade contract said "0.3 days to go"; it now uses hours like everything else. "Next in 9 d" beside it seemed to contradict that: it is when the goods arrive, and says so.

## Findings, most important first

**Findings 1 to 7 were built the same day (D-320); 8 waits for the second code review.**

| | What I found | What I'd do | Size |
|---|---|---|---|
| **1** | **"Companies" means two things.** The army bar counts every company, however damaged. The battle report and the forecast add up their strength: "6 of 6.3 companies left" beside six cards, or "0 of 1.4" beside four. (Finding 9 of the new-player review.) | Count companies everywhere, and give the strength beside it in percent, as in the army bar | Medium |
| **2** | **The riskier button is the red one.** Offering peace, "only you" is highlighted, although the text below warns that it costs 10 trust; "for all allies" is plain. | Highlight the one without a penalty when an ally is in the war | Small |
| **3** | **Recruiting hides under "Build".** The overview has *Build* and *Recruit*, but both open a page called *Build*, with *Companies* as a button inside, which again holds *Levies* and *Companies*. | Call the inner button *Recruit* | Small |
| **4** | **Numbers in the heading font look like letters.** The "1" in "Farmland 1" reads as a small I in the news. | Take the digits of headings from the text font | Small |
| **5** | **A finished Great Work still heads the Build page** and pushes the buildings down. (Finding 11 of the new-player review.) | Once finished, one line at the bottom | Small |
| **6** | **One icon, several meanings.** Crossed swords mean war, recruiting, old battlefields, a commander's skill and the trait *Brave*, sometimes side by side: "4" and "Brave" on one card. The flag means army, realm colours and the day of the match. | Give the skill and *Recruit* their own icons | Small to medium |
| **7** | **Hills and steppe have nearly the same colour** in the terrain mode, and so do grain and gold land in the resource mode. | Move two colours apart, checked for colour blindness | Small |
| **8** | **Text sizes drift.** The theme has five sizes, but the style sheets hold about 20 more, many of them a hair apart (0.7, 0.74, 0.75, 0.8, 0.85 …). | Bring them back to the five, plus one for picture labels | Medium, needs a look at every window |
| **9** | **On a phone the realm window's seven tabs touch both edges.** They still work. | Leave it, unless you play on a phone | None |

## Not checked
- Windows this match didn't offer: a siege from both sides, captives and ransom, offers from other realms, the end screen. They were seen in earlier reviews.
- Other screen sizes than those two, a real phone, Safari and Firefox.
- The museum paintings next to the drawings: that decision is parked.
