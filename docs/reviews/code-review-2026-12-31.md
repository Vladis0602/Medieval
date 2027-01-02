# Code review, second round (2026-12-31)

The first round was on 2026-12-26 (D-225). Since then the game has grown by more than a quarter: from 28,700 to 36,800 lines
without tools and tests (engine 13,700, bots 3,100, interface 18,400, host and storage 1,600), tests from 18,100 to 23,200.
Asked for by the user as a list; only leftovers were removed.

## Verdict

**The rules are in very good shape, the interface is the side that ages.** Engine and bots are still pure and separated, and
99.9% of their lines are run by a test. In the interface it is 83% of the files tests load at all, and 13 files with 1,500
lines, which connect the parts, are never loaded by a test. Whatever breaks there is found by looking, not by the tests.
That is also where most of the changes of the last days went.

## Checked and good

- **Layers:** no import in the wrong direction, no clock, chance or browser in engine and bots, no real province or realm in their code.
- **Numbers:** what is left in engine and bots are roundings, conversions and constants of the random generator.
  The figures in the data files that no code names are notes, or are found by id.
- **No forgotten TODOs, no file nobody uses, no CSS class or decision number that leads nowhere.**
- **What came since the first round** was read: espionage, revolts, Great Works, experience of companies, fleets at any point of
  a lane, crossings, pack horses, and the bots' guards, caution and agents. No mistake was found. Passing strength between
  companies held in 20,000 random plays.

## Removed

Five unused imports and one unused function.

## Left, in the order I would do it

**Built the same day: 1 (D-327), 3 and the interface's part of 4 (D-325).** `deepFreeze` and the cancelled orders are in the engine and were left alone.

| | What | Why it matters | Size |
|---|---|---|---|
| **1** | **No test clicks through the real page.** Add one that starts a match in a browser, opens every window, gives a march, saves and loads, and fails on any error. It needs a browser on GitHub's machine, so a new tool for tests only | It would cover the 13 untested files and the map at once, at least for errors; how things look still needs eyes | Medium; needs an OK for the tool |
| **2** | **The map's main function has grown back**, from 602 lines to 735; `start` in `main.js` 262, `mountWindows` 222 | Every new idea on the map touches it; changes get riskier | Medium, best after 1 |
| **3** | **Text sizes:** five names exist (`--size-xs` to `--size-xl`), but about 50 places use 23 sizes of their own | Windows look slightly uneven (look review, point 8) | Small to medium, looking at every window |
| **4** | **Small helpers copied:** `safeStorage` in 7 files, `deepFreeze` in 3, `signed` in 4, the check and refund when an order in a queue is cancelled in 3 | A fix in one is forgotten in the others | Small |
| **5** | **Fog of war hides by exception:** a new field is visible until somebody hides it. A test guards it | Before multiplayer it should be turned round | Medium, only before multiplayer |
| **6** | **No automatic style check**, and about 360 lines longer than 250 characters | Hard to read and compare | Needs an OK for a tool |

## Not reviewed

Read closely was only what is named above; the rest was searched by script. The Python tools, the random map generator, the
route editor and the tests themselves were not read. Lines run by a test are not proof that they are right.
