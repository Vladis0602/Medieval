# CLAUDE.md

Project context and rules for Claude Code. Read this before every task.

## Project

**Name:** <PROJECT_NAME>
**What it is:** A medieval real-time grand strategy game in the browser. It has a Supremacy-style province map and pacing, plus commanders (Crusader Kings), sieges and supply (Total War), and AoE-style unit counters.
**Platforms:** **PC browser first**, mobile browser supported.
**Current phase:** v1 — single-player vs bots, one hand-made regional map, saved locally. It is built so the same engine can later run on a multiplayer server.
**Design source of truth:** `docs/GAME_DESIGN.md`. If code and the design doc disagree, stop and ask. Do not quietly pick one.

## Developer context

- Solo developer, working on a **PC** (since 2026-12-20, D-068; earlier work was done on an Android phone). The game targets PC first and still supports mobile browsers.
- Local tools: Node 22+ and Python 3 (on Windows, `py` instead of `python3`). Still **no npm dependencies** and no build step: the game is plain ES modules.
- Every change must be testable in a browser in both layouts: the **PC layout** in a normal window, and the **mobile layout** via the browser's device emulation (DevTools → device toolbar, Ctrl+Shift+M in Chrome/Edge; any width below 900 px, touch). Check on a real phone at least once per milestone that changes the UI.
- Explain any manual step (deploy, config) in plain numbered steps.

## Tech stack

- Vanilla JavaScript (ES modules) + HTML + CSS. No framework unless agreed.
- Map rendering: SVG (D-013 in `docs/DECISIONS.md`). Wireframes: `docs/wireframes/`.
- Storage: IndexedDB (fallback localStorage) for single-player saves.
- Tests: `node:test` (built in, no dependencies), run with `npm test` (same as `node --test "tests/**/*.test.js"`; Node 22 no longer accepts a bare folder). Test files end in `.test.js`.
- Dev build: GitHub Pages from `main` (D-063); CI on every push (D-064).
- Map tooling: Python 3 scripts in `/tools` (dev-only, see below).
- Future backend: <Cloudflare Durable Objects | Supabase>. The engine must run there unchanged.

## Folder layout

```
/engine        Pure game rules. No DOM, no window, no storage, no Date.now(), no Math.random().
/engine/data   Static definitions: diplomacy.json, units.json, balance_targets.json, terrain.json, buildings.json, economy.json, bot_personalities.json, time.json, traits.
/engine/events Event card definitions (JSON) and the event resolver (v1.5).
/map/<mapId>/  map.json (static geography: provinces, terrain, adjacency, later polygons) + scenario-<id>.json (owners, forts, realms, rulers, starts). One folder per map; a map can have many scenarios.
/ui            Rendering and input. Reads the visible state, dispatches orders.
/ui/dom        In-place page updates (patch.js): every panel that refreshes while the game runs uses patchHtml (D-104).
/ui/parts      Shared pieces: icons.js (the SVG icon set), cost.js, window.js (window heads, tabs), tooltip.js. Colours, sizes, fonts and button types are variables and classes in ui/theme.css: use them, no emoji icons or one-off colours (D-105).
/ui/pc         PC-specific layout pieces (side panels, hotkeys).
/ui/mobile     Mobile-specific layout pieces (bottom sheets, long-press).
/bots          Bot decision logic. Produces orders like a player would: index.js asks each behaviour in turn, every order carries its reason (D-146).
/host          "Local host": runs the engine in single-player (clock, speed, pause, save/load). playerHost.js wraps it and hands out only visibleState (D-136). Both run in a Web Worker (worker.js, session.js); the UI talks to gameHost.js, whose submit() returns a promise (D-157). friendlyBots.js is a debug helper (D-145).
/storage       Save/load + schema migrations.
/tools         Dev tools: validate_map.py, build_docs.py, combat_sim.py (reference combat simulator), tune_units.py, build_units_doc.py, build_combat_reference.py (parity fixture); simulator.html + balance.js (same targets, real JS engine); seasonTargets.js + siegeTargets.js + commanderTargets.js + season_sim.js (levy cost, winter loss, siege timing and commander targets, JS only, D-119, D-127, D-134); headless.js/.html; botGames.js + bot_games.js (bot-vs-bot matches and their report, D-160); build_shapes.py + shapes/editor.html with its local helper shapes_server.py (province shapes editor); import_coast.py (real coastline from Natural Earth); import_regions.py (real regional borders from Natural Earth).
/tests         Unit tests mirroring /engine, /map, /bots.
/docs          Design doc, decisions, milestones, performance budget.
```

