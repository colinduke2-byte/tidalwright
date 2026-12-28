// Where saved games live (docs/TECH.md section 7, docs/DESKTOP.md). state.js and the photo albums read and write through
// this instead of localStorage, so the same game files work in two places:
//   - the web link: localStorage, exactly as before (nothing moves, nothing changes for players there)
//   - the desktop app (window.tidewrightDesktop.saves): one file per save in %APPDATA%\Tidewright\saves, which Steam
//     Auto-Cloud syncs. The files are read once when the page starts, so reading stays synchronous like localStorage.
//     Writes go to the disk in the background, at most one per save every WRITE_DELAY_MS; `now` writes (manual save,
//     Quit, closing the window) go before the call returns, so a failure can be reported at once.
//
//   saveStore.getItem(key) -> text | null        saveStore.setItem(key, text, { now })   throws when the save fails (like localStorage)
//   saveStore.removeItem(key)                    saveStore.flush()   writes anything waiting, before returning (page closing)
//   saveStore.problem() -> '' | why saving fails, in plain words      saveStore.onError(fn(why))   a background write failed
//   saveStore.kind -> 'files' | 'local'          createSaveStore({ desktop, local }) for tests (a fake bridge and a fake storage)
//
// Only the keys in FILE_KEYS go to files; settings and controls stay in the window's own storage on each computer.
export const FILE_KEYS = ['tidewright.save.v1', 'tidewright.save.creative.v1', 'tidewright.photos.v1', 'tidewright.birdposes.v1'];
export const MOVED_FLAG = 'tidewright.saves.moved-to-files';   // localStorage: the first-run move into files is done
export const WRITE_DELAY_MS = 1500;

// Rolling backups of the two game saves in browser storage (the web link): the last BACKUP_KEEP texts, one new one at the first
// save of each page load and then at most one every BACKUP_EVERY_MS (as the desktop app does in saves/backups, desktop/saves.js).
// They are kept only as space allows: a backup that does not fit is dropped, and if the save itself does not fit the backups
// are given up first. Photo albums are not backed up (they are large and can be taken again).
//   tidewright.backup.<save key>.1 (newest) .. .3        tidewright.backup.before-update.<save key> (the text as it was before an update's migration)
export const BACKUP_KEYS = ['tidewright.save.v1', 'tidewright.save.creative.v1'];
export const BACKUP_KEEP = 3;
export const BACKUP_EVERY_MS = 10 * 60 * 1000;
export const backupKey = (key, i) => `tidewright.backup.${key}.${i}`;
/** The game a New game replaced (web link). It stands outside the rolling backups, so playing on never pushes it out. */
export const BEFORE_NEW_KEY = (key) => `tidewright.backup.before-new.${key}`;
export const BEFORE_UPDATE_KEY = (key) => `tidewright.backup.before-update.${key}`;
const isQuota = (e) => !!e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || /quota/i.test(String(e.message)));

const browserStorage = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } };
const desktopBridge = () => { try { const d = typeof window !== 'undefined' && window.tidewrightDesktop; return d && d.saves && typeof d.saves.all === 'function' ? d.saves : null; } catch (e) { return null; } };

/** Why localStorage cannot hold a save, in plain words, or '' when it can (the menu shows this on the title screen). */
export function localProblem(local, probeText = '{}') {
  if (!local) return 'the browser is blocking storage for this page (private browsing or blocked site data)';
  try { const k = 'tidewright.probe'; local.setItem(k, probeText); local.removeItem(k); return ''; } catch (e) {
    if (e && (e.name === 'QuotaExceededError' || e.code === 22)) return 'the browser storage for this page is full';
    if (e && e.name === 'SecurityError') return 'the browser is blocking storage for this page (private browsing or blocked site data)';
    return `the browser refused to store data (${e && e.name ? e.name : 'unknown error'})`;
  }
}

