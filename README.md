# Restless Crowns

A medieval real-time grand strategy game in the browser. Rule a realm of the year 1200: build up provinces, call levies, march and besiege, trade and fight at sea, and win the year alone or with allies, against bots. PC first, phones supported. No install and no account; games are saved in your browser.

**Status:** version 1 is feature-complete and being playtested. Main map: All Europe (203 provinces, 30 realms); also a smaller Europe (9 realms) and a first random map. What is left: `docs/V1_PROPOSAL.md`.

**Play / dev tools:** [Game (dev build)](https://vladis0602.github.io/Medieval/) · [Balance simulator](https://vladis0602.github.io/Medieval/tools/simulator.html) · [Headless test](https://vladis0602.github.io/Medieval/tools/headless.html)

**Run locally (Node 22+, Python 3, no dependencies):** `npm test` · `npm run headless` · `python3 -m http.server 8000` then open http://localhost:8000/ · CI runs the tests on every push.

| Start here | |
|---|---|
| `CLAUDE.md` | Rules for Claude Code (architecture, conventions, testing) |
| `docs/GAME_DESIGN.md` | Game design document |
| `docs/MILESTONES.md` | Build plan, M0 → M16 |
| `docs/DECISIONS.md` | Decisions log (🟡 = proposed, ⏸ = deferred) |
| `docs/V1_PROPOSAL.md` | What version 1 still needs, and what comes after it |
| `docs/maps/europe_full/1200.md` | Map & scenario overview + preview (generated) |
| `docs/terrain-tables.md` | Terrain, climate & weather reference (generated) |
| `docs/buildings-tables.md` | Buildings reference with payback numbers (generated) |
| `docs/units-tables.md` | Units: stats, balance results, matchup matrix, military economy (generated) |
| `docs/wireframes/` | PC and mobile screen wireframes |
| `engine/data/` | Game rules data: units, balance targets, terrain, buildings, economy, bot personalities, time |
| `map/<mapId>/` | Map geography (`map.json`) and scenarios (`scenario-*.json`), the source of truth |
| `tools/` | Map validator, doc generator and reference combat simulator (Python 3); `simulator.html` (balance targets with the real JS engine); `headless.js` / `headless.html` run an empty game for 4 game weeks; `bot_games.js` plays bots against bots |

