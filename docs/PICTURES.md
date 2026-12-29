# Pictures

## Out of manuscripts (D-247)

All from The Metropolitan Museum of Art, New York: public domain, CC0, free for any use, also commercial, without
permission or credit ([policy](https://www.metmuseum.org/policies/image-resources)). We name them anyway.

| Book | Used for |
|---|---|
| [Cloisters Apocalypse](https://www.metmuseum.org/art/collection/search/471869), France, about 1330 | plains, hills, mountains, marsh, steppe, capital, battle, storm, sea battle, victory, defeat |
| [Belles Heures of Jean de Berry](https://www.metmuseum.org/art/collection/search/470306), France, about 1405 | forest |

`tools/cut_pictures.py` holds the page and the part of it for each picture. `ui/parts/pictures.js` shows them. They only
decorate: nothing is told by a picture alone.

## Units: made with an image generator (planned)

Until these pictures are here, unit cards show our own drawings (`ui/parts/portraits.js`, D-248). One tool and one style for the whole set, square, at least
1024 x 1024, one figure, nothing cut off. Give the tool `ui/assets/pictures/battle.webp` as a style reference if it takes one.

**Style, the same words every time:** "French illuminated manuscript miniature, about 1250, fine black ink outlines, flat
tempera colours in brick red, blue, green and ochre, plain cream parchment background, single figure seen from the side,
large in the frame, simple shapes that read at small size, no text, no border, no halo, no modern shading. Subject: ..."

| Unit | Subject |
|---|---|
| Levy Spearmen | a peasant soldier in a padded coat and simple iron cap, holding a long spear upright and a round wooden shield |
| Levy Bowmen | a peasant archer in a green hood and tunic, drawing a wooden self bow, arrows in his belt |
| Men-at-Arms | a foot soldier in a mail shirt and kettle hat, sword raised, a plain red heater shield |
| Crossbowmen | a soldier in a mail hood and quilted coat, aiming a wooden crossbow, bolts at his belt |
| Light Cavalry | a rider without armour in a blue tunic on a galloping brown horse, holding a light javelin |
| Knights | a knight in full mail, surcoat and flat-topped great helm on a white horse in a red cloth, lance lowered |
| Battering Ram | a wooden battering ram with an iron head, hanging on ropes under a hide-covered roof on wheels, nobody near it |
| Trebuchet | a counterweight trebuchet, tall wooden frame, long throwing arm with a sling, a heavy box as counterweight, nobody near it |
| Ships | a single-masted wooden ship with a striped square sail on blue waves |

Buildings have our own drawings too (`ui/parts/buildingPictures.js`, D-282): one for each building, one for each of
the three levels of a border or coastal fort, and one for each of the four levels of a province's fort. Painted pictures can replace them there.

The armies' figurines on the map (`ui/parts/figures.js`, D-284), the faces of rulers, commanders and captives (`ui/parts/people.js`) and the four seasons
(`ui/parts/seasonPictures.js`, D-285) are our own drawings as well.

Before a picture goes in: the tool's own terms must allow commercial use, and tool, plan and date are noted here.
