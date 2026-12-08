// Life-system animals (sealife.js) inside the player's hull, measured at their scripts' own poses (avoid off), with the
// reason: which group mode put them there, how fast the boat was going, where the group's home was relative to her.
//   node --import ./tests/zone/on-index.mjs tests/avoid/lifehull.mjs [scenes] [secs]
// Scenes: anchored (boat at anchor in the open, pods roaming), bow (under way at 4.5 m/s), sail (under way at 5 m/s, turning).
import { open } from './lib.mjs';
const want = (process.argv[2] || 'anchored,bow,sail').split(','), secs = +(process.argv[3] || 90);
const h = await open('play=1&hour=10&mute=1&noavoid=1');
await h.page.evaluate(async () => {
  const { TIERS } = await import('/shipyard.js');
  window.__lh = (acc, verbose) => {
    const T = __tw, b = T.boat, hs = b.hullShape, tier = T.yard?.shown?.tier | 0, dr = TIERS[tier].draught, fx = Math.sin(b.heading), fz = Math.cos(b.heading);
    if (!hs) return;
    const bow = hs.c + hs.a, stern = hs.a - hs.c, mid = (bow - stern) / 2, hl = (bow + stern) / 2;
    const toB = (x, z) => { const dx = x - b.position.x, dz = z - b.position.z; return [dx * fz - dz * fx, dx * fx + dz * fz]; };   // [lateral, along]
    const pen = (x, y, z, r) => {   // depth of a sphere into the hull (as tests/avoid/scan.js measures her); <0 clear
      const [lx, lz] = toB(x, z), uu = Math.abs((lz - mid) / hl), hbz = uu >= 1 ? 0.15 : hs.b * Math.sqrt(Math.max(1 - uu * uu, 0.02));
      const ex = Math.abs(lx) - hbz, ez = Math.max(-stern - lz, lz - bow), ey = Math.max(-dr - y, y - 1.0), o = Math.hypot(Math.max(ex, 0), Math.max(ey, 0), Math.max(ez, 0));
      return r - (o > 0 ? o : Math.max(ex, ey, ez));
    };
    acc.frames = (acc.frames || 0) + 1;
    if (Math.abs(b.speed) > 2) for (const pop of T.life.populations) { if (!pop.awake || !pop.mesh || pop.B.kind !== 'pod') continue;   // bow riders: how far ahead of her stem
      for (const g of pop.groups) { if (g.mode !== 'bow') continue; for (let i = g.i0; i < g.i1; i++) { if (pop.gone[i] > 0) continue; const [lx, lz] = toB(pop.p[i * 3], pop.p[i * 3 + 2]); if (Math.abs(lx) < 12 && lz > -stern && lz < bow + 40) (acc.ahead ??= []).push(+(lz - bow).toFixed(1)); } } }
    for (const pop of T.life.populations) {
      if (!pop.awake || !pop.mesh || pop.sp.length < 0.7) continue;
      for (let gi = 0; gi < pop.groups.length; gi++) { const g = pop.groups[gi];
        for (let i = g.i0; i < g.i1; i++) { if (pop.gone[i] > 0) continue;
          // the body as drawn: the model's capsule (bounding box, as tests/avoid/scan.js reads it) along the heading and pitch
          const k = i * 3, sc = pop.scale[i], C = pop.capsule(), r = C.r * sc, hh = C.h * sc, cp = Math.cos(pop.pitch[i]), ux = Math.sin(pop.yaw[i]) * cp, uy = Math.sin(pop.pitch[i]), uz = Math.cos(pop.yaw[i]) * cp;
          let worst = -1; for (let s = -4; s <= 4; s++) { const q = C.cz * sc + s / 4 * hh; worst = Math.max(worst, pen(pop.p[k] + ux * q, pop.p[k + 1] + C.cy * sc + uy * q, pop.p[k + 2] + uz * q, r)); }
          if (worst <= 0.02) continue;
          const key = pop.sp.id + ' ' + (pop.B.kind === 'pod' ? g.mode : pop.B.kind) + (T.life.__F ? '' : '');
          const c = acc[key] ??= { frames: 0, worst: 0, ex: '' }; c.frames++;
          if (worst > c.worst) { const [hx, hz] = toB(g.hx, g.hz), [mx, mz] = toB(pop.p[k], pop.p[k + 2]), [px, pz] = toB(T.player.position.x, T.player.position.z);
            c.worst = worst; c.ex = `pen ${worst.toFixed(2)} m, boat speed ${b.speed.toFixed(1)}, member (lat ${mx.toFixed(1)}, along ${mz.toFixed(1)}, y ${pop.p[k + 1].toFixed(1)}), home (lat ${hx.toFixed(1)}, along ${hz.toFixed(1)}), player (lat ${px.toFixed(1)}, along ${pz.toFixed(1)}), bow ${bow.toFixed(1)} stern ${stern.toFixed(1)} beam ${hs.b.toFixed(1)} dr ${dr}`; }
        } }
    }
  };
});
let seedN = 100;
async function anchorAt(x, z, depth, tier = 3, heading = 0.6) {
  await h.seed(seedN++);
  const w = await h.findWater(x, z, depth, 500);
  await h.page.evaluate(([w, tier, heading]) => { const T = __tw; T.yard.preview({ tier, owned: [0, 1, 2, 3] }); T.encounters.stop(); T.sharks.debug.clear();
    T.boat.position.set(w.x, 0, w.z); T.boat.heading = heading; T.boat.speed = 0; T.player.setMode('helm'); T.advance(1); T.boat.setAnchor(true); T.advance(6); }, [w, tier, heading]);
}
const runScene = (secs, hook) => h.page.evaluate(([secs, hook]) => { const f = hook ? new Function('return ' + hook)() : null, acc = {}; __tw.life.resetHullSlides?.(); for (let i = 0; i < secs * 30; i++) { if (f) f(i); __tw.advance(1 / 30); __lh(acc); } acc.slides = __tw.life.hullSlides ?? null; return acc; }, [secs, hook]);
const report = (name, acc) => { const rows = Object.entries(acc).filter(([k]) => !['frames', 'ahead', 'slides'].includes(k));
  const ah = (acc.ahead || []).sort((a, b) => a - b), q = (f) => ah.length ? ah[Math.floor(f * (ah.length - 1))].toFixed(1) : '-';
  console.log(`\n   bow riders ahead of her stem (m): ${ah.length} member-frames, min ${q(0)}, 10% ${q(0.1)}, median ${q(0.5)}, 90% ${q(0.9)}` + (acc.slides ? `;  bodies slid out of her (script's last resort): ${acc.slides.n}, longest ${acc.slides.max.toFixed(2)} m` : '')); const tot = rows.reduce((s, [, v]) => s + v.frames, 0);
  console.log(`\n== ${name}: ${acc.frames} frames, animal-frames inside the hull (>2 cm) ${tot}`); for (const [k, v] of rows.sort((a, b) => b[1].frames - a[1].frames)) console.log(`  ${k.padEnd(28)} ${String(v.frames).padStart(5)}  worst ${v.ex}`); return tot; };