## Core architecture rules (non-negotiable)

1. **The engine is pure.** `advanceTo(state, time)` and `applyOrder(state, order, time)` return new state. No side effects, and the engine never reads the clock.
2. **Orders are the only way to change state.** Shape: `{orderId, playerId, issuedAt, type, payload}`. The UI and bots never change state directly.
3. **The engine validates every order:** ownership, cost, requirements, legality. Treat every order as potentially malicious, because in multiplayer it will be.
4. **Deterministic randomness.** All randomness goes through `engine/rng.js`, seeded with `seed(gameSeed, eventId)`.
5. **State is plain JSON.** No classes or functions in state. Use stable string ids (`"prov_12"`, `"army_7"`, `"char_3"`), never array indices.
6. **Static vs dynamic state.** Map and unit definitions are static data; game state holds only what changes.
7. **Fog of war is a view function.** `visibleState(state, playerId)` filters state. The UI only ever renders this filtered view, even in single-player.
8. **Append-only event log.** Every meaningful outcome (`BattleResolved`, `ProvinceCaptured`, `CommanderCaptured`, `SeasonChanged`, …) is pushed to `state.events`. The UI reads notifications and battle reports from it.
9. **Balance numbers live in `/engine/data`.** No magic numbers in logic.
10. **Single-player conveniences live in `/host`, never in `/engine`.** Pause, speed and save/load are host features behind `mode === "singleplayer"`.
11. **Versioned saves.** State carries `schemaVersion`. Any change to the state shape needs a migration in `/storage/migrations`.
12. **The engine must be portable.** It must run in the browser and in Node / Cloudflare Workers: no browser APIs and no imports from `/ui` or `/host`.

## Map data rules

- `map/<mapId>/map.json` and `map/<mapId>/scenario-*.json` are the single source of truth. Never hard-code map or scenario data in JS.
- **Geography vs scenario:** `map.json` holds only what never changes between eras (terrain, resources, culture, coordinates, neighbors). Owners, forts, capitals, realms and characters belong in the scenario file.
- After any edit to map data, run `python3 tools/validate_map.py` then `python3 tools/build_docs.py` from the repo root. Both must pass. Commit the regenerated files in `docs/maps/<mapId>/`, which must never be edited by hand.
- Province ids (`prov_*`) are permanent once used in saves. Rename with a migration only.
- **Province shapes** are generated: edit `map/<id>/shapes_src.json` (extra seeds, off-map seeds; the coastline is imported from Natural Earth with `python3 tools/import_coast.py <id> --write`, D-077) and the `assign` section of `map/<id>/regions_src.json` (which real regional unit goes to which province; the units are imported with `python3 tools/import_regions.py <id> --write`, D-080), then run `python3 tools/build_shapes.py <id> --write`, or do both from the shapes editor (`python3 tools/shapes_server.py`, D-075). Never hand-edit `polygon` in `map.json`. The tool must report 0 mismatches between shared borders and land/pass links before committing.

## Terrain rules

- Every terrain, feature, climate and season effect comes from `engine/data/terrain.json`. No terrain numbers in JS code.
- Units get terrain behavior from their class (derived from tags, as defined in `terrain.json`). Unique units may override.
- Province production is **derived** (terrain × main resource × features), never stored in `map.json`.
- If the engine formula changes, update the mirror functions in `tools/maplib.py` (`production`, `production_now`, `season_factors`, `speed_in`, `link_hours`, `attrition`) in the same task, and regenerate `docs/terrain-tables.md`. A test should compare JS and Python results on a few provinces.

