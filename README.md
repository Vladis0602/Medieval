# Medieval (working title)

Medieval Browser Strategy Game — a medieval real-time grand strategy game in the browser: a Supremacy-style map with commanders, sieges and seasons. PC first, mobile supported, built to go multiplayer later.

**Status:** M2 (combat engine + simulator) done; next is M3 (map).

**Play / dev tools:** [Game (dev build)](https://vladis0602.github.io/Medieval/) · [Balance simulator](https://vladis0602.github.io/Medieval/tools/simulator.html) · [Headless test](https://vladis0602.github.io/Medieval/tools/headless.html)

**Run locally (Node 22+, Python 3, no dependencies):** `npm test` · `npm run headless` · `python3 -m http.server 8000` then open http://localhost:8000/ · CI runs the tests on every push.

| Start here | |
|---|---|
| `CLAUDE.md` | Rules for Claude Code (architecture, conventions, testing) |
| `docs/GAME_DESIGN.md` | Game design document |
| `docs/MILESTONES.md` | Build plan, M0 → M16 |
| `docs/DECISIONS.md` | Decisions log (🟡 = proposed, ⏸ = deferred) |
| `docs/maps/europe/1200.md` | Map & scenario overview + preview (generated) |
| `docs/terrain-tables.md` | Terrain, climate & weather reference (generated) |
| `docs/buildings-tables.md` | Buildings reference with payback numbers (generated) |
| `docs/units-tables.md` | Units: stats, balance results, matchup matrix, military economy (generated) |
| `docs/wireframes/` | PC and mobile screen wireframes |
| `engine/data/` | Game rules data: units, balance targets, terrain, buildings, economy, bot personalities, time |
| `map/<mapId>/` | Map geography (`map.json`) and scenarios (`scenario-*.json`), the source of truth |
| `tools/` | Map validator, doc generator and reference combat simulator (Python 3); `simulator.html` (balance targets with the real JS engine); `headless.js` / `headless.html` run an empty game for 4 game weeks |

Next Claude Code prompt: *"Read CLAUDE.md, the GAME_DESIGN.md sections for the next milestone and docs/MILESTONES.md, then do M3."*
