// Saves as files (docs/DESKTOP.md): node tests/desktop/saves.mjs   (node only, a temporary folder; tests/desktop/check.mjs runs it too)
//   1. desktop/saves.js, the main process's file side: one file per save, temp file then rename, 3 backups, only the game's
//      own save names, a delete keeps a backup, readAll for the start of the game.
//   2. save-store.js, the game's side, over a fake desktop bridge that calls desktop/saves.js directly (as main.js does):
//      reads are synchronous, background writes are batched, `now` writes and the close-time flush reach the disk before
//      returning, a failed write is reported, the first run moves browser-storage saves into files once, and keeps a
//      browser-storage save aside when a file (Steam Cloud) is already there.
//   3. state.js over both stores: a save written in the desktop app loads again; the web link still uses localStorage.
// What it cannot prove (the real Electron window, closing it, Steam Cloud): the PC checks in docs/BACKLOG.md.
import { mkdtempSync, readFileSync, readdirSync, existsSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const ROOT = new URL('../../', import.meta.url).pathname;
const require = createRequire(join(ROOT, 'desktop', 'package.json'));
const { createSaveFiles, validKey, GAME_KEYS } = require('./saves.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };
const tmp = mkdtempSync(join(tmpdir(), 'tw-saves-'));

// ---- 1. desktop/saves.js --------------------------------------------------------------------------------------------------
{
  let clock = 0;
  const dir = join(tmp, 'saves');
  const F = createSaveFiles(dir, { now: () => clock });
  ok('an empty folder reads as no saves', JSON.stringify(F.readAll()) === '{}' && F.read('tidewright.save.v1') === null);
  ok('the first write works and makes the folder', F.write('tidewright.save.v1', '{"day":1}').ok && readFileSync(join(dir, 'tidewright.save.v1.json'), 'utf8') === '{"day":1}');
  ok('no temp file is left behind', !readdirSync(dir).some((n) => n.endsWith('.tmp')));
  ok('the first write of a run has nothing to back up', readdirSync(join(dir, 'backups')).length === 0);
  F.write('tidewright.save.v1', '{"day":2}');
  ok('a write within 10 minutes of the last backup makes no new backup', readdirSync(join(dir, 'backups')).length === 0);
  clock += 11 * 60 * 1000; F.write('tidewright.save.v1', '{"day":3}');
  ok('after 10 minutes the old save goes to backups as .1', readFileSync(join(dir, 'backups', 'tidewright.save.v1.1.json'), 'utf8') === '{"day":2}');
  for (let d = 4; d <= 7; d++) { clock += 11 * 60 * 1000; F.write('tidewright.save.v1', `{"day":${d}}`); }
  const bk = readdirSync(join(dir, 'backups')).filter((n) => n.startsWith('tidewright.save.v1.')).sort();
  ok('only the last 3 backups are kept, newest as .1', bk.join(',') === 'tidewright.save.v1.1.json,tidewright.save.v1.2.json,tidewright.save.v1.3.json'
    && readFileSync(join(dir, 'backups', 'tidewright.save.v1.1.json'), 'utf8') === '{"day":6}' && readFileSync(join(dir, 'backups', 'tidewright.save.v1.3.json'), 'utf8') === '{"day":4}', bk.join(','));
  const F2 = createSaveFiles(dir, { now: () => clock });
  F2.write('tidewright.save.v1', '{"day":8}');
  ok('the first write of a new run always backs up the save it replaces', readFileSync(join(dir, 'backups', 'tidewright.save.v1.1.json'), 'utf8') === '{"day":7}');
  const bad = ['tidewright.settings.v1', 'tidewright.save.v2', '../evil', 'tidewright/../../x', 'tidewright..save', 'tidewright.save.v1\\x', 'other.save', 'TIDEWRIGHT.SAVE', '', 'tidewright.', 'tidewright.a b'];
  ok('names that are not the game\'s own are refused', bad.every((k) => !validKey(k) && F.write(k, '{}').ok === false && F.read(k) === null), bad.filter((k) => validKey(k)).join(' '));
  ok('only text is written', F.write('tidewright.save.v1', { day: 1 }).ok === false && F.read('tidewright.save.v1') === '{"day":8}');
  F.write('tidewright.photos.v1', '{"a":"data:image/png;base64,AAAA"}');
  writeFileSync(join(dir, 'notes.txt'), 'x'); writeFileSync(join(dir, 'Not A Save.json'), '{}');
  const all = F.readAll();
  ok('readAll gives every save and nothing else', Object.keys(all).sort().join(',') === 'tidewright.photos.v1,tidewright.save.v1' && all['tidewright.save.v1'] === '{"day":8}', Object.keys(all).join(','));
  { const l = F.list(); ok('list gives keys, sizes and times', l.map((e) => `${e.key}:${e.size}`).join(',') === 'tidewright.photos.v1:34,tidewright.save.v1:9' && l.every((e) => e.mtime > 0), l.map((e) => `${e.key}:${e.size}`).join(',')); }
  ok('a delete keeps the deleted save as the newest backup', F.remove('tidewright.photos.v1').ok && !existsSync(join(dir, 'tidewright.photos.v1.json'))
    && readFileSync(join(dir, 'backups', 'tidewright.photos.v1.1.json'), 'utf8').includes('AAAA'));
  ok('deleting a save that is not there is fine', F.remove('tidewright.save.creative.v1').ok);
  const st = F.stash('tidewright.save.v1', '{"day":99}');
  ok('a stash goes to the backups folder only, never over the save', st.ok && st.file.includes('backups') && F.read('tidewright.save.v1') === '{"day":8}');
  ok('backups never show up as saves (Steam Auto-Cloud syncs only the folder itself)', Object.keys(F.readAll()).every((k) => !k.includes('from-browser')));
  // a write that cannot happen (the folder is a file) says why and leaves no temp file
  const blocked = join(tmp, 'blocked'); writeFileSync(blocked, 'not a folder');
  const r = createSaveFiles(blocked).write('tidewright.save.v1', '{}');
  ok('a failed write says why in plain words', r.ok === false && typeof r.error === 'string' && r.error.length > 10, r.error);
  if (process.getuid && process.getuid() !== 0) {
    const ro = join(tmp, 'ro'); createSaveFiles(ro).write('tidewright.save.v1', '{"day":1}'); chmodSync(ro, 0o500);
    const r2 = createSaveFiles(ro).write('tidewright.save.v1', '{"day":2}'); chmodSync(ro, 0o700);
    ok('a read-only folder fails the write and keeps the old save whole', !r2.ok && /refused access|read-only/.test(r2.error) && readFileSync(join(ro, 'tidewright.save.v1.json'), 'utf8') === '{"day":1}', r2.error);
  }
}

// ---- 2. save-store.js over a fake bridge -----------------------------------------------------------------------------------
const { createSaveStore, FILE_KEYS, MOVED_FLAG } = await import(join(ROOT, 'save-store.js'));
function fakeLocal(init = {}) { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, m }; }
function bridgeOver(F, calls) {   // what preload.js + main.js do, minus the IPC
  return {
    all: () => { calls.push('all'); return F.readAll(); },
    list: async () => F.list(), read: async (k) => F.read(k),
    write: (k, t) => { calls.push('write ' + k); const r = F.write(k, t); return new Promise((res) => setTimeout(() => res(r), 5)); },   // answers later, like IPC
    writeNow: (k, t) => { calls.push('writeNow ' + k); return F.write(k, t); },
    delete: async (k) => { calls.push('delete ' + k); return F.remove(k); },
    deleteNow: (k) => { calls.push('deleteNow ' + k); return F.remove(k); },
    stash: (k, t, label) => { calls.push('stash ' + k); return F.stash(k, t, label); },
    backups: (k) => F.backupList(k),
    restoreBackup: (k, slot) => F.restore(k, slot),
  };
}
const timers = []; const setTimer = (f) => { timers.push(f); return timers.length; }; const clearTimer = (t) => { timers[t - 1] = null; };
const runTimers = async () => { const fs = timers.splice(0); for (const f of fs) if (f) await f(); await new Promise((r) => setTimeout(r, 10)); };
{
  const dir = join(tmp, 'store'); const F = createSaveFiles(dir); const calls = [];
  F.write('tidewright.save.v1', '{"day":5}');
  const local = fakeLocal({ 'tidewright.settings.v1': '{"q":1}' });
  const S = createSaveStore({ desktop: bridgeOver(F, calls), local, setTimer, clearTimer });
  ok('the desktop app uses files', S.kind === 'files');
  ok('saves are read from the files at start, synchronously', S.getItem('tidewright.save.v1') === '{"day":5}' && calls.filter((c) => c === 'all').length === 1);
  ok('keys that are not saves stay in the window\'s storage', S.getItem('tidewright.settings.v1') === '{"q":1}');
  S.setItem('tidewright.save.v1', '{"day":6}'); S.setItem('tidewright.save.v1', '{"day":7}');
  ok('a save is readable at once, before it reaches the disk', S.getItem('tidewright.save.v1') === '{"day":7}' && F.read('tidewright.save.v1') === '{"day":5}');
  await runTimers();
  ok('background writes are batched: one write for two saves', F.read('tidewright.save.v1') === '{"day":7}' && calls.filter((c) => c.startsWith('write ')).length === 1, calls.join(','));
  S.setItem('tidewright.save.v1', '{"day":8}', { now: true });
  ok('a "now" save is on the disk when the call returns', F.read('tidewright.save.v1') === '{"day":8}');
  S.setItem('tidewright.photos.v1', '{"p":1}');
  ok('flush writes whatever waits, before returning (closing the window)', S.flush() === true && F.read('tidewright.photos.v1') === '{"p":1}' && S._pending() === 0);
  S.removeItem('tidewright.photos.v1'); await runTimers();
  ok('removeItem deletes the file (a backup is kept)', S.getItem('tidewright.photos.v1') === null && F.read('tidewright.photos.v1') === null);
  // failures
  const broken = { ...bridgeOver(F, calls), write: async () => ({ ok: false, error: 'the disk is full' }), writeNow: () => ({ ok: false, error: 'the disk is full' }) };
  const S2 = createSaveStore({ desktop: broken, local: fakeLocal({ [MOVED_FLAG]: '1' }), setTimer, clearTimer });
  const heard = []; S2.onError((w) => heard.push(w));
  S2.setItem('tidewright.save.v1', '{"day":9}'); await runTimers();
  ok('a background write that fails is reported, in plain words', heard.length === 1 && heard[0] === 'the disk is full' && S2.problem() === 'the disk is full');
  let threw = false; try { S2.setItem('tidewright.save.v1', '{"day":9}', { now: true }); } catch (e) { threw = e.message === 'the disk is full'; }
  ok('a "now" save that fails throws, so state.save() returns false', threw);
}
{
  // a background batch in flight, then a "now" save of one of its keys: the newest text must end on the disk
  const dir = join(tmp, 'race'); const F = createSaveFiles(dir); const calls = [];
  const S = createSaveStore({ desktop: bridgeOver(F, calls), local: fakeLocal({ [MOVED_FLAG]: '1' }), setTimer, clearTimer });
  S.setItem('tidewright.photos.v1', '{"p":1}'); S.setItem('tidewright.save.v1', '{"day":1}');
  const batch = timers.splice(0)[0]; const flying = batch();     // the batch is sent ...
  S.setItem('tidewright.save.v1', '{"day":2}', { now: true });  // ... and a manual save lands before its answers come back
  await flying; await new Promise((r) => setTimeout(r, 10));
  ok('a background batch never overwrites a newer manual save', F.read('tidewright.save.v1') === '{"day":2}' && F.read('tidewright.photos.v1') === '{"p":1}', F.read('tidewright.save.v1'));
  // a failed "now" save keeps the waiting background write
  const flaky = { ...bridgeOver(F, calls), writeNow: () => ({ ok: false, error: 'busy' }) };
  const S2 = createSaveStore({ desktop: flaky, local: fakeLocal({ [MOVED_FLAG]: '1' }), setTimer, clearTimer });
  S2.setItem('tidewright.save.v1', '{"day":3}');
  try { S2.setItem('tidewright.save.v1', '{"day":4}', { now: true }); } catch (e) { /* expected */ }
  await runTimers();
  ok('a failed "now" save leaves the earlier background write in place', F.read('tidewright.save.v1') === '{"day":3}');
  let down = true; const b3 = bridgeOver(F, calls);
  const S3 = createSaveStore({ desktop: { ...b3, write: (k, t) => (down ? Promise.resolve({ ok: false, error: 'busy' }) : b3.write(k, t)) }, local: fakeLocal({ [MOVED_FLAG]: '1' }), setTimer, clearTimer });
  S3.setItem('tidewright.birdposes.v1', '{"b":1}'); await runTimers(); down = false;
  ok('a background write that failed is kept and goes at close', S3._pending() === 1 && S3.flush() && F.read('tidewright.birdposes.v1') === '{"b":1}');
  const L4 = fakeLocal({ [MOVED_FLAG]: '5', 'tidewright.save.v1': '{"m":1}' });
  let started = true; try { createSaveStore({ desktop: bridgeOver(createSaveFiles(join(tmp, 'flag')), calls), local: L4, setTimer, clearTimer }); } catch (e) { started = false; }
  ok('a damaged move flag does not stop the game from starting', started);
  S.setItem('tidewright.photos.v1', 'x'); S.removeItem('tidewright.photos.v1'); S.flush();
  ok('a delete waiting at close goes before the call returns', F.read('tidewright.photos.v1') === null && calls.includes('deleteNow tidewright.photos.v1'));
  timers.length = 0;
}
{
  // first run: saves in the window's own storage move into files once
  const dir = join(tmp, 'move'); const F = createSaveFiles(dir); const calls = [];
  const local = fakeLocal({ 'tidewright.save.v1': '{"day":3}', 'tidewright.save.creative.v1': '{"day":1,"c":1}', 'tidewright.photos.v1': '{"x":1}', 'tidewright.settings.v1': '{}' });
  const S = createSaveStore({ desktop: bridgeOver(F, calls), local, setTimer, clearTimer });
  ok('the first run moves every browser-storage save into a file', F.read('tidewright.save.v1') === '{"day":3}' && F.read('tidewright.save.creative.v1') === '{"day":1,"c":1}' && F.read('tidewright.photos.v1') === '{"x":1}');
  ok('settings are not moved', F.read('tidewright.settings.v1') === null);
  ok('the browser-storage copies stay as a spare, and the move is marked done', local.getItem('tidewright.save.v1') === '{"day":3}' && local.getItem(MOVED_FLAG) === '1');
  ok('the moved save is the one the game sees', S.getItem('tidewright.save.v1') === '{"day":3}');
  // a new game deletes the file; the old browser-storage copy must not come back on the next start
  F.remove('tidewright.save.v1');
  const again = createSaveStore({ desktop: bridgeOver(F, calls), local, setTimer, clearTimer });
  ok('the move happens only once (a deleted save does not come back)', again.getItem('tidewright.save.v1') === null);
}
{
  // Steam Cloud already brought a save from another computer: keep the file, put the local one aside
  const dir = join(tmp, 'cloud'); const F = createSaveFiles(dir); const calls = [];
  F.write('tidewright.save.v1', '{"day":40}');
  const local = fakeLocal({ 'tidewright.save.v1': '{"day":2}' });
  const S = createSaveStore({ desktop: bridgeOver(F, calls), local, setTimer, clearTimer });
  ok('a save file already there is kept, not replaced by browser storage', S.getItem('tidewright.save.v1') === '{"day":40}' && F.read('tidewright.save.v1') === '{"day":40}');
  ok('the browser-storage save is kept in the backups folder', readFileSync(join(dir, 'backups', 'tidewright.save.v1.from-browser-storage.json'), 'utf8') === '{"day":2}');
}
{
  // a failed move is tried again next start, for that save only
  const calls = []; const F = createSaveFiles(join(tmp, 'retry'));
  const local = fakeLocal({ 'tidewright.save.v1': '{"day":3}', 'tidewright.photos.v1': '{"x":1}' });
  const b = bridgeOver(F, calls);
  createSaveStore({ desktop: { ...b, writeNow: (k, t) => (k === 'tidewright.save.v1' ? { ok: false, error: 'x' } : b.writeNow(k, t)) }, local, setTimer, clearTimer });
  ok('a move that failed is not marked done', local.getItem(MOVED_FLAG) !== '1' && F.read('tidewright.photos.v1') === '{"x":1}');
  F.remove('tidewright.photos.v1');   // the player clears the album before the next start
  const S = createSaveStore({ desktop: bridgeOver(F, calls), local, setTimer, clearTimer });
  ok('and works on the next start', S.getItem('tidewright.save.v1') === '{"day":3}' && local.getItem(MOVED_FLAG) === '1');
  ok('without bringing back a save that already moved and was deleted since', S.getItem('tidewright.photos.v1') === null);
}
{
  // New game keeps the game it replaces, as the browser store does
  const dir = join(tmp, 'before-new'); const F = createSaveFiles(dir); const calls = [];
  F.write('tidewright.save.v1', '{"day":30}');
  const S = createSaveStore({ desktop: bridgeOver(F, calls), local: fakeLocal({ [MOVED_FLAG]: '1' }), setTimer, clearTimer });
  const kept = () => S.backupList('tidewright.save.v1').find((b) => b.slot === 'before-new');
  ok('New game keeps the game it replaces', S.keepBeforeNew('tidewright.save.v1') === true && kept() && kept().text === '{"day":30}');
  S.setItem('tidewright.save.v1', '{"day":1}', { now: true });
  ok('a game in its first days does not push out the one kept before', S.keepBeforeNew('tidewright.save.v1') === false && kept().text === '{"day":30}');
  const r = S.restoreBackup('tidewright.save.v1', 'before-new');
  ok('and it can be restored', r.ok && F.read('tidewright.save.v1') === '{"day":30}' && S.getItem('tidewright.save.v1') === '{"day":30}');
  timers.length = 0;
}
{
  // the web link: localStorage as before, looked up on every call
  const S = createSaveStore({ desktop: null });
  globalThis.localStorage = fakeLocal();
  S.setItem('tidewright.save.v1', '{"web":1}');
  ok('the web link keeps saves in localStorage', S.kind === 'local' && globalThis.localStorage.getItem('tidewright.save.v1') === '{"web":1}' && S.getItem('tidewright.save.v1') === '{"web":1}');
  ok('the web link reports no problem when storage works', S.problem('{}') === '');
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; }, removeItem() {} };
  ok('the web link says when browser storage is full', S.problem('{}') === 'the browser storage for this page is full');
  ok('the main process accepts exactly the game\'s FILE_KEYS', JSON.stringify(GAME_KEYS) === JSON.stringify(FILE_KEYS));
  ok('FILE_KEYS holds the two save slots and the two photo albums', ['tidewright.save.v1', 'tidewright.save.creative.v1', 'tidewright.photos.v1', 'tidewright.birdposes.v1'].every((k) => FILE_KEYS.includes(k)));
  delete globalThis.localStorage;
}

