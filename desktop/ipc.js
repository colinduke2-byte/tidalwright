// The messages between the game window and the desktop app's main process (docs/DESKTOP.md).
// The window is sandboxed with context isolation: it cannot reach Node or the disk, and only calls what preload.js exposes
// as window.tidewrightDesktop. Every channel the app answers is listed here. A sandboxed preload cannot require this file,
// so preload.js repeats the names; tests/desktop/check.mjs fails if the two lists differ.
'use strict';

const CHANNELS = {
  info: 'desktop:info',        // invoke -> { version, platform, arch, electron, chrome, dev, gpu, steam }
  quit: 'desktop:quit',        // send   -> closes the app (the title screen's "Quit to desktop")
  // The window's own full screen (Settings and F9). Not the page's Fullscreen API, which Chromium leaves on any Esc press:
  // Esc never takes the window out of this one, so an accidental press keeps the game full screen.
  fullscreen: 'desktop:fullscreen',             // invoke (true | false | 'toggle' | 'state') -> boolean   whether the window is now full screen
  fullscreenState: 'desktop:fullscreen:state',  // main -> page boolean   the window entered or left full screen
  // Saves as files (desktop/saves.js; save-store.js is the game's side). Files in <userData>/saves, one per save key,
  // synced by Steam Auto-Cloud. Only the game's own save names (desktop/saves.js GAME_KEYS) are accepted.
  savesAll: 'saves:all',       // sendSync -> { key: text }   every save, once, when the game starts (the game reads saves synchronously)
  savesList: 'saves:list',     // invoke -> [{ key, size, mtime }]
  savesRead: 'saves:read',     // invoke (key) -> text | null
  savesWrite: 'saves:write',   // invoke (key, text) -> { ok, error? }   temp file then rename; the last 3 kept in saves/backups
  savesWriteNow: 'saves:write-now',   // sendSync (key, text) -> { ok, error? }   the same, before returning: manual save, Quit, closing the window
  savesDelete: 'saves:delete', // invoke (key) -> { ok, error? }   the old file goes to the backups first
  savesDeleteNow: 'saves:delete-now',   // sendSync (key) -> { ok, error? }   the same, before returning (closing the window)
  savesBackups: 'saves:backups',   // sendSync (key) -> [{ slot, text, at }]   the rolling backups, newest first
  savesRestore: 'saves:restore',   // sendSync (key, slot) -> { ok, text? | error }   a backup becomes the save; the current save is backed up first
  savesStash: 'saves:stash',   // sendSync (key, text, label?) -> { ok }   a copy kept only in saves/backups: first run ('from-browser-storage', default) or an older save before its migration ('before-update')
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
  // Achievements, stats and the friends-list status (steam.js; the page side is achievements-steam.js and steam-presence.js)
  steamAchievement: 'steam:achievement',  // invoke (apiName) -> boolean   unlock one achievement (only TW_ names; Steam ignores a repeat)
  steamStat: 'steam:stat',                // invoke (apiName, whole number) -> boolean   a counting stat; sent to Steam at most every 15 s
  steamPresence: 'steam:presence',        // invoke (text) -> boolean   the friends-list line, e.g. "Sailing the brigantine off Gullhaven"
  // Feedback reports for the closed beta (reports.js; the game's side is beta.js "Send feedback")
  reportsSave: 'reports:save',            // invoke (text) -> { ok, file } or { ok: false, error }   <userData>/reports/tidewright-report-<time>.txt
  reportsLogTail: 'reports:log-tail',     // invoke -> [line]   the end of logs/tidewright.log, the user folder shown as ~
  reportsShow: 'reports:show',            // send   (file) -> the reports folder in Explorer with that report selected
};

// Channels held back for later work (none now: 'steam:achievement' is answered since Phase 10 wave 1).
const RESERVED = [];

module.exports = { CHANNELS, RESERVED };
