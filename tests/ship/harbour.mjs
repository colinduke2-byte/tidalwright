// The real page in Gullhaven harbour: the quay, a moored boat and the harbour tow, with the helm's own keys (A and D). One browser start:
//   node --import ./tests/zone/on-index.mjs tests/ship/harbour.mjs
// 1. The sloop sails into the quay nose on and at 45 degrees: she stops at it, never goes through, and gets clear on the helm alone.
// 2. She sails into a boat on her mooring: a touch, she stays out of her, and gets clear.
// 3. What the contact checks and the other boats' ride cost there, on the CPU.
// 4. The barque calls the tow: the tug takes her, rides the swell and lets go.
import { open } from '../dive/harness.mjs';
let fails = 0; const ok = (name, c, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&hour=11&yard=0&mute=1', { width: 320, height: 180 });
const G = await h.ev(() => { const T = __tw, L = (T.world.islands || []).filter((r) => r.id === 'cliffs').map((r) => ({ id: r.id, x: r.x, z: r.z })); return { L, n: T.docking.debug.list.length }; });
console.log(JSON.stringify(G));
const T0 = Date.now(); await h.ev(() => { const T = __tw, g = T.world.islands.find((r) => r.id === 'cliffs'); T.player.setMode('helm'); T.boat.position.set(g.x + 330, 0, g.z + 330); T.boat.speed = 0; });
await h.adv(0.2);
// The parts that sail her, called as the page calls them, without the rest of the world (software GL and a whole step are too slow for minutes of sailing)
await h.ev(async () => { const T = __tw, { SHARED } = await import('/shared.js'); let t = T.clock.t; window.__sail = (h) => { t += h; T.clock.t = t; SHARED.time.value = t; T.ocean.update(t, T.boat.position); T.pressed.clear(); T.crew.update(h, t, { keys: T.keys, pressed: T.pressed }); T.tow.update(h, t); T.damage.update(h, t); T.docking.update(h, t, T.keys); }; });
for (let k = 0; k < 60; k++) { const s = await h.ev(() => { const T = __tw; for (let i = 0; i < 12; i++) { T.frameBudget.begin(120); T.town.update(1 / 30, T.clock.t); } return [T.town.moored ? T.town.moored.length : -1, T.docking.debug.list.length]; }); if (k % 10 === 0) console.log(((Date.now() - T0) / 1000).toFixed(0) + ' s', JSON.stringify(s)); if (s[0] > 0 && s[1] > 3) break; }
await h.ev(() => { __tw.boat.position.set(-1543, 0, -3110); });
for (let k = 0; k < 60; k++) { const n = await h.ev(() => { const T = __tw; for (let i = 0; i < 8; i++) { T.frameBudget.begin(200); T.town.update(1 / 30, T.clock.t); } return [T.town.stats.built, T.town.moored ? T.town.moored.length : -1]; }); if (k % 10 === 0) console.log(((Date.now() - T0) / 1000).toFixed(0) + ' s built', JSON.stringify(n)); if (n[1] > 0) break; }
await h.adv(0.1);
for (let k = 0; k < 16; k++) { await h.adv(0.2); if (await h.ev(() => __tw.docking.debug.list.some((b) => /^gull/.test(b.id)))) break; }
const B = await h.ev(() => ({ moored: (__tw.town.moored || []).map((b) => [b.id, +b.x.toFixed(1), +b.z.toFixed(1), +b.len.toFixed(1)]), list: __tw.docking.debug.list.map((b) => [b.id, +b.ox?.toFixed(1), +b.oz?.toFixed(1), +b.nx?.toFixed(2), +b.nz?.toFixed(2), +(b.len || 0).toFixed(1)]) }));
console.log(JSON.stringify(B).slice(0, 1500));
/** Sail her at (x, z) from out along (nx, nz) at an angle, then get her clear with A and D. clear: metres from the face plane (or from the point). */
const sail = (o) => h.ev((o) => {
  const T = __tw, b = T.boat, st = b.debug.st, w = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), nor = Math.atan2(o.nx, o.nz), a = nor + Math.PI + o.turn, bow = b.debug.model.geom.bow || 3.6, wd = T.ocean.windAt(T.state.g.time || 0).dir;
  if (T.docking.moored) { T.player.setMode('helm'); T.docking.castOff(); for (let k = 0; k < 80; k++) __sail(1 / 20); }
  T.player.setMode('helm'); if (b.anchorState !== 'up') b.restoreRig({ anchor: 0 }); b.position.set(o.x - Math.sin(a) * (bow + 6), 0, o.z - Math.cos(a) * (bow + 6)); b.heading = a; b.speed = 3; st.lee = st.yawRate = 0; st.wallNear = 0; T.keys.clear();
  const h0 = T.damage.lastTouch; let touch = 0, inn = 0, s = 0, far = 0, through = 0; const said = [];
  for (let k = 0; k < 900; k++) {
    if (!touch) { b.speed = Math.max(b.speed, 2.6); b.heading = a; }
    else { let best = 9, g = 0; for (let i = 0; i < 48; i++) { const q = i * Math.PI / 24; if (Math.cos(q - nor) < 0.3 || Math.abs(w(wd + Math.PI - q)) < 1.1) continue; const e = Math.abs(w(q - b.heading)); if (e < best) { best = e; g = q; } }
      const e = w(g - b.heading); T.keys.clear(); if (Math.abs(e) > 0.12) T.keys.add(e > 0 ? 'KeyA' : 'KeyD'); }
    __sail(1 / 20); const dx = b.position.x - o.x, dz = b.position.z - o.z, tipx = b.position.x + Math.sin(b.heading) * bow - o.x, tipz = b.position.z + Math.cos(b.heading) * bow - o.z, out = o.r ? Math.hypot(tipx, tipz) - o.r : tipx * o.nx + tipz * o.nz, mid = o.r ? Math.hypot(dx, dz) - o.r : dx * o.nx + dz * o.nz;
    inn = Math.min(inn, out); if (mid < 0) through++;
    if (!touch && (o.r ? T.damage.lastTouch !== h0 : st.wallNear > 1.8)) touch = k + 1; if (touch) { s = (k - touch) / 20; if (Math.min(out, mid) > 3 && b.speed > 0.6 && ++far > 20) break; }
  }
  T.keys.clear(); return { at: [+o.x.toFixed(1), +o.z.toFixed(1)], boats: T.damage.lastTouch !== h0, touch: !!touch, s: +s.toFixed(1), inn: +inn.toFixed(2), through, v: +b.speed.toFixed(2), hit: T.damage.lastHit && T.damage.lastHit.text, wear: T.yard.wear(0) };
}, o);
const q = B.list.filter((b) => /quay|town|gull/i.test(b[0])).sort((a, b) => b[5] - a[5])[0];
if (q) { const face = await h.ev((id) => { const b = __tw.docking.debug.list.find((x) => x.id === id), m = ((b.a0 ?? 0) + (b.a1 ?? b.len ?? 10)) / 2; return { x: b.ox + b.ax * m, z: b.oz + b.az * m, nx: b.nx, nz: b.nz }; }, q[0]);
  for (const [n, turn] of [['nose on', 0], ['at 45 degrees', 0.78]]) { const r = await sail({ ...face, turn }); ok(`the quay (${q[0]}), ${n}: she stops at it and gets clear`, r.touch && r.inn > -1.2 && !r.through && r.s < 35, JSON.stringify(r)); } } else ok('a quay is there', false);
