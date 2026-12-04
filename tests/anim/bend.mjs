// Natural animal movement: the bodies really change shape. Runs the species shader in tests/anim/strip.html (no game around
// it), reads the silhouette back and checks the centreline. Run: node tests/anim/bend.mjs   (no server, no routing hook needed)
import { openStrip } from './shots.mjs';
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) fails++; };
const range = (a) => Math.max(...a) - Math.min(...a);
const seg = (dev, a, b) => dev.slice(a, b).filter((v) => v != null);
const spread = (devs, a, b) => {   // largest swing of the band mean over the given frames
  const m = devs.map((d) => { const s = seg(d, a, b); return s.reduce((x, y) => x + y, 0) / s.length; }); return range(m);
};
const gate = (ph) => { const g = Math.sin(ph * 0.21 + 1.7 * Math.sin(ph * 0.083)); const t = Math.min(1, Math.max(0, (g + 0.4) / 0.8)); return t * t * (3 - 2 * t); };   // the shader's smoothstep

const side = await openStrip('ids=muttonsnapper&frames=1&w=480&h=240');
const top = await openStrip('ids=muttonsnapper&frames=1&w=480&h=240&view=top');
const sideV = await openStrip('ids=muttonsnapper&frames=1&w=480&h=240&view=side');
const m = (pg, id, phases, o) => pg.page.evaluate(([id, phases, o]) => window.__anim.measure(id, phases, o), [id, phases, o]);
const PH = [0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, 5.6];

// 1. every swimmer's body shape changes over a stroke (silhouette centreline moves; pixels differ)
for (const [id, pg, label] of [['muttonsnapper', top, 'reef fish'], ['emperorangel', top, 'disc fish'], ['barracuda', top, 'elongate fish'], ['tuna', top, 'tuna'],
  ['sardine', top, 'sardine'], ['blacktip', top, 'shark'], ['tigershark', top, 'tiger shark'], ['moray', top, 'eel'],
  ['dolphin', side, 'dolphin (side view)'], ['humpback', side, 'whale (side view)'], ['manta', sideV, 'manta (side view)'], ['turtle', sideV, 'turtle (side view)']]) {
  let r; try { r = await m(pg, id, PH, { amp: 1 }); } catch (e) { ok(`${label}: ${id} renders`, false, e.message); continue; }
  const L = (await pg.page.evaluate((id) => window.__anim.sp(id), id)).length;
  const devs = r.map((x) => x.dev), swing = Math.max(...devs[0].map((_, k) => range(devs.map((d) => d[k]).filter((v) => v != null)))), px = range(r.map((x) => x.px));
  ok(`${label} (${id}) changes shape over a stroke`, swing > 0.025 * L || px > 0.01 * r[0].px, `centreline swing ${(swing / L * 100).toFixed(1)}% of length, pixel count varies ${(px / r[0].px * 100).toFixed(1)}%`);
}

// 2. amplitude grows toward the tail (lateral swimmers): the tail third swings far more than the head third
for (const id of ['muttonsnapper', 'barracuda', 'blacktip', 'tuna']) {
  const r = await m(top, id, PH, { amp: 1 }), devs = r.map((x) => x.dev), head = spread(devs, 14, 22), tail = spread(devs, 0, 7);
  // (nose is on the right, so the high bands are the head)
  ok(`${id}: tail swings more than head`, tail > 2.5 * head, `tail ${tail.toFixed(3)} m, head ${head.toFixed(3)} m`);
}

// 3. burst and glide: at a phase where the gate is open the tail swings far more than where it coasts; steady cruisers do not change
{
  let hi = 0, lo = 0, bh = -1, bl = 2; for (let p = 0; p < 400; p += 0.1) { const g = gate(p); if (g > bh) { bh = g; hi = p; } if (g < bl) { bl = g; lo = p; } }
  const beat = (id, p0) => m(top, id, Array.from({ length: 8 }, (_, i) => p0 + i * 0.785), { amp: 1 }).then((r) => spread(r.map((x) => x.dev), 0, 5));
  const a = await beat('muttonsnapper', hi), b = await beat('muttonsnapper', lo);
  ok('snapper bursts and glides', a > 1.6 * b, `tail swing in a burst ${a.toFixed(3)} m, coasting ${b.toFixed(3)} m (phase ${hi.toFixed(1)} vs ${lo.toFixed(1)})`);
  const c = await beat('tuna', hi), d = await beat('tuna', lo);
  ok('tuna beats steadily', Math.abs(c - d) < 0.15 * Math.max(c, d), `${c.toFixed(3)} m vs ${d.toFixed(3)} m`);
}

// 4. turns bend the body: the tail swings to the side of the turn, both ways, in proportion; the head end barely moves
for (const id of ['muttonsnapper', 'blacktip', 'dolphin', 'humpback', 'manta']) {
  const r = await m(top, id, [0, 0, 0], { amp: 0, bend: 0 }), p = await m(top, id, [0], { amp: 0, bend: 1 }), q = await m(top, id, [0], { amp: 0, bend: -1 }), h = await m(top, id, [0], { amp: 0, bend: 0.5 });
  const L = (await top.page.evaluate((id) => window.__anim.sp(id), id)).length;
  const tail = (x) => seg(x.dev, 0, 4).reduce((a, b) => a + b, 0) / 4, base = tail(r[0]);
  const dp = tail(p[0]) - base, dq = tail(q[0]) - base, dh = tail(h[0]) - base;
  // dolphins and whales bend sideways while their wave is vertical: their top-view centreline shows it
  ok(`${id}: turn bend curves the tail both ways`, dp > 0.025 * L && dq < -0.025 * L && Math.abs(dp + dq) < 0.25 * dp && dh > 0.3 * dp && dh < 0.7 * dp,
    `tail offset +1: ${(dp / L * 100).toFixed(1)}%, -1: ${(dq / L * 100).toFixed(1)}%, +0.5: ${(dh / L * 100).toFixed(1)}% of length`);
}
for (const x of [side, top, sideV]) { if (x.errors.length) { console.log('console errors:', x.errors.join(' | ')); fails++; } await x.browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
