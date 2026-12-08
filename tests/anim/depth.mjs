// Each ambient species swims at the depth its kind keeps: bottom dwellers (beh.above) close over the seabed, the rest inside
// their depth range where the water allows it. Reads the life system's own animals (the script positions).
//   node --import ./tests/zone/on-index.mjs tests/anim/depth.mjs [--hour=19.5] [--secs=20] [--all]
// Scenes: beside the boat at the dock (the user's report: a wobbegong swimming just under the surface), the home reef,
// the kelp forest, the cays flats. Per species: the median and highest height over the seabed, the median depth.
// FAIL when a bottom dweller's median height over the seabed is more than 0.8 m above where it should keep (beh.above, plus the
// body's own clearance), or when it spends over 10% of its time more than 1.5 m above that.
import { open } from '../dive/harness.mjs';
const args = process.argv.slice(2);
const HOUR = +((args.find((a) => a.startsWith('--hour=')) || '').slice(7)) || 19.5;
const SECS = +((args.find((a) => a.startsWith('--secs=')) || '').slice(7)) || 20;
const ALL = args.includes('--all');
const WANT = (args.find((a) => a.startsWith('--want=')) || '--want=wobbegong,zebrashark,leopardshark,hornshark').slice(7).split(',');   // put on the roster (alive budget) first, so they are seen
let fails = 0;
const BOTTOM = ['wobbegong', 'zebrashark', 'leopardshark', 'hornshark'];   // sharks that live on and just over the seabed
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const h = await open('index.html', `play=1&hour=${HOUR}&mute=1`, { width: 320, height: 200 });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
const SCENES = [
  ['dock', (T) => { const d = T.world.dock; return [d.x + 14, d.zend + 6, 'swim']; }],
  ['home reef', () => [-200, -300, 'dive']],
  ['kelp', () => [-4300, -1900 + 400, 'dive']],
  ['cays flats', () => [4300, -300 + 260, 'swim']],
];
const all = {};
for (const [name] of SCENES) {
  const r = await h.ev(([name, src, secs, WANT]) => {
    const T = __tw, f = eval(src), [x, z, mode] = f(T);
    for (const p of T.life.populations) if (WANT.includes(p.sp.id)) p.key = 9;
    __twTeleport(x, z, mode, mode === 'dive' ? -3 : null, 0, 0.1); T.life.reset?.(T.player.position); T.advance(6);
    const out = {};
    for (let k = 0; k < secs * 10; k++) {
      T.advance(0.1); if (mode === 'dive') T.player.breath = 1;
      for (const p of T.life.populations) {
        if (!p.awake || !p.mesh || !p.mesh.visible) continue;
        const o = out[p.sp.id] ??= { above: p.B.above ?? null, kind: p.B.kind, depth: p.sp.depth, halfH: p.halfH * (p.sp.show ?? 1), h: [], d: [] };
        for (const g of p.groups) { if (g.hidden) continue; for (let i = g.i0; i < g.i1; i++) { if (p.gone[i] > 0) continue;
          const px = p.p[i * 3], py = p.p[i * 3 + 1], pz = p.p[i * 3 + 2]; if (Math.hypot(px - T.player.position.x, pz - T.player.position.z) > 60) continue;
          const gy = T.world.groundAt(px, pz); o.h.push(py - gy); o.d.push(-py); } }
      }
    }
    return out;
  }, [name, SCENES.find((s) => s[0] === name)[1].toString(), SECS, WANT]);
  console.log(`\n== ${name} (hour ${HOUR}) ==`);
  for (const [id, o] of Object.entries(r)) {
    if (o.h.length < 20) continue;
    const s = [...o.h].sort((a, b) => a - b), med = s[s.length >> 1], hi = s[Math.floor(s.length * 0.95)], dm = [...o.d].sort((a, b) => a - b)[o.d.length >> 1];
    const line = `${id.padEnd(16)} ${o.kind.padEnd(7)} above ${o.above == null ? '-' : o.above}  over seabed median ${med.toFixed(2)} m, 95% ${hi.toFixed(2)} m; depth median ${dm.toFixed(1)} m (range ${o.depth.join('..')})`;
    if (o.above != null) {
      const keep = o.above + o.halfH, over = o.h.filter((v) => v > keep + 1.5).length / o.h.length;
      ok(`${name}: ${id} keeps near the seabed`, med < keep + 0.8 && over < 0.1, line + `, ${(over * 100).toFixed(0)}% of the time over ${(keep + 1.5).toFixed(1)} m`);
    } else if (BOTTOM.includes(id)) ok(`${name}: ${id} keeps near the seabed (a bottom shark)`, false, line + ' (no beh.above: it swims anywhere in its depth range)');
    else if (ALL) console.log('     ' + line);
    (all[id] ??= []).push(med);
  }
}
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
