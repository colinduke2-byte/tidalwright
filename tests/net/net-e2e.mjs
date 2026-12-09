// Co-op networking end-to-end test: several pages in ONE browser context talk over the BroadcastChannel fake.
// Usage: (repo root served on 8771) node tests/net/net-e2e.mjs [part ...]   parts: basic lossy race evil solo shots
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8771, BASE = `http://127.0.0.1:${PORT}/index-net.html`;
const OUT = new URL('../../p2shots/net/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const parts = process.argv.slice(2).length ? process.argv.slice(2) : ['solo', 'basic', 'lossy', 'race', 'evil', 'shots'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1 });
const errors = [];
const results = [];
const ok = (name, pass, detail) => { if (!pass) process.exitCode = 1; results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
async function open(query, tag, viewport) {
  const p = await ctx.newPage();
  if (viewport) await p.setViewportSize(viewport);
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL|swiftshader/i.test(m.text()))) errors.push(`${tag} ${m.type()}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  await p.goto(`${BASE}?${query}&n=${n++}`);
  const tl = Date.now(); await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 180000 }); console.log(`  (${tag} loaded in ${Date.now() - tl} ms)`);
  // swiftshader is slow and shared (one 1280x720 frame blocks a page for seconds, long enough to look disconnected):
  // screenshot pages draw ONE frame at load, then nothing; the DOM screens on top are what the shots are for
  await p.evaluate(() => { const r = __tw.renderer; window.__render = r.render.bind(r); r.render = () => {}; __tw.freeze = true; window.__ev = []; const net = __tw.net;
    for (const e of ['mode', 'peerJoin', 'peerLeave', 'hostLeft', 'status']) net.on(e, (x) => __ev.push({ e, t: performance.now(), x: x && x.name ? x.name : x })); });
  await p.evaluate(() => __tw.net.ready);
  return p;
}
const ev = (p, fn, a) => p.evaluate(fn, a);
const waitEv = (p, e, ms = 15000) => p.waitForFunction((e) => __ev.some((x) => x.e === e), e, { timeout: ms }).then(() => true, () => false);

if (parts.includes('solo')) {
  // Solo: no ?net -> no transport here (no window.claude) -> solo; the game runs as before.
  const s = await open('play=1', 'solo');
  const r = await ev(s, () => { const p = __tw.player.position.clone(); __tw.advance(2); return { avail: __tw.net.available, mode: __tw.net.mode, peers: __tw.net.peers().length, sends: __tw.net.stats.sends, moved: +__tw.boat.position.x.toFixed(2), paused: __tw.state.paused }; });
  ok('solo without a transport stays solo', !r.avail && r.mode === 'solo' && r.peers === 0 && r.sends === 0, JSON.stringify(r));
  const s2 = await open('play=1&net=local', 'solo-local');
  await sleep(1500);
  const r2 = await ev(s2, () => { __tw.advance(2); return { avail: __tw.net.available, mode: __tw.net.mode, sends: __tw.net.stats.sends, room: !!__tw.net.room }; });
  ok('solo with a transport but no session sends nothing', r2.avail && r2.mode === 'solo' && r2.sends === 0 && !r2.room, JSON.stringify(r2));
  // solo requests go straight to the local handler
  const r3 = await ev(s2, async () => { const got = []; __tw.net.onRequest((peer, req) => got.push([peer, req.k, req.seat])); __tw.net.request('seat', { seat: 'helm' }); await new Promise((r) => setTimeout(r, 120)); return got; });
  ok('solo request reaches onRequest locally', r3.length === 1 && r3[0][1] === 'seat' && r3[0][2] === 'helm', JSON.stringify(r3));
  await s.close(); await s2.close();
}

if (parts.includes('basic')) {
  const A = await open('play=1&net=local', 'A');
  const B = await open('play=1&net=local', 'B');
  let t0 = Date.now();
  const h = await ev(A, () => __tw.net.host({ name: 'Ana', pal: 'coral' }));
  ok('host gets a code', h.ok && /^[A-HJ-NP-Z2-9]{4}$/.test(h.code), `${JSON.stringify(h)} in ${Date.now() - t0} ms`);
  t0 = Date.now();
  const j = await ev(B, (c) => __tw.net.join(c.toLowerCase(), { name: 'Ben', pal: 'moss' }), h.code);
  const joinMs = Date.now() - t0;
  ok('guest joins with the code (lower case typed)', j.ok, `${JSON.stringify(j)} in ${joinMs} ms`);
  await sleep(400);
  const sa = await ev(A, () => ({ mode: __tw.net.mode, peers: __tw.net.peers().map((p) => [p.name, p.pal, p.role]), ev: __ev.map((x) => x.e + ':' + x.x) }));
  const sb = await ev(B, () => ({ mode: __tw.net.mode, peers: __tw.net.peers().map((p) => [p.name, p.pal, p.role]), host: __tw.net.hostPresence() && __tw.net.hostPresence().name }));
  ok('both sides see each other', sa.mode === 'host' && sb.mode === 'guest' && sa.peers[0]?.[0] === 'Ben' && sb.peers[0]?.[0] === 'Ana' && sb.host === 'Ana', JSON.stringify({ sa, sb }));

  // presence round trip: A sets probe n, B echoes it, A times it (inside the pages, performance.now)
  await ev(B, () => __tw.net.on('presence', (i) => { if (i.p && typeof i.p.probe === 'number') __tw.net.setPresence({ echo: i.p.probe }); }));
  const rt = await ev(A, async () => {
    const out = [];
    for (let k = 1; k <= 20; k++) {
      const t = performance.now(); __tw.net.setPresence({ probe: k });
      await new Promise((res) => { const off = __tw.net.on('presence', (i) => { if (i.p && i.p.echo === k) { off(); res(); } }); });
      out.push(performance.now() - t);
      await new Promise((r) => setTimeout(r, 30 + Math.random() * 60));
    }
    out.sort((a, b) => a - b); return { median: Math.round(out[10]), min: Math.round(out[0]), max: Math.round(out[19]) };
  });
  ok('presence round trip (no simulated lag)', rt.median < 250, JSON.stringify(rt) + ' ms');

  // 3rd and 4th players
  const C = await open('play=1&net=local', 'C');
  const D = await open('play=1&net=local', 'D');
  const jc = await ev(C, (c) => __tw.net.join(c, { name: 'Cat', pal: 'dusk' }), h.code);
  const jd = await ev(D, (c) => __tw.net.join(c, { name: 'Dev', pal: 'islander' }), h.code);
  await sleep(800);
  const counts = [];
  for (const p of [A, B, C, D]) counts.push(await ev(p, () => __tw.net.peers().length));
  ok('3rd and 4th players join; everyone sees 3 others', jc.ok && jd.ok && counts.every((c) => c === 3), `counts ${counts}`);
  // 5th refused
  const E = await open('play=1&net=local', 'E');
  t0 = Date.now();
  const je = await ev(E, (c) => __tw.net.join(c, { name: 'Eve', pal: 'coral' }), h.code);
  ok('5th player is refused', !je.ok && je.reason === 'This game is full (4 players).', `${JSON.stringify(je)} in ${Date.now() - t0} ms, mode ${await ev(E, () => __tw.net.mode)}`);
  const afterE = await ev(A, () => __tw.net.peers().length);
  ok('host still has 3 guests after the refusal', afterE === 3, String(afterE));
  // wrong code and malformed code
  t0 = Date.now();
  let wrong = 'ZZZZ'; if (wrong === h.code) wrong = 'YYYY';
  const jw = await ev(E, (c) => __tw.net.join(c, { name: 'Eve' }), wrong);
  ok('wrong code is refused after the wait', !jw.ok && /No game with code/.test(jw.reason), `${JSON.stringify(jw)} in ${Date.now() - t0} ms`);
  const jm = await ev(E, () => __tw.net.join('O0I1', { name: 'Eve' }));
  ok('malformed code is refused at once', !jm.ok, JSON.stringify(jm));
  await E.close();

  // presence size with a realistic, full game state (host world + avatar), and the publish rate
  const size = await ev(A, async () => {
    const net = __tw.net;
    net.setPresence({ pl: { m: 'helm', x: 123.456, y: 0.512, z: -45.678, f: 2.3456, vx: 3.21, vz: -1.23, tool: 'rod', seat: 'helm',
      a: { charge: 0.66, spear: 'held', rod: 'cast', cx: 140.12, cz: -60.33, bx: 141.2, by: 0.1, bz: -61.9, hooked: true, breath: 0.82 } },
      ev: [1, 2, 3, 4].map((k) => ({ id: 100 + k, k: 'catch', name: 'yellowfin tuna', kg: 41.37 })),
      w: { seq: 123456, clock: { day: 12, time: 512.33 }, wind: { dir: 2.123, speed: 7.77 },
        boat: { x: 120.123, z: -44.44, h: 1.234, spd: 3.3, sheet: 0.5, hoist: 1, boom: -0.4, heel: 0.12, crew: { helm: 'kabcdefghijklmnp', sails: 'kqrstuvwxyz23456' },
          seats: [['kabcdefghijklmnp', 'helm'], ['kqrstuvwxyz23456', 'sails'], ['k7777777777777777', 'deck1']] } } });
    const t0 = net.stats.sends, tEnd = performance.now() + 2000;   // the avatar moves every frame
    while (performance.now() < tEnd) { net.setPresence({ pl: { ...net.hostPresence().pl, x: 100 + Math.random() } }); await new Promise((r) => setTimeout(r, 16)); }
    return { bytes: net.stats.bytes, max: net.stats.maxBytes, rate: (net.stats.sends - t0) / 2 };
  });
  const gsize = await ev(B, async () => {
    const net = __tw.net;
    for (let k = 0; k < 6; k++) net.request('seat', { seat: 'deck' + k });
    net.setPresence({ pl: { m: 'crew', x: 123.456, y: 0.512, z: -45.678, f: 2.3456, vx: 3.21, vz: -1.23, tool: 'spear', seat: 'sails',
      a: { charge: 0.66, spear: 'held', rod: 'idle', cx: 140.12, cz: -60.33, bx: 141.2, by: 0.1, bz: -61.9, hooked: false, breath: 0.82 } },
      in: { seat: 'sails', rudder: 0, trim: -0.53, seq: 4567 }, ev: [1, 2, 3, 4].map((k) => ({ id: 100 + k, k: 'catch', name: 'yellowfin tuna', kg: 41.37 })) });
    await new Promise((r) => setTimeout(r, 300));
    return { bytes: net.stats.bytes, max: net.stats.maxBytes, rate: net.stats.sendRate };
  });
  ok('presence size under 3 KiB (host with full world, guest with 6 pending requests)', size.max < 3072 && gsize.max < 3072, `host ${JSON.stringify(size)}, guest ${JSON.stringify(gsize)}`);
  ok('publish rate 15 to 20 Hz while changing', size.rate >= 14 && size.rate <= 21, `${size.rate} Hz`);
  const rounding = await ev(B, () => { const hp = __tw.net.hostPresence(); return { x: hp.pl.x, f: hp.pl.f, kg: hp.ev[0].kg, seats: hp.w.boat.seats.length, ack: hp.w.ack.length, ros: hp.w.ros.length }; });
  ok('numbers rounded to 2 decimals, world fields kept beside net fields', Math.round(rounding.x * 100) === rounding.x * 100 && rounding.f === 2.35 && rounding.kg === 41.37 && rounding.seats === 3 && rounding.ros === 3, JSON.stringify(rounding));

  // requests from a guest: once per id, in order, acked
  const reqA = await ev(A, () => { window.__got = []; __tw.net.onRequest((peer, req) => __got.push([peer, req.id, req.k, req.seat])); return true; });
  const reqB = await ev(B, async () => {
    const ids = []; for (let k = 0; k < 5; k++) ids.push(__tw.net.request('seat', { seat: 'deck' + k }));
    const t = performance.now();
    while (performance.now() - t < 3000) { await new Promise((r) => setTimeout(r, 20)); if (!__tw.net.hostPresence() || !__tw.net.hostPresence().w.ack.some((a) => a[1] >= ids[4])) continue; break; }
    return { ids, ackMs: Math.round(performance.now() - t) };
  });
  await sleep(500);
  const gotA = await ev(A, () => __got.slice());
  const fromB = gotA.filter((g) => g[0] === gotA.at(-1)?.[0]);
  ok('requests reach the host once each and get acked (no loss)', reqA && reqB.ids.every((id) => fromB.filter((g) => g[1] === id).length === 1), `ids ${reqB.ids} handled ${fromB.map((g) => g[1])} ack in ${reqB.ackMs} ms`);

  // clock offset (same machine, so the truth is about 0)
  const clk = await ev(C, () => ({ off: __tw.net.clockOffset, rtt: __tw.net.rtt }));
  ok('clock offset estimate near 0 on one machine', Math.abs(clk.off) < 40, JSON.stringify(clk));

  // peer leave: D closes its tab (pagehide goodbye)
  await ev(A, () => { window.__leaveAt = null; __tw.net.on('peerLeave', (i) => { if (i.name === 'Dev') __leaveAt = performance.now(); }); });
  const tClose = await ev(A, () => performance.now());
  await D.close({ runBeforeUnload: true });
  await A.waitForFunction(() => __leaveAt, null, { timeout: 15000 }).catch(() => {});
  const leaveMs = await ev(A, (t) => __leaveAt ? Math.round(__leaveAt - t) : null, tClose);
  const cSees = await ev(C, () => __tw.net.peers().map((p) => p.name));
  ok('closed tab leaves (host and other guests)', leaveMs !== null && leaveMs < 1500 && !cSees.includes('Dev'), `host saw it in ${leaveMs} ms; Cat sees ${cSees}`);

  // a guest that goes silent (connection drops): host times it out; the guest says so and recovers
  await ev(A, () => { window.__catLeft = null; __tw.net.on('peerLeave', (i) => { if (i.name === 'Cat') __catLeft = performance.now(); }); });
  const tOff = await ev(A, () => performance.now());
  await ev(C, () => __tw.net.room.sim.setOffline(true));
  await A.waitForFunction(() => __catLeft, null, { timeout: 15000 }).catch(() => {});
  const silentMs = await ev(A, (t) => __catLeft ? Math.round(__catLeft - t) : null, tOff);
  const cStatus = await ev(C, () => __ev.filter((x) => x.e === 'status').map((x) => x.x));
  ok('silent guest times out on the host; guest shows "Connection lost, trying again."', silentMs !== null && silentMs < 9000 && cStatus.includes('Connection lost, trying again.'), `timed out after ${silentMs} ms; Cat status ${JSON.stringify(cStatus)}`);
  await ev(C, () => __tw.net.room.sim.setOffline(false));
  await sleep(1500);
  const back = { host: await ev(A, () => __tw.net.peers().map((p) => p.name)), cat: await ev(C, () => ({ mode: __tw.net.mode, peers: __tw.net.peers().map((p) => p.name), st: __ev.filter((x) => x.e === 'status').map((x) => x.x).slice(-1)[0] })) };
  ok('guest back online is re-admitted', back.host.includes('Cat') && back.cat.mode === 'guest' && back.cat.peers.includes('Ana'), JSON.stringify(back));

  // host leaves: guests get hostLeft and go solo
  await ev(B, () => { window.__hl = null; __tw.net.on('hostLeft', () => { __hl = performance.now(); }); });
  const tH = await ev(B, () => performance.now());
  await ev(A, () => __tw.net.leave());
  await B.waitForFunction(() => __hl, null, { timeout: 15000 }).catch(() => {});
  const hl = await ev(B, (t) => ({ ms: __hl ? Math.round(__hl - t) : null, mode: __tw.net.mode, last: __ev.filter((x) => x.e === 'status').map((x) => x.x).slice(-1)[0] }), tH);
  const hlC = await ev(C, () => ({ mode: __tw.net.mode, hostLeft: __ev.some((x) => x.e === 'hostLeft') }));
  ok('host leaves: guests get hostLeft and go solo', hl.ms !== null && hl.mode === 'solo' && hl.last === "The host left. You're sailing on your own now." && hlC.mode === 'solo' && hlC.hostLeft, `${JSON.stringify(hl)} Cat ${JSON.stringify(hlC)}`);

  // host goes silent (tab frozen / network gone): guest detects within ~5 s
  const h2 = await ev(A, () => __tw.net.host({ name: 'Ana', pal: 'coral' }));
  const j2 = await ev(B, (c) => __tw.net.join(c, { name: 'Ben', pal: 'moss' }), h2.code);
  await ev(B, () => { window.__hl = null; });
  const tS = await ev(B, () => performance.now());
  await ev(A, () => __tw.net.room.sim.setOffline(true));
  await B.waitForFunction(() => __hl, null, { timeout: 15000 }).catch(() => {});
  const hs = await ev(B, (t) => ({ ms: __hl ? Math.round(__hl - t) : null, mode: __tw.net.mode }), tS);
  ok('silent host detected by the guest', j2.ok && hs.ms !== null && hs.ms < 6500 && hs.mode === 'solo', JSON.stringify(hs));
  await ev(A, () => { __tw.net.room && __tw.net.room.sim.setOffline(false); __tw.net.leave(); });

  // update() allocation check: many calls with nothing new must not grow the heap noticeably
  const alloc = await ev(A, () => { const net = __tw.net; for (let k = 0; k < 2000; k++) net.update(1 / 60); return true; });
  ok('update() runs 2000 times without error', alloc, '');
  for (const p of [A, B, C]) await p.close();
}

if (parts.includes('lossy')) {
  // 200 ms lag, 40 ms jitter, 10% loss on every message
  const q = 'play=1&net=local&lag=200&jit=40&loss=0.1';
  const A = await open(q, 'LA'), B = await open(q, 'LB');
  const h = await ev(A, () => __tw.net.host({ name: 'Ana', pal: 'coral' }));
  const t0 = Date.now();
  const j = await ev(B, (c) => __tw.net.join(c, { name: 'Ben', pal: 'moss' }), h.code);
  ok('join under 200 ms lag and 10% loss', h.ok && j.ok, `join took ${Date.now() - t0} ms`);
  await ev(A, () => { window.__got = []; __tw.net.onRequest((peer, req) => __got.push(req.id)); });
  const r = await ev(B, async () => {
    const net = __tw.net, ids = [], sentAt = new Map(), ackMs = [];
    let acked = 0;
    const lastAck = () => { const hp = net.hostPresence(); const a = hp && hp.w && hp.w.ack.find((x) => x[0] === net.selfPeer); return a ? a[1] : 0; };
    for (let k = 0; k < 40; k++) {
      const id = net.request('seat', { seat: 'deck' + (k % 3) }); ids.push(id); sentAt.set(id, performance.now());
      for (let w = 0; w < 10; w++) { await new Promise((res) => setTimeout(res, 20)); const la = lastAck(); while (acked < ids.length && ids[acked] <= la) { ackMs.push(performance.now() - sentAt.get(ids[acked])); acked++; } }
    }
    const t = performance.now();
    while (acked < ids.length && performance.now() - t < 10000) { await new Promise((res) => setTimeout(res, 20)); const la = lastAck(); while (acked < ids.length && ids[acked] <= la) { ackMs.push(performance.now() - sentAt.get(ids[acked])); acked++; } }
    ackMs.sort((a, b) => a - b);
    return { ids, acked, p50: Math.round(ackMs[Math.floor(ackMs.length / 2)]), p95: Math.round(ackMs[Math.floor(ackMs.length * 0.95)]), max: Math.round(ackMs.at(-1)), dropped: net.room.sim.stats.dropped, received: net.room.sim.stats.received };
  });
  await sleep(600);
  const got = await ev(A, () => __got.slice());
  const once = r.ids.every((id) => got.filter((g) => g === id).length === 1);
  const inOrder = got.every((g, i) => i === 0 || g > got[i - 1]);
  ok('40 requests under 200 ms lag + 10% loss: all acked, each handled exactly once, in order', r.acked === 40 && once && inOrder && got.length === 40,
    `acked ${r.acked}/40, handled ${got.length}, ack latency p50 ${r.p50} ms p95 ${r.p95} ms max ${r.max} ms; guest dropped ${r.dropped} of ${r.dropped + r.received} messages`);
  await ev(B, () => { __tw.net.on('presence', (i) => { if (i.p && typeof i.p.probe === 'number') __tw.net.setPresence({ echo: i.p.probe }); }); });
  const rtt = await ev(A, async () => {
    const out = [];
    for (let k = 1; k <= 12; k++) {
      const t = performance.now(); __tw.net.setPresence({ probe: k });
      await new Promise((res) => { const off = __tw.net.on('presence', (i) => { if (i.p && i.p.echo === k) { off(); res(); } }); });
      out.push(performance.now() - t);
    }
    out.sort((a, b) => a - b); return Math.round(out[6]);
  });
  const clk = await ev(B, () => ({ off: __tw.net.clockOffset, rtt: __tw.net.rtt }));
  ok('round trip and clock under lag', rtt > 400 && Math.abs(clk.off) < 60, `presence round trip median ${rtt} ms; guest clock offset ${clk.off} ms, rtt estimate ${clk.rtt} ms`);
  await A.close(); await B.close();
}

if (parts.includes('race')) {
  // two hosts on the same code at the same moment: lowest peer id keeps it, the other is told
  const A = await open('play=1&net=local', 'RA'), B = await open('play=1&net=local', 'RB');
  const [ra, rb] = await Promise.all([ev(A, () => __tw.net.host({ name: 'Ana', _code: 'K7QF' })), ev(B, () => __tw.net.host({ name: 'Bo', _code: 'K7QF' }))]);
  await sleep(1500);
  const sa = await ev(A, () => ({ peer: __tw.net.selfPeer, mode: __tw.net.mode, st: __ev.filter((x) => x.e === 'status').map((x) => x.x) }));
  const sb = await ev(B, () => ({ peer: __tw.net.selfPeer, mode: __tw.net.mode, st: __ev.filter((x) => x.e === 'status').map((x) => x.x) }));
  const sameCode = ra.code === rb.code;
  if (sameCode) {
    // probes overlapped: both became host on K7QF, the lowest peer id keeps it
    const winner = sa.peer < sb.peer ? sa : sb, loser = sa.peer < sb.peer ? sb : sa;
    ok('same-code race: lowest peer id keeps hosting, the other is told', ra.ok && rb.ok && winner.mode === 'host' && loser.mode === 'solo' && loser.st.some((s) => /Another game started with code K7QF/.test(s)),
      `winner ${winner.peer} ${winner.mode}, loser ${loser.peer} ${loser.mode}: ${JSON.stringify(loser.st)}`);
  } else {
    // one probe finished first: the other saw a host on K7QF and took a new code
    ok('same-code race: the later host saw the code taken and took another', ra.ok && rb.ok && sa.mode === 'host' && sb.mode === 'host' && [ra.code, rb.code].includes('K7QF'), `codes ${ra.code} and ${rb.code}`);
  }
  // a later host asking for a taken code gets a different one
  const C = await open('play=1&net=local', 'RC');
  const r2 = await ev(C, () => __tw.net.host({ name: 'Cy', _code: 'K7QF' }));
  ok('a code already in use is not reused', r2.ok && r2.code !== 'K7QF', JSON.stringify(r2));
  await C.close();
  await A.close(); await B.close();
}

if (parts.includes('evil')) {
  // a hostile page in the room: bad names, huge numbers, fake world, bogus requests
  const A = await open('play=1&net=local', 'VA');
  const h = await ev(A, () => __tw.net.host({ name: 'Ana', pal: 'coral' }));
  await ev(A, () => { window.__got = []; __tw.net.onRequest((peer, req) => __got.push(req)); });
  const V = await open('play=1&net=local', 'VV');
  await ev(V, async (c) => {
    const { createTransport } = await import('./net-transport.js');
    const t = await createTransport({ kind: 'local' });
    const r = await t.join('tw-' + c.toLowerCase());
    await r.presence({ v: 1, role: 'guest', name: '<img src=x onerror=alert(1)>' + 'x'.repeat(40), pal: 'evil', sent: 'soon',
      pl: { x: 1e300, z: -1e12, f: 'NaN', a: { deep: { deeper: { deepest: { more: { bottom: 1 } } } } } },
      w: { ack: [['someone', 999]], boat: { x: 5 } }, req: [{ id: 1, k: 'seat', seat: 'helm', extra: { nested: true } }, { id: 1, k: 'seat' }, { id: 2.5, k: 'x' }, { id: 3, k: 'bad kind!' }, { id: 4, k: 'leaveSeat', note: 'y'.repeat(300) }] });
    window.__evilRoom = r;
  }, h.code);
  await sleep(1200);
  const seen = await ev(A, () => { const p = __tw.net.peers()[0]; return p && { name: p.name, pal: p.pal, x: p.p.pl.x, z: p.p.pl.z, f: p.p.pl.f, w: p.p.w, depth: JSON.stringify(p.p.pl.a), reqs: __got }; });
  ok('hostile presence is cleaned: name cut to 16, palette defaulted, numbers clamped, world dropped, requests validated',
    seen && seen.name.length <= 16 && seen.pal === 'islander' && seen.x === 1e6 && seen.z === -1e6 && seen.w === undefined && seen.reqs.length === 2 && seen.reqs[0].extra === undefined && seen.reqs[1].note.length === 64,
    JSON.stringify(seen));
  // the lobby shows the name as text, never HTML
  await ev(A, () => { __tw.lobby.open('pause'); });
  const injected = await ev(A, () => !!document.querySelector('.twl img'));
  ok('names are shown as text in the lobby', !injected, '');
  await ev(A, () => __tw.lobby.close());
  // a presence over 4 KiB is refused by the transport (like the room) and reported once, not thrown
  const big = await ev(V, async () => { try { await __evilRoom.presence({ junk: 'z'.repeat(1000), junk2: 'z'.repeat(1000), junk3: 'z'.repeat(1000), junk4: 'z'.repeat(1000), junk5: 'z'.repeat(200) }); return 'accepted'; } catch (e) { return e.code + ': ' + e.message; } });
  const badKey = await ev(V, async () => { try { await __evilRoom.presence({ seats: { '9abc': 'helm' } }); return 'accepted'; } catch (e) { return e.code + ': ' + e.message; } });
  ok('fake room enforces the 4 KiB limit and identifier keys', /invalid_argument/.test(big) && /invalid_argument/.test(badKey), `${big} | ${badKey}`);
  await A.close(); await V.close();
}

if (parts.includes('shots')) {
  const vp = { width: 1280, height: 720 };
  const A = await open('net=local', 'SA', vp);   // title screen
  const shot = async (p, name) => { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: OUT + name + '.png' }); };
  await shot(A, '01-title-menu');
  await A.click('text=Play with friends');
  await A.waitForSelector('.twl.on [data-act="to-host"]');
  await shot(A, '02-start');
  await A.click('[data-act="to-host"]');
  await A.fill('#twlName', 'Ana');
  await A.click('[data-pal="coral"]');
  await shot(A, '03-host-setup');
  await A.click('[data-act="host"]');
  await A.waitForSelector('.twl-code');
  const code = (await A.textContent('.twl-code')).trim();
  const B = await open('net=local', 'SB', vp);
  await B.click('text=Play with friends');
  await B.click('[data-act="to-join"]');
  await B.fill('#twlCode', 'zzzz');
  await B.fill('#twlName', 'Ben');
  await B.click('[data-pal="moss"]');
  await B.click('[data-act="join"]');
  await shot(B, '04-join-looking');
  await B.waitForSelector('.twl-msg:not(:empty)', { timeout: 15000 });
  await shot(B, '05-join-wrong-code');
  await B.fill('#twlCode', code.toLowerCase());
  await B.click('[data-act="join"]');
  await B.waitForFunction(() => !document.querySelector('.twl.on'), null, { timeout: 15000 });
  const C = await open('net=local&play=1', 'SC', vp);
  await C.evaluate((c) => __tw.net.join(c, { name: 'Cat', pal: 'dusk' }), code);
  await sleep(800);
  await shot(A, '06-host-code-with-players');
  await A.click('[data-act="play"]');
  await sleep(400);
  await shot(A, '07-in-game-player-list');
  await shot(B, '08-guest-in-game');
  await B.keyboard.press('Escape');
  await B.waitForSelector('.twm.on');
  await shot(B, '09-pause-menu-with-entry');
  await B.click('text=Play with friends');
  await shot(B, '10-guest-session');
  await B.click('[data-act="play"]');
  // host leaves -> guest toast
  await A.evaluate(() => __tw.net.leave());
  await B.waitForFunction(() => __ev.some((x) => x.e === 'hostLeft'), null, { timeout: 15000 });
  await shot(B, '11-host-left-toast');
  // typing in the lobby does not reach the game or the bag (I, Tab, WASD)
  await B.keyboard.press('Escape'); await B.waitForSelector('.twm.on'); await B.click('text=Play with friends'); await B.click('[data-act="to-join"]');
  await B.click('#twlName'); await B.fill('#twlName', ''); await B.keyboard.type('Wild Iris', { delay: 20 });
  const typed = await B.evaluate(() => ({ v: document.querySelector('#twlName').value, bag: __tw.inv.isOpen ?? null, keys: [...__tw.keys] }));
  ok('typing a name with W, I, S and space reaches the input only', typed.v === 'Wild Iris' && !typed.bag && typed.keys.length === 0, JSON.stringify(typed));
  // unavailable screen: no transport
  const U = await open('', 'SU', vp);
  await U.click('text=Play with friends');
  await U.waitForSelector('.twl.on');
  await U.waitForFunction(() => document.querySelector('.twl-col').textContent.includes('published demo'), null, { timeout: 15000 });
  await shot(U, '12-unavailable');
  ok('unavailable explanation shown without a transport', await U.evaluate(() => document.querySelector('.twl-col').textContent.includes('published demo')), '');
  for (const p of [A, B, C, U]) await p.close();
}

console.log(errors.length ? 'CONSOLE:\n' + errors.slice(0, 30).join('\n') : 'zero console errors or warnings');
console.log(`${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close();
