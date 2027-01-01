# Bots as opponents (2027-01-01)

How do the bots deal with each other, and so with a player: alliances, betrayals, peace, attacks, sieges, the last winter? Nothing was changed.

**What it rests on:** reading the bot code, and eight Swift matches of two years between bots on All Europe (30 realms, seeds 1 to 8, the version of D-330), played with a recorder: every order with its reason, and each realm's true strength every day. Eight matches show habits and broken rules, not small differences. No order was refused.

## Findings, most important first

| | What I found | What I'd do | Type |
|---|---|---|---|
| **1** | **Nobody stands up to the strongest side on All Europe.** The bots are meant to unite against a side that holds 30% of all victory points (D-156, D-182). With 30 realms no side gets there: the strongest ever seen held 19.6%, the winner usually about 14%. The rule was never active, on any day of any match. On the smaller map, with fewer realms, winners do reach it (35% on average). | Let the limit depend on the map, in the scenario file. Try two or three values for All Europe (12 to 16%) and compare the matches | Balance: number for you to decide; full matches needed |
| **2** | **Armies walk and sail into battles they lose.** In open battles between realms the side that arrives loses 380 of 574. Chance is not the reason: the stronger army wins 92%. Planned marches by land are fine (39 won, 27 lost), and so is defending the own land (80 won, 20 lost). The losses come from orders with too little looking ahead, see the table below. | (a) Armies on their way to a border fort turn back like all others when a stronger enemy gets there first; today that rule leaves them out. (b) Small armies take a safe way to join the main army, or wait. (c) For landings, count the enemies who can be there by the day of landing, not only those there today | Bots; check with 12 matches |
| **3** | **The last winter is played as if spring came after it.** From day 46 on no bot may declare war, and the levies go home. From day 51 on bots do set out again, about 19 attacks a match, all for the next spring: not one of these 151 could have been finished before the end. About one siege a match begins in the last week, and two provinces change hands. | In the match's last Winter bots may declare war and keep their levies, and they start only what they can finish before the end | Bots; full matches needed |
| **4** | **Nobody ever leaves an alliance.** The design (§18) says that realms with little honour may leave at a bad moment and pay with trust. The engine has the order and its price, but no bot gives it: 0 in eight matches. 98% of realms have an ally, four of five pairs are made by day 3, and 89% last to the end. So an ally is never a risk. | Your decision, since code and design disagree: build it (few personalities, rare, with 24 hours' notice as the engine asks), or take the sentence out of the design | Bots; full matches needed |
| **5** | **Peace is asked for all the time and hardly ever made.** 1,314 offers, 52 accepted (4%). Most refusals say "there is more to win", and one in five comes from a realm that is itself weaker than the one asking. 74 of 264 pairs got eight or more offers, one every two days. A player can expect the same knocking. | Each refusal doubles the wait until the next offer, unless the war has changed. Then look at whether a weaker realm should accept sooner | First part small; the second is balance |
| **6** | **Allies mostly don't come.** Of 438 calls to arms 155 were answered; of the 259 to defend an ally, 101. Almost every refusal (261 of 282) says "we have a war of our own". A player who is attacked will often stand alone, in spite of his allies. | Tell the player before he calls how likely each ally is to come and why. Leave the rule itself for now | Interface |
| **7** | **Siege engines: 54 ordered in 1,302 sieges, 43 finished, all rams.** Not a fault in one place, but four conditions at once, see below. Trebuchets can't happen: bots build the Siege Workshop only to the level of the cheapest engine. | Against castles of level 3 and 4: save the gold before the march, and take along a commander or Men-at-Arms. Leave small forts as they are: waiting or storming is right there | Bots; 12 matches |
| **8** | **Some realms are left alone.** 80 of the 224 realms that survived had four weeks or more without a battle or siege. Most of that time nobody near was weak enough (48%) or it was winter (31%). Poland had 44 wars declared on it in eight matches; Hungary and the Almohads one each. | Nothing by itself: 1 and 3 should bring more wars. Measure again after them | Later |
| **9** | **Four wars in ten take nothing.** 58 of 152 wars that bots declared ended without a province changing hands, and in 28 of them nobody even began a siege. | Declare only if an army has a target in that realm's land and can set out at once | Bots; 12 matches |

### Finding 2: which marches end badly
Open battles between realms, eight matches, by the last order of the army that arrived.

| The army was | Won | Lost | Its strength against the enemy's (median) |
|---|---|---|---|
| landing from the sea to take land | 21 | 94 | 0.8 |
| going to man a border fort | 21 | 82 | 0.8 |
| small, going to join the main army | 2 | 45 | 0.3 |
| turning away from a stronger enemy | 2 | 34 | 0.7 |
| going to stand beside the capital's garrison | 8 | 30 | 0.65 |
| marching out to take land | 39 | 27 | 1.3 |
| driving an enemy out of its own land | 80 | 20 | 1.6 |

A landing takes three days from the order to the shore (median 70 hours). The forecast is made on the first day, and bots never call an army back from the sea.

### Finding 7: why no engine is built
What stood in the way first, as a share of the hours of siege against castles of other realms:

| Castle | No commander or Men-at-Arms | Too little gold | Falls soon anyway (an engine saves under 12 hours) | Nothing |
|---|---|---|---|---|
| Level 2 | 34% | 18% | 32% | 6% |
| Level 3 | 27% | 41% | 10% | 8% |
| Level 4 | 38% | 53% | 0% | 1% |

The rest are smaller reasons. Half of these sieges also end within 12 to 17 hours, and a ram alone takes 6 to build. Against independents the castle falls soon anyway in most hours (60 to 84%).

## What works
- **Whom they attack:** bots judge strength well. Their guess is on average 0.9 of the truth, they are stronger in 82% of the wars they declare, and of those with a winner they win 63 and lose 23.
- **Storming:** they never lost an assault, 556 of 556.
- **Sieges are broken off for good reasons:** of 867 sieges against realms 376 took the place. In 283 the besiegers slipped away from a stronger army.

## Seen in passing
Bots take on and send back pack horses all the time: 4,581 times in eight matches, 43% of them within three hours. No harm is known; the cause was not looked for.

## Order I'd build in
1. **2 and 3** first: broken foresight, not taste, and a player meets both.
2. **1** next, with your number.
3. **4 to 7 and 9** as you choose.

## Not checked
How the bots treat a human player: all realms here were bots. Classic pace, the smaller map, one- and three-year matches. Whether the suggestions help: none was tried.
