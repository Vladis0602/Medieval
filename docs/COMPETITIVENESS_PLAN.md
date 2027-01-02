# Plan: how Restless Crowns can stand beside its rivals

2026-12-28. **A proposal; nothing here is built or decided.** It turns the SWOT analysis of 27 December into steps, checked against the game as it is now (All Europe, 203 provinces, 30 realms) and against the 100 bot matches at Swift pace of 28 December. Sizes: **S** less than a session, **M** one session, **L** several.

## 1. Where we can win, and where we can't

We won't match Crusader Kings 3 on characters, Total War on battles or Age of Empires on speed. We can be **the medieval grand strategy game you can finish in an evening, in a browser, with nothing to buy that helps you win**. Every step below serves one of these four promises:

1. **It ends well.** A match has a finish worth playing for.
2. **It is fair and explains itself.** Bots get no bonuses; odds are shown before you act.
3. **It respects your time.** No waiting, no daily duty to log in, no chores.
4. **It makes stories.** You remember who betrayed you.

## 2. What annoys players of the rivals, and our answer

| Game | Complaint | Our state today | Step |
|---|---|---|---|
| Supremacy 1914 | [Pay-to-win is the top complaint](https://niklasnotes.com/dashboard/game/4971/supremacy_1914) in one review analysis; also on [Trustpilot](https://ca.trustpilot.com/review/supremacy1914.com) | Nothing is sold. Say so on the start screen, and keep it a rule | 9 |
| Supremacy 1914 | Slow pace and long waits | Solved alone (pause, speeds, paces); open for multiplayer | 8 |
| Call of War | [Maps empty out as players leave](https://www.playsupremacy.com/en/forums/call-of-war-1942/call-of-war-1942-suggestions-criticism/managment-of-inactive-players-310e7cfb) | Our bots can take over a seat; the server part isn't built | 8 |
| Crusader Kings 3 | [Too easy once you are large](https://steamcommunity.com/app/1158310/discussions/0/4353368163567181439) | Partly solved: size costs, bots resist the leader. The leader on day 21 still wins 96 of 100 matches | 2 |
| Crusader Kings 3 | Wars without depth | Solved: sieges, supply, seasons | – |
| Total War | [Agents swarm over the map](https://pcgamer.com/its-time-for-total-war-to-overhaul-its-crappy-agent-system) | No agents yet. Ours are few and never walk the map | 4 |
| Total War | [Bots with hidden bonuses](https://forum.quartertothree.com/t/total-war-warhammer-2/129123/1285) | Solved: none at any level | – |
| Age of Empires II | [Hard to learn, newcomers get rushed](https://forums.ageofempires.com/t/agressive-play-might-be-fun-for-pros-but-its-turning-away-newcomers/234768) | Partly: calm start and hints, but nothing guides you after them | 3 |
| Most of them | Decided long before the end | **Our problem too** | 2 |

These are single posts, one review analysis and one magazine column. They show what annoys people, not how many. I read the search summaries, not every page.

## 3. What the matches say about us

- **All 100 matches ran to the last day.** An early win needs 50% of all points alone or 60% together. With 30 realms the winners end with 14% (median; the highest was 21%), so that rule can never apply on All Europe.
- **The end is known a week early.** The side leading on day 14 won 73 of 100 matches; on day 21, 96 of 100.
- **The SWOT's cure needs other numbers.** It proposes a countdown for a side that leads the next by 25%. Only 11 of 100 matches *ended* with such a lead; 55 ended with a lead of 10% or more.
- **Gold decides everything, goods nothing.** See `GOLD_AND_GOODS_PROPOSAL.md`.
- **Nothing happens at home.** There was no revolt in a typical match.

## 4. The steps, in order

Each step is finished, tested and tried by you before the next one starts. One full overnight run closes every step that changes balance.

### Step 0. Play and merge what we have
- **You** play one match on All Europe on the PC and a few minutes on your phone. Note when you were bored, lost or annoyed.
- I fix what you find; then the pull request and merge, when you say so.
- **Why first:** the live game is far behind the branch, and no bot can tell us whether it is fun.

### Step 1. Make every resource matter (M, balance)
- The changes in `GOLD_AND_GOODS_PROPOSAL.md`: upkeep and prices partly in grain, timber, iron and horses.
- **Why before the rest:** feasts, mercenaries and spies all need prices, and prices only mean something once gold isn't the only thing that counts.
- **Done when:** the targets in that proposal are met.

### Step 2. A finish worth playing for (M, balance)
*A newer proposal, made for two-year matches, is in `YEAR_TWO_PROPOSAL.md`; it advises against the countdown (2026-12-30).*
1. **Crowning countdown (S).** From day 14 a side far enough ahead of the next starts a public countdown of 3 days. The others can break it by closing the gap. First record the gap between the first two sides on every day of the bot matches, then choose the lead; I expect about 10%, not 25%.
2. **Early-win rule per scenario (S).** Shares that fit 30 realms, set in the scenario file.
3. **Revolts (S).** Any province below 30% morale may rise. The code exists for succession crises. It brakes whoever conquers too fast.
4. **Feasts (S).** 1,500 grain and 20 horses for +10 morale over 3 days, at most once a week.
- **Bots** hold feasts, garrison restless land, and gather against a side whose countdown runs.
- **Done when:** 30–60% of bot matches end before day 28; the leader on day 14 wins at most 65%; no realm above twice its fair share.

### Step 3. A better first hour (M)
1. **Council goals.** Two at a time after the hints end, such as "Take Holland within 6 days" for a small reward. They come from what the bots already work out for a realm. *Built without a reward, two for every season (D-260).*
2. **Advisor.** "What should I do?" shows the bot's own reasoning for your realm, and can be switched off.
3. **Fewer clicks:** rally points, so new companies march to a chosen army by themselves.
- Crusader Kings 3 reworked its tutorial around [short, interactive steps in a real campaign](https://gamedeveloper.com/design/deep-dive-refreshing-the-crusader-kings-iii-tutorial-mode-through-optimized-ux); we follow that idea.
- **Done when:** three people who never saw the game take their first province within 15 minutes, without help.

### Step 4. Espionage, part one: knowing (M)
- **Two agents for every realm,** ordered from the court. Nothing walks on the map.
- **Three missions:** scout a province (40 gold, 6 h), shadow an army (60 gold, 6 h), survey a realm's stocks and income (90 gold, 12 h). Counter-spies guard one province for 1 gold an hour.
- **The odds are shown and explained** before you send anyone. A seen agent is lost, and a new one takes 2 days.
- **In the code:** `engine/data/espionage.json`, `engine/orders/espionage.js`, sight in `engine/vision.js`, a save migration, an Agents page in the court, and bots that scout before a siege.
- **Little balance risk,** because it does no damage. A good test of whether players like agents at all.

### Step 5. Espionage, part two: harming (M, balance)
- **Missions:** spread unrest (needs the revolts of step 2), arson, spoil a fort's stores. Only against enemies and independents, never against allies or during peace or truce.
- **The victim always learns of the damage,** but of the culprit only if the agent was seen. It needs its own message without the name, with a test: today an event is sent whole to every realm it names, which would give the culprit away.
- **Later, if it is liked:** false letters that lower the trust between two allies, a gate opened for one storm, a captive freed.
- **Done when:** realms spend 5–15% of their gold on agents, suffer at most 6 sabotages a match, and a realm that never uses agents wins at most 10 percentage points less often.

### Step 6. Wars with a purpose (L, balance)
1. **Peace with terms (M):** gold, one occupied province or a captive as part of the offer.
2. **Places worth a war (S–M):** Rome, Cologne or Santiago give gold and morale to whoever holds them.
3. **Mercenaries (M):** hired for 7 days, paid half in gold and half in goods. They help whoever is losing.
4. **Ambush (M):** an army standing in forest or marsh strikes first. It makes scouting worth its price.
- **Done when:** at least a third of the wars between realms end with terms.

### Step 7. Stories (L)
1. **Daily chronicle (S–M, built 2026-12-28, D-257):** one illuminated page a day with conquests, the ranking and the biggest battle. It suits the manuscript style and changes no rules.
2. **Rivalries (M):** rulers remember betrayals, ransoms and lost battles, and say so in their offers.
3. **Event cards (L, planned as M15):** start with 20 good ones, not 100.
4. **A last page for every match** with your story (built, D-257) and a picture to share (built, D-259).
- **Done when:** you can retell a match the day after.

### Step 8. Reasons to come back, then other people (L)
1. **Weekly challenge (S):** the same realm and seed for everyone, with a result to compare. Matches are already repeatable.
2. **More scenarios (M each):** another year or a small map with its own war, such as the Reconquista. The 1250 scenario stays deferred until you want it.
3. **Multiplayer (L, planned as M16):** first two players, then lobbies. Bots take over when somebody leaves, newcomers may take a bot's seat, and a match can be played in one evening. Accounts and running costs need your decision before we start.

### Step 9. Release (M)
- Check the name in stores and trademark registers. A page with a short video, a playable link and the promise "nothing for sale that helps you win".
- Final pictures, sound and the art plan belong here or earlier, when you want them.
- Ask 10–20 strangers to play, and fix what stops them before adding anything.

## 5. What to leave out

- **An open market:** it would remove the reason to have allies.
- **Battles you steer yourself:** Total War does it better, and it breaks the evening format.
- **Agents or priests walking the map,** and anything else that must be chased with clicks.
- **Assassinating rulers:** one hidden roll would cause a crisis in a whole realm.
- **Daily rewards and paid speed-ups.**

## 6. The main risks

| Risk | What we do about it |
|---|---|
| Too many rules for a newcomer | One new idea per step. If the hints can't explain it in one sentence, it is too complicated |
| Balance drifts with every step | A full overnight run closes each balance step, with the same targets |
| Bots don't use a new feature | A feature isn't finished until bots use it in most matches |
| We build, but nobody plays | Step 0 and the testers in steps 3 and 9 come before more features |

## 7. If you only want three things

**Steps 1, 2 and 4.** Goods that matter, a real finish, and spies that inform. They answer the three weaknesses the matches show most clearly: gold alone decides, the last week is a formality, and there is little to do in secret.
