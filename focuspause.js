// Tidewright: pause when the window loses focus, solo only (rules in focuspause-rules.js). Opens the pause menu; the player
// resumes it themselves. Usage (index.html): createFocusPause({ menu, net, state, photoMode, panelOpen, busy }).
import { shouldPauseOnBlur, focusPauseWanted } from './focuspause-rules.js';

export function createFocusPause({ menu, net, state, photoMode = null, panelOpen = () => false, busy = () => false, extraOpen = () => false } = {}) {
  const wanted = focusPauseWanted({ webdriver: typeof navigator !== 'undefined' && navigator.webdriver, search: location.search });
  const check = () => shouldPauseOnBlur({ netMode: net ? net.mode : 'solo', paused: !!state.paused, menuOpen: !!menu.isOpen || !!extraOpen(), onTitle: !!menu.onTitle,
    photoMode: !!(photoMode && photoMode.on), panelOpen: !!panelOpen(), busy: !!busy(), hidden: true });
  const api = { wanted, fired: 0, check };
  function lost() {
    if (!wanted || !check()) return;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    menu.open(); api.fired++;
  }
  window.addEventListener('blur', lost);
  document.addEventListener('visibilitychange', () => { if (document.hidden) lost(); });
  return api;
}
