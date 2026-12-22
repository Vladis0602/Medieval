// Speed hotkeys (GDD §21): 1 is the first speed button, 2 the second, and so on.

/**
 * @param {{key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean}} e  a keydown event
 * @param {number} count  how many speeds there are
 * @returns {number|null}  index of the speed, or null when the key isn't one
 */
export function speedIndex(e, count) {
  if (e.ctrlKey || e.metaKey || e.altKey || !/^[1-9]$/.test(e.key)) return null;
  const i = Number(e.key) - 1;
  return i < count ? i : null;
}
