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
//   --steam-test-app               dev runs only: start Steam as Valve's test app (480) to try co-op invites before
//                                  Tidewright has its own app ID (steam.js)
'use strict';
const { app, BrowserWindow, protocol, ipcMain, shell, session, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { SCHEME, HOST, START_URL, respond } = require('./protocol.js');
const { CHANNELS } = require('./ipc.js');
const steam = require('./steam.js');
const { createSaveFiles } = require('./saves.js');
const { createReports } = require('./reports.js');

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

const steamState = steam.initSteam({ packaged: app.isPackaged, argv: process.argv });
if (steamState.restarting) app.quit();             // started outside Steam: Steam starts the game again
if (steamState.available) steam.enableOverlay(steamState);
let steamCtl = null;                                // co-op through Steam lobbies and invites, once the app is ready
let mainWin = null;

// One copy at a time: a second launch (Steam's Play pressed twice) brings the open window forward.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', (e, argv) => {
  const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  const invited = steam.lobbyFromArgv(argv);        // a Steam invite accepted while the game was already open
  if (invited != null && steamCtl) steamCtl.acceptInvite(invited, { confirm: true });
});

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
  mainWin = win;
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  // Full screen is the window's own (CHANNELS.fullscreen), so Esc, which Chromium uses to leave a page's full screen, never
  // drops the game out of it. Tell the page when it changes, so the Settings button reads right.
  const tellFullscreen = () => { if (!win.isDestroyed()) win.webContents.send(CHANNELS.fullscreenState, win.isFullScreen()); };
  win.on('enter-full-screen', tellFullscreen);
  win.on('leave-full-screen', tellFullscreen);

  const wc = win.webContents;
  // Stay on the game: no navigation away, no new windows. An https link (a sound credit) opens in the player's browser.
  const external = (url) => { try { if (new URL(url).protocol === 'https:') shell.openExternal(url); } catch (e) { /* bad url */ } };
  wc.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(`${SCHEME}://${HOST}/`)) { e.preventDefault(); external(url); } });
  wc.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') log(`[page ${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`); });
  // A reload starts the page over: whatever co-op game it was in is gone, so leave its Steam lobby.
  wc.on('did-start-loading', () => { if (steamCtl) steamCtl.leaveLobby(); });
  wc.on('render-process-gone', async (e, details) => {
    log(`[renderer gone] ${details.reason} exit ${details.exitCode}`);
    if (details.reason === 'clean-exit') return;
    const r = await dialog.showMessageBox(win, { type: 'error', title: 'Tidewright', buttons: ['Restart', 'Quit'], defaultId: 0,
      message: 'Tidewright stopped unexpectedly.', detail: 'Your game was last saved by the autosave or your last manual save. ' +
        'If this happens again, please tell us: after the restart, choose Send feedback on the title screen. The report includes the end of the game\'s log, which says what went wrong.' });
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

if (gotLock && !steamState.restarting) app.whenReady().then(() => {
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
    gpu: gpuInfo(), steam: { available: !!steamState.available, code: steamState.code || null, reason: steamState.reason || null },
  }));
  ipcMain.on(CHANNELS.quit, () => app.quit());
  // The window's own full screen: true or false sets it, 'toggle' flips it, anything else only reads it.
  ipcMain.handle(CHANNELS.fullscreen, (e, want) => {
    const w = mainWin;
    if (!w || w.isDestroyed() || !fromGame(e.senderFrame ? e.senderFrame.url : '')) return false;
    const on = want === 'toggle' ? !w.isFullScreen() : typeof want === 'boolean' ? want : w.isFullScreen();
    if (on !== w.isFullScreen()) w.setFullScreen(on);
    return on;
  });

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
  ipcMain.on(CHANNELS.savesBackups, (e, key) => { e.returnValue = fromGameFrame(e) ? saveFiles.backupList(key) : []; });
  ipcMain.on(CHANNELS.savesRestore, (e, key, slot) => { e.returnValue = fromGameFrame(e) ? logged(saveFiles.restore(key, slot), 'restore', key) : { ok: false, error: 'refused' }; });
  ipcMain.on(CHANNELS.savesStash, (e, key, text, label) => { e.returnValue = fromGameFrame(e) ? logged(saveFiles.stash(key, text, label === undefined ? undefined : label), 'stash', key) : { ok: false, error: 'refused' }; });

  // Feedback reports for the closed beta (reports.js; beta.js "Send feedback" in the game): %APPDATA%\Tidewright\reports
  const reports = createReports({ dir: path.join(app.getPath('userData'), 'reports'), logFile: path.join(app.getPath('userData'), 'logs', 'tidewright.log'), home: app.getPath('home') });
  ipcMain.handle(CHANNELS.reportsSave, (e, text) => {
    if (!fromGameFrame(e)) return { ok: false, error: 'refused' };
    const r = reports.save(text);
    log(r.ok ? `[reports] saved ${r.file}` : `[reports] save failed: ${r.error}`);
    return r;
  });
  ipcMain.handle(CHANNELS.reportsLogTail, (e) => (fromGameFrame(e) ? reports.logTail(60) : []));
  ipcMain.on(CHANNELS.reportsShow, (e, file) => { const f = fromGameFrame(e) ? reports.pathOf(file) : null; if (f) shell.showItemInFolder(f); });

  // ---- co-op through Steam (steam.js): lobbies, invites and P2P messages, answered only for the game's own page ----
  const fromPage = (e) => { try { const u = new URL(e.senderFrame.url); return u.protocol === SCHEME + ':' && u.host === HOST; } catch (err) { return false; } };
  const NO_STEAM = { available: false, code: steamState.code || 'not-running', reason: steamState.reason || 'Steam is not running' };
  if (steamState.available) {
    const toPage = { message: CHANNELS.steamMessage, members: CHANNELS.steamMembers, invite: CHANNELS.steamInviteIn };
    steamCtl = steam.createSteamController({
      client: steamState.client, log,
      emit: (kind, payload) => { const w = mainWin; if (w && !w.isDestroyed() && toPage[kind]) w.webContents.send(toPage[kind], payload); },
    });
    const invited = steam.lobbyFromArgv(process.argv);   // Steam started the game from an invite
    if (invited != null) steamCtl.acceptInvite(invited, { confirm: true });
    app.on('will-quit', () => steamCtl.dispose());
    log(`steam: running as app ${steamState.appId}${steamState.test ? ' (Valve test app)' : ''}`);
  } else log(`steam: off (${NO_STEAM.reason})`);
  ipcMain.handle(CHANNELS.steamStatus, (e) => (fromPage(e) && steamCtl ? steamCtl.status() : NO_STEAM));
  ipcMain.handle(CHANNELS.steamOpen, (e, room, role) => (fromPage(e) && steamCtl ? steamCtl.openLobby(room, role) : { ok: false, code: 'unavailable', message: 'Steam is not running.' }));
  ipcMain.handle(CHANNELS.steamTakeInvite, (e) => (fromPage(e) && steamCtl ? steamCtl.takeInvite() : null));
  ipcMain.handle(CHANNELS.steamAchievement, (e, name) => (fromPage(e) && steamCtl ? steamCtl.unlockAchievement(name) : false));
  ipcMain.handle(CHANNELS.steamStat, (e, name, value) => (fromPage(e) && steamCtl ? steamCtl.setStat(name, value) : false));
  ipcMain.handle(CHANNELS.steamPresence, (e, text) => (fromPage(e) && steamCtl ? steamCtl.setPresence(text) : false));
  ipcMain.on(CHANNELS.steamLeave, (e) => { if (fromPage(e) && steamCtl) steamCtl.leaveLobby(); });
  ipcMain.on(CHANNELS.steamInvite, (e) => { if (fromPage(e) && steamCtl) steamCtl.inviteFriends(); });
  ipcMain.on(CHANNELS.steamSend, (e, text, to) => { if (fromPage(e) && steamCtl) steamCtl.send(text, to); });
  ipcMain.on(CHANNELS.steamDecline, (e) => { if (fromPage(e) && steamCtl) steamCtl.declineInvite(); });

  log(`start: game ${GAME_ROOT}, dev ${DEV}, saves ${saveFiles.dir}, gpu ${JSON.stringify(gpuInfo())}`);
  app.on('gpu-info-update', () => log(`gpu: ${JSON.stringify(gpuInfo())}`));
  app.on('child-process-gone', (e, d) => log(`[child gone] ${d.type} ${d.reason} exit ${d.exitCode}`));
  createWindow();
});

app.on('window-all-closed', () => app.quit());
