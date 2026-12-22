// Tidewright desktop app: save games as files on disk (docs/DESKTOP.md, "Saves as files with Steam Cloud").
// Plain Node (fs and path, no Electron), so tests/desktop/check.mjs can run it against a temporary folder.
//
// One file per save key in <userData>/saves:          %APPDATA%\Tidewright\saves\tidewright.save.v1.json
// Backups (never synced by Steam) in saves/backups:    tidewright.save.v1.1.json (newest) .. .3.json (oldest)
// Steam Auto-Cloud syncs only the *.json files in the saves folder itself, not the backups folder (see DESKTOP.md).
//
//   const files = createSaveFiles(dir)
//   files.readAll()          -> { key: text }        every save, read once when the game starts
//   files.list()             -> [{ key, size, mtime }]
//   files.read(key)          -> text | null
//   files.write(key, text)   -> { ok: true } | { ok: false, error }     temp file, then rename, so a crash never leaves half a save
//   files.remove(key)        -> { ok: true } | { ok: false, error }     the old file goes to the backups first
//   files.stash(key, text, label) -> { ok, file }                       a copy kept only in the backups folder (first-run move: 'from-browser-storage'; an older save before its migration: 'before-update'; the game a New game replaces: 'before-new')
'use strict';
const fs = require('fs');
const path = require('path');

// Only the game's own saves become files. The list repeats save-store.js FILE_KEYS (tests/desktop/check.mjs keeps them the
// same); a key must also pass KEY_RE, so no name could ever leave the folder.
const GAME_KEYS = ['tidewright.save.v1', 'tidewright.save.creative.v1', 'tidewright.photos.v1', 'tidewright.birdposes.v1'];
const KEY_RE = /^tidewright(?:\.[a-z0-9-]+){1,6}$/;
const validKey = (k) => typeof k === 'string' && k.length <= 80 && KEY_RE.test(k) && GAME_KEYS.includes(k);
const STASH_LABELS = ['from-browser-storage', 'before-update', 'before-new'];   // the only names a kept copy can take in saves/backups
const MAX_BYTES = 64 * 1024 * 1024;      // a save is a few hundred kB; this only stops a runaway write from filling the disk
const KEEP = 3;                          // backups kept per key
const BACKUP_EVERY_MS = 10 * 60 * 1000;  // the autosave runs every minute: one backup per key per 10 minutes is plenty

/** Plain words for why a write failed, for the game's "could not be saved because ..." line. */
function reason(e) {
  const c = e && e.code;
  if (c === 'ENOSPC') return 'the disk is full';
  if (c === 'EACCES' || c === 'EPERM') return 'Windows refused access to the save folder (another program, such as an antivirus, may be holding it)';
  if (c === 'EROFS') return 'the save folder is read-only';
  if (c === 'EBUSY') return 'the save file is in use by another program';
  return `the save file could not be written (${c || (e && e.message) || 'unknown error'})`;
}

