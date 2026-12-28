# Code review, 2026-12-26

Asked for by the user: a thorough and honest review, as a senior game developer would do it, with the clean-up done
along the way (D-225). No rule, number or bot was meant to change.

## Verdict

**The foundation is unusually good for a project of this size; the interface was the weak side.** The rules are pure,
deterministic and separated from the screen, and that is what makes multiplayer possible later. Against that stood two
files that did far too much (`ui/map/mapView.js`, `ui/main.js`), the same small helpers copied from file to file, and
about 80 names exported for nobody. That is cleaned up. What is left is listed below; none of it is urgent.

| | Lines | Files |
|---|---|---|
| Engine | about 12,000 | 86 |
| Bots | 2,600 | 22 |
| Host and storage | 1,300 | 40 |
| Interface | 12,800 | 104 |
| Tools | 4,800 | 25 |
| Tests | 18,100 | 150 |

## What is good

- **Layers hold.** No file imports in the wrong direction, the engine reads no clock and no browser, and no province or
  realm of a real map is named in engine or bot code. Tests guard this.
- **Orders are checked strictly**: shape, owner, cost, state. This is ready for untrusted players.
- **Same seed, same match.** This made the clean-up safe: whole matches end in an identical state before and after.
- **Saves** are versioned, with a real save kept for every version.
- **Decisions are traceable**: every `D-nnn` in code and docs exists. No forgotten TODOs.

## Bugs found and fixed

None of them could be seen in normal play. Each of the first three has a test.

| What | Effect |
|---|---|
| An army destroyed on its way to a Port left its order to cross behind in the state | Harmless, but it stayed until the end of the match |
| After a crash of the game's worker, later calls waited for ever | "Save" would never have answered |
| With the simpler browser storage full, half of a new save could stay behind | It took up space and was in no list |
| The dot at the end of a proposed route used the size of the previous zoom | Slightly wrong size |

## Cleaned up

- **Dead code:** unused functions, imports and about 80 needless exports; five settings in the data files and one colour
  sheet variable that nothing read.
- **One copy instead of several:** a new army (five places listed its fields), "is this my province", "is this an
  independent land", number and list formatting, the text for what a cost lacks.
- **Two files split up:** `mapView.js` (its main function went from 1,091 lines to 602) and `main.js` (640 lines to 299).
- **The interface no longer reads numbers out of the engine's English sentences**; the engine hands them over.
- **Two slow spots:** order ids were copied at every step, and every tick asked about war before the cheaper question
  where an army is. **Honestly: this brought no measurable gain in the total time of a match.**
- **New guards:** a test that lists everything a player knows about a stranger's realm out of sight, and one that plays
  ten days and checks that nothing in the state points at something that is gone.

## Left, in the order I would do it

(Item 1 was built the night after: D-232.)

1. **Two unit abilities exist only on paper.** Teutonic Knights should lose morale at half the rate, Naffatun should
   protect the garrison of a fort better. Both are in `units.json`; no code reads them. Build them or take them out: a
   decision about the game, not about code.
2. **Speed in long matches.** The whole state is copied at every step (about 15% of the time), and every view searches
   the whole event log. Both grow with the match and the map. Copying only what changes is a larger job and needs care.
3. **Fog of war hides by exception.** `visibleState` starts from everything and removes what is secret, so a new field is
   visible until somebody hides it. No leak was found, and the new test catches one. Before multiplayer it should be
   turned round: start from nothing, add what may be seen.
4. **Still too long:** `mountMap` (602 lines), `start` in `main.js` (221), `mountWindows` (187), `createEngine` (154),
   `createLocalHost` (148), `buildInfo` (121).
5. **Very long lines:** about 450 lines are longer than 200 characters, most of them in the interface. Hard to read and
   to compare. An automatic formatter would fix it, but that is a new development tool and needs an OK.
6. **No automatic style check.** Unused code was found with a script of my own. A linter would find it on every push.
7. **Small:** the local host keeps a journal of all orders that only tests read; one check in it can never fail.

## How it was checked

- After the clean-up of the rules, one match per map (8 days on All Europe, 12 on the current map) ended in exactly the
  same state as before.
- For the map: 212 pictures and pointer answers, old against new. One differed, and it also differs between two runs of the old code.
- For `main.js`: 162 scripted clicks and keys on PC and phone, old against new, identical.
- Speed on an emulated phone, All Europe, dragging and zooming: 53–54 frames per second, 52–55 before; longest pause about 90 ms, 106–155 before. No real difference in the frames.
- Four matches examined hour by hour (two whole ones on the current map, about 10 days each on All Europe): no loose ends.
- **One existing test was changed:** the guard on who may see the whole map named files that were split. It is as strict as before.

## What was not reviewed

- **Read closely:** engine core, orders, movement, battles, sieges, crossings, capture, levies, trade, diplomacy, fog of
  war, forecast, host, storage, `main.js`, the map view, and three bot files.
- **Only searched by script, not read line by line:** most panels of the interface, most bot files, the Python tools,
  the tests themselves, and smaller engine files such as raids at sea, succession and victory.
- Nobody looked at security beyond the checks on orders, and no real phone was used.
