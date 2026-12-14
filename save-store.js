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

export function createSaveStore({ desktop = desktopBridge(), local: localOpt, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  const errorFns = [];
  const fail = (why) => { for (const fn of errorFns) { try { fn(why); } catch (e) { console.error(e); } } };

  // localStorage is looked up on every call, as the game did before (tests put a fake one in place after loading modules).
  const L = () => (localOpt !== undefined ? localOpt : browserStorage());

  // ---- the web link: localStorage, unchanged ------------------------------------------------------------------------------
  if (!desktop) {
    return {
      kind: 'local',
      getItem: (key) => { const local = L(); if (!local) return null; try { return local.getItem(key); } catch (e) { return null; } },
      setItem: (key, text) => { const local = L(); if (!local) throw Object.assign(new Error('no storage'), { name: 'SecurityError' }); local.setItem(key, text); },
      removeItem: (key) => { const local = L(); try { if (local) local.removeItem(key); } catch (e) { /* storage blocked */ } },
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
    problem: () => lastError,
    onError: (fn) => { errorFns.push(fn); },
    _pending: () => pending.size,
  };
}

export const saveStore = createSaveStore();