let total = 0;
for (const tier of [3, 1]) {
  if (want.includes('anchored')) for (const [x, z] of [[-200, 600], [900, 2050]]) { await anchorAt(x, z, 24, tier); total += report(`anchored tier ${tier} near ${x},${z}`, await runScene(secs)); }
  if (want.includes('bow')) for (const [x, z] of [[-200, 600], [900, 2050]]) { await anchorAt(x, z, 24, tier); await h.page.evaluate(() => { __tw.boat.setAnchor(false); __tw.advance(0.5); }); total += report(`bow 4.5 m/s tier ${tier} near ${x},${z}`, await runScene(secs, '(i) => { __tw.boat.speed = 4.5; }')); }
  if (want.includes('sail')) for (const [x, z] of [[-200, 600], [900, 2050]]) { await anchorAt(x, z, 24, tier); await h.page.evaluate(() => { __tw.boat.setAnchor(false); __tw.advance(0.5); }); total += report(`sail 5 m/s turning tier ${tier} near ${x},${z}`, await runScene(secs, '(i) => { const T = __tw; T.boat.speed = 5; T.boat.heading += 0.25 / 30 * Math.sin(i / 30 * 0.2); if (i % 900 === 450) T.boat.speed = 1; }')); }
}
console.log(`\nTOTAL animal-frames inside the hull: ${total}   console errors: ${h.errors.length ? h.errors.slice(0, 3) : 'none'}`);
console.log(total === 0 && !h.errors.length ? 'ALL PASS' : 'FAIL: life animals drawn inside the hull by their own scripts');
process.exitCode = total === 0 && !h.errors.length ? 0 : 1;
await h.close();
