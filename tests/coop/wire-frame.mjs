// One presence origin (Phase 11 task 4.1, docs/PHASE11.md section 6), node only, about 15 s:
//   node --import ./tests/zone/on-index.mjs tests/coop/wire-frame.mjs
// 1. Every key: each world-metre place net.js WIRE_METRES lists is converted exactly, local = theirLocal + (theirO - myO) x 4096,
//    for random frames; every other number in a presence is left alone; WIRE_GLOBAL (the voyage route) is never touched; a peer
//    with no frame (an old client) and two home peers are bit for bit as before; the 'call' request is converted.
// 2. The list is complete: every top-level presence key the game writes (setPresence, coophome publish, sharedW and the host's w)
//    is found in the sources and must be either in WIRE_METRES or in NO_PLACES below with the reason it carries no world metres,
//    and each WIRE_METRES writer still writes its key.
// 3. End to end through net.js itself: a host and a guest in two worker threads (each its own ORIGIN, as two machines) over the
//    local BroadcastChannel transport. The guest reads every place of the host's presence in its own frame, exactly; the host
//    gets the guest's 'call' request in its frame; a shift on the guest moves what it holds; a value set before a shift is
//    published in the new frame; a peer in another region is `away`.
// Prints ALL PASS.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, readdirSync } from 'node:fs';