export function createSaveStore({ desktop = desktopBridge(), local: localOpt, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t), now = () => Date.now(), backupEveryMs = BACKUP_EVERY_MS } = {}) {
  const errorFns = [];
  const fail = (why) => { for (const fn of errorFns) { try { fn(why); } catch (e) { console.error(e); } } };

  // localStorage is looked up on every call, as the game did before (tests put a fake one in place after loading modules).
  const L = () => (localOpt !== undefined ? localOpt : browserStorage());

  // ---- the web link: localStorage, unchanged ------------------------------------------------------------------------------
  if (!desktop) {
    const lastBackup = new Map();   // save key -> when this page last backed it up (the first save of each page load always does)
    // Room for a write: when the browser says storage is full (for any key, photo albums too), backups are given up one at a
    // time, oldest first, trying the write again after each, so only as many go as it takes. The rolling backups go before the
    // before-update copies, which are the last thing to go (and are never taken to make room for themselves).
    const rolling = () => { const out = []; for (let i = BACKUP_KEEP; i >= 1; i--) for (const k of BACKUP_KEYS) out.push(backupKey(k, i)); return out; };
    const spares = () => [...BACKUP_KEYS.map(BEFORE_NEW_KEY), ...BACKUP_KEYS.map(BEFORE_UPDATE_KEY)];
    function writeMakingRoom(local, key, text, { sparesToo = true } = {}) {
      let full = null;
      try { local.setItem(key, text); return; } catch (e) { if (!isQuota(e)) throw e; full = e; }
      for (const k of sparesToo ? [...rolling(), ...spares()] : rolling()) {
        if (k === key) continue;
        let has = false; try { has = local.getItem(k) != null; } catch (e) { has = false; }
        if (!has) continue;
        try { local.removeItem(k); } catch (e) { continue; }
        try { local.setItem(key, text); return; } catch (e) { if (!isQuota(e)) throw e; full = e; }
      }
      throw full;
    }
    // Shift .2 -> .3, .1 -> .2 and keep the text now stored under `key` as .1. Never throws, and never deletes: a write that
    // does not fit just stops the rotation where it is (each step leaves every backup whole), and the save itself takes room
    // from the backups later if it needs it.
    function rollBackup(local, key, force) {
      if (!BACKUP_KEYS.includes(key)) return;
      const t = now(), last = lastBackup.get(key);
      if (!force && last !== undefined && t - last < backupEveryMs) return;
      try {
        const cur = local.getItem(key);
        if (!cur) return;   // (nothing stored yet: the ten-minute clock starts with the first save there is to keep)
        lastBackup.set(key, t);
        for (let i = BACKUP_KEEP; i >= 2; i--) { const older = local.getItem(backupKey(key, i - 1)); if (older != null) local.setItem(backupKey(key, i), older); }
        local.setItem(backupKey(key, 1), cur);
      } catch (e) { /* no room (or storage blocked): the save matters more than its backups */ }
    }
    return {
      kind: 'local',
      getItem: (key) => { const local = L(); if (!local) return null; try { return local.getItem(key); } catch (e) { return null; } },
      setItem: (key, text, { keep = false } = {}) => {   // keep: back up the text stored now, however recent the last backup is
        const local = L(); if (!local) throw Object.assign(new Error('no storage'), { name: 'SecurityError' });
        rollBackup(local, key, keep);
        writeMakingRoom(local, key, text);
      },
      removeItem: (key) => { const local = L(); try { if (local) { rollBackup(local, key, true); local.removeItem(key); } } catch (e) { /* storage blocked */ } },
      /** The text of an older-format save as it was, before the first save over it in the new format. One copy per save key.
       *  Returns false when it could not be kept (no room even after giving up the rolling backups, or storage blocked). */
      keepOriginal: (key, text) => { const local = L(); if (!local || !BACKUP_KEYS.includes(key)) return false; try { writeMakingRoom(local, BEFORE_UPDATE_KEY(key), text, { sparesToo: false }); return true; } catch (e) { return false; } },
      /** New game is about to replace the save under `key`: keep it as it is. A game still in its first two days does not push out
       *  one kept earlier (starting over a few times in a row must not lose the long game before them). */
      keepBeforeNew: (key) => {
        const local = L(); if (!local || !BACKUP_KEYS.includes(key)) return false;
        const read = (t) => { try { const g = JSON.parse(t); return g && typeof g === 'object' && !Array.isArray(g) ? g : null; } catch (e) { return null; } };
        try {
          const text = local.getItem(key); if (!text) return false;
          const g = read(text), had = read(local.getItem(BEFORE_NEW_KEY(key)));
          if (had && (!g || !(g.day > 2))) return false;
          writeMakingRoom(local, BEFORE_NEW_KEY(key), text, { sparesToo: false }); return true;
        } catch (e) { return false; }
      },
      /** The kept backups of a save, newest first (null where there is none). */
      backups: (key) => { const local = L(); const out = []; for (let i = 1; i <= BACKUP_KEEP; i++) { let v = null; try { v = local ? local.getItem(backupKey(key, i)) : null; } catch (e) { v = null; } out.push(v); } return out; },
      /** The kept backups of a save as [{ slot, text, at }], newest first; Empty slots are left out. `at` is null here: the date of a
       *  browser-storage backup is the `savedAt` inside its text (state.js save), which backup-restore.js reads. */
      backupList: (key) => { const local = L(); const out = []; if (!local) return out; for (let i = 1; i <= BACKUP_KEEP; i++) { try { const text = local.getItem(backupKey(key, i)); if (text != null) out.push({ slot: i, text, at: null }); } catch (e) { /* blocked */ } }
        try { const text = local.getItem(BEFORE_NEW_KEY(key)); if (text != null) out.push({ slot: 'before-new', text, at: null }); } catch (e) { /* blocked */ }
        return out; },
      /** Make backup `slot` the save. The save as it is now becomes the newest backup first (so nothing is lost), then the
       *  chosen text is written over it. Returns { ok: true, text } or { ok: false, error } in plain words. */
      restoreBackup: (key, slot) => {
        const local = L(); if (!local || !BACKUP_KEYS.includes(key)) return { ok: false, error: 'the browser is not letting the game reach its storage' };
        let text = null; try { text = local.getItem(slot === 'before-new' ? BEFORE_NEW_KEY(key) : backupKey(key, slot)); } catch (e) { text = null; }
        if (text == null) return { ok: false, error: 'that backup is no longer there' };
        rollBackup(local, key, true);
        try { writeMakingRoom(local, key, text); } catch (e) { return { ok: false, error: isQuota(e) ? 'the browser storage for this page is full' : 'the browser refused to store the save' }; }
        return { ok: true, text };
      },
      /** A saved game from a file takes the place of the one under `key` (save-file.js), which becomes the newest backup first. When
       *  there is no room for both, nothing changes. Returns { ok: true } or { ok: false, error } in plain words. */
      replaceSave: (key, text) => {
        const local = L(); if (!local || !BACKUP_KEYS.includes(key)) return { ok: false, error: 'the browser is not letting the game reach its storage' };
        let cur = null; try { cur = local.getItem(key); } catch (e) { cur = null; }
        if (cur) {
          rollBackup(local, key, true);
          let kept = null; try { kept = local.getItem(backupKey(key, 1)); } catch (e) { kept = null; }
          if (kept !== cur) return { ok: false, error: 'the browser storage for this page is full' };
        }
        for (const k of ['', ...rolling().filter((k) => k !== backupKey(key, 1))]) {   // the older backups give way, never the one just made
          try { if (k) { if (local.getItem(k) == null) continue; local.removeItem(k); } local.setItem(key, text); return { ok: true }; } catch (e) { if (!isQuota(e)) return { ok: false, error: 'the browser refused to store the save' }; }
        }
        return { ok: false, error: 'the browser storage for this page is full' };
      },
      flush: () => true,
      problem: (probeText) => localProblem(L(), probeText),
      onError: (fn) => { errorFns.push(fn); },
    };
  }
  const local = L();

  // ---- the desktop app: files -------------------------------------------------------------------------------------------
  const isFileKey = (key) => FILE_KEYS.includes(key);
  let cache = {};
  try { cache = desktop.all() || {}; } catch (e) { cache = {}; }
  let lastError = '';
  const pending = new Map();       // key -> text not yet on disk (null: delete)
  let timer = null;

  // First run of the desktop app: saves made before files existed (the app's own window storage) move into files, so nobody
  // loses a game. The browser-storage copies stay where they are as a spare; the flag stops them coming back later.
  if (local) {
    // The flag records each save moved (or found already there), so one that failed is tried again next start without
    // bringing back the others, whose files may have been deleted since by a New game.
    let done = {}; try { const f = local.getItem(MOVED_FLAG); if (f === '1') done = Object.fromEntries(FILE_KEYS.map((k) => [k, 1])); else { const p = JSON.parse(f || '{}'); done = p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } } catch (e) { done = Object.fromEntries(FILE_KEYS.map((k) => [k, 1])); }
    if (FILE_KEYS.some((k) => !done[k])) {
      for (const key of FILE_KEYS) {
        if (done[key]) continue;
        let text = null; try { text = local.getItem(key); } catch (e) { text = null; }
        if (text == null) { done[key] = 1; continue; }
        if (cache[key] == null) {
          let r = null; try { r = desktop.writeNow(key, text); } catch (e) { r = { ok: false, error: e && e.message }; }
          if (r && r.ok) { cache[key] = text; done[key] = 1; }
        } else {
          // a file is already there (Steam Cloud brought one from another computer): keep it, and keep this one in the backups
          if (cache[key] !== text) { try { desktop.stash(key, text); } catch (e) { /* the browser-storage copy is still there */ } }
          done[key] = 1;
        }
      }
      try { local.setItem(MOVED_FLAG, FILE_KEYS.every((k) => done[k]) ? '1' : JSON.stringify(done)); } catch (e) { /* try again next start */ }
    }
  }

  async function writeOut() {
    timer = null;
    const batch = [...pending.entries()]; pending.clear();
    // Every write of the batch is sent now, in one go: a "now" write that comes later in this tick or after is sent after
    // them, so the main process (which writes in the order it hears) always ends on the newest text.
    const sent = batch.map(([key, text]) => {
      try { return Promise.resolve(text === null ? desktop.delete(key) : desktop.write(key, text)); } catch (e) { return Promise.reject(e); }
    });
    const results = await Promise.allSettled(sent);
    let failed = false;
    results.forEach((res, i) => {
      const r = res.status === 'fulfilled' ? res.value : { ok: false, error: `the desktop app did not answer (${res.reason && res.reason.message})` };
      if (r && r.ok) return;
      failed = true; lastError = (r && r.error) || 'the save file could not be written'; fail(lastError);
      const [key, text] = batch[i];
      if (!pending.has(key)) { pending.set(key, text); }   // kept for the next try and for the close-time flush (unless newer text waits)
    });
    if (!failed) lastError = '';   // (a failed one waits for the next save or the close, not a timer of its own: no retry storm)
  }
  const schedule = () => { if (!timer) timer = setTimer(() => { writeOut(); }, WRITE_DELAY_MS); };
  const fallback = {   // keys that are not saves (none today) keep using the window's storage
    get: (k) => { try { return local ? local.getItem(k) : null; } catch (e) { return null; } },
    set: (k, t) => { if (!local) throw new Error('no storage'); local.setItem(k, t); },
    del: (k) => { try { if (local) local.removeItem(k); } catch (e) { /* blocked */ } },
  };

  return {
    kind: 'files',
    getItem(key) { if (!isFileKey(key)) return fallback.get(key); return Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null; },
    setItem(key, text, { now = false } = {}) {
      if (!isFileKey(key)) { fallback.set(key, text); return; }
      text = String(text);
      if (now) {
        let r; try { r = desktop.writeNow(key, text); } catch (e) { r = { ok: false, error: `the desktop app did not answer (${e && e.message})` }; }
        if (!r || !r.ok) { lastError = (r && r.error) || 'the save file could not be written'; throw Object.assign(new Error(lastError), { name: 'SaveFileError' }); }
        pending.delete(key);   // (only once it is on the disk: a failed "now" save leaves the waiting background write in place)
        lastError = ''; cache[key] = text; return;
      }
      cache[key] = text; pending.set(key, text); schedule();
    },
    removeItem(key) {
      if (!isFileKey(key)) { fallback.del(key); return; }
      delete cache[key]; pending.set(key, null); schedule();
    },
    /** Writes whatever is waiting before returning (the page is closing). Returns false if a write failed. */
    flush() {
      if (timer) { clearTimer(timer); timer = null; }
      let allOk = true;
      for (const [key, text] of [...pending.entries()]) {
        pending.delete(key);
        let r; try { r = text === null ? desktop.deleteNow(key) : desktop.writeNow(key, text); } catch (e) { r = { ok: false, error: e && e.message }; }
        if (!r || !r.ok) { allOk = false; lastError = (r && r.error) || 'the save file could not be written'; }
      }
      return allOk;
    },
    /** The text of an older-format save as it was, kept in saves/backups beside the rolling copies (saves/backups/<key>.before-update.json). */
    keepOriginal: (key, text) => { if (!isFileKey(key)) return false; try { const r = desktop.stash(key, String(text), 'before-update'); return !!(r && r.ok); } catch (e) { return false; } },
    /** New game is about to replace the save under `key`: keep it (saves/backups/<key>.before-new.json), by the same rule as
     *  in the browser: a game still in its first two days does not push out one kept earlier. */
    keepBeforeNew: (key) => {
      if (!isFileKey(key)) return false;
      const read = (t) => { try { const g = JSON.parse(t); return g && typeof g === 'object' && !Array.isArray(g) ? g : null; } catch (e) { return null; } };
      try {
        const text = cache[key]; if (!text) return false;
        const g = read(text), kept = (desktop.backups ? desktop.backups(key) : []).find((b) => b.slot === 'before-new');
        if (kept && read(kept.text) && (!g || !(g.day > 2))) return false;
        const r = desktop.stash(key, text, 'before-new'); return !!(r && r.ok);
      } catch (e) { return false; }
    },
    /** The kept backups of a save as [{ slot, text, at }], newest first (from saves/backups; `at` is the file's modified time). */
    backupList: (key) => { if (!isFileKey(key)) return []; try { const r = desktop.backups ? desktop.backups(key) : []; return Array.isArray(r) ? r : []; } catch (e) { return []; } },
    /** Make backup `slot` the save; the save as it is now becomes the newest backup first. Returns { ok, text } or { ok: false, error }. */
    restoreBackup: (key, slot) => {
      if (!isFileKey(key) || typeof desktop.restoreBackup !== 'function') return { ok: false, error: 'this version of the desktop app cannot restore backups' };
      pending.delete(key);   // (a background write still waiting would land over the restored save)
      let r; try { r = desktop.restoreBackup(key, slot); } catch (e) { r = { ok: false, error: `the desktop app did not answer (${e && e.message})` }; }
      if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'the backup could not be restored' };
      cache[key] = r.text; lastError = ''; return { ok: true, text: r.text };
    },
    /** A saved game from a file takes the place of the one under `key`, which goes to the backups first: deleting a save there
     *  always backs it up (desktop/saves.js remove). A write that fails puts the old one back. */
    replaceSave: (key, text) => {
      if (!isFileKey(key)) return { ok: false, error: 'not a save' };
      const cur = Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null, call = (f) => { try { return f() || { ok: false }; } catch (e) { return { ok: false, error: `the desktop app did not answer (${e && e.message})` }; } };
      if (cur != null) {
        let r = pending.has(key) ? call(() => desktop.writeNow(key, cur)) : { ok: true };   // (what waits for the disk is part of the game being kept)
        if (r.ok) { pending.delete(key); r = call(() => desktop.deleteNow(key)); }
        if (!r.ok) return { ok: false, error: r.error || 'the current game could not be backed up' };
      }
      const r = call(() => desktop.writeNow(key, text));
      if (!r.ok) { if (cur != null) { const b = call(() => desktop.writeNow(key, cur)); if (!b.ok) { pending.set(key, cur); schedule(); } } return { ok: false, error: r.error || 'the save file could not be written' }; }
      cache[key] = text; lastError = ''; return { ok: true };
    },
    problem: () => lastError,
    onError: (fn) => { errorFns.push(fn); },
    _pending: () => pending.size,
  };
}

export const saveStore = createSaveStore();
