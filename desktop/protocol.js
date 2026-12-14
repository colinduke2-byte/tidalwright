// The app:// protocol that serves the game's files to the desktop window (docs/DESKTOP.md).
// Module scripts do not load from file://, so the window opens app://tidewright/index.html and this handler answers each
// request from the game folder on disk. Pure Node (no Electron), so tests/desktop/check.mjs can test it directly.
'use strict';
const fs = require('fs');
const path = require('path');

const SCHEME = 'app';
const HOST = 'tidewright';
const START_URL = `${SCHEME}://${HOST}/index.html`;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac',
  '.m4a': 'audio/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
};
const mimeOf = (file) => MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';

// Maps a request URL to a file inside gameRoot, or null when the URL is for another host, leaves the folder, or names
// nothing. Query strings (?play=1) and #fragments are ignored for the file lookup; the page still reads them.
function resolveGamePath(gameRoot, url) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  if (u.protocol !== SCHEME + ':' || u.host !== HOST) return null;
  let rel;
  try { rel = decodeURIComponent(u.pathname); } catch (e) { return null; }
  if (rel.includes('\0') || rel.includes('\\')) return null;
  if (rel === '/' || rel === '') rel = '/index.html';
  const root = path.resolve(gameRoot);
  const file = path.resolve(root, '.' + rel);
  if (file !== root && !file.startsWith(root + path.sep)) return null;   // ../ cannot leave the game folder
  return file;
}

// Answers one request: a Response with the file and its type, 404 when missing. Response is the global Fetch API class
// (present in Electron's main process and in Node 18+).
async function respond(gameRoot, url) {
  const file = resolveGamePath(gameRoot, url);
  if (!file) return new Response('Not found', { status: 404 });
  try {
    const st = await fs.promises.stat(file);
    if (!st.isFile()) return new Response('Not found', { status: 404 });
    const body = await fs.promises.readFile(file);
    return new Response(body, { status: 200, headers: { 'Content-Type': mimeOf(file), 'Cache-Control': 'no-cache' } });
  } catch (e) {
    return new Response('Not found', { status: 404 });
  }
}

module.exports = { SCHEME, HOST, START_URL, resolveGamePath, respond, mimeOf };
