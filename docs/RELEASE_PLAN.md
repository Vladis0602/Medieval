# From here to a published game

2027-01-02. A proposal: apart from the purpose (D-347), nothing in it is decided or built. It covers what we have never touched, what each store asks for, and an order of work.

**Basis:** the repository as it is today, the reviews of 2026-12-31, and web searches on the same day for store rules. Most store rules were read as search summaries, not on the stores' own pages, so check each one again before paying or signing. **(M)** marks something from general knowledge that I didn't look up. Sizes and dates are my estimates.

## 1. Where the game stands

**Far along:** rules, maps, bots, balance tools, saves, tests (1,600), performance, text, keyboard use. This is usually the hard part.

**The blind spot:** the first commit is from 2026-12-20. In two weeks a large game has been built, and as far as the repository shows, one person has played it. Balance was tuned with bots, and the new-player review was done by the assistant that wrote the code. So we know that the game *works*. We don't know whether strangers understand it, finish a match, or come back.

**Everything around the game is missing:** players, a business decision, legal pages, a release process, marketing, store material.

## 2. What we have never touched

Importance: **A** = needed before strangers play · **B** = needed before a commercial release · **C** = can follow later.

### Players and design
| | Gap | State today | |
|---|---|---|---|
| 1 | **Outside players** | None on record. The three full playtest matches of milestone M12 are still unticked | A |
| 2 | **A way to send feedback** | A window that puts the text together and copies it, since 2027-01-02 (D-349). Still missing: an email address for the game | A |
| 3 | **Proof that it is fun** | No measure of how far players get or whether they return | A |
| 4 | **The ending** | The last winter is the quietest week of a match (match rhythm review, finding 1) | B |
| 5 | **Reasons to play again** | 30 realms and random maps, but no challenges, achievements or unlocks. The first idea is in GDD 23.5 | B |
| 6 | **Length of a session** | A standard match takes 2 to 8 hours. Nobody has tested whether a newcomer wants that first; one year halves it | A |

### Product
| | Gap | State today | |
|---|---|---|---|
| 7 | **Firefox, Safari, real phones** | Never tested; the automatic test uses Chromium only. Milestone M12 still lists it | A |
| 8 | **Saves out of the browser** | No export or import. Clearing the browser loses them, and Safari may delete a site's storage after seven days of use without a visit | A |
| 9 | **Error reports** | The player is told of an error; we never hear of it | A |
| 10 | **Version number, "What's new"** | Done on 2027-01-02, with saves as files (D-348) | A |
| 11 | **Offline, installable** | No web app manifest, service worker or even a tab icon | B |
| 12 | **Settings of a PC game** | No full-screen button, no choice of keys, no credits page | B |
| 13 | **Other languages** | English only, with the text inside the code: very roughly 1,500 pieces and 12,000 words in `/ui`, plus 280 refusal reasons in the engine | B |
| 14 | **Music and ambience** | Ten sounds, no music | B |
| 15 | **Controller, Steam Deck** | Nothing. Marching needs a mouse or finger | C |
| 16 | **Multiplayer** | The rules are ready for it; server, accounts, cheating, moderation and running costs aren't | C |

### Art
| | Gap | State today | |
|---|---|---|---|
| 17 | **One look by a human eye** | The manuscript style is consistent, but all drawings are made in code. No artist has judged them | B |
| 18 | **Logo, key art, trailer, screenshots** | None. Steam players meet the small store picture first | B |
| 19 | **Coats of arms and names checked** | `COATS_OF_ARMS.md` marks many as unchecked. Real nations are sensitive about their symbols | B |

### Release process
| | Gap | State today | |
|---|---|---|---|
| 20 | **Separate test and public versions** | Every merge goes live at once. With real players, a bad merge hits their running matches | A |
| 21 | **A clean release package** | The website serves the whole repository, tools and internal documents included. The game alone is about 410 files and 10 MB | A |
| 22 | **A way back** | No rehearsed return to the previous version. New saves don't open in older versions | A |
| 23 | **A frozen release** | No rule for when features stop and only fixes go in | B |
| 24 | **Backup** | One copy on GitHub | A |
| 25 | **Hosting** | GitHub Pages: 100 GB a month, and not meant for an online business | B |