const m = B.moored[0]; if (m) { const c = await h.ev((id) => { const b = __tw.town.moored.find((x) => x.id === id), wd = __tw.ocean.windAt(0).dir; return { x: b.x, z: b.z, r: 1.2, nx: Math.sin(wd + 1.57), nz: Math.cos(wd + 1.57) }; }, m[0]); const r = await sail({ ...c, turn: 0 }); ok(`the moored boat ${m[0]}: she stops at her and gets clear`, r.touch && !r.through && r.s < 35, JSON.stringify(r)); } else ok('a moored boat is there', false);
await h.page.screenshot({ path: process.argv[2] || 'p3shots/harbour.png' }).catch(() => {});
if (!process.argv.includes('--notow')) {
  const c = await h.ev(() => { const T = __tw, D = T.damage, f = D.update, R = []; for (let k = 0; k < 400; k++) { const a = performance.now(); for (let i = 0; i < 20; i++) f.call(D, 1 / 120, (T.state.g.time || 0)); R.push((performance.now() - a) / 20); } R.sort((a, b) => a - b); return { damageMs: +R[200].toFixed(4), hulls: T.ocean.hulls.list.length, moored: T.town.moored.length }; });
  ok('the whole damage step with its contact checks, here, under 0.1 ms', c.damageMs < 0.1, JSON.stringify(c));
  const r = await h.ev(async (q) => {
    const T = __tw, B = T.boat, Y = await import('/shipyard.js'), tier = Y.tierOf('barque'); T.state.g.money = 1e6; T.yard.open({ x: 0, z: 0, r: 1e9, name: 'the yard' }); T.yard.close(); B.position.set(160, 0, -260); B.speed = 0; T.yard.buyTier(tier); T.yard.preview(null); T.advance(0.8); T.player.setMode('helm');
    const out = []; let first = null; const { dockHeads } = await import('/tow.js');
    for (const H of dockHeads(T.docking.debug.list)) for (const D of [430, 330, 250, 170]) for (const turn of [0, 0.5, -0.5]) { if (first) break; const a = Math.atan2(H.dx, H.dz) + turn;
      B.position.set(H.x + Math.sin(a) * D, 0, H.z + Math.cos(a) * D); B.heading = a + Math.PI + 0.4; B.speed = 0; if (B.anchorState !== 'up') B.restoreRig({ anchor: 0 }); __sail(1 / 20); const c = T.tow.call(); if (!T.tow.on) out[0] = c.text; else { first = `${H.name} ${D} ${turn}`; out.push(c.text); } }
    const y = [], p0 = B.position.clone(); let secs = 0; for (; secs < 400 && T.tow.on; secs++) { for (let i = 0; i < 20; i++) __sail(1 / 20); if (T.tow.tug) y.push(T.tow.tug.position.y); if (secs === 20) out.push('shot'); }
    return { out, first, secs, moved: +B.position.distanceTo(p0).toFixed(0), tugY: [Math.min(...y).toFixed(2), Math.max(...y).toFixed(2)], bad: y.some((v) => !Number.isFinite(v)), wear: T.yard.wear(tier).hull, anchor: B.anchorState, on: T.tow.on };
  }, q ? await h.ev((id) => { const b = __tw.docking.debug.list.find((x) => x.id === id); return { x: b.ox, z: b.oz, nx: b.nx, nz: b.nz }; }, q[0]) : { x: 0, z: 0, nx: 0, nz: 1 });
  ok('the tug takes the barque, rides the swell and lets go', r.first && !r.on && !r.bad && r.secs > 10 && r.tugY[1] - r.tugY[0] > 0.02 && Math.abs(r.tugY[1]) < 1.5, JSON.stringify(r));
}
console.log('errors', h.errors.length, h.errors.slice(0, 6).join(' | ').slice(0, 900)); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await h.browser.close(); process.exit(fails ? 1 : 0);
