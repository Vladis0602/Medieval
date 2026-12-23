# Map and quality-of-life review (after M12)

2026-12-23, from the developer's six ideas. Tried in Chromium at 1440 × 900 and as a Pixel 7, on a game of day 12.
The work is milestone **M12.5**; the decisions are D-169 and D-170.

## 1. The ideas

| # | Idea | Answer | Status |
|---|---|---|---|
| 1 | Quality-of-life improvements | The list in §2, to choose from | Your choice |
| 2 | Select armies by circling them | Shift + drag draws a loop, or the loop button and then a drag (also on a phone). A straight pull makes a rectangle. | Built |
| 3 | Main resource of each province | A coloured coin under the name | Built |
| 4 | Buildings of each province | Small tiles beside the coin, once zoomed in enough | Built |
| 5 | Capitals as stars | Gold star; armies there stand a little higher so that it shows | Built |
| 6 | Provinces with roads | Built roads are bold paved lines out of the city, wider at level 2; plain ways are darker too | Built |

**Buildings, the options:** (a) tiles under the name when zoomed in, (b) only a number of buildings, (c) a map mode of
its own, (d) little houses drawn on the land. Chosen: **a**. It answers "what is here?" without a click, and the zoom
keeps the wide view clean. b says too little, c hides everything else, d can't show 14 kinds clearly.
The hover card lists the buildings too, at every zoom.

## 2. Suggestions for idea 1

Size: S = under half a milestone task, M = one task, L = several. "Rules" means that the engine changes, not only the
screen. Checked in published sources: Supremacy 1914's delay, joint arrival and "add target"; Europa Universalis IV's
builder for whole armies; Crusader Kings 3's rally points. The rest is general knowledge of the genre.

| # | Suggestion | Why | As in | Size |
|---|---|---|---|---|
| Q1 | **Arrive together:** a group's faster armies wait, so that all arrive at once | Without it a group attacks one army at a time | Supremacy 1914 | M, rules |
| Q2 | **Waypoints:** Shift + right-click adds a stop to the march (holding a road needs another key) | Go round an enemy or a mountain pass | Supremacy 1914 | M, rules |
| Q3 | **Build and recruit from one list:** pick a building or unit, see every province where it is possible with cost and payback, click to order | Late in a game you open eight windows for eight farms | Europa Universalis IV | M |
| Q4 | **Rally point:** new companies march to a chosen province and join the army there | New troops lie around in single companies | Crusader Kings 3 | M, rules |
| Q5 | **Number groups:** Ctrl + 1–9 stores the selected armies, the number selects them (speed keys move) | One key to the front | Most strategy games | S |
| Q6 | **Name your armies** | "Army 112" says nothing | Total War | S, rules |
| Q7 | **Next idle army / next idle province** with Tab | No hunting through the list | Civilization | S |
| Q8 | **Find a province or realm** by typing its name | 73 provinces | Paradox games | S |
| Q9 | **Choose which news pops up or pauses,** per kind | One switch for all is too coarse | Paradox games | S |
| Q10 | **Table of your provinces:** output, morale, buildings, free slots, sortable | Find the weak spot at once | Paradox ledgers | M |
| Q11 | **Drag with the middle button; double-click an army** selects all of yours on the screen | Expected by players of the genre | Real-time strategy games | S |

**Recommended first:** Q1, Q3, Q5, Q7 and Q11. Q1 completes the group selection, Q3 saves the most clicks, and the
other three are small. Then Q4 and Q2.

## 3. A choice about dragging

Plain left-drag still moves the map; circling needs Shift or the loop button. The other way round (left-drag selects,
the map moves with the middle button, WASD or arrows) is common on a PC, but would differ from touch screens and from
browser strategy games. *Recommended: keep it as built.*
