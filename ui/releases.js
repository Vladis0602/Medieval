// The versions of the game, newest first, as the "What's new" window shows them (D-348). The first entry is the
// version that runs: add one, with the day and a few plain sentences for players, whenever a new one goes public.
// 0.x are test versions; 1.0.0 is the release.

/** @typedef {{version: string, date: string, title: string, points: string[]}} Release  date: YYYY-MM-DD */

/** @type {readonly Release[]} */
export const RELEASES = Object.freeze([
  {
    version: "0.9.1", date: "2027-01-02", title: "Tell us what you think",
    points: [
      "Send feedback, in the menu: write what you like, dislike or don't understand, and copy it together with the facts of your match. The game itself sends nothing.",
    ],
  },
  {
    version: "0.9.0", date: "2027-01-02", title: "The first numbered test version",
    points: [
      "Save a match to a file and load it on another computer, or keep it as a copy: in the menu, and on the start screen.",
      "What you see is a matter of distance now: towns, armies, forts and ships look out over a circle around them, on land and at sea.",
      "Any army besieging a castle can build siege engines, if your realm has a Siege Workshop.",
      "The Diplomacy page tells you which allies would answer a call to arms, and the Trade page why goods can't get through.",
      "Ten sounds, with a switch and a volume in the menu.",
      "Other realms make fewer pointless peace offers, bring engines against strong castles, and sometimes betray an ally.",
    ],
  },
]);

/** The version that runs. */
export const VERSION = RELEASES[0].version;