### Legal and business
| | Gap | State today | |
|---|---|---|---|
| 26 | **What is this for?** | **Decided (D-347):** a hobby that may earn something back; no cash grab | A |
| 27 | **The source code is public** | The repository is open to everyone and has no licence. Others may read it but have no clear right to use it. Anyone can already play the whole game for free | A |
| 28 | **Who owns AI-made work** | 361 of 415 commits are written by Claude. In the EU and US, work without enough human creativity may have no copyright. Your design decisions count for you, but copying may be hard to stop | B |
| 29 | **Saying that AI was used** | Steam exempts AI as a coding tool but wants AI-made content that players see or hear declared on the store page. Our drawings, sounds and texts were made by AI, so I would declare them. Some players avoid such games | B |
| 30 | **The name** | Searches found no game called Restless Crowns. Steam, itch.io, app stores, web addresses and the EU trademark register still need a check by hand | A |
| 31 | **Privacy page** | The game itself sends nothing to us today, which makes this short. It changes once we collect feedback or error reports | A |
| 32 | **Terms, legal notice, credits** | None. The font (OFL), Natural Earth and the Met pictures are free to use commercially, but should be named in the game | A |
| 33 | **Tax and business form** | Unknown. Income as an author or through a trade licence, VAT registration for foreign platforms, and the US tax form all need a Slovak tax adviser. Valve's pages suggest that Slovaks need a US tax number for the reduced rate | B |
| 34 | **Your address in public** | Google Play shows a trader's address and doesn't accept a P.O. box. I couldn't find Steam's practice | B |
| 35 | **Age ratings** | A questionnaire on each store. Without it Steam hides a game in Germany. War, executions and pillage will count | B |
| 36 | **EU rules** | The Accessibility Act seems not to cover games directly, and very small service businesses are exempt. The AI Act's transparency rules apply since August 2026; how they treat game art is unclear. One question for a lawyer, not a project | B |

### Market and community
| | Gap | State today | |
|---|---|---|---|
| 37 | **Who would buy it, and why not another game** | Rules were compared with other games, the market wasn't. Several medieval strategy games are announced for 2026 and 2027 | B |
| 38 | **Price and model** | Only the limits are set: no pay-to-win (GDD 23.6) | B |
| 39 | **Any audience** | No page, mailing list, Discord or wishlist | B |
| 40 | **Support after release** | Who answers, how fast, and for how long | B |

## 3. Where to publish

| | Effort | What it asks | My view |
|---|---|---|---|
| **Own website** | Small | Own domain, paid or business-friendly hosting, privacy page | **First**, as a free test version |
| **itch.io** | Small | Forum posts speak of 1,000 files and 500 MB; we have 410 and 10 MB | **Together with the website**: patient players who give feedback |
| **Steam** | Large | $100 per game, returned after $1,000 revenue; 30 days from payment to release; page public for two weeks; a review of page and build, 3 to 5 working days each, lately reported up to 12 | **The commercial release.** This audience buys long PC strategy games |
| **Web portals** (CrazyGames, Poki) | Medium | Their own ads and technical kit | **No.** Short sessions and ads don't suit a match of hours |
| **Google Play** | Medium to large | $25 once (M). New personal accounts: 12 testers for 14 days without a break. Installable web app, yearly updates to new Android versions, trader status | **After Steam.** The phone layout works but wasn't designed (D-266) |
| **Apple App Store** | Large | $99 a year, a Mac or Mac build service (M); wrapped websites are often refused | **Not planned** |
| **Epic, GOG, consoles** | Large | Own rules and reviews | **Not now** |

**The PC version for Steam** would be the same game inside Electron, with Steam's functions added. The lighter Tauri is reported to have trouble with Steam's overlay. It is a new dependency, so it needs your yes.

**The model I'd choose:** a free web demo (the smaller map, one year) and a one-time price for the full game on Steam. No ads, no purchases inside the game.

**So that it never feels like a cash grab** (proposed after D-347):
- The demo is a whole game with an ending and no time limit. During testing everything is free, and the page says from the first day that this is a test version.
- Nothing once sold or promised as free is taken away later. No paid pack at release, and none that was cut out of the game.
- Fixes, balance, better bots and comfort are always free, and so is the first new scenario.
- Paid packs come later and only when they hold real work: a scenario with its own map, realms and rules.
- Multiplayer is for everyone who owns the game, and a pack needs to be owned by the host only.

