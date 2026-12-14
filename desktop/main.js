// Tidewright desktop app: the Electron main process (docs/DESKTOP.md).
// It opens one window on app://tidewright/index.html and serves the web game's files to it unchanged (protocol.js).
// The browser link keeps working exactly as before; nothing in the game depends on this folder.
//
//   npm start                      run from the repository's own files (dev): desktop/ -> ../
//   npm run build:win              stage the game into build/game and package dist/win-unpacked (the Steam depot)
// Launch options (also usable as Steam launch options):
//   --query=play=1&hour=21         pass a query string to the page, as on the web link
//   --devtools                     open the developer tools (for the PC checks: console errors)
//   --ignore-gpu-blocklist         Chromium's own switch: draw on a GPU that Chromium has blocklisted
'use strict';
const { app, BrowserWindow, protocol, ipcMain, shell, session, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { SCHEME, HOST, START_URL, respond } = require('./protocol.js');
const { CHANNELS } = require('./ipc.js');
const steam = require('./steam.js');
const { createSaveFiles } = require('./saves.js');

const DEV = !app.isPackaged || process.argv.includes('--dev');
// Packaged: electron-builder puts the staged game in resources/game (extraResources). Dev: the repository root.
const GAME_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'game') : path.resolve(__dirname, '..');
const argValue = (name) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : null; };

// ---- before 'ready': the scheme, the GPU, the single window ------------------------------------------------------
protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  // standard + secure: a real origin (localStorage, module scripts, fetch, Web Audio decode) that stays the same between
  // runs, so the saves in localStorage persist in the user's profile folder.
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true },
}]);
// Laptops with two GPUs: ask for the fast one (the game also asks WebGL for 'high-performance').
app.commandLine.appendSwitch('force_high_performance_gpu');

const steamState = steam.initSteam();
if (steamState.available) steam.enableOverlay(app);

// One copy at a time: a second launch (Steam's Play pressed twice) brings the open window forward.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });

// ---- a small log in the profile folder, for the PC checks and for player bug reports --------------------------------
let logFile = null;
function log(line) {
  try {
    if (!logFile) {
      const dir = path.join(app.getPath('userData'), 'logs');
      fs.mkdirSync(dir, { recursive: true });
      logFile = path.join(dir, 'tidewright.log');
      try { if (fs.statSync(logFile).size > 2e6) fs.renameSync(logFile, logFile + '.old'); } catch (e) { /* no log yet */ }
      fs.appendFileSync(logFile, `\n---- ${new Date().toISOString()} Tidewright ${app.getVersion()} Electron ${process.versions.electron}\n`);
    }
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
  } catch (e) { /* logging must never stop the game */ }
}

// WebGL drawn in software (Chromium's GPU blocklist, a missing driver) is far too slow for the game; the page is told
// so it can say so. Status strings: 'enabled', 'enabled_readback', 'unavailable_software', 'disabled_software', and
// 'disabled_off' / 'unavailable_off' (no WebGL at all: the game itself then fails to start and shows its error).
function gpuInfo() {
  let st = {};
  try { st = app.getGPUFeatureStatus() || {}; } catch (e) { st = {}; }
  const webgl = st.webgl2 || st.webgl || 'unknown';
  return { webgl, software: /software/.test(webgl) };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 960, minHeight: 600, show: false,
    backgroundColor: '#0d3550', title: 'Tidewright', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
      backgroundThrottling: false,        // a co-op host keeps running its clock when the window is in the background
      autoplayPolicy: 'no-user-gesture-required',   // the title music may start before the first click, as in a game
      spellcheck: false,
    },
  });
  win.setMenu(null);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });

  const wc = win.webContents;
  // Stay on the game: no navigation away, no new windows. An https link (a sound credit) opens in the player's browser.
  const external = (url) => { try { if (new URL(url).protocol === 'https:') shell.openExternal(url); } catch (e) { /* bad url */ } };
  wc.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(`${SCHEME}://${HOST}/`)) { e.preventDefault(); external(url); } });
  wc.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') log(`[page ${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`); });
  wc.on('render-process-gone', async (e, details) => {
    log(`[renderer gone] ${details.reason} exit ${details.exitCode}`);
    if (details.reason === 'clean-exit') return;
    const r = await dialog.showMessageBox(win, { type: 'error', title: 'Tidewright', buttons: ['Restart', 'Quit'], defaultId: 0,
      message: 'Tidewright stopped unexpectedly.', detail: 'Your game was last saved by the autosave or your last manual save.' });
    if (r.response === 0) wc.reload(); else app.quit();
  });
  wc.on('before-input-event', (e, input) => {
    // Developer tools only on request: Ctrl+Shift+I in dev runs or with --devtools.
    if ((DEV || process.argv.includes('--devtools')) && input.type === 'keyDown' && input.control && input.shift && input.code === 'KeyI') {
      wc.toggleDevTools(); e.preventDefault();
    }
  });

  const query = argValue('query');
  win.loadURL(START_URL + (query ? '?' + query.replace(/^\?/, '') : ''));
  if (process.argv.includes('--devtools')) wc.openDevTools({ mode: 'detach' });
  return win;
}

