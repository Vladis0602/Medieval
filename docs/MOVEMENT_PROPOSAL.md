# Moving armies and fleets: review and proposal

Asked by the user on 2026-12-29: movement as smooth as in Supremacy 1914 and Call of War, better visible ways, and fleets that can stop anywhere on a sea route. **Nothing here is built yet.**

## How those games do it

From web search summaries of the Supremacy manual, a fan wiki and Call of War forum threads. The pages themselves could not be opened from here, and some of the threads are several years old.

- **An order is one gesture:** drag the army to its target, or select it, press March and click once. No confirmation is mentioned.
- **"Add target"** makes the way longer, one stop after another. The fan wiki describes the same with Shift + click, ended by a double click.
- **Dropping an army on an enemy** is an attack.
- **At sea** the sources disagree: one guide says ships must pass fixed points, another player calls it much freer. Players ask to be allowed to set the ships' way themselves.

## What is clumsy in our game

Tried in the browser on 2026-12-29 (PC, 1400 × 900) and read from the code.

1. **Four steps with the Move button:** select, Move, click, confirm. Right-click and dragging need two, but nothing on the map shows that they exist.
2. **The army bar covers about a third of the map while you aim**, and the tooltip hides more, often just where you want to go.
3. **The line is faint:** thin yellow dots, under names, icons and armies. No arrow, no direction, no time of arrival on the map.
4. **Clicks go astray:** in a sample of 1,500 clicks on land per zoom level, 12 to 26% meant "stop on the road" and not "go to the province" (within 9 px of a road). A right-click gives that order at once.
5. **Own ways are half a tool:** only by Shift + click, only through towns, not by sea; only the last stop can be removed. A stop can't be moved.
6. **Fleets know only seas and Ports.** A point between two seas doesn't exist in the rules. Hostile fleets that sail past each other between two seas don't meet.

## Proposal

### Step 1 · Orders in one gesture (screen only) — built, D-296
- Move, then **one click: the army goes.** The question stays where it matters: through enemy land, and on touch screens. A refused target says why at the mouse.
- **Undo** for a few seconds after each order, so a wrong click costs nothing.
- While aiming, the bar shrinks to one line and the tooltip to destination, time of arrival and warnings; the rest on request.
- The province is meant unless the mouse is really on the road (about 5 px, not 9), and the end of the line shows which: a ring around the town, or the army's outline on the road.

### Step 2 · A way you can read (screen only) — built, D-296
- A solid line with a dark rim and an **arrowhead**, above names and icons. Gold while you plan, the realm's colour under way, **red where it leads through enemy land**, dashed at sea.
- The **time of arrival at the end of the line**, and a small mark for each day on the way.
- The ways of all your armies stay visible but thin; the selected one is strong. Hostile armies you see get a short arrow in the direction they march, only as far as the rules let you see.

### Step 3 · Bend the way with the mouse (small rule change) — built, D-299
- **Take hold of the line and pull it** over another town or road: that becomes a stop, shown as a numbered flag. Drag a flag to move it, click it to remove it.
- An "Add stop" button does the same as Shift + click.
- Stops may also be points on a road, and a stop in a Port may continue by ship. The rules accept only towns now.

### Step 4 · Fleets stop anywhere on a sea route (rule change) — built, D-301 (without stops on the way for fleets)
- A fleet can be sent to **any point of a lane between two seas**, or on the way from a sea to a Port, and may turn or go on from there. Same line, stops and gestures as armies.
- **What it does there:** it belongs to the nearer sea. It guards, raids, sees and fights there as today, so no gap appears in blockades.
- **Meeting on the way:** hostile fleets that cross on the same lane fight, as armies do on a road. Without this a fleet in the middle of a lane could be sailed through. It means more battles at sea, so it needs a measured comparison.
- Bots keep sailing from sea to sea at first and must cope with fleets in between. Older saves stay valid.
- Armies on hired ships follow the same lanes; they can't stop between two seas for now.

## Order and checks

1 and 2 together first: they fix most of what feels clumsy and don't touch rules, bots or balance. Then 3, then 4 by itself with tests, 12 fast matches and the next full run overnight. Each step can be tried in the test copy before the next one starts.