**When to expand:** at €10 about €5.70 is left, so €300 a month means some 50 to 55 copies a month, every month. Sales usually fall after the first weeks (M), so judge by the average of months 4 to 6, not by the release month.
| Average in months 4 to 6 | What follows |
|---|---|
| Under €100 | Fixes, and whatever is fun to build |
| €100 to €300 | A free scenario, then perhaps a first paid pack |
| Over €300 | Regular packs; a small multiplayer test, if enough people play and the income covers the server |

## 4. What to expect from sales

Published figures put the first week's sales at about 0.15 to 0.2 per wishlist. They come mostly from larger games, so take this as a rough scale only. At a price of €10, after 23% VAT and Steam's 30% (M), about €5.70 is left per copy, before refunds and your own taxes:

| Wishlists at release | Copies in week one | Left for you |
|---|---|---|
| 1,000 | 150 to 200 | about €850 to €1,100 |
| 5,000 | 750 to 1,000 | about €4,300 to €5,700 |

5,000 wishlists are hard to reach without months of steady publicity. As a hobby that earns something back, this is realistic. As an income it is a long shot.

## 5. The plan

Each stage ends with a question. If the answer is no, we stop and fix that first.

### Stage 0 · Decide (January, about a week)
- **Decided:** a hobby that may earn something back (D-347). **You:** check the name in the stores and at TMview; reserve a domain.
- **You:** decide on the public source code. If the game is to be sold, make the repository private soon. What was copied already stays copied, and the free website may then need other hosting or a paid GitHub plan (M).
- **You:** play the three full matches of milestone M12.
- **Ends when:** you would show the game to a stranger without apologising for anything.

### Stage 1 · Ready for strangers (January to February)
- **Me:** version number and "What's new"; "Send feedback" with version and match data, sent only on the player's click; export and import of saves (a file from outside is checked like any untrusted input).
- **Me:** a clean release package, a public version apart from the test version, and a rehearsed way back.
- **Me:** automatic tests in Firefox and WebKit, the engine of Safari; credits, privacy and legal pages; tab icon.
- **You:** try it on a real phone and in Firefox and Safari. Watch **five people** play for an hour without helping them.
- **Ends when:** four of the five capture a province and can say how one wins.

### Stage 2 · Closed test (February to April)
- 20 to 50 strategy players from forums, Reddit or Discord, in two rounds with fixes between them.
- Ask them: where did you stop, what did you not understand, would you pay for this?
- **Ends when:** a third finish a match, and a third start a second one. These marks are my judgement, not an industry standard. **If we miss them, change the game before spending money on anything below.**

### Stage 3 · Finish the game (April to July)
- What the testers asked for comes first. Likely: a livelier last winter, a shorter first match, a better start.
- Then: achievements and challenges, music, full screen and choice of keys, text moved out of the code so that it can be translated.
- An artist for logo, store picture and a review of the whole look.
- Stances, Ages, event cards and multiplayer stay out, unless testers miss them.
- **Ends when:** features stop. From here on only fixes, balance and translations.

### Stage 4 · Steam page and audience (from May or June)
- Tax adviser, Steam account, $100, questionnaires, statement on AI.
- Store page with trailer, five or more screenshots, and the text in the main languages. It should go up as soon as it looks good: wishlists need months.
- The free web demo on the website and itch.io links to it. One honest development post every week or two.

### Stage 5 · PC version and demo (July to October)
- Electron build, Steam achievements and cloud saves, tests on Windows and Steam Deck.
- **Steam Next Fest in October 2027.** A game may take part only once. The June edition (14 to 21 June) needs registration by 25 April and the demo by 24 May. That is too early for us.
- First translations. Simplified Chinese, Russian and Spanish have the largest groups of players on Steam after English. Decide by where the wishlists come from, and have a native speaker check each one.
- **Ends when:** at least about 2,000 wishlists and no known error that stops a match. With fewer, move the release rather than hope.

### Stage 6 · Release (November 2027 at the earliest, else early 2028)
- Two weeks before: only fixes. A full night of bot matches, old saves tested, the way back rehearsed.
- Release week: no new features, answers every day, fixes within a day or two.
- Keep off the big Steam sales and the release days of larger medieval games.