if (gotLock) app.whenReady().then(() => {
  protocol.handle(SCHEME, (request) => respond(GAME_ROOT, request.url));

  // Permissions: the game needs full screen (Settings and F9), pointer lock (the camera) and clipboard writes (the co-op
  // code). Everything else (camera, microphone, location, notifications, ...) is refused.
  const ALLOWED = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write', 'keyboardLock']);
  const fromGame = (origin) => { try { const u = new URL(origin); return u.protocol === SCHEME + ':' && u.host === HOST; } catch (e) { return false; } };
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => cb(ALLOWED.has(permission) && fromGame(details.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => ALLOWED.has(permission) && fromGame(origin));

  ipcMain.handle(CHANNELS.info, () => ({
    version: app.getVersion(), platform: process.platform, arch: process.arch,
    electron: process.versions.electron, chrome: process.versions.chrome, dev: DEV,
    gpu: gpuInfo(), steam: { available: !!steamState.available, reason: steamState.reason || null },
  }));
  ipcMain.on(CHANNELS.quit, () => app.quit());

  // Saves as files (desktop/saves.js): %APPDATA%\Tidewright\saves, synced by Steam Auto-Cloud (docs/DESKTOP.md).
  // Only the game window may call these. The file work is synchronous here, so writes land in the order they were sent.
  const saveFiles = createSaveFiles(path.join(app.getPath('userData'), 'saves'));
  const fromGameFrame = (e) => { try { return fromGame(e.senderFrame ? e.senderFrame.url : ''); } catch (err) { return false; } };
  const logged = (r, what, key) => { if (r && r.ok === false) log(`[saves] ${what} ${key} failed: ${r.error}`); return r; };
  ipcMain.on(CHANNELS.savesAll, (e) => { e.returnValue = fromGameFrame(e) ? saveFiles.readAll() : {}; });
  ipcMain.handle(CHANNELS.savesList, (e) => (fromGameFrame(e) ? saveFiles.list() : []));
  ipcMain.handle(CHANNELS.savesRead, (e, key) => (fromGameFrame(e) ? saveFiles.read(key) : null));
  ipcMain.handle(CHANNELS.savesWrite, (e, key, text) => (fromGameFrame(e) ? logged(saveFiles.write(key, text), 'write', key) : { ok: false, error: 'refused' }));
  ipcMain.on(CHANNELS.savesWriteNow, (e, key, text) => { e.returnValue = fromGameFrame(e) ? logged(saveFiles.write(key, text), 'write', key) : { ok: false, error: 'refused' }; });
  ipcMain.handle(CHANNELS.savesDelete, (e, key) => (fromGameFrame(e) ? logged(saveFiles.remove(key), 'delete', key) : { ok: false, error: 'refused' }));
  ipcMain.on(CHANNELS.savesDeleteNow, (e, key) => { e.returnValue = fromGameFrame(e) ? logged(saveFiles.remove(key), 'delete', key) : { ok: false, error: 'refused' }; });
  ipcMain.on(CHANNELS.savesStash, (e, key, text) => { e.returnValue = fromGameFrame(e) ? logged(saveFiles.stash(key, text), 'stash', key) : { ok: false, error: 'refused' }; });

  log(`start: game ${GAME_ROOT}, dev ${DEV}, saves ${saveFiles.dir}, gpu ${JSON.stringify(gpuInfo())}`);
  app.on('gpu-info-update', () => log(`gpu: ${JSON.stringify(gpuInfo())}`));
  app.on('child-process-gone', (e, d) => log(`[child gone] ${d.type} ${d.reason} exit ${d.exitCode}`));
  createWindow();
});

app.on('window-all-closed', () => app.quit());
