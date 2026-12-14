// The messages between the game window and the desktop app's main process (docs/DESKTOP.md).
// The window is sandboxed with context isolation: it cannot reach Node or the disk, and only calls what preload.js exposes
// as window.tidewrightDesktop. Every channel the app answers is listed here. A sandboxed preload cannot require this file,
// so preload.js repeats the names; tests/desktop/check.mjs fails if the two lists differ.
'use strict';

const CHANNELS = {
  info: 'desktop:info',        // invoke -> { version, platform, arch, electron, chrome, dev, gpu, steam }
  quit: 'desktop:quit',        // send   -> closes the app (the title screen's "Quit to desktop")
};

// Reserved for the follow-on tasks. Not answered yet: nothing registers them, and preload.js does not expose them.
//   Saves as files with Steam Cloud (TECH.md section 7: save-store.js under state.js, a file backend through the shell):
//     'saves:list'   -> [{ key, size, mtime }]          one file per save key in <userData>/saves
//     'saves:read'   (key) -> string | null
//     'saves:write'  (key, text) -> { ok, error? }       write to a temp file, then rename; keep the last 3 as backups
//     'saves:delete' (key) -> { ok }
//   Steam (steam.js):
//     'steam:status', 'steam:achievement' (id), 'steam:lobby:*' and 'steam:p2p:*' for the co-op transport
const RESERVED = ['saves:list', 'saves:read', 'saves:write', 'saves:delete', 'steam:status', 'steam:achievement'];

module.exports = { CHANNELS, RESERVED };
