// Tidewright: pause when the window loses focus, solo only (docs/PHASE10.md, wave 1). The plain rule; focuspause.js wires it.
// In co-op the shared boat keeps sailing for everyone, so one player looking at another window must not stop it (and the
// pause menu would not stop the others anyway, it would only hide the screen from the player).

/** True when losing focus should open the pause menu now. */
export function shouldPauseOnBlur({ netMode = 'solo', paused = false, menuOpen = false, onTitle = false, photoMode = false, panelOpen = false, busy = false, hidden = true } = {}) {
  if (!hidden) return false;                 // focus came back or the event was only a click inside
  if (netMode !== 'solo') return false;       // co-op: never
  if (paused || menuOpen || onTitle) return false;   // already stopped
  if (photoMode || panelOpen || busy) return false;  // another screen already owns the keys (it pauses by itself or must not be cut across)
  return true;
}

/** Whether the feature is on: always for a person; automated browsers only with ?focuspause=1, and ?focuspause=0 turns it off. */
export function focusPauseWanted({ webdriver = false, search = '' } = {}) {
  const q = new URLSearchParams(search).get('focuspause');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver;
}
