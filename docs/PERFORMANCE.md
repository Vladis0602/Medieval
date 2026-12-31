# Performance — budget and check

The map must stay smooth on a mid-range phone (D-082, D-083). This page holds the budget and the
check to run at the end of every milestone that changes the map or adds something that moves.

## Rules (D-083)

1. **Two map layers.** The base map SVG (provinces, terrain, borders, coast, names, seats) changes
   only on rare events: an owner change, fog of war, a new map. Everything that moves or changes
   often goes on the **overlay layer** above it: armies, routes and ETAs, hover and selection,
   sieges, battle markers. The overlay follows the same camera, and is moved with the base map
   during gestures.
2. **At most one screen update per frame.** The engine gives timestamps (an army leaves A at t1 and
   reaches B at t2); the screen moves markers between them every frame. Panels and texts update only
   when what they show changed.
3. **Engine and bots off the screen's thread (D-157).** They run in a Web Worker, which sends the
   screen only the changed parts of `visibleState` (CLAUDE.md rule 7), at most one answer per frame.
   With `?debug=1` the menu says "in the worker", or "in the page" where a browser allows none.
4. **Not now:** a cheaper base map (plain borders, coarser outlines when zoomed out, no coast shading
   on phones) and a "low detail" setting, only if a check fails. A Canvas or WebGL renderer
   (reversing D-013) only if SVG with these rules can't meet the budget.

## Budget

Measured in Chrome DevTools, phone emulation (Pixel 7), CPU slowdown ×4:

| What | Budget |
|---|---|
| Drawing work (Rasterize / Paint) per frame while panning or pinching | ≤ 4 ms |
| Same, with every army of a running game moving on the map at x5000 | ≤ 4 ms |
| Longest main-thread task while the game runs at x5000 | ≤ 50 ms |
| The sharp redraw when the fingers lift | one frame, ≤ 100 ms |

For reference (D-082, D-083, without the ×4 slowdown): the map standing still costs 0.2 ms per
frame, a pinch and pan 0.9 ms, 30 moving markers on the overlay 0.7 ms; the same 30 markers drawn
inside the base map cost 25 ms.

## Results: M12 (2026-12-23, D-168)

Playwright, 7 s per case, Pixel 7 emulation with CPU ×4 slowdown, and a PC window without slowdown.
"Day 15" is a saved game with nine bots at war. Times are per frame; long tasks are over 50 ms.

| Case | Frames per second | Paint + raster | Long tasks |
|---|---|---|---|
| Phone, day 1, dragging, x336 | 64 | 1.5 ms | none |
| Phone, day 15, dragging, x336 | 64 | 1.8 ms | none |
| Phone, day 15, zoomed right out, x336 | 64 | 1.5 ms | none |
| Phone, day 15, pinching, x336 | 65 | 1.9 ms | 50 and 58 ms (sharp redraws, budget 100) |
| Phone, day 15, realm or province window open, x336 | 62 | 1.0 ms | none |
| Phone, day 1, dragging, x5000 (debug) | 65 | 2.5 ms | one of 70 ms, as the finger lifts |
| Phone, day 15, zoomed out, full map with 36 armies, x5000 (debug) | 64 | 4.3 ms (budget 4) | none |
| PC 1280 × 720, day 15, zoomed right out, x336 | 63 | 0.3 ms | none |
| PC 1920 × 1080, the same | 52 | 0.5 ms | none |

The last row drops frames although the page works under 3 ms per frame. The test machine has no
graphics card, so it moves the picture on the processor; a PC with one should not show this (not tested).

With debug tools on, province ids double the text on the map: a sharp redraw then takes up to 100 ms.
Measure without them.

## M12.5: marks on the map (2026-12-23, D-169)

Emulated phone as above, day 12, x336, 7 s of dragging with a zoom step about every second, two runs each; compared
with M12 on the same machine. This script zooms far more than the one above, so compare only within this table.

| | M12 | M12.5 |
|---|---|---|
| Frames per second | 57, 55 | 54, 55 |
| Paint + raster per frame | 5.1, 5.6 ms | 5.1, 5.2 ms |
| Longest redraw after a zoom (budget 100 ms) | 74, 82 ms | 90, 98 ms |

Close to the budget: anything more on the base map has to be measured first.

### M12.6 (2026-12-23): speed x672 and the draft of all Europe

Same emulated phone (Pixel 7, CPU slowed 4×), start of a game at x672, dragging and zooming for 7 s, one run each.

| | Current map | All Europe, phone | All Europe, PC |
|---|---|---|---|
| Frames per second, still / moving | 60 / 59 | 60 / 54 | 60 / 55 |
| Longest pause (budget 100 ms) | 61 ms | 80 ms | none over 50 ms |

Not measured: paint per frame, and a late game with many armies.

### Sea routes and port icons (2026-12-26, D-220)

