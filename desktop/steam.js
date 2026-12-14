// Steam seam for the desktop app (docs/DESKTOP.md, section "Steam").
// Not built yet: two follow-on tasks fill this in, saves as files with Steam Cloud, and co-op through Steam invites
// (lobbies and peer-to-peer messages as a third backend in net-transport.js). Until then the game runs without Steam,
// and window.tidewrightDesktop.steam reports { available: false }.
//
// Where the pieces go when they are built:
//   1. Add the Steamworks binding (steamworks.js was TECH.md's pick; check it supports the pinned Electron version first)
//      to desktop/package.json and to electron-builder.yml's asarUnpack, because its native .node file cannot load from
//      inside the asar archive.
//   2. initSteam() below: call the binding's init(STEAM_APP_ID) inside a try, and return { available: true, client }.
//      If Steam is not running, return { available: false, reason } and let the game play on without Steam.
//   3. enableOverlay() is called by main.js before app 'ready' when Steam is available; the binding's Electron overlay
//      switch goes there (the Steam overlay in Electron needs Chromium switches set before the window opens).
//   4. Achievements, Steam Cloud and lobby calls go behind ipcMain.handle on the 'steam:*' channels listed in ipc.js,
//      never straight into the page: the window is sandboxed and only sees what preload.js hands it.

'use strict';

// PLACEHOLDER. Colin has to supply Tidewright's real Steam app ID once the game has its Steamworks page.
// 480 is Valve's public test app (Spacewar), which any developer may use while testing the binding; it must not ship.
// Leave it null until the binding exists, so nothing tries to start Steam.
const STEAM_APP_ID = null;

function initSteam() {
  if (STEAM_APP_ID == null) return { available: false, reason: 'Steam is not set up yet (no app ID, no binding)' };
  return { available: false, reason: 'Steam binding not added yet' };   // follow-on task: load the binding and init it here
}

function enableOverlay(/* app */) { /* follow-on task: the binding's Electron overlay switch */ }

module.exports = { STEAM_APP_ID, initSteam, enableOverlay };