## Unit & combat rules

- Units, prices, upkeep and combat constants come from `engine/data/units.json`; balance goals from `engine/data/balance_targets.json`. No unit numbers in JS.
- The JS combat code must reproduce `tools/combat_sim.py` exactly (GDD §10): stat scale ×10, minimum hit 10, charge negation, screening, continuous strength, fort walls, retreat. A parity test compares both on every target.
- **Never change a unit stat, price or combat constant without running the simulator.** All targets must pass; change balance-critical stats (`docs/units-tables.md` §8) in steps of 3% or less; changing a target needs a DECISIONS entry.
- After changing `units.json`, `balance_targets.json` or `combat_sim.py`, run `python3 tools/build_docs.py`: it regenerates `tests/fixtures/combat_reference.json`, which the JS parity test compares against (D-067).
- Unique units are `delta`/`set` changes from their base unit; never give them absolute copies of base stats.
- The **battle forecast** calls the real combat code with randomness off. Never write a separate estimate formula. The forecast only uses what the player can see (`visibleState`).

## Building rules

- Everything about buildings (slots, costs, growth, effects, placement, upkeep, unit requirements, capture, raiding) comes from `engine/data/buildings.json`; resource values and trade constants from `engine/data/economy.json`. No building numbers in JS.
- The engine validates every `Build` order: slot available, placement allowed, level ≤ max, no construction blocked (siege, enemy present, recently pillaged), resources available.
- Keep `tools/maplib.py` building functions (`slots`, `placement_ok`, `level_cost`, `level_hours`, `payback_hours`) in sync with the engine, with a comparison test.

## Asymmetry & diplomacy rules

- **No realm is self-sufficient, on any map** (GDD §18a, D-025). A scenario must pass the asymmetry check in `validate_map.py`. If a data change breaks it, fix the data; never loosen the thresholds without a DECISIONS entry.
- Alliance size, affinities and victory thresholds come from the scenario file; bot parameters from `engine/data/bot_personalities.json`. No diplomacy numbers in JS code.
- The engine rejects any trade order between realms that are not allied, and any alliance order that breaks size, cooldown or truce rules. Each rule needs a test.
- Bots compute their realm profile with the same formulas as `tools/maplib.py` (`realm_profiles`, `home_terrain_fit`). Keep them in sync, with a comparison test like the terrain one.

## Multi-map rules (keep new maps cheap)

1. Game state and saves always record `mapId` and `scenarioId`. Loading picks the map by these ids; nothing assumes `europe` or `1200`.
2. **No province, realm or culture ids in `/engine` or `/bots` code.** Special cases go into data (e.g. a province property or a scenario rule), never `if (id === "prov_constantinople")`. Tests may use ids from small test fixtures in `/tests/fixtures`.
3. The engine accepts any valid map: any number of provinces, realms and minors, any culture that has data in `/engine/data`.
4. Event cards (v1.5) carry a `scope`: `global`, `map:<mapId>` or `scenario:<mapId>/<scenarioId>`.
5. Map-specific UI assets (backgrounds, coats of arms) live in `/ui/assets/maps/<mapId>/`; the UI must still work with placeholders if they're missing.
6. A new map or scenario is "done" when the validator passes, its docs are generated, and 20 headless bot-vs-bot games finish (M11 tooling).

## UI rules (PC first, mobile second)

- Design the PC layout first: side panels, hover tooltips, right-click orders, hotkeys.
- Every PC interaction needs a mobile equivalent: hover → tap or long-press, right-click → select target + confirm, side panel → bottom sheet.
- Never put essential information only in a hover tooltip.
- Tap targets ≥ 44 px in the mobile layout.
- Switch layouts by viewport width and input type, not by user-agent sniffing.
- **Performance (D-083, `docs/PERFORMANCE.md`):** the base map SVG changes only on rare events; anything that moves or changes often (armies, routes, hover, selection, sieges) goes on the overlay layer. At most one screen update per frame. Run the performance check at the end of every milestone that changes the map or adds something that moves.

## Coding conventions

