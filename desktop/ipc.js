// The messages between the game window and the desktop app's main process (docs/DESKTOP.md).
// The window is sandboxed with context isolation: it cannot reach Node or the disk, and only calls what preload.js exposes
// as window.tidewrightDesktop. Every channel the app answers is listed here. A sandboxed preload cannot require this file,
// so preload.js repeats the names; tests/desktop/check.mjs fails if the two lists differ.
'use strict';

const CHANNELS = {
  info: 'desktop:info',        // invoke -> { version, platform, arch, electron, chrome, dev, gpu, steam }
  quit: 'desktop:quit',        // send   -> closes the app (the title screen's "Quit to desktop")
  // Co-op through Steam (steam.js; the page side is the 'steam' backend in net-transport.js)
  steamStatus: 'steam:status',            // invoke -> { available, self, name, connected } or { available: false, reason }
  steamOpen: 'steam:lobby:open',          // invoke (room, 'host' | 'guest') -> { ok, self, members } or { ok: false, code, message }
  steamLeave: 'steam:lobby:leave',        // send   -> leave the lobby
  steamInvite: 'steam:lobby:invite',      // send   -> the Steam overlay's invite dialog for the lobby
  steamSend: 'steam:p2p:send',            // send   (text, to | null) -> a message to one member or the whole lobby
  steamTakeInvite: 'steam:invite:take',   // invoke -> { code } of an invite accepted in Steam before the page was ready, or null
  steamDecline: 'steam:invite:decline',   // send   -> leave an accepted invite's lobby (the page could not take it)
  steamMessage: 'steam:p2p:message',      // main -> page { from, text }
  steamMembers: 'steam:lobby:members',    // main -> page { joined, left, connected }
  steamInviteIn: 'steam:invite',          // main -> page { code } or { error }
};

// Reserved for the follow-on tasks. Not answered yet: nothing registers them, and preload.js does not expose them.
//   Saves as files with Steam Cloud (TECH.md section 7: save-store.js under state.js, a file backend through the shell):
//     'saves:list'   -> [{ key, size, mtime }]          one file per save key in <userData>/saves
//     'saves:read'   (key) -> string | null
//     'saves:write'  (key, text) -> { ok, error? }       write to a temp file, then rename; keep the last 3 as backups
//     'saves:delete' (key) -> { ok }
//   Steam achievements (steam.js): 'steam:achievement' (id)
const RESERVED = ['saves:list', 'saves:read', 'saves:write', 'saves:delete', 'steam:achievement'];

module.exports = { CHANNELS, RESERVED };
