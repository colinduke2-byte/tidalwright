// The co-op wire in parts (net.js, Parts), in node:
//   node --import ./tests/zone/on-index.mjs tests/coop/parts-node.mjs
// 1. createPacker and mergeParts alone: a rich world over a link that loses a third of its messages arrives whole; what is gone
//    goes; bytes in parts against whole; a room with an older game gets every block, or the least needed left out over the limit.
// 2. net.js end to end in worker threads over the local transport: a key set to null leaves the friend's copy; four players on a
//    world too big for one presence are never refused; a late joiner gets all of it; an older game in the room gets it whole.
// 3. A hostile peer in the room sends 400 damaged presences as host and as guest: nothing throws, the others keep their game.
// Prints ALL PASS.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
if (!isMainThread) {
  globalThis.location = { search: '?net=local' }; globalThis.window = globalThis; window.addEventListener = () => {}; window.removeEventListener = () => {};
  const N = await import('../../net.js'), T = await import('../../net-transport.js');
  const errs = []; process.on('uncaughtException', (e) => errs.push(String(e))); process.on('unhandledRejection', (e) => errs.push(String(e)));
  const ce = console.error; console.error = (...a) => { errs.push(a.map(String).join(' ')); }; console.warn = () => {};
  let net = null, room = null; const reqs = [];
  const mkNet = async () => { net = await N.createNet({ palettes: { islander: 1 } }); net.onRequest((p, r) => reqs.push(r)); };
  const cmds = {
    async host() { await mkNet(); return net.host({ name: 'Ana' }); },
    async join(code) { await mkNet(); return net.join(code, { name: 'Ben' }); },
    set(p) { net.setPresence(p); },
    peers() { return net.peers().filter((i) => !i.isMe).map((i) => ({ peer: i.peer, p: i.p, v: i.v })); },
    hostP() { return net.hostPresence(); },
    stats() { return { ...net.stats, mode: net.mode, slim: net.slim, errs, reqs: reqs.length }; },
    leave() { return net.leave(); },
    async raw(code) { const t = await T.createTransport({ kind: 'local', digitFirst: true }); room = await t.join('tw-' + code.toLowerCase(), {}); return true; },   // a peer that is not net.js
    async rawSend(p) { try { await room.presence(p); return true; } catch (e) { return String(e.message); } },
    rawPeers() { return room.peers().filter((p) => !p.sameTab).map((p) => p.presence); },
  };
  parentPort.on('message', async ([id, c, a]) => { let r; try { r = await cmds[c](a); } catch (e) { r = { threw: String(e && e.stack || e) }; } parentPort.postMessage([id, JSON.parse(JSON.stringify(r ?? null))]); });
} else {
  const { createPacker, mergeParts, WIRE_MAX } = await import('../../net.js');
  let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)).slice(0, 400) : ''}`); if (!c) fails++; };
  const size = (v) => new TextEncoder().encode(JSON.stringify(v)).length, clone = (v) => JSON.parse(JSON.stringify(v));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const SLOW = { home: 420, hs: 560, own: 260, flags: 120, deck: 110, pet: 70, lh: 130, op: 160, town: 90, tr: 110, vil: 150, wild: 130, cn: 200, ct: 480, enc: 120, yard: 150 };
  const blk = (k, n, ver = 0) => ({ v: ver, s: Array.from({ length: Math.ceil(n / 60) }, (_, i) => (k + i + 'x'.repeat(60)).slice(0, 52)) });
  const world = (t) => ({ v: 2, sent: t, rg: 'home', ox: 0, oz: 0, role: 'host', name: 'Ana', pl: { x: t, z: 1, a: { v: 1 } }, lk: { c: 1 }, cs: [1, 2],
    w: { ack: [['a', 1]], ros: ['a'], no: [], tp: [['a', t, t]], boat: { x: t, z: t / 2, h: 1 }, clock: { day: 3, time: t }, ...Object.fromEntries(Object.entries(SLOW).map(([k, n]) => [k, blk(k, n)])) } });

  console.log('-- 1. packer and reader alone');
  { const P = createPacker(); let got = null, n = 0, bytes = 0, max = 0, full = size(world(1000)); P.all();
    let settled = -1;
    for (let i = 0; i < 400; i++) { const o = world(1000 + i * 55); if (i >= 200) o.w.hs = blk('hs', 560, 1); if (i >= 250) delete o.w.ct;
      const want = clone(o), b = P.pack(o, i * 55, false); n++; if (i > 60) { bytes += b; } max = Math.max(max, b);
      if (b !== size(o)) { ok('pack returns the true size', false, [b, size(o)]); break; }
      if (rnd() < 0.33) continue;
      got = mergeParts(clone(o), got);
      if (i === 199 || i === 398 || settled < 0) { const same = JSON.stringify(Object.keys(want.w).sort()) === JSON.stringify(Object.keys(got.w).sort()) && Object.keys(want.w).every((k) => JSON.stringify(want.w[k]) === JSON.stringify(got.w[k])); if (same && settled < 0) settled = i; if (i > 390 || i === 199) ok(`send ${i}: the reader holds the whole world`, same); } }
    const o = world(1000 + 400 * 55); o.w.hs = blk('hs', 560, 1); delete o.w.ct; P.pack(o, 400 * 55, false); got = mergeParts(clone(o), got);
    ok('the changed block arrived and the removed one is gone', got.w.hs.v === 1 && !('ct' in got.w));
    ok('a new reader has everything within 20 sends', settled >= 0 && settled < 20, `send ${settled}`);
    ok('in parts the steady cost is under half of the whole', bytes / (n - 61) < full / 2, `${Math.round(bytes / (n - 61))} of ${full} bytes a send, largest ${max}`);
    ok('never over the limit', max <= WIRE_MAX, max); }
  { const P = createPacker(), o = world(1), b0 = size(o), b = P.pack(o, 0, true);
    ok('with an older game: over the limit, the least needed blocks are left out and the rest goes', b <= WIRE_MAX && !!o.w.home && !!o.w.ct && !o.w.wild, `${b0} -> ${b}`);
    const o2 = world(1); for (const k of ['hs', 'own', 'home', 'ct']) delete o2.w[k]; const c = clone(o2); P.pack(o2, 1, true);
    ok('with an older game and under the limit: byte for byte what was sent before', JSON.stringify(o2) === JSON.stringify(c)); }

  console.log('-- 2. net.js, linked');
  const mk = () => { const w = new Worker(new URL(import.meta.url)); let n = 0; const m = new Map(); w.on('message', ([i, r]) => m.get(i)(r)); w.on('error', (e) => ok('worker', false, String(e))); return { c: (c, a) => new Promise((r) => { m.set(++n, r); w.postMessage([n, c, a]); }), w }; };
  const until = async (f, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await wait(60); } return false; };
  const A = mk(), B = mk(), C = mk(), D = mk(), X = mk();   // (its id sorts before the others': it would win a race for the code)
  const h = await A.c('host'); ok('host', h.ok);
  ok('guest joins', (await B.c('join', h.code)).ok);
  await B.c('set', { cr: { s: 'deck', x: 1 }, zz: 1 });
  ok('the host sees where the friend stands on deck', await until(async () => (await A.c('peers'))[0]?.p.cr));
  await B.c('set', { cr: null, zz: null });
  ok('and that they left it', await until(async () => { const p = (await A.c('peers'))[0].p; return !('cr' in p) && !('zz' in p); }));
  const w = clone(world(1).w); for (const k of ['ack', 'ros', 'no', 'tp']) delete w[k];
  await A.c('set', { w });
  w.hs = [[['321', [2, 1, 3], [0, [1.25, -2.5, 0.75], 0]], 0], [1, 0, 2]];   // (homestead.js encode: the places are the deepest thing sent)
  const all = (p) => p && p.w && Object.keys(SLOW).every((k) => JSON.stringify(p.w[k]) === JSON.stringify(w[k]));
  ok('a world too big for one presence reaches the guest whole', await until(async () => all(await B.c('hostP'))));
  ok('third and fourth player join late', (await C.c('join', h.code)).ok && (await D.c('join', h.code)).ok);
  ok('each late joiner has the whole world', await until(async () => all(await C.c('hostP')) && all(await D.c('hostP'))));
  { const s = await A.c('stats'); ok('nothing was refused by the room', s.refused === 0 && s.slim, `largest ${s.maxBytes} bytes`); }
  await C.c('leave'); await D.c('leave');
  // an older game: a peer that says v 1
  await X.c('raw', h.code); await X.c('rawSend', { v: 1, role: 'guest', name: 'Old', pal: 'islander', sent: Date.now(), rg: 'home', ox: 0, oz: 0 });
  const small = { ...w }; for (const k of ['hs', 'own', 'home', 'ct']) delete small[k]; await A.c('set', { w: small });
  ok('an older game in the room is sent every block each time', await until(async () => { const p = (await X.c('rawPeers')).find((q) => q && q.role === 'host'); return p && !p.pt && !p.gone && Object.keys(small).every((k) => k in p.w); }));

  console.log('-- 3. a hostile peer');
  await wait(5200);   // the race for a code is over (net.js RACE_MS)
  const deep = (n) => (n ? { a: deep(n - 1) } : 1);
  const junk = () => { const L = [null, undefined, 1e308, -1, NaN, '', 'x'.repeat(200), [], {}, [[[]]], deep(12), { __proto__: null, constructor: 1 }, true, ['w.boat', 'w', 'pl', null], '\u0000\u202e<b>', { length: 9 }]; return L[Math.floor(rnd() * L.length)]; };
  const KEYS = ['v', 'sent', 'rg', 'ox', 'oz', 'name', 'pal', 'req', 'pl', 'cr', 'in', 'w', 'pt', 'gone', 'lk', 'cs', 'cta', 'zz'], WK = ['ack', 'ros', 'no', 'tp', 'boat', 'clock', ...Object.keys(SLOW)];
  for (let i = 0; i < 400; i++) { const p = { role: i % 2 ? 'guest' : 'host', sent: Date.now() }; for (const k of KEYS) if (rnd() < 0.5) p[k] = junk() ?? null; if (rnd() < 0.5) { p.w = {}; for (const k of WK) if (rnd() < 0.5) p.w[k] = junk() ?? null; }
    if (rnd() < 0.4) p.req = [{ id: Math.floor(rnd() * 1e5), k: 'x', a: junk() }, junk()]; await X.c('rawSend', p); if (i % 8 === 0) await wait(12); }
  await A.c('set', { w: { ...small, clock: { day: 9, time: 1 } } });
  ok('the friend still follows the host', await until(async () => (await B.c('hostP'))?.w?.clock?.day === 9));
  for (const [n, W] of [['host', A], ['guest', B]]) { const s = await W.c('stats'); ok(`${n}: nothing threw and the game goes on`, s.errs.length === 0 && s.mode === n && s.refused === 0, s.errs.slice(0, 2)); }
  for (const W of [A, B, C, D, X]) W.w.terminate();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
}