### Stage 7 · Afterwards
- First month: fixes and balance. Then one free update that players asked for.
- **Google Play** if phone players finish matches on the website.
- **Multiplayer** only if enough people play. It is a second project with running costs, accounts, reports of abuse and personal data.

## 6. Costs

| | Amount |
|---|---|
| Domain | €10 to €20 a year (M) |
| Steam | $100, returned after $1,000 revenue |
| Artist for logo and store picture | a few hundred euros (my guess; get offers) |
| Music | free licences up to a few hundred euros (my guess) |
| Translations | the largest item if done by professionals. Get offers once the text is final |
| Tax adviser | one or two hours |
| EU trademark, optional | about €900 for two classes |
| Google Play, Apple | $25 once (M), $99 a year |

Without translations and a trademark, a careful Steam release fits into roughly €500 to €1,000.

**Time:** my part is mostly hours per item. The calendar is set by what I can't do: people playing, wishlists growing, reviews by the stores, and your evenings.

## 7. The largest risks
1. **Nobody outside has played it.** Everything else is built on that.
2. **Ever more features.** Building is fast here, and it feels like progress. Since the rules are broad enough, each new system adds more to explain and test.
3. **Nobody hears of it.** A good game without an audience sells next to nothing.
4. **Dislike of AI-made games.** An artist's work and open words help more than hiding it.
5. **One person, one assistant.** The code is well documented, but you depend on AI to change it. Backups, tests and plain documents are the insurance.

## 8. What I recommend
1. Treat it as a hobby with a serious Steam release (D-347), and expand it only when players and income ask for it.
2. Stop adding features now. Stages 0 and 1 come first.
3. Put the first five people in front of it in January or February, even if it feels too early.
4. Web first, Steam second, Android third. No iPhone version and no multiplayer before the release.

## 9. Not checked
- The stores' own current terms, line by line; Poki; Steam's handling of trader addresses.
- Slovak tax rules: the search gave no reliable source.
- Steam, itch.io and the trademark register for the name.
- The game in Firefox, Safari or Electron. That it runs there is likely, not known.

## Sources
- Steam: [fee](https://partner.steamgames.com/doc/gettingstarted/appfee), [Steam Direct](https://partner.steamgames.com/steamdirect), [coming soon](https://partner.steamgames.com/doc/store/coming_soon), [review](https://partner.steamgames.com/doc/store/review_process), [slower reviews](https://godisageek.com/2026/11/steam-game-review-12-business-days/), [Next Fest June 2027](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/june_2027), [October edition](https://www.keengamer.com/articles/news/valve-cancels-the-february-2027-steam-next-fest/), [Germany](https://partner.steamgames.com/doc/gettingstarted/contentsurvey/germany), [US tax number](https://steamcommunity.com/workshop/workshoppaymentinfofaq/), [AI statement](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/)
- Wishlists and languages: [first-week sales](https://www.gamedeveloper.com/business/steam-the-new-wishlists-to-first-week-sales-expectations), [newer figures](https://rec0ded88.com/statistics/steam-wishlists/), [languages](https://www.steampageanalyzer.com/blog/steam-localization-languages)
- Google Play: [12 testers](https://support.google.com/googleplay/android-developer/answer/14151465), [trader status](https://support.google.com/googleplay/android-developer/answer/17594752), [Android versions](https://developer.android.com/google/play/requirements/target-sdk), [web apps](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start.md)
- Apple: [membership](https://developer.apple.com/support/compare-memberships), [refused web wrappers](https://developer.apple.com/forums/thread/806726)
- Web: [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), [itch.io limits, forum](https://itch.io/t/5327199/too-many-files-in-zip-to-load-game), [CrazyGames](https://docs.crazygames.com/requirements/intro/), [Safari storage](https://bugs.webkit.org/show_bug.cgi?id=209501), [Electron and Tauri on Steam](https://github.com/MicrosoftEdge/WebView2Feedback/discussions/4019)
- Law: [copyright of AI works, EU](https://www.europarl.europa.eu/thinktank/en/document/EPRS_BRI(2025)782585), [AI Act transparency](https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force), [Accessibility Act and games](https://www.taylorwessing.com/en/insights-and-events/insights/2025/03/accessibility-in-the-gaming-industry), [EU trademark costs](https://tmarkmetric.com/insights/eu-trademark-cost)
