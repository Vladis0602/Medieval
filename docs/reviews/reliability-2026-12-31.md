# Reliability review (2026-12-31)

Can the game be broken? Odd orders, saving at a bad moment, old and damaged saves, two tabs, a sleeping computer, and a full two-year match in the browser. No rule or balance number was changed.

**How it was tested**
- About 109,000 orders for all realms on All Europe, right, wrong and nonsensical, against matches from days 14, 28 and 42 played by bots. Then bot matches in which copies of the bots' orders were tampered with, sent twice or sent in another realm's name: about 80,000 more orders in long runs of up to 30 game days, the last two of them without an error after the fixes. After every step the state was checked: no impossible numbers, no lost armies, saving and loading changes nothing, one big step equals many small ones.
- The saves and tabs in a real browser (Chromium on Linux) on PC layout.

## Mistakes found and fixed (D-318)

| | What went wrong | Now |
|---|---|---|
| **1** | **The match could stop for good.** If a battle at sea began and an ally joined it within the same calculation step, the rules crashed. That is rare at normal play and likelier when the game catches up after a stutter. Two long test runs hit it independently. | The report of the battle keeps its own copy of who fought; tested. |
| **2** | **Turning a fleet around could stop the match too.** A fleet that had stopped partway along a route, sailed on and was then sent back got an arrival time that wasn't a whole number, which the rules refuse by stopping. | The time is rounded up, like everywhere else; tested. |
| **3** | **An old tab took you back in time.** With a match open in two tabs, the tab left behind wrote its older game over the newer autosave. | It refuses, says why on the screen, and *Save game* still keeps both. |
| **4** | **A failed autosave was told only inside the menu.** With a full browser store you could play for hours unsaved. | The screen says so once, until saving works again. |
| **5** | **After the computer slept, the game could play all the missed hours at once.** 20 minutes away at Normal speed were 2.3 days and a 10-second standstill; a night could have ended the match. Whether it happens depends on the browser and system. | Time away counts as at most 5 seconds. |
| **6** | A damaged or newer save was refused with a programmer's message. | Plain words: "this save is damaged", or that the page must be reloaded to get the newest version. |

## What held up
- No other crash and no impossible state. Orders sent twice act once; orders in another realm's name are refused.
- Saving and loading after every hour for a day and a half of a match, with bots at war, gave exactly the same match as playing on.
- Saves of every version since v17 still load and play (tested on every push).
- With no browser store at all the page still opens; with no worker allowed the game runs in the page (tested on every push).

## Open, none urgent
- **The last half minute can be lost.** The game saves itself every 30 seconds and when the tab is hidden. In the test, a match closed after 13 seconds was gone.
- **A worker that dies without a word** (killed by the browser, for example for lack of memory) leaves the clock standing with no message. It could only be brought about by force. *Built since: the screen says so after 30 seconds (D-319).*
- **Without IndexedDB** (some private windows) saves go to a store of about 5 MB. A save has 2 to 3 MB by day 15 and 5 MB by day 42, so a long match would stop saving there. The player is now told.
- **If the map can't be loaded** the page says "Failed to fetch". Reloading helps, but it doesn't say so. *Built since (D-319).*

**Two-year match in the browser:** Hungary, left alone, at x5000 with the debug tools, saved and reloaded on day 20. It ran to its end on day 57 in about 20 minutes without an error. Memory stayed between 22 and 54 MB and the usual frame at 16 to 23 ms; now and then one frame took up to 0.9 seconds, while the computer was busy with other tests. The end screen was checked on another finished match.

## Not tested
- A real phone, Safari and Firefox, and a real sleeping laptop (the sleep was simulated).
- Orders that hardly occur were tried less often: ransom and release of captives, demolishing, cancelling siege engines and ships, taking the realm back from the steward. The unit tests cover these.