function createSaveFiles(dir, { keep = KEEP, backupEveryMs = BACKUP_EVERY_MS, now = () => Date.now() } = {}) {
  const backups = path.join(dir, 'backups');
  const fileOf = (key) => path.join(dir, key + '.json');
  const lastBackup = new Map();          // key -> time of the last backup this run (the first write of each run always backs up)

  const ensure = () => { fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(backups, { recursive: true }); };

  // Shift .1 -> .2 -> .3 (the oldest falls off) and copy the current file in as .1.
  function backup(key) {
    const cur = fileOf(key);
    lastBackup.set(key, now());          // (also when there was nothing to back up: the 10-minute clock starts at the first save)
    if (!fs.existsSync(cur)) return;
    const b = (i) => path.join(backups, `${key}.${i}.json`);
    try { fs.rmSync(b(keep), { force: true }); } catch (e) { /* keep going */ }
    for (let i = keep - 1; i >= 1; i--) { try { if (fs.existsSync(b(i))) fs.renameSync(b(i), b(i + 1)); } catch (e) { /* keep going */ } }
    fs.copyFileSync(cur, b(1));
  }

  function writeAtomic(file, text) {
    const tmp = file + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeSync(fd, text, null, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    // Atomic on the same volume (NTFS included): the old save stays whole until this line. On Windows an antivirus or the
    // Steam client reading the old file can refuse the rename for a moment (EPERM, EBUSY, EACCES): try again a few times.
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, file); return; } catch (e) {
        if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e && e.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (i + 1));
      }
    }
  }

  const api = {
    dir, backups, validKey,
    readAll() {
      const out = {};
      let names = [];
      try { names = fs.readdirSync(dir); } catch (e) { return out; }
      for (const n of names) {
        if (!n.endsWith('.json')) continue;
        const key = n.slice(0, -5);
        if (!validKey(key)) continue;
        try { out[key] = fs.readFileSync(path.join(dir, n), 'utf8'); } catch (e) { /* unreadable: the game sees no save under it */ }
      }
      return out;
    },
    list() {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (e) { return []; }
      const out = [];
      for (const n of names) {
        if (!n.endsWith('.json') || !validKey(n.slice(0, -5))) continue;
        try { const st = fs.statSync(path.join(dir, n)); out.push({ key: n.slice(0, -5), size: st.size, mtime: st.mtimeMs }); } catch (e) { /* gone meanwhile */ }
      }
      return out.sort((a, b) => a.key.localeCompare(b.key));
    },
    read(key) {
      if (!validKey(key)) return null;
      try { return fs.readFileSync(fileOf(key), 'utf8'); } catch (e) { return null; }
    },
    write(key, text) {
      if (!validKey(key)) return { ok: false, error: 'the save name was not one of the game\'s own' };
      if (typeof text !== 'string') return { ok: false, error: 'the save was not text' };
      if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) return { ok: false, error: 'the save was far larger than any real save' };
      try {
        ensure();
        const last = lastBackup.get(key);
        if (last === undefined || now() - last >= backupEveryMs) { try { backup(key); } catch (e) { /* a failed backup never stops the save */ } }
        writeAtomic(fileOf(key), text);
        return { ok: true };
      } catch (e) {
        try { fs.rmSync(fileOf(key) + '.tmp', { force: true }); } catch (e2) { /* nothing to tidy */ }
        return { ok: false, error: reason(e) };
      }
    },
    remove(key) {
      if (!validKey(key)) return { ok: false, error: 'the save name was not one of the game\'s own' };
      try {
        if (fs.existsSync(fileOf(key))) { ensure(); backup(key); fs.rmSync(fileOf(key), { force: true }); }
        return { ok: true };
      } catch (e) { return { ok: false, error: reason(e) }; }
    },
    /** The kept rolling backups of a save, newest first: [{ slot, text, at }] (at: the file's modified time, ms). */
    backupList(key) {
      if (!validKey(key)) return [];
      const out = [];
      for (let i = 1; i <= keep; i++) {
        const f = path.join(backups, `${key}.${i}.json`);
        try { const st = fs.statSync(f); out.push({ slot: i, text: fs.readFileSync(f, 'utf8'), at: st.mtimeMs }); } catch (e) { /* no such backup */ }
      }
      // the game a New game replaced (save-store.js keepBeforeNew), listed after the rolling copies
      try { const f = path.join(backups, `${key}.before-new.json`), st = fs.statSync(f); out.push({ slot: 'before-new', text: fs.readFileSync(f, 'utf8'), at: st.mtimeMs }); } catch (e) { /* none kept */ }
      return out;
    },
    /** Make backup `slot` the save. The save as it is now first becomes backup 1 (the older ones move down). */
    restore(key, slot) {
      if (!validKey(key) || (slot !== 'before-new' && (!Number.isInteger(slot) || slot < 1 || slot > keep))) return { ok: false, error: 'not a backup' };
      let text;
      try { text = fs.readFileSync(path.join(backups, `${key}.${slot}.json`), 'utf8'); } catch (e) { return { ok: false, error: 'that backup is no longer there' }; }
      try { ensure(); backup(key); writeAtomic(fileOf(key), text); return { ok: true, text }; } catch (e) { return { ok: false, error: reason(e) }; }
    },
    stash(key, text, label = 'from-browser-storage') {
      if (!validKey(key) || typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_BYTES || !STASH_LABELS.includes(label)) return { ok: false, error: 'not a save' };
      try {
        ensure();
        const file = path.join(backups, `${key}.${label}.json`);
        writeAtomic(file, text);
        return { ok: true, file };
      } catch (e) { return { ok: false, error: reason(e) }; }
    },
  };
  return api;
}

module.exports = { createSaveFiles, validKey, reason, GAME_KEYS, MAX_BYTES, KEEP, BACKUP_EVERY_MS };
