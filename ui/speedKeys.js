// Speed hotkeys (GDD §21): F1 is the first speed button, F2 the second, and so on. The digits pick
// number groups of armies (ui/armyGroups.js, D-184).

/**
 * @param {{key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, shiftKey?: boolean}} e  a keydown event
 * @param {number} count  how many speeds there are
 * @returns {number|null}  index of the speed, or null when the key isn't one
 */
export function speedIndex(e, count) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !/^F[1-9]$/.test(e.key)) return null;
  const i = Number(e.key.slice(1)) - 1;
  return i < count ? i : null;
}
