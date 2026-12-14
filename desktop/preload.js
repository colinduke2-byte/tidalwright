// Tidewright desktop app: the bridge between the sandboxed game window and the main process (docs/DESKTOP.md).
// The page sees exactly one object, window.tidewrightDesktop. The web game checks for it and behaves as on the web link
// when it is missing, so the same files run in a browser and in the desktop app.
//
// A sandboxed preload cannot require local files, so the channel names below repeat desktop/ipc.js;
// tests/desktop/check.mjs fails if they drift apart.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = { info: 'desktop:info', quit: 'desktop:quit',
  savesAll: 'saves:all', savesList: 'saves:list', savesRead: 'saves:read', savesWrite: 'saves:write', savesWriteNow: 'saves:write-now',
  savesDelete: 'saves:delete', savesDeleteNow: 'saves:delete-now', savesStash: 'saves:stash' };
const str = (v) => String(v);

contextBridge.exposeInMainWorld('tidewrightDesktop', {
  isDesktop: true,
  platform: process.platform,
  info: () => ipcRenderer.invoke(CHANNELS.info),       // { version, platform, electron, chrome, dev, gpu: { webgl, software }, steam }
  quit: () => ipcRenderer.send(CHANNELS.quit),          // menu.js: "Quit to desktop" on the title screen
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
    stash: (key, text) => ipcRenderer.sendSync(CHANNELS.savesStash, str(key), str(text)),  // { ok } first-run move only
  },
  // Seam for the Steam follow-on task (desktop/ipc.js lists the reserved channels):
  //   steam: { ... }                         achievements and the Steam co-op transport (net-transport.js)
  steam: { available: false },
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
