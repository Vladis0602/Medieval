// Keyboard helpers shared by every hotkey.

/** Is the player typing in a field? Then hotkeys stay quiet. */
export const isTyping = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * Listen for plain hotkeys: not while typing, and not with Ctrl, Cmd or Alt.
 * @param {(key: string, e: KeyboardEvent) => void} fn  key in lower case ("escape", "b")
 */
export function onHotkey(fn) {
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    fn(e.key.toLowerCase(), e);
  });
}