Emulated phone as above, All Europe at the start, 8 s of dragging and zooming, two runs each on the same machine.

| | Before | After |
|---|---|---|
| Frames per second | 54, 56 | 54, 54 |
| Longest pause (budget 100 ms) | 136, 115 ms | 78, 101 ms |

Both are around the budget on this machine; the runs differ more from each other than before from after.

## Results: All Europe finished (2026-12-26, D-224)

Playwright, Pixel 7 emulation with CPU ×4 slowdown, All Europe (184 provinces, 19 realms), debug off. "Lifts" are the sharp
redraws when the finger lifts; the test drags and lifts about four times a second, more than a player does. Paint per frame was not measured.

| Case | Frames per second | Long tasks |
|---|---|---|
| Match running on day 2 at x672, map standing still | 60 | none |
| The same, dragging up close | 42 (43 before D-224) | lifts of 50 to 105 ms, budget 100 |
| The same on the current map | 57 | lifts of 53 to 59 ms |
| Day 1, dragging and zooming, three runs | 54 to 55 (53 to 55 before) | longest 86 to 115 ms (100 to 136 before) |

The big map is slower to drag up close, and its redraw sits at the edge of the budget. No single layer causes it: hiding the names, port
icons and badges together takes nearly all long tasks away, hiding one of them little. If a real phone stutters, leave out what lies off the screen in
these three layers first.

### Only what is in view (2026-12-26, D-226)

Emulated phone as above, day 1, dragging up and down for 5 s, two runs each. "Close" is two steps in from the opening view.

| | Before | After |
|---|---|---|
| All Europe, opening view: frames per second | 50, 52 | 54, 55 |
| the same: pauses over 50 ms, out of about 10 lifts | 10, 12 | 3, 4 |
| All Europe, close: frames per second | 55, 55 | 58, 59 |
| the same: drawing work in 5 s | 2.3, 2.4 s | 1.3 s |
| Current map, close: frames per second (one run) | 60 | 60 |

The causes were not the names and icons, as guessed above: (1) the coast and the borders were single lines over the whole
map, drawn whole however little was on screen; (2) every redraw makes the browser go over all shapes, 2,300 with their copies.
In the opening view of a phone much of All Europe is inside the drawn area, so less can be left out there.
Leaving out coast points closer than 0.6 px changed nothing: there are none.

### The manuscript look (2026-12-27, D-245)

The first measurement only dragged back and forth over the same land and found nothing. The user saw the stutter: every
province worked out its mountains and trees when it first came into view. A long scroll over new land shows it
(All Europe, one step in, seven long drags; emulated phone with CPU x4, and PC 1600x900; typical of two or three runs):

| | Before D-245 | First version | Now |
|---|---|---|---|
| Phone: frames per second | 57 | 46 | 56-57 |
| Phone: longest pause between frames | 50-67 ms | 300 ms | 50-100 ms |
| PC: frames per second | 51-58 | 38 | 49-56 |
| PC: longest pause between frames | 33-67 ms | 233 ms | 50-83 ms |
| Phone: map on screen after | 1.4-1.9 s | not measured this way | 1.3-1.7 s |

What helped: a third as many marks; a quick inside test (`insideTest`); one drawing per province instead of one for
everything in view; and working them out in idle moments after the map is on screen. The land picture adds about 1 MB
to the first download, after the map itself. **So the check below must also scroll over land not seen yet.**

### Two-year matches on a PC (2026-12-31)

See `docs/reviews/speed-2026-12-31.md`: day 42 runs as smoothly as day 1; loading and the redraw after a zoom are the slow parts.

## Check (about 10 minutes, on the PC)

1. Run `python3 -m http.server 8000` and open http://localhost:8000/ in Chrome or Edge.
2. Open DevTools (F12) and turn on the device toolbar (Ctrl+Shift+M); pick a phone such as Pixel 7.
3. In the **Performance** tab, open the settings (gear) and set **CPU: 4× slowdown**.
4. Start the game at x5000 (from M5: with armies on the move). Click **Record**.
5. For about 5 seconds, drag the map around and zoom in and out (Shift+drag pinches in the device
   toolbar). Then stop recording.
6. Read the result:
   - **Frames** row: mostly green; no long red stretches while you were moving the map.
   - **Main** row: no task with a red corner longer than 50 ms.
   - **Summary** (bottom, with the whole recording selected): divide *Rendering* + *Painting* by
     the number of seconds × 60 for a rough figure per frame, against the budget above.
7. Then on a real phone: open the dev build, pan and pinch for a minute. It should follow your
   fingers without stutter.

Write the result (pass, or what failed) in the milestone's report. A failure is fixed in the same
milestone, starting with rule 4's cheaper options.

A scripted version of this check (Playwright, which this repo doesn't use yet) is open: it needs
your OK as a dev-only dependency (D-083).
