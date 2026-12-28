// Moving a saved game (save-file.js, save-store.js replaceSave), in node: the file made, the file checked, hostile files, both stores.
//   node --import ./tests/zone/on-index.mjs tests/saves/file-node.mjs
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createSaveStore, backupKey, BEFORE_NEW_KEY } from '../../save-store.js';
import { saveFile, readSaveText, readSaveFile, giveFile, forgetDownloads, LIMIT } from '../../save-file.js';
import { createGameState, emptyGame } from '../../state.js';
import { migrateSave } from '../../save-migrate.js';
const { createSaveFiles } = createRequire(import.meta.url)('../../desktop/saves.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + info : '')); if (!cond) fails++; };
const KEY = 'tidewright.save.v1', CK = 'tidewright.save.creative.v1', FX = new URL('./fixtures/', import.meta.url);
const fx = (n) => readFileSync(new URL(n, FX), 'utf8');
const fakeLocal = (room = Infinity) => { const m = new Map(); const size = () => [...m].reduce((a, [k, v]) => a + k.length + v.length, 0);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { const had = m.get(k); m.set(k, String(v)); if (size() > room) { if (had == null) m.delete(k); else m.set(k, had); throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); } }, removeItem: (k) => { m.delete(k); }, m }; };

// ---- there and back ----
{
  const local = fakeLocal(), S = createSaveStore({ desktop: null, local }), mid = fx('midgame.json'), g = JSON.parse(mid);
  local.setItem(KEY, mid); local.setItem(CK, fx('creative.json'));
  const f = saveFile(S, KEY), c = saveFile(S, CK);
  ok('the file is named by game and day', f.filename === `tidewright-day-${g.day}.json` && /^tidewright-creative-day-\d+\.json$/.test(c.filename), `${f.filename}, ${c.filename}`);
  const r = readSaveText(f.text), rc = readSaveText(c.text);
  ok('it reads back with its day and coins', r.ok && r.day === g.day && r.money === g.money && r.key === KEY, JSON.stringify({ ...r, text: 0 }));
  ok('a sandbox goes to the sandbox\'s own save', rc.ok && rc.key === CK && rc.mode === 'Creative', rc.error);
  const other = createSaveStore({ desktop: null, local: fakeLocal() });
  ok('on another computer it becomes the save', other.replaceSave(r.key, r.text).ok === true && other.backupList(KEY).length === 0);
  const st = createGameState(); st.store = other; st.saveKey = KEY;
  ok('and the game loads it whole', st.load() && st.g.day === g.day && st.g.bag.length === g.bag.length && Object.keys(st.g.found).length === Object.keys(g.found).length);
  const back = JSON.parse(r.text), want = JSON.parse(JSON.stringify(migrateSave(JSON.parse(mid), emptyGame()))), diff = Object.keys({ ...want, ...back }).filter((k) => JSON.stringify(want[k]) !== JSON.stringify(back[k]));
  ok('an honest save comes out exactly as the game itself would load it', diff.length === 0, diff.join());
  ok('no saved game, no file', saveFile(createSaveStore({ desktop: null, local: fakeLocal() }), KEY) === null);
}
// ---- every sound fixture loads, every broken one is refused in words ----
for (const n of [...readdirSync(FX).filter((x) => x.endsWith('.json') && x !== 'old-shore.json'), ...readdirSync(new URL('history/', FX)).map((x) => 'history/' + x)]) {
  const r = readSaveText(fx(n)), bad = /damaged-(null|garbage|truncated)|newer-version/.test(n);
  ok(`${n}: ${bad ? 'refused' : 'read'}`, r.ok === !bad, r.ok ? `day ${r.day}` : r.error);
}
ok('a newer game\'s file says so', /newer version/.test(readSaveText(fx('newer-version.json')).error || ''));
// ---- hostile files ----
const base = JSON.parse(fx('midgame.json')), hostile = (f) => { const g = structuredClone(base); f(g); return readSaveText(JSON.stringify({ game: 'Tidewright', save: g })); };
{
  const x = '<img src=x onerror="alert(1)">', r = hostile((g) => { g.bag = [{ id: 1, speciesId: x, name: x, weight: 1, length: 1 }]; g.found = { [x]: 1 }; g.pets = [[{ n: '`' + x }]]; g.char = { ...g.char, c: 'url(https://x.test/a)' }; });
  ok('nothing that could start markup is left in any text or name', r.ok && !/[<>`]/.test(r.text) && !/\\"/.test(r.text) && !/url\(/i.test(r.text), r.error);
  const p = readSaveText(JSON.stringify(base).replace(/^\{/, '{"__proto__":{"hacked":1},"constructor":{"prototype":{"hacked":1}},'));
  ok('no prototype is touched', p.ok && ({}).hacked === undefined && !/hacked/.test(p.text));
  const t0 = performance.now();
  for (const [n, f] of Object.entries({ 'a clock that never ends': (g) => { g.time = 1e12; }, 'a number beyond any': (g) => { g.money = 1e300; }, 'a boat off the world': (g) => { g.world.boat.x = 1e9; }, 'a list for the boats': (g) => { g.yard = [1]; },
    'a text for the bag': (g) => { g.bag = 'x'; }, 'a day before the first': (g) => { g.day = -4; }, 'a mode there is not': (g) => { g.mode = { id: 'toString' }; }, 'a version that is a word': (g) => { g.version = 'x'; } })) {
    const r2 = hostile(f); ok(`refused: ${n}`, r2.ok === false && r2.error.length > 5, r2.error);
  }
  for (const [n, t] of Object.entries({ empty: '', 'not JSON': 'hello', html: '<html><script>1</script></html>', 'a number': '5', 'a list': '[1,2]', 'an object of another kind': '{"a":1}', 'a wrapped nothing': '{"game":"Tidewright","save":null}',
    'very deep': '['.repeat(200000), 'deep inside': JSON.stringify({ ...base, x: 0 }).replace('"x":0', '"x":' + '['.repeat(3000) + ']'.repeat(3000)), 'too many values': JSON.stringify({ ...base, x: new Array(LIMIT.values + 5).fill(0) }), 'too large': ' '.repeat(LIMIT.bytes + 1) })) {
    const r2 = readSaveText(t); ok(`refused: ${n}`, r2.ok === false && r2.error.length > 5, r2.error);
  }
  ok('none of them takes long', performance.now() - t0 < 3000, `${Math.round(performance.now() - t0)} ms`);
  let read = 0; const big = await readSaveFile({ size: LIMIT.bytes + 1, text: async () => { read++; return ''; } });
  ok('a huge file is refused unread', !big.ok && read === 0);
  // a thousand files with one part swapped for something else: read or refused, never a throw, and what is read loads
  let n = 0, seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, junk = [null, 0, -1, 1e12, '', 'x', [], {}, [null], { a: null }, true];
  let threw = '';
  for (let i = 0; i < 1000; i++) {
    const g = structuredClone(base); let o = g; const ks = () => Object.keys(o);
    for (let d = 0; d < 1 + rnd() * 3; d++) { const k = ks()[Math.floor(rnd() * ks().length)]; if (o[k] && typeof o[k] === 'object' && Object.keys(o[k]).length && rnd() < 0.7) o = o[k]; }
    const k = ks()[Math.floor(rnd() * ks().length)]; o[k] = junk[Math.floor(rnd() * junk.length)];
    try { const r3 = readSaveText(JSON.stringify(g)); if (r3.ok) { n++; const m = createSaveStore({ desktop: null, local: fakeLocal() }); m.replaceSave(r3.key, r3.text); const st = createGameState(); st.store = m; st.saveKey = r3.key; if (!st.load()) threw = 'not loaded: ' + k; } else if (!r3.error) threw = 'no reason'; } catch (e) { threw = `${k}: ${e.message}`; }
  }
  ok('a thousand files with one wrong part: refused in words, or loaded', !threw && n > 100, threw || `${n} loaded`);
}
// ---- the game it replaces is kept ----
{
  const local = fakeLocal(), S = createSaveStore({ desktop: null, local }), t = (d) => JSON.stringify({ day: d, money: 1 });
  S.setItem(KEY, t(1)); S.setItem(KEY, t(2)); S.setItem(KEY, t(3));   // (the ten-minute rule: no backup of day 2 yet)
  ok('browser: the game replaced is the newest backup, however lately one was made', S.replaceSave(KEY, t(9)).ok && S.getItem(KEY) === t(9) && S.backupList(KEY)[0].text === t(3));
  ok('browser: it can be brought back', S.restoreBackup(KEY, 1).ok && S.getItem(KEY) === t(3));
  const pad = (d, n) => JSON.stringify({ day: d, money: 1, p: 'x'.repeat(n) });
  const tight = fakeLocal(3000), T = createSaveStore({ desktop: null, local: tight });
  tight.setItem(KEY, pad(5, 900)); tight.setItem(backupKey(CK, 1), 'z'.repeat(600));
  const r = T.replaceSave(KEY, pad(6, 1000));
  ok('browser, nearly full: older backups give way, the game replaced does not', r.ok && T.getItem(KEY) === pad(6, 1000) && T.backupList(KEY)[0].text === pad(5, 900), r.error);
  const full = fakeLocal(1500), F = createSaveStore({ desktop: null, local: full }); full.setItem(KEY, pad(5, 1200));
  const rf = F.replaceSave(KEY, pad(6, 1200));
  ok('browser, no room for both: refused, the game is untouched', !rf.ok && /full/.test(rf.error) && F.getItem(KEY) === pad(5, 1200), rf.error);
}
{
  const dir = mkdtempSync(join(tmpdir(), 'tw-file-')); let deny = false;
  const files = createSaveFiles(dir), desk = { all: () => files.readAll(), write: async (k, t) => files.write(k, t), writeNow: (k, t) => (deny ? { ok: false, error: 'the disk is full' } : files.write(k, t)), delete: async (k) => files.remove(k), deleteNow: (k) => files.remove(k), backups: (k) => files.backupList(k), restoreBackup: (k, s) => files.restore(k, s), stash: (k, t, l) => files.stash(k, t, l) };
  const S = createSaveStore({ desktop: desk, local: fakeLocal(), setTimer: () => 1, clearTimer: () => {} }), t = (d) => JSON.stringify({ day: d, money: 1 });
  S.setItem(KEY, t(1), { now: true }); S.setItem(KEY, t(2), { now: true }); S.setItem(KEY, t(3));   // (day 3 still waits for the disk)
  ok('desktop: replaced on the disk, the old one the newest backup', S.replaceSave(KEY, t(9)).ok && readFileSync(join(dir, KEY + '.json'), 'utf8') === t(9) && S.backupList(KEY)[0].text === t(3) && S.getItem(KEY) === t(9));
  S.flush(); ok('desktop: nothing waiting lands on top of it', readFileSync(join(dir, KEY + '.json'), 'utf8') === t(9));
  deny = true; const r = S.replaceSave(KEY, t(4));
  deny = false; S.flush();
  ok('desktop: a full disk leaves the old game', !r.ok && S.getItem(KEY) === t(9) && readFileSync(join(dir, KEY + '.json'), 'utf8') === t(9), r.error);
  rmSync(dir, { recursive: true, force: true });
}
// ---- the three ways out ----
{
  const clicks = [], page = (claude) => ({ claude, Blob, URL: { createObjectURL: () => 'blob:1', revokeObjectURL() {} }, document: { createElement: () => ({ click() { clicks.push(this.download); }, remove() {} }), body: { appendChild() {} } } });
  const go = async (claude, o) => { forgetDownloads(); return (await giveFile({ filename: 'a.json', text: '{}' }, { w: page(claude), ...o })).way; };
  let got = null; const cap = (save) => ({ use: async (n) => (n === 'downloads' ? { save } : null) });
  ok('claude.ai: its own save', await go(cap(async (x) => { got = x; return { status: 'saved' }; })) === 'claude' && got.filename === 'a.json' && got.data === '{}' && !clicks.length);
  ok('said no: nothing else is tried', await go(cap(async () => { throw { code: 'declined' }; })) === 'declined' && !clicks.length);
  ok('asked to wait', await go(cap(async () => { throw { code: 'rate_limited' }; })) === 'busy' && !clicks.length);
  ok('it cannot save here: the plain link', await go(cap(async () => { throw { code: 'unavailable' }; })) === 'link' && clicks.length === 1);
  ok('no capability: the plain link', await go({ use: async () => null }) === 'link' && await go(undefined) === 'link');
  ok('an answer that never comes: the plain link', await go({ use: () => new Promise(() => {}) }, { waitMs: 30 }) === 'link');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