- Small modules, named exports, JSDoc types on public functions.
- Functions under ~50 lines where practical.
- Names: `camelCase` functions/variables, `UPPER_SNAKE` constants, `PascalCase` event and order types.
- No new dependencies without asking first.

## Testing

- Every engine rule change needs a unit test: economy tick, levy penalty, supply and attrition, season change, movement timing (per unit class and terrain), terrain combat and charge rules, climate severity, siege stances and on-site siege building, commander capture, order validation.
- Combat, siege and event tests use fixed seeds and assert exact results.
- A **determinism test**: the same seed and the same orders must produce identical state.
- A **catch-up test**: `advanceTo(state, t)` in one call must equal advancing in many small steps.
- Run tests before reporting a task as done, and report the result.

## How to work on tasks

1. Read the relevant section of `docs/GAME_DESIGN.md` and the current milestone in `docs/MILESTONES.md`.
2. Keep each change to a single milestone task. Don't start the next one unasked.
3. If the design is ambiguous, list the options and ask. Don't guess silently.
4. After finishing: summarize what changed, how to test it (PC layout and mobile layout), and any open questions. **End every report with the links below.**
5. Record any architectural choice in `docs/DECISIONS.md` (date, decision, reason).

## Running it locally (PC)

From the repo root:
- Tests: `npm test`. Headless 4-week game: `npm run headless`. Bot-vs-bot report, 100 matches with every realm a bot, about 13 minutes on 4 cores: `npm run botgames -- --write` (run it after changing bots, scenario or balance numbers). Levy, season, siege and commander targets: `npm run seasons` (run it after changing levy, season, production, fort, siege or commander numbers).
- Map and balance checks: `python3 tools/validate_map.py`, `python3 tools/combat_sim.py`, then `python3 tools/build_docs.py` (regenerates `docs/` and the combat reference; commit the results).
- Play locally: `python3 -m http.server 8000`, then open http://localhost:8000/. Pages must be served over http: ES modules don't load from `file://`.
- Shapes editor: `python3 tools/shapes_server.py`, then open http://127.0.0.1:8001/tools/shapes/editor.html (needs numpy, scipy and matplotlib, like `build_shapes.py`).

Workflow: work on a branch, open a pull request, wait for the green CI tick, merge. GitHub Pages updates a few minutes after the merge; if the browser still shows the old version, hard-reload (Ctrl+F5) or clear the cache.

## Links (include in every report)

- Game (dev build): https://vladis0602.github.io/Medieval/
- Balance simulator: https://vladis0602.github.io/Medieval/tools/simulator.html
- Headless test: https://vladis0602.github.io/Medieval/tools/headless.html
- Shapes editor: https://vladis0602.github.io/Medieval/tools/shapes/editor.html (view and Copy JSON only; saving and rebuilding need the local helper, see above)
- UI v2 mockup (M5.5): https://vladis0602.github.io/Medieval/docs/wireframes/ui-v2.html (`?screen=army` for the army view; example numbers)

Add new dev pages here as they appear.

## Debug tools (build early)

- `?debug=1`: tick counter, province ids, a menu switch for the full map without fog of war (off at the start, D-136), supply limits shown, and the realm overview (Realms button or O: every realm's stocks and income per tick, with a breakdown, and each bot's personality and what it did lately and why, D-146).
- "Bots accept every offer" in the same menu section: bot realms say yes to peace, alliances, trade and calls to arms (D-145), instead of deciding themselves (D-154).
- With it, the menu also has the x5000 speed (key 3), tick, seed, Simulator and Headless. The menu's "Debug tools" switch turns `?debug=1` on and off.
- `?seed=123` for reproducible games. Without it every new game gets a random seed, shown in the debug tools.
- `?realm=hungary` (or the "Playing as" picker in the menu) to play another realm until the new-game screen (M12).
- Event log viewer (raw JSON).

## Out of scope for v1

Real multiplayer networking, accounts, chat, diplomacy beyond war/peace/ransom, family trees, religion, naval units, monetization, sound. The architecture rules above keep multiplayer possible. Do not build networking code unless a task asks.
