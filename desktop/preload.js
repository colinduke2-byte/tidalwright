// Tidewright desktop app: the bridge between the sandboxed game window and the main process (docs/DESKTOP.md).
// The page sees exactly one object, window.tidewrightDesktop. The web game checks for it and behaves as on the web link
// when it is missing, so the same files run in a browser and in the desktop app.
//
// A sandboxed preload cannot require local files, so the channel names below repeat desktop/ipc.js;
// tests/desktop/check.mjs fails if they drift apart.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = {
  info: 'desktop:info', quit: 'desktop:quit', fullscreen: 'desktop:fullscreen', fullscreenState: 'desktop:fullscreen:state',
  savesAll: 'saves:all', savesList: 'saves:list', savesRead: 'saves:read', savesWrite: 'saves:write', savesWriteNow: 'saves:write-now',
  savesDelete: 'saves:delete', savesDeleteNow: 'saves:delete-now', savesBackups: 'saves:backups', savesRestore: 'saves:restore', savesStash: 'saves:stash',
  steamStatus: 'steam:status', steamOpen: 'steam:lobby:open', steamLeave: 'steam:lobby:leave', steamInvite: 'steam:lobby:invite',
  steamSend: 'steam:p2p:send', steamTakeInvite: 'steam:invite:take', steamDecline: 'steam:invite:decline',
  steamMessage: 'steam:p2p:message', steamMembers: 'steam:lobby:members', steamInviteIn: 'steam:invite',
  steamAchievement: 'steam:achievement', steamStat: 'steam:stat', steamPresence: 'steam:presence',
  reportsSave: 'reports:save', reportsLogTail: 'reports:log-tail', reportsShow: 'reports:show',
};
const str = (v) => String(v);
// A listener for one of the main process's events; returns the function that removes it.
const listen = (channel, fn) => {
  if (typeof fn !== 'function') return () => {};
  const h = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('tidewrightDesktop', {
  isDesktop: true,
  platform: process.platform,
  info: () => ipcRenderer.invoke(CHANNELS.info),       // { version, platform, electron, chrome, dev, gpu: { webgl, software }, steam }
  quit: () => ipcRenderer.send(CHANNELS.quit),          // menu.js: "Quit to desktop" on the title screen
  // The window's own full screen (settings.js: Settings and F9). Esc does not leave it; only these calls do.
  fullscreen: {
    state: () => ipcRenderer.invoke(CHANNELS.fullscreen, 'state'),        // Promise<boolean>
    set: (on) => ipcRenderer.invoke(CHANNELS.fullscreen, !!on),           // Promise<boolean> the state after the change
    toggle: () => ipcRenderer.invoke(CHANNELS.fullscreen, 'toggle'),      // Promise<boolean> the state after the change
    onChange: (fn) => listen(CHANNELS.fullscreenState, (on) => fn(!!on)), // returns the function that removes the listener
  },
  // Saves as files (desktop/saves.js in the main process, save-store.js in the game). Only text goes across, and only
  // under the game's own save names: the main process refuses anything else.
  saves: {
    all: () => ipcRenderer.sendSync(CHANNELS.savesAll),                                  // { key: text }, once at start
    list: () => ipcRenderer.invoke(CHANNELS.savesList),                                  // Promise<[{ key, size, mtime }]>
    read: (key) => ipcRenderer.invoke(CHANNELS.savesRead, str(key)),                     // Promise<text | null>
    write: (key, text) => ipcRenderer.invoke(CHANNELS.savesWrite, str(key), str(text)),  // Promise<{ ok, error? }>
    writeNow: (key, text) => ipcRenderer.sendSync(CHANNELS.savesWriteNow, str(key), str(text)),   // { ok, error? } (blocks: manual save, closing)
    delete: (key) => ipcRenderer.invoke(CHANNELS.savesDelete, str(key)),                 // Promise<{ ok, error? }>
    deleteNow: (key) => ipcRenderer.sendSync(CHANNELS.savesDeleteNow, str(key)),        // { ok, error? } (blocks: closing)
    backups: (key) => ipcRenderer.sendSync(CHANNELS.savesBackups, str(key)),             // [{ slot, text, at }] newest first
    restoreBackup: (key, slot) => ipcRenderer.sendSync(CHANNELS.savesRestore, str(key), slot === 'before-new' ? slot : Number(slot)),   // { ok, text? | error }
    stash: (key, text, label) => ipcRenderer.sendSync(CHANNELS.savesStash, str(key), str(text), label == null ? undefined : str(label)),  // { ok } first-run move only
  },
  // Co-op through Steam lobbies and invites: the 'steam' backend in net-transport.js. status() says whether Steam is
  // running for this build ({ available: false } without an app ID or without Steam).
  steam: {
    status: () => ipcRenderer.invoke(CHANNELS.steamStatus),
    openLobby: (room, role) => ipcRenderer.invoke(CHANNELS.steamOpen, String(room), role === 'host' ? 'host' : 'guest'),
    leaveLobby: () => ipcRenderer.send(CHANNELS.steamLeave),
    inviteFriends: () => ipcRenderer.send(CHANNELS.steamInvite),
    send: (text, to) => ipcRenderer.send(CHANNELS.steamSend, String(text), typeof to === 'string' ? to : null),
    takeInvite: () => ipcRenderer.invoke(CHANNELS.steamTakeInvite),
    declineInvite: () => ipcRenderer.send(CHANNELS.steamDecline),
    onMessage: (fn) => listen(CHANNELS.steamMessage, fn),
    onMembers: (fn) => listen(CHANNELS.steamMembers, fn),
    onInvite: (fn) => listen(CHANNELS.steamInviteIn, fn),
    // Achievements, stats and the friends-list status (achievements-steam.js, steam-presence.js). Each is ignored by the main
    // process when Steam is not running, and the main process accepts only the game's own names.
    unlockAchievement: (apiName) => ipcRenderer.invoke(CHANNELS.steamAchievement, str(apiName)),
    setStat: (apiName, value) => ipcRenderer.invoke(CHANNELS.steamStat, str(apiName), Number(value)),
    setPresence: (text) => ipcRenderer.invoke(CHANNELS.steamPresence, str(text)),
  },
  // Feedback reports for the closed beta (beta.js "Send feedback"; desktop/reports.js). Only text goes across.
  reports: {
    save: (text) => ipcRenderer.invoke(CHANNELS.reportsSave, str(text)),     // Promise<{ ok, file?, error? }>
    logTail: () => ipcRenderer.invoke(CHANNELS.reportsLogTail),               // Promise<[line]>
    show: (file) => ipcRenderer.send(CHANNELS.reportsShow, str(file)),        // opens the reports folder at that file
  },
});

// If Chromium fell back to drawing WebGL in software, the game will crawl; say so once, plainly, at the top of the page.
window.addEventListener('DOMContentLoaded', async () => {
  let info = null;
  try { info = await ipcRenderer.invoke(CHANNELS.info); } catch (e) { return; }
  if (!info || !info.gpu || !info.gpu.software) return;
  const d = document.createElement('div');
  d.id = 'twDesktopGpuNote';
  d.setAttribute('role', 'alert');
  d.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:100;max-width:min(720px,90vw);' +
    'padding:10px 14px;border-radius:10px;background:rgba(80,20,10,0.9);color:#ffe6dc;font:14px/1.4 system-ui,"Segoe UI",sans-serif;cursor:pointer';
  d.textContent = 'Your graphics card is not being used, so Tidewright will run very slowly. Updating the graphics driver ' +
    'usually fixes this. (Click to hide.)';
  d.addEventListener('click', () => d.remove());
  document.body.appendChild(d);
});
