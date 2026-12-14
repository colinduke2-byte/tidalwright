// The messages between the game window and the desktop app's main process (docs/DESKTOP.md).
// The window is sandboxed with context isolation: it cannot reach Node or the disk, and only calls what preload.js exposes
// as window.tidewrightDesktop. Every channel the app answers is listed here. A sandboxed preload cannot require this file,
// so preload.js repeats the names; tests/desktop/check.mjs fails if the two lists differ.
'use strict';

const CHANNELS = {
  info: 'desktop:info',        // invoke -> { version, platform, arch, electron, chrome, dev, gpu, steam }
  quit: 'desktop:quit',        // send   -> closes the app (the title screen's "Quit to desktop")
  // Saves as files (desktop/saves.js; save-store.js is the game's side). Files in <userData>/saves, one per save key,
  // synced by Steam Auto-Cloud. Only the game's own save names (desktop/saves.js GAME_KEYS) are accepted.
  savesAll: 'saves:all',       // sendSync -> { key: text }   every save, once, when the game starts (the game reads saves synchronously)
  savesList: 'saves:list',     // invoke -> [{ key, size, mtime }]
  savesRead: 'saves:read',     // invoke (key) -> text | null
  savesWrite: 'saves:write',   // invoke (key, text) -> { ok, error? }   temp file then rename; the last 3 kept in saves/backups
  savesWriteNow: 'saves:write-now',   // sendSync (key, text) -> { ok, error? }   the same, before returning: manual save, Quit, closing the window
  savesDelete: 'saves:delete', // invoke (key) -> { ok, error? }   the old file goes to the backups first
  savesDeleteNow: 'saves:delete-now',   // sendSync (key) -> { ok, error? }   the same, before returning (closing the window)
  savesStash: 'saves:stash',   // sendSync (key, text) -> { ok }   first run: a browser-storage save kept beside a file that already exists
};

// Reserved for the Steam follow-on task (steam.js): 'steam:status', 'steam:achievement' (id), and 'steam:lobby:*' and
// 'steam:p2p:*' for the co-op transport.
const RESERVED = ['steam:status', 'steam:achievement'];

module.exports = { CHANNELS, RESERVED };
