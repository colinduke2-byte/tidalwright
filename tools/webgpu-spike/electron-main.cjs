// Opens the spike page in a bare Electron window, so the check runs in the same Chromium family the game ships in.
// Usage: npx electron tools/webgpu-spike/electron-main.cjs http://127.0.0.1:8123/tools/webgpu-spike/
const { app, BrowserWindow } = require('electron');
const url = process.argv.find((a) => a.startsWith('http')) || 'http://127.0.0.1:8123/tools/webgpu-spike/';
app.whenReady().then(() => { const w = new BrowserWindow({ width: 1200, height: 900 }); w.loadURL(url); });
app.on('window-all-closed', () => app.quit());
