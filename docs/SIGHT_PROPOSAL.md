# Line of sight (proposal, 2027-01-01)

The user's wish: every army and fleet sees as far as its soldiers do, as in Supremacy. Armies turn away in time from a far stronger enemy in sight. Forts look out the same way, mountains are thought through again, and perhaps a commander's trait helps. **Built** as D-334 and D-335 with all three recommendations; the rules in force are in `docs/GAME_DESIGN.md` §5a. This is the proposal as it was.

![What Sicily sees: now and with the proposal](sight-proposal-sicily.png)

## What is wrong today
- Sight goes by **whole provinces**, however big: every province next to your own is seen, all of it.
- **A castle in hills or mountains sees one province further.** That is why Sicily sees Romagna, 336 km from its mountain castle in Abruzzo.
- Together a realm sees 14 foreign provinces at the start on average, France 20, the Empire 44.
- **Armies see nothing** but the province they are in, unless they have light cavalry. So a march into the unknown is blind, and there is no moment in which to turn back.

## The proposal
**1. Sight is a distance in kilometres, a circle on the map.** An army is seen when it stands inside one of your circles, wherever that is: in a town, on a road, at sea.

| Who looks | Sees (km) |
|---|---|
| Town (own land) | 100, and 10 more for each castle level |
| Foot soldiers | 80 |
| Knights | 110 |
| Light cavalry, Jinetes, horse archers | 150 |
| Siege engines alone | 40 |
| Border or coastal fort with an army in it | 120 |
| Ships | 150 |

For scale: neighbouring towns lie 196 km apart (the middle of all roads); foot soldiers walk about 4 km an hour, light cavalry 8. An army sees as far as its best unit. Your own land stays fully visible, and allies go on sharing what they see.

**2. Two steps, as now.** In the inner half of the circle you count the companies and see the commander. Further out you see only that an army is there, and whether it is small, medium or large. Light cavalry counts them in its whole circle.

**3. Mountains hide instead of showing far lands.** Whoever stands on high ground sees a quarter further: 125 km in place of 100, not a whole province more. But an army **in** mountains, forest or marsh is seen only from half the distance. So passes and woods are good for surprises, and no castle looks over a range.

**4. Turning away in time.** "Retreat if stronger" works today only when the enemies meet. It would work **as soon as a considerably stronger enemy comes into sight and is heading for the army**: 1.5 times as strong or more. The player switches it on for an army, as now; bots use it by themselves. Slow foot soldiers may still be caught by cavalry.

**5. A commander's trait, "Keen-eyed":** his army sees 30% further.

**6. What stays:** owners, castle levels and wars are known to all; agents still scout provinces; "last seen" marks stay. Buildings, food and garrison of a foreign town are seen only with an army there or by an agent, not from afar.

## What it would change
- With towns and castles alone, a realm sees 1.4 foreign towns at the start in place of 14 provinces. Sicily sees Campagna, Latium and Spoleto.
- **Scouts become worth their price.** Light cavalry ahead of an army shows what it walks into.
- **Bots get more careful, and blinder.** They see less, but what comes at them sooner. Wars, conquests and who wins will shift, so it needs the full matches again.
- Coasts: a ship sees what waits behind a shore. That helps the landings bots still lose (D-331).

## Order of work
1. Sight by distance in the engine, with the numbers in the data files and tests; saves are converted only if the state needs it.
2. The map: soft circles of light in place of hatched provinces, and a circle round the chosen army.
3. Turning away in time, for the player and the bots.
4. The trait, then 12 matches, then a full night.

## Questions for the user
1. **Circles** as in the picture (my choice), or whole provinces that are lit when a circle reaches their town? Circles are more work on the map, but only they show an army coming up a road.
2. Are the distances about right, or should the world be darker or lighter?
3. Should turning away be **off** for the player's armies until he switches it on (my choice), or on for all?
