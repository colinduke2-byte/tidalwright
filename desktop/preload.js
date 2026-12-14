// Tidewright desktop app: the bridge between the sandboxed game window and the main process (docs/DESKTOP.md).
// The page sees exactly one object, window.tidewrightDesktop. The web game checks for it and behaves as on the web link
// when it is missing, so the same files run in a browser and in the desktop app.
//
// A sandboxed preload cannot require local files, so the channel names below repeat desktop/ipc.js;
// tests/desktop/check.mjs fails if they drift apart.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = { info: 'desktop:info', quit: 'desktop:quit' };

contextBridge.exposeInMainWorld('tidewrightDesktop', {
  isDesktop: true,
  platform: process.platform,
  info: () => ipcRenderer.invoke(CHANNELS.info),       // { version, platform, electron, chrome, dev, gpu: { webgl, software }, steam }
  quit: () => ipcRenderer.send(CHANNELS.quit),          // menu.js: "Quit to desktop" on the title screen
  // Seams for the follow-on tasks (desktop/ipc.js lists the reserved channels):
  //   saves: { list, read, write, delete }   saves as files with Steam Cloud, used by a save-store.js under state.js
  //   steam: { ... }                         achievements and the Steam co-op transport (net-transport.js)
  saves: null,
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
