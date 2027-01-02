# Accessibility review, 2026-12-31

Can people play this who see less well, see colours differently, or don't use a mouse? Measured in the running game, late in a match as England on All Europe, PC 1440 × 900: text size and contrast in 18 views, the keyboard, the page enlarged, and the map colours as red-blind and green-blind players see them (calculated). The yardstick is WCAG 2.2, level AA. No one with an impairment has tried the game, and no screen reader was used.

## Verdict
**Reading is good, the keyboard isn't.** Text stands out clearly almost everywhere, every button has a name, and nothing has to be done in a hurry: the game can be paused at any time and orders given meanwhile. But without a mouse the buttons of the main windows can't be reached, and a few colours that matter are too close for colour-blind players.

## What works
- Contrast: of about 600 pieces of text only one is a little under the limit (names of troops that were wiped out, 4.0 instead of 4.5).
- No button without a name; warnings and refusals are written out, not only coloured; gains and losses carry + and −.
- Every hover text also opens with the keyboard focus or a tap.
- Browser zoom works: at 150% the PC layout holds, at 200% the game changes to its compact layout.
- War and peace, terrain and resources can be told apart by colour-blind players. No flashing, no sound that carries a message.

## Findings, most important first

**Findings 1 to 7 were built the same day (D-323); 8 stays as it is.**

| # | What happens | Proposal | Size |
|---|---|---|---|
| 1 | **The keyboard doesn't get into the windows.** C opens the court, but Tab jumps to the next idle army and never reaches a button in the window. The same goes for the buttons over the map. | With a window open, Tab goes through its buttons. It jumps to idle armies only when no window is open. | Medium |
| 2 | **Green and red of the map modes are close for red-blind players:** in *Supply* "Feeds it" and "Starves", in *Morale* content and restless (difference 17 to 19; 30 is easy to tell apart). | Blue instead of green in these two scales. | Small |
| 3 | **Hungary looks like Serbia and Poland to green-blind players** (difference 5 and 7), and the Almohads like Aragon to red-blind ones (10). All of them are neighbors. | Change the shade of three or four realms. | Small |
| 4 | **Very small names on the picture tiles:** 9.8 pixels under buildings and troops, where the text of the game is 14 to 16. | At least 11 pixels, longer names on two lines. | Small |
| 5 | **Whoever sets larger text in the browser loses a tab:** at 125% *Build* slips out of the realm window. The game has no text size of its own. | Let windows grow with the text, then offer "Text size: normal, large" in the menu. | Medium |
| 6 | **Tax levels that can't be chosen yet are hard to read** (contrast 2.7), though one wants to compare them. | Keep the numbers dark, grey out only the frame. | Small |
| 7 | **At 150% zoom the hint card lies under the "Your realm" list.** | Make the card narrower when space is short. | Small |
| 8 | **Marching needs a mouse or a finger:** no key picks a province on the map. | Leave it: a list of targets would be a new feature. | — |

A **screen reader** can read the windows, but not the map. For a strategy game built around a map that is usual, and no small change would help.

## Fixed at once (D-322)
- **The frame around the button the keyboard is on** was gold on parchment and hardly visible (contrast 2.1, at least 3 is needed). It is dark now (13.5).
- **"Reduce motion"** set in the system now stops the message cards from sliding in; the map and the armies respected it already.