if (!isMainThread) {
  // ---------------------------------------------------------------- a worker: one client
  globalThis.location = { search: '?net=local' };
  globalThis.window = globalThis; window.addEventListener = () => {}; window.removeEventListener = () => {};
  const O = await import('../../origin.js');
  const N = await import('../../net.js');
  let net = null, region = 'sea';
  const reqs = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cmds = {
    async init({ ox, oz, rg }) { O.shift(ox * 4096, oz * 4096); region = rg; net = await N.createNet({ palettes: { islander: 1, coral: 1 }, region: () => region }); net.onRequest((peer, r) => reqs.push(r)); return net.frame(); },
    async host() { return net.host({ name: 'Ana', pal: 'islander' }); },
    async join(code) { return net.join(code, { name: 'Ben', pal: 'coral' }); },
    set(patch) { net.setPresence(patch); return true; },
    shift([dx, dz]) { O.shift(dx, dz); return [O.ORIGIN.x, O.ORIGIN.z]; },
    region(rg) { region = rg; return true; },
    async hostPresence({ until }) { for (let i = 0; i < 100; i++) { const h = net.hostPresence(); if (h && (!until || JSON.stringify(h).includes(until))) return JSON.parse(JSON.stringify(h)); await wait(50); } return null; },
    async peer({ until }) { for (let i = 0; i < 100; i++) { const p = net.peers()[0]; if (p && p.p && (!until || JSON.stringify(p.p).includes(until))) return { p: JSON.parse(JSON.stringify(p.p)), rg: p.rg, ox: p.ox, oz: p.oz, away: p.away }; await wait(50); } return null; },
    request([k, a]) { return net.request(k, a); },
    async reqs({ n }) { for (let i = 0; i < 100 && reqs.length < n; i++) await wait(50); return reqs.slice(); },
    async settle(ms) { await wait(ms); return true; },
  };
  parentPort.on('message', async ({ id, cmd, arg }) => { let res, err = null; try { res = await cmds[cmd](arg); } catch (e) { err = e.stack || String(e); } parentPort.postMessage({ id, res, err }); });
} else {
  const N = await import('../../net.js');
  const { WIRE_METRES, WIRE_GLOBAL, REQ_METRES, moveWire, moveReq, frameOffset, frameOf } = N;
  let fails = 0;
  const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const r2 = (v) => Math.round(v * 100) / 100;

  // A presence with a place at every WIRE_METRES path (and WIRE_GLOBAL), plus numbers that are not places. q: quarter metres
  // (exact in binary, so a chain of conversions is exact too), else two decimals as net.js rounds them.
  function fixture(q = false) {
    const v = () => (q ? Math.round((rnd() - 0.5) * 24000 * 4) / 4 : r2((rnd() - 0.5) * 24000));
    return {
      name: 'Ben', pal: 'coral', sent: 1, v: 1, lk: 'abc', zz: 1, ev: [{ id: 1, k: 'catch', name: 'Tuna', kg: 41.2 }],
      pl: { m: 'swim', x: v(), y: -0.5, z: v(), f: 1.25, vx: 0.5, vz: -0.5, tool: 'rod', a: { c: 0.5, bx: v(), by: 0.25, bz: v(), rs: 4, fl: [v(), v(), v(), -3.5, v()], fh: ['tuna', 90, v(), -1.5, v(), 0.5, 0.25, 1], sf: ['tuna', 40] } },
      cr: { s: 'deck', x: 0.75, z: -1.25, f: 0.5 },   // boat space: never converted
      in: { seat: 'helm', rudder: 0.5, trim: 0, seq: 7 },
      fl: { id: 3, x: v(), z: v(), lv: 2 },
      bd: ['vagrant-1', v(), v(), 123.5],
      ac: { p: [[v(), v(), 1, 4], [v(), v(), 0, 5]], f: [v(), v()] },
      w: {
        boat: { t: 1000, x: v(), z: v(), xr: 12, zr: -7, h: 0.5, hq: 5000, spd: 3.25, cl: { i: 2, p: 'peer-a', x: v(), z: v(), w: 'Whale' }, crew: { helm: 'peer-a' } },
        wx: { t: 10, f: 0, r: [4, v(), v(), 1200, 35, 9.5, 20, 0], p: [2, v(), v(), 12.5, 800, 40, 300], l: [7, v(), v(), 101, 4242], v: [9, 120000, -40960, 98304, -40960, 7, 2100] },
        enc: { x: v(), z: v(), e: [{ k: 'whales', s: 77, f: 0, t0: 3.5, a: 1.25, c: { x: v(), z: v(), px: v(), py: 1.5, pz: v(), fx: 0.5, fz: -0.75, h: 1.25, ob: 1, iw: 0, m: 'helm' } }] },
        ev: { d: 4, f: [2, v(), v(), 120], s: 0 },
        rs: ['wreck-1', 0, v(), v(), 1.5, 2, 1, 0, 30, 1, 0, 0],
        tr: [[v(), v(), 314, 45, 9], [v(), v(), 100, 30, 4]],
        town: { s: 3, d: 4, c: 1, v: { x: v(), z: v(), n: 'Voyage' } },
        pet: { k: 'c', x: 0.5, z: 2.25, f: 1 }, dock: ['b1', 1, 0, 25], clock: { day: 4, time: 300, gt: 12.5 }, wt: { a: 1 },
      },
    };
  }
  // every place (path, pair) of a presence as [label, x, z, holder, kx, kz]
  function places(p, list = WIRE_METRES) {
    const out = [];
    const walk = (o, segs, i, E, label) => {
      if (o === null || typeof o !== 'object') return;
      if (i === segs.length) { for (const [kx, kz] of E.pairs) out.push([`${label}[${kx},${kz}]`, o[kx], o[kz]]); return; }
      const k = segs[i];
      if (k === '[]') { if (Array.isArray(o)) o.forEach((it, j) => walk(it, segs, i + 1, E, `${label}.${j}`)); return; }
      walk(o[k], segs, i + 1, E, label ? `${label}.${k}` : k);
    };
    for (const E of list) walk(p, E.path.split('.'), 0, E, '');
    return out;
  }
  // the '/'-joined paths of every place key in p, and of every number in p
  function placePaths(p) {
    const out = new Set();
    const walk = (o, segs, i, E, path) => {
      if (o === null || typeof o !== 'object') return;
      if (i === segs.length) { for (const pr of E.pairs) for (const k of pr) out.add(`${path}/${k}`); return; }
      const k = segs[i];
      if (k === '[]') { if (Array.isArray(o)) o.forEach((it, j) => walk(it, segs, i + 1, E, `${path}/${j}`)); return; }
      walk(o[k], segs, i + 1, E, `${path}/${k}`);
    };
    for (const E of WIRE_METRES) walk(p, E.path.split('.'), 0, E, '');
    return out;
  }
  function numbers(p, path = '', out = new Map()) {
    if (typeof p === 'number') out.set(path, p);
    else if (p && typeof p === 'object') for (const k of Object.keys(p)) numbers(p[k], `${path}/${k}`, out);
    return out;
  }
  /** Paths of numbers that changed between a and b and are not places. */
  function changedOthers(a, b, P) { const A = numbers(a), Bn = numbers(b), out = []; for (const [k, v] of A) if (!P.has(k) && Bn.get(k) !== v) out.push(k); return out; }

  // ---------------------------------------------------------------- 1. every key, exactly
  console.log('-- 1. every world-metre key, exact conversion');
  const allPaths = WIRE_METRES.map((E) => E.path);
  ok('WIRE_METRES lists 19 paths, each with a writer and a freshness rule', WIRE_METRES.length === 19 && WIRE_METRES.every((E) => E.from && ['set', 'frame', 'home'].includes(E.fresh)), allPaths.join(' '));
  {
    const F = fixture(), n = places(F).length;
    ok('the fixture holds a place at every path (and every array item)', places(F).every(([, x, z]) => Number.isFinite(x) && Number.isFinite(z)) && allPaths.every((p) => places(F).some(([l]) => l.startsWith(p.replace(/\.\[\]/g, '.0')))), `${n} places`);
  }
  let worst = 0, exactAll = true, othersAll = true, globalAll = true, trials = 0;
  for (let k = 0; k < 400; k++) {
    const F = fixture(), theirO = [Math.round((rnd() - 0.5) * 100), Math.round((rnd() - 0.5) * 100)], myO = [Math.round((rnd() - 0.5) * 100) * 4096, Math.round((rnd() - 0.5) * 100) * 4096];
    if (k === 0) { theirO[0] = 32; theirO[1] = -10; myO[0] = 0; myO[1] = 0; }
    const before = places(F), F0 = clone(F), P = placePaths(F), gBefore = clone(F.w.wx.v);
    const [dx, dz] = frameOffset(theirO[0], theirO[1], myO[0], myO[1]);
    moveWire(F, dx, dz);
    const after = places(F);
    for (let i = 0; i < before.length; i++) {
      const [, x0, z0] = before[i], [, x1, z1] = after[i];
      if (x1 !== x0 + (theirO[0] * 4096 - myO[0]) || z1 !== z0 + (theirO[1] * 4096 - myO[1])) exactAll = false;
      const ex = Math.abs((x1 + myO[0]) - (x0 + theirO[0] * 4096)), ez = Math.abs((z1 + myO[1]) - (z0 + theirO[1] * 4096));   // the same global place
      worst = Math.max(worst, ex, ez); trials++;
    }
    if (changedOthers(F0, F, P).length) othersAll = false;
    if (JSON.stringify(F.w.wx.v) !== JSON.stringify(gBefore)) globalAll = false;
  }
  ok('every place: local = theirLocal + (theirO - myO) x 4096, bit for bit', exactAll, `${trials} places over 400 frame pairs`);
  ok('every place: the same global point on both sides (within 1e-9 m)', worst <= 1e-9, `worst ${worst.toExponential(2)} m`);
  ok('every number that is not a place is left as it was (boat space, inputs, times, ids)', othersAll);
  ok('the voyage route (w.wx.v, WIRE_GLOBAL, global metres) is never converted', globalAll && WIRE_GLOBAL.length === 1);
  { // per path, one by one: a known shift shows up at that path and nowhere else
    let each = 0;
    for (const E of WIRE_METRES) {
      const F = fixture(true), b = places(F, [E]), others = places(F, WIRE_METRES.filter((x) => x !== E));
      walkOne(F, E, 4096 * 3, -4096 * 2);
      const a = places(F, [E]), o2 = places(F, WIRE_METRES.filter((x) => x !== E));
      const good = a.length > 0 && a.every(([, x, z], i) => x === b[i][1] + 12288 && z === b[i][2] - 8192) && JSON.stringify(o2) === JSON.stringify(others);
      if (good) each++; else ok(`path ${E.path} converted alone`, false);
    }
    ok('each of the 19 paths, alone: its places move by the offset and no other path moves', each === WIRE_METRES.length, `${each}/${WIRE_METRES.length}`);
  }
  function walkOne(p, E, dx, dz) {
    const go = (o, segs, i) => { if (o === null || typeof o !== 'object') return; if (i === segs.length) { for (const [kx, kz] of E.pairs) { if (typeof o[kx] === 'number') o[kx] += dx; if (typeof o[kz] === 'number') o[kz] += dz; } return; }
      const k = segs[i]; if (k === '[]') { if (Array.isArray(o)) for (const it of o) go(it, segs, i + 1); return; } go(o[k], segs, i + 1); };
    // the same walk net.js does, but through moveWire's root filter where it can be told apart: compare with moveWire on a copy
    const c = clone(p); moveWire(c, dx, dz, { root: E.path.split('.')[0] });
    go(p, E.path.split('.'), 0);
    // what moveWire did for this root must equal this path's move plus the other paths under the same root
    const sameRoot = WIRE_METRES.filter((x) => x !== E && x.path.split('.')[0] === E.path.split('.')[0]);
    const q = clone(p); for (const S of sameRoot) { const g2 = (o, segs, i) => { if (o === null || typeof o !== 'object') return; if (i === segs.length) { for (const [kx, kz] of S.pairs) { if (typeof o[kx] === 'number') o[kx] += dx; if (typeof o[kz] === 'number') o[kz] += dz; } return; } const k = segs[i]; if (k === '[]') { if (Array.isArray(o)) for (const it of o) g2(it, segs, i + 1); return; } g2(o[k], segs, i + 1); }; g2(q, S.path.split('.'), 0); }
    if (JSON.stringify(q) !== JSON.stringify(c)) ok(`moveWire root ${E.path.split('.')[0]} equals its paths`, false);
  }
  {
    const F = fixture(), c = clone(F);
    const f = frameOf({}), [dx, dz] = frameOffset(f.ox, f.oz, 0, 0); moveWire(F, dx, dz);
    ok('an old client (no rg/ox/oz) reads as home, origin 0, and home to home changes nothing', f.rg === 'home' && f.ox === 0 && f.oz === 0 && JSON.stringify(F) === JSON.stringify(c));
    const bad = frameOf({ rg: 'x y', ox: 1.5, oz: 1e9 });
    ok('a malformed frame is read as home, 0, 0', bad.rg === 'home' && bad.ox === 0 && bad.oz === 0);
  }
  {
    const r = { id: 4, k: 'call', x: 1234, z: -567, w: 'Whale' }, s = { id: 5, k: 'seat', seat: 'helm' };
    moveReq(r, 8192, -4096); moveReq(s, 8192, -4096);
    ok('the lookout call request (REQ_METRES call) is converted; other requests are not', r.x === 9426 && r.z === -4663 && JSON.stringify(s) === '{"id":5,"k":"seat","seat":"helm"}' && Object.keys(REQ_METRES).join() === 'call');
  }

  // ---------------------------------------------------------------- 2. the list is complete
  console.log('-- 2. every presence key the game writes is classified');
  const ROOT = new URL('../../', import.meta.url).pathname;
  const src = {}; for (const f of readdirSync(ROOT)) if (/\.(js|html)$/.test(f)) src[f] = readFileSync(ROOT + f, 'utf8');
  const NO_PLACES = {   // top-level and host world-block keys with no world metres in them, and why
    lk: 'a look code', tj: 'jobs in hand: names, bits, and a towed boat as metres from where she lay', cs: 'contest scores', ctc: 'a creative flag', cta: 'trade acks', cx: 'trade handovers (ids, lots, prices)', ev: 'catch events (names, kg)', ga: 'gift acks',
    in: 'helm and sheet inputs', zz: 'asleep flag', tw: 'tavern flags and counts', rgb: 'regatta best times', cr: 'a place on deck in BOAT space',
    'w.clock': 'the time of day', 'w.sea': 'the season offset', 'w.dmg': 'damage numbers', 'w.dock': 'a berth id, side and angle',
    'w.home': 'claim and levels', 'w.pet': 'the pet in BOAT space (pet.js clamps it to the deck)', 'w.rg': 'regatta state (touched is a count)',
    'w.deck': 'the deck look', 'w.flags': 'the flags', 'w.yard': 'the boat record', 'w.lh': 'lighthouse parts', 'w.ct': 'the trade book',
    'w.bird': 'the bird on the boat: side and boat-space z', 'w.cg': 'gifts', 'w.cn': 'contest table', 'w.econ': 'market supply', 'w.op': 'outpost steps', 'w.hs': 'the homestead: steps, colours and offsets from each jetty root',
    'w.stl': 'settler houses', 'w.vil': 'villagers', 'w.wf': 'whale fall day and hour', 'w.wild': 'pens and aquarium', 'w.zg': 'a counter', 'w.wt': 'the watch question (voyage.js)', 'w.vy': 'the host\'s voyage stores: food, water, crew and level (voyage.js)', 'w.vs': 'the host\'s voyage seed (voyage.js)',
  };
  const found = new Set();
  for (const [f, s] of Object.entries(src)) {
    for (const m of s.matchAll(/setPresence\(\{\s*([a-zA-Z]+)\s*:/g)) found.add(m[1]);
    for (const m of s.matchAll(/\bpublish\('([a-zA-Z]+)'/g)) found.add('w.' + m[1]);
    for (const m of s.matchAll(/sharedW\.([a-zA-Z]+)\s*=(?!=)/g)) found.add('w.' + m[1]);
    if (['boatlooks.js', 'flags.js', 'shipyard.js', 'lighthouse.js', 'voyage.js'].includes(f)) for (const m of s.matchAll(/\bw\.([a-z]+)\s*=(?!=)/g)) found.add('w.' + m[1]);   // the host's world block, handed in as w
    if (f === 'crew.js') for (const m of s.matchAll(/\bW\.([a-z]+)\s*=(?!=)/g)) found.add('w.' + m[1]);   // crew.js calls it W
  }
  for (const m of src['crew.js'].matchAll(/\{ (in|cr): (?:inMsg|crMsg)/g)) found.add(m[1]);   // crew.js's reused patches
  const roots = new Set(WIRE_METRES.map((E) => { const s = E.path.split('.'); return s[0] === 'w' ? 'w.' + s[1] : s[0]; }));
  const unknown = [...found].filter((k) => !roots.has(k) && !(k in NO_PLACES));
  ok('every presence key in the sources is either converted (WIRE_METRES) or listed with why it holds no world metres', unknown.length === 0, unknown.length ? 'unclassified: ' + unknown.join(' ') : `${found.size} keys found`);
  const missingRoots = [...roots].filter((k) => !found.has(k) && k !== 'pl');   // pl is written by index.html through localAvatarState
  ok('every WIRE_METRES root is still written somewhere in the sources', missingRoots.length === 0 && /setPresence\(\{ pl: localAvatarState/.test(src['index.html']), missingRoots.join(' '));
  const WRITERS = { 'pl.a': ['remote-players.js', /a\.bx =|bx:/], 'pl.a.fl': ['remote-players.js', /\bfl\b/], 'pl.a.fh': ['remote-players.js', /a\.fh =/], fl: ['shipyard.js', /fl: \{ id:/], bd: ['birding.js', /bd: \[id, Math\.round\(x\)/],
    'ac.p.[]': ['coophome.js', /ac: \{ p:/], 'ac.f': ['coophome.js', /f: a && a\.fire \? \[a\.fire\.x, a\.fire\.z\]/], 'w.boat': ['crew.js', /snap\.x = x2; snap\.z = z2/], 'w.boat.cl': ['crew.js', /snap\.cl = \{ i: \+\+callId, p: peer, x:/],
    'w.wx.r': ['rogue.js', /snap\[1\] = Math\.round\(R\.x\); snap\[2\] = Math\.round\(R\.z\)/], 'w.wx.p': ['waterspouts.js', /snap\[1\] = Math\.round\(hand\.x\); snap\[2\] = Math\.round\(hand\.z\)/],
    'w.wx.l': ['weather.js', /l\[1\] = Math\.round\(L\.x\); l\[2\] = Math\.round\(L\.z\)/], 'w.enc': ['encounters.js', /shareOut\.x = Math\.round\(focus\.x\)/], 'w.enc.e.[].c': ['encounters.js', /E\.c0 = \{ x: c\.x, z: c\.z, px: c\.px/],
    'w.ev.f': ['events.js', /Math\.round\(forcedFish\.x\), Math\.round\(forcedFish\.z\)/], 'w.rs': ['coophome-rules.js', /Math\.round\(inc\.x \* 10\) \/ 10, Math\.round\(inc\.z \* 10\) \/ 10/],
    'w.tr.[]': ['traders.js', /\[Math\.round\(S\.x\), Math\.round\(S\.z\)/], 'w.town.v': ['town.js', /voyage = \{ x: Math\.round\(wp\.x\), z: Math\.round\(wp\.z\)/], pl: ['remote-players.js', /out\.x = |x: /] };
  if (!src['rogue.js']) for (const f of ['rogue.js', 'waterspouts.js', 'coophome-rules.js']) src[f] = readFileSync(ROOT + f, 'utf8');
  const stale = WIRE_METRES.filter((E) => { const w = WRITERS[E.path]; return !w || !(src[w[0]] || readFileSync(ROOT + w[0], 'utf8')).match(w[1]); }).map((E) => E.path);
  ok('each WIRE_METRES path: its writer still writes world metres there (the place the table names)', stale.length === 0, stale.join(' '));

  // ---------------------------------------------------------------- 3. end to end, two clients in two threads
  console.log('-- 3. net.js end to end: host and guest in two threads over the local transport');
  const mk = () => { const w = new Worker(new URL(import.meta.url)); let n = 0; const pend = new Map();
    w.on('message', ({ id, res, err }) => { const p = pend.get(id); pend.delete(id); if (err) p.rej(new Error(err)); else p.res(res); });
    w.on('error', (e) => { console.log('FAIL worker error ' + e.message); fails++; });
    return { call: (cmd, arg) => new Promise((res, rej) => { const id = ++n; pend.set(id, { res, rej }); w.postMessage({ id, cmd, arg }); }), stop: () => w.terminate() }; };
  const H = mk(), Gt = mk();
  const A = [32, -10], B = [24, -10];   // the host 131 km out, the guest 98 km out: different origins, as two machines on a voyage
  try {
    await H.call('init', { ox: A[0], oz: A[1], rg: 'sea' }); await Gt.call('init', { ox: B[0], oz: B[1], rg: 'sea' });
    const h = await H.call('host'); ok('host opens a game', h.ok, h.code);
    const j = await Gt.call('join', h.code); ok('guest joins it', j.ok, j.reason || '');
    const F = fixture(true); const hostSent = clone(F); delete hostSent.cr; delete hostSent.in;
    await H.call('set', hostSent);
    const got = await Gt.call('hostPresence', { until: 'wreck-1' });
    ok('the guest has the host presence', !!got);
    if (got) {
      const d = [(A[0] - B[0]) * 4096, (A[1] - B[1]) * 4096], want = places(hostSent), have = places(got);
      const bad = want.filter(([l, x, z], i) => !have[i] || have[i][0] !== l || have[i][1] !== x + d[0] || have[i][2] !== z + d[1]).map(([l]) => l);
      ok(`every place of the host presence reached the guest in the guest's frame, exactly (+${d[0]}, ${d[1]})`, bad.length === 0 && want.length === have.length, bad.length ? bad.join(' ') : `${want.length} places`);
      ok('the voyage route arrived untouched (global metres)', JSON.stringify(got.w.wx.v) === JSON.stringify(hostSent.w.wx.v));
      ok('the host frame rides at the top of its presence', got.rg === 'sea' && got.ox === A[0] && got.oz === A[1]);
    }
    // the guest's own: a request and a value set before a shift
    await Gt.call('request', ['call', { x: 1500.25, z: -320.5, w: 'Whale' }]);
    const rq = await H.call('reqs', { n: 1 }), r = rq.find((q) => q.k === 'call');
    ok("the guest's lookout call reached the host in the host's frame", !!r && r.x === 1500.25 + (B[0] - A[0]) * 4096 && r.z === -320.5 + (B[1] - A[1]) * 4096, r ? `${r.x}, ${r.z}` : 'none');
    await Gt.call('set', { fl: { id: 1, x: 100.5, z: -200.25, lv: 1 } });
    await Gt.call('shift', [4096, -8192]);   // the guest's origin moves before it publishes again; fl was not set again
    await Gt.call('set', { zz: 0 });
    const gp = await H.call('peer', { until: '"zz":0' });
    const B2 = [B[0] + 1, B[1] - 2];
    ok('a value set before an origin shift is published in the new frame (the same global place)', !!gp && gp.p.fl.x === 100.5 + (B[0] - A[0]) * 4096 && gp.p.fl.z === -200.25 + (B[1] - A[1]) * 4096, gp ? `${gp.p.fl.x}, ${gp.p.fl.z}` : '');
    ok("the guest's frame is read on the host", !!gp && gp.ox === B2[0] && gp.oz === B2[1] && gp.rg === 'sea' && gp.away === false);
    // what the guest holds of the host moves with the guest's shift
    const after = await Gt.call('hostPresence', { until: 'wreck-1' });
    if (after) {
      const d2 = [(A[0] - B2[0]) * 4096, (A[1] - B2[1]) * 4096], want = places(hostSent), have = places(after);
      const bad = want.filter(([, x, z], i) => have[i][1] !== x + d2[0] || have[i][2] !== z + d2[1]).map(([l]) => l);
      ok("after the guest's shift every place it holds of the host is in its new frame, exactly", bad.length === 0, bad.join(' '));
    } else ok("after the guest's shift every place it holds of the host is in its new frame, exactly", false, 'no presence');
    // regions: a peer elsewhere is away
    await Gt.call('region', 'home'); await Gt.call('set', { zz: 1 });
    const gp2 = await H.call('peer', { until: '"zz":1' });
    ok('a guest in another region reads as away on the host', !!gp2 && gp2.rg === 'home' && gp2.away === true);
  } catch (e) { ok('end to end ran', false, e.message.split('\n')[0]); }
  await H.stop(); await Gt.stop();

  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
}
