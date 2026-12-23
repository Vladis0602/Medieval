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
