// Restore a backup (node): the list, the confirm-free store call, both stores (browser storage and the desktop's files).
//   node --import ./tests/zone/on-index.mjs tests/saves/restore-node.mjs
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createSaveStore, backupKey } from '../../save-store.js';
import { listBackups, restoreEntry, dateText } from '../../backup-restore.js';
const { createSaveFiles } = createRequire(import.meta.url)('../../desktop/saves.js');

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const KEY = 'tidewright.save.v1';
let stamp = 1_700_000_000_000;
const save = (day) => JSON.stringify({ day, money: day * 10, savedAt: stamp + day * 60_000 });
const fakeLocal = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, m }; };

// ---- browser storage ----
{
  const local = fakeLocal(); let t = 1_700_000_000_000;
  const S = createSaveStore({ desktop: null, local, now: () => t, backupEveryMs: 0 });
  ok('no backups at first, so nothing to list', listBackups(S).length === 0);
  for (const d of [1, 2, 3, 4]) { t += 60_000; S.setItem(KEY, save(d)); }
  const list = listBackups(S);
  ok('three backups, newest first, each with its in-game day', list.length === 3 && list.map((e) => e.day).join() === '3,2,1', list.map((e) => e.day).join());
  ok('each backup carries the date it was saved', list.every((e) => Number.isFinite(e.at)) && list[0].at > list[2].at && dateText(list[0].at) !== 'date not kept');
  ok('the list reads in plain sentence case', list[0].label === 'Day 3' && list[0].usable);
  const before = list.length;
  const r = restoreEntry(S, list[2]);   // go back to day 1 (the oldest)
  ok('restoring succeeds', r.ok === true, r.error);
  ok('the backup is now the save', JSON.parse(S.getItem(KEY)).day === 1);
  const after = listBackups(S);
  ok('the save as it was (day 4) became the newest backup first', after.length === before && after[0].day === 4 && after.map((e) => e.day).join() === '4,3,2', after.map((e) => e.day).join());
  ok('restoring an out-of-range slot fails in plain words', restoreEntry(S, { usable: true, key: KEY, slot: 3 }).ok === true && S.restoreBackup(KEY, 9).error === 'that backup is no longer there');
  local.setItem(backupKey(KEY, 1), '{not json');
  const dam = listBackups(S).find((e) => e.slot === 1);
  ok('a damaged backup is listed as damaged and refused', dam && !dam.usable && dam.label === 'Damaged backup' && restoreEntry(S, dam).ok === false);
  const CK = 'tidewright.save.creative.v1';
  for (const d of [7, 8]) { t += 60_000; S.setItem(CK, save(d)); }
  ok('a creative-sandbox backup is labelled as such', listBackups(S).some((e) => e.key === CK && e.label === 'Creative sandbox, Day 7'));
  ok('a backup from before saves were stamped says the date is not kept', (() => { local.setItem(backupKey(KEY, 2), JSON.stringify({ day: 5 })); const e = listBackups(S).find((x) => x.slot === 2); return e && e.at === null && e.sub === 'date not kept' && e.label === 'Day 5'; })());
}
// ---- the desktop app's files ----
{
  const tmp = mkdtempSync(join(tmpdir(), 'tw-restore-'));
  try {
    let t = 1_700_000_000_000;
    const F = createSaveFiles(join(tmp, 'saves'), { backupEveryMs: 0, now: () => t });
    const bridge = { all: () => F.readAll(), write: async (k, x) => F.write(k, x), writeNow: (k, x) => F.write(k, x), delete: async (k) => F.remove(k), deleteNow: (k) => F.remove(k), stash: (k, x) => F.stash(k, x),
      backups: (k) => F.backupList(k), restoreBackup: (k, s) => F.restore(k, s) };
    const S = createSaveStore({ desktop: bridge, local: fakeLocal(), setTimer: () => 1, clearTimer: () => {} });
    for (const d of [1, 2, 3, 4]) { t += 1000; S.setItem(KEY, save(d), { now: true }); }
    const list = listBackups(S);
    ok('files: three backups with days and dates', list.length === 3 && list.map((e) => e.day).join() === '3,2,1' && list.every((e) => Number.isFinite(e.at)), list.map((e) => e.day).join());
    const r = restoreEntry(S, list[1]);   // day 2
    ok('files: restoring succeeds and the store shows the restored save', r.ok && JSON.parse(S.getItem(KEY)).day === 2, r.error);
    ok('files: the file on disk is the restored save', JSON.parse(readFileSync(join(tmp, 'saves', KEY + '.json'), 'utf8')).day === 2);
    ok('files: the save as it was (day 4) is now the newest backup', listBackups(S)[0].day === 4);
    ok('files: a slot that does not exist is refused', F.restore(KEY, 7).ok === false && F.restore('not-a-key', 1).ok === false);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