// ---- 3. state.js over the file store -----------------------------------------------------------------------------------------
{
  const { createGameState } = await import(join(ROOT, 'state.js'));
  const dir = join(tmp, 'state'); const F = createSaveFiles(dir); const calls = [];
  const S = createGameState();
  S.store = createSaveStore({ desktop: bridgeOver(F, calls), local: fakeLocal(), setTimer, clearTimer });
  S.g.money = 4321; S.g.day = 17;
  ok('state.save() works over files', S.save() === true);
  await runTimers();
  ok('the autosave reaches the disk in the background', JSON.parse(F.read('tidewright.save.v1')).money === 4321);
  S.g.money = 5000;
  ok('state.save({ now: true }) is on the disk at once', S.save({ now: true }) === true && JSON.parse(F.read('tidewright.save.v1')).money === 5000);
  const T = createGameState();
  T.store = createSaveStore({ desktop: bridgeOver(F, calls), local: fakeLocal({ [MOVED_FLAG]: '1' }), setTimer, clearTimer });
  ok('the next start finds and loads it', T.hasSave() && T.load() && T.g.money === 5000 && T.g.day === 17);
  T.store = createSaveStore({ desktop: { ...bridgeOver(F, calls), writeNow: () => ({ ok: false, error: 'the disk is full' }) }, local: fakeLocal({ [MOVED_FLAG]: '1' }), setTimer, clearTimer });
  ok('state.save({ now: true }) returns false when the disk refuses', T.save({ now: true }) === false);
}
{
  // save on close: only over this page's own save
  const { createGameState } = await import(join(ROOT, 'state.js'));
  const mk = (local) => { const S = createGameState(); S.store = createSaveStore({ desktop: null, local }); return S; };
  const L = fakeLocal({ 'tidewright.save.v1': JSON.stringify({ version: 1, money: 10, day: 3, bag: [], hold: [] }) });
  const A = mk(L);
  ok('a page that never loaded or started a game (a ?play link) does not save on close', A.saveOnClose() === false && JSON.parse(L.getItem('tidewright.save.v1')).money === 10);
  A.load(); A.g.money = 50;
  ok('after Continue, closing saves', A.saveOnClose() === true && JSON.parse(L.getItem('tidewright.save.v1')).money === 50);
  const B = mk(L); B.load(); B.g.money = 70; B.save();   // a second tab plays on and saves
  A.g.money = 60;
  ok('closing an older tab does not overwrite a newer save from another tab', A.saveOnClose() === false && JSON.parse(L.getItem('tidewright.save.v1')).money === 70);
  const C = mk(L); C.newGame(); C.g.money = 99;
  ok('after New game (confirmed over the old save), closing saves', C.saveOnClose() === true && JSON.parse(L.getItem('tidewright.save.v1')).money === 99);
  const D = mk(L); D.load(); L.setItem('tidewright.save.v1', JSON.stringify({ version: 1, money: 1, day: 1, bag: [], hold: [] }));   // a test edits the save, then reloads
  ok('a save edited by someone else since this page loaded it is left alone', D.saveOnClose() === false && JSON.parse(L.getItem('tidewright.save.v1')).money === 1);
}

rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exitCode = fails ? 1 : 0;
