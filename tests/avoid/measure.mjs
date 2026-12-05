// Overlap measurement for animals. Usage:
//   node --import ./tests/zone/on-index.mjs tests/avoid/measure.mjs [label] [scene,scene,...]
// Scenes: anchored-whale (the player's report: an anchored boat with a whale on its line), anchored-whaleshark, buoy-orbit (boat in
// the bell buoy whale shark's orbit), pod (whales and calf beside a diver), dolphins, mantas, sharks (several near a diver), school
// (bait ball and reef fish round a diver). Writes p4shots/avoid/<label>.json with the worst overlap per category and prints a table.
import { open, table, OUT } from './lib.mjs';
import { writeFileSync } from 'fs';
const label = process.argv[2] || 'run';
const want = (process.argv[3] || 'anchored-whale,anchored-whaleshark,buoy-orbit,pod,dolphins,dolphins-bow,sail-whale,mantas,sharks,school').split(',');
const h = await open(process.argv[4] === 'off' ? 'play=1&hour=10&mute=1&noavoid=1' : 'play=1&hour=10&mute=1');
const results = {};
const setup = (fn, arg) => h.page.evaluate(fn, arg);
// Put the player on the boat at the helm, boat of `tier`, anchored in about `depth` m of water near (x, z).
let seedN = 100;
async function anchorAt(x, z, depth, tier = 3, heading = 0.6) {
  await h.seed(seedN++);
  const w = await h.findWater(x, z, depth, 500);
  await setup(([w, tier, heading]) => {
    const T = __tw; T.yard.preview({ tier, owned: [0, 1, 2, 3] }); T.encounters.stop(); T.sharks.debug.clear();
    T.boat.position.set(w.x, 0, w.z); T.boat.heading = heading; T.boat.speed = 0; T.player.setMode('helm'); T.advance(1);
    T.boat.setAnchor(true); T.advance(6); T.cam.reset(heading + Math.PI, 0.15); T.cam.settle();
  }, [w, tier, heading]);
  return w;
}
// Move the (anchored) boat onto the line of the nearest animal that matches /name/, `ahead` metres in front of it, and set the anchor again.
const ONLINE = `(i, t) => { const T = __tw; if (i !== 1) return; const B = __avm.bodies(400).filter((b) => /__NAME__/.test(b.name) && b.L > __MINL__).sort((a, b) => b.L - a.L)[0]; if (!B) return;
  const dx = B.bx - B.ax, dz = B.bz - B.az, n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n;
  T.boat.restoreRig({ anchor: 0 }); T.boat.position.set(B.cx + ux * __AHEAD__, 0, B.cz + uz * __AHEAD__); T.boat.speed = 0; T.boat.heading = Math.atan2(uz, ux) + 1.2; T.boat.restoreRig({ anchor: 1 }); }`;
const online = (name, minL, ahead) => ONLINE.replaceAll('__NAME__', name).replaceAll('__MINL__', minL).replaceAll('__AHEAD__', ahead);
function mergeAcc(acc, a) {
  acc.frames = (acc.frames || 0) + a.frames; acc.maxN = Math.max(acc.maxN || 0, a.maxN); acc.cat ??= {};
  for (const [k, v] of Object.entries(a.cat)) { const c = acc.cat[k] ??= { pen: 0, frac: 0, frames: 0, info: '' }; c.frames += v.frames; c.frac = Math.max(c.frac, v.frac); if (v.pen > c.pen) { c.pen = v.pen; c.info = v.info; } }
}
// PAIRED=1 (avoid on): every scanned frame is also measured at the scripts' own poses (what avoid off would draw in this very
// frame), written to <label>-raw.json, so compare.mjs <label>-raw <label> is an exact before and after with no run-to-run noise.
const PAIRED = !!process.env.PAIRED && process.argv[4] !== 'off', rawRes = {};
if (PAIRED) await h.page.evaluate(() => { window.__avmPaired = true; });
const run = async (id, fn) => { if (!want.includes(id)) return; seedN = 100; await h.seed(7); const t0 = Date.now(); if (PAIRED) await h.page.evaluate(() => { window.__avmRaw = {}; }); const acc = await fn(); results[id] = acc; if (PAIRED) rawRes[id] = await h.page.evaluate(() => window.__avmRaw); table(id + `  [${((Date.now() - t0) / 1000).toFixed(0)} s]`, acc); };

await run('anchored-whale', async () => {
  const acc = {};
  const only = process.env.TRIAL ? process.env.TRIAL.split(',').map(Number) : null;
  for (const ahead of [45, 65, 85, 105]) {
    if (only && !only.includes(ahead)) { seedN++; continue; }   // the boat lies on the whale's line, so the whale reaches her in a different part of its script each time
    await anchorAt(-200, 600, 24);
    await setup(() => { __tw.encounters.force('whale'); });
    const a = await h.measure(55, online('humpback', 8, ahead), { every: 2, trace: process.env.TRACE ? `(s, t) => { const k = (s.cat['whale-chain'] && s.cat['whale-chain'].pen > 0.02) ? s.cat['whale-chain'] : s.cat['whale-boat']; if (!k || k.pen < 0.02) return null; const W = __avm.bodies(300).filter((b) => /humpback/.test(b.name)); const bb = __tw.boat.position; return t.toFixed(1) + ' pen ' + k.pen.toFixed(2) + ' ' + W.map((q) => [q.name.slice(8), (q.cx - bb.x).toFixed(1), q.cy.toFixed(1), (q.cz - bb.z).toFixed(1), q.L.toFixed(0)].join(',')).join(' ; ') + ' | ' + JSON.stringify(__tw.avoid.peek(/humpback/).map((p) => p.off.map((v) => +v.toFixed(1)))) + ' boat ' + bb.x.toFixed(0) + ',' + bb.z.toFixed(0) + ' hdg ' + __tw.boat.heading.toFixed(2); }` : null }); mergeAcc(acc, a); if (a.trace?.length) console.log(a.trace.join('\n'));
    console.log(`  trial ahead ${ahead} m: ` + ['whale-boat', 'whale-chain', 'whale-big', 'big-boat', 'fish-whale'].map((k) => k + ' ' + (a.cat[k]?.pen ?? 0).toFixed(2)).join('  '));
  }
  return acc;
});
await run('anchored-whaleshark', async () => {
  const acc = {};
  const only = process.env.TRIAL ? process.env.TRIAL.split(',').map(Number) : null;
  for (const ahead of [30, 45, 60]) {
    if (only && !only.includes(ahead)) { seedN++; continue; }
    await anchorAt(-200, 600, 24);
    await setup(() => { __tw.encounters.force('whaleshark'); });
    { const a = await h.measure(60, online('whaleshark', 4, ahead), { every: 2, trace: process.env.TRACE ? `(s, t) => { const k = s.cat['whale-whale']; if (!k || k.pen < 0.02 || t % 2 > 0.1) return null; const W = __avm.bodies(300).filter((b) => b.cls === "whale" && /sealife/.test(b.name)); return t.toFixed(1) + ' pen ' + k.pen.toFixed(2) + ' ' + W.map((q) => [q.name.slice(8), q.cx.toFixed(0), q.cy.toFixed(1), q.cz.toFixed(0), q.L.toFixed(0)].join(',')).join(' ; ') + ' | ' + JSON.stringify(__tw.avoid.peek(/sealife-(spermwhale|graywhale|humpback|orca|bluewhale|fin|minke|sei)/).map((p) => p.off.map((v) => +v.toFixed(1)))) + ' ' + JSON.stringify(__tw.avoid.bigs(/graywhale/)); }` : null }); if (a.trace?.length) console.log(a.trace.join('\n')); mergeAcc(acc, a); console.log(`  trial ahead ${ahead} m: ` + ['whale-boat', 'whale-chain', 'whale-whale', 'big-boat', 'fish-whale'].map((k) => k + ' ' + (a.cat[k]?.pen ?? 0).toFixed(2)).join('  ')); }
  }
  return acc;
});
await run('buoy-orbit', async () => {
  await anchorAt(900, 2050, 24);   // the Mareth bell buoy: a whale shark orbits it at 26 to 34 m
  await setup(() => { __tw.boat.setAnchor(false); __tw.advance(0.2); });
  // the boat is put once on the whale shark's line (50 m ahead of it along its heading), then she lies at anchor while it orbits
  return h.measure(100, `(i) => { if (i !== 2) return; const T = __tw, B = __avm.bodies(500).find((b) => /whaleshark/.test(b.name)); if (!B) return; const dx = B.bx - B.ax, dz = B.bz - B.az, n = Math.hypot(dx, dz) || 1;
    T.boat.restoreRig({ anchor: 0 }); T.boat.position.set(B.cx + dx / n * 50, 0, B.cz + dz / n * 50); T.boat.speed = 0; T.boat.restoreRig({ anchor: 1 }); }`, { every: 2 });
});
await run('pod', async () => {
  const w = await h.findWater(-200, 600, 40, 500);
  await setup((w) => { const T = __tw; T.encounters.stop(); T.player.setMode('swim'); T.player.setMode('dive', { x: w.x, z: w.z, y: -6 }); T.encounters.force('whale'); T.advance(1); }, w);
  return h.measure(90);
});
await run('dolphins', async () => {
  await anchorAt(-200, 600, 24);
  await setup(() => { __tw.encounters.force('dolphins'); });
  return h.measure(60);
});
await run('dolphins-bow', async () => {   // the boat under way (held at 4.5 m/s), a pod riding her bow wave: the real hull, dolphins just outside the stem
  await anchorAt(-200, 600, 24);
  await setup(() => { const T = __tw; T.boat.setAnchor(false); T.advance(0.5); T.encounters.force('dolphins'); });
  return h.measure(50, `(i) => { __tw.boat.speed = 4.5; }`);
});
await run('sail-whale', async () => {   // the player's boat under way at 5 m/s straight at a humpback and calf (a moving hull, not an anchored one)
  const acc = {};
  for (const ahead of [120, 170]) {
    await anchorAt(-200, 600, 24);
    await setup(() => { const T = __tw; T.boat.setAnchor(false); T.advance(0.3); T.encounters.force('whale'); });
    const a = await h.measure(40, `(i) => { const T = __tw; if (i === 1) { const B = __avm.bodies(400).filter((b) => /humpback/.test(b.name) && b.L > 8).sort((a, b) => b.L - a.L)[0]; if (!B) return; const dx = B.bx - B.ax, dz = B.bz - B.az, n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n;
      T.boat.position.set(B.cx + ux * ${ahead}, 0, B.cz + uz * ${ahead}); T.boat.heading = Math.atan2(-ux, -uz); } T.boat.speed = 5; }`, { every: 2, trace: process.env.TRACE ? `(s, t) => { const c = s.cat['big-boat']; if (!c || c.pen < 0.1) return null; const bp = __tw.boat.position; return t.toFixed(2) + ' pen ' + c.pen.toFixed(2) + ' ' + c.info + ' | ' + __avm.bodies(300).filter((b) => /sealion/.test(b.name)).map((q) => [q.i, (q.cx - bp.x).toFixed(1), q.cy.toFixed(2), (q.cz - bp.z).toFixed(1), q.L.toFixed(1)].join(',')).join(' ; ') + ' | ' + JSON.stringify(__tw.avoid.peek(/sealion/).map((p) => [p.i, p.off.map((v) => +v.toFixed(2))])) + ' ' + JSON.stringify(__tw.avoid.stats); }` : null });
    if (a.trace?.length) console.log(a.trace.join('\n'));
    mergeAcc(acc, a); console.log(`  sail at a whale from ${ahead} m: whale-boat ` + (a.cat['whale-boat']?.pen ?? 0).toFixed(2) + '  whale-chain ' + (a.cat['whale-chain']?.pen ?? 0).toFixed(2) + '  big-boat ' + (a.cat['big-boat']?.pen ?? 0).toFixed(2));
  }
  return acc;
});
await run('mantas', async () => {
  await anchorAt(-200, 600, 24);
  await setup(() => { __tw.encounters.force('mantas'); });
  return h.measure(60);
});
await run('sharks', async () => {
  const w = await h.findWater(900, 2050, 30, 500);
  await setup((w) => { const T = __tw; T.encounters.stop(); T.player.setMode('dive', { x: w.x, z: w.z, y: -8 }); T.sharks.debug.clear(); for (let k = 0; k < 6; k++) T.sharks.debug.spawn(['greyreef', 'tiger', 'hammerhead'][k % 3], 14 + k * 3, k * 1.0); T.advance(1); }, w);
  return h.measure(60);
});
await run('school', async () => {
  const w = await h.findWater(900, 2050, 20, 500);
  await setup((w) => { const T = __tw; T.encounters.stop(); T.sharks.debug.clear(); T.player.setMode('dive', { x: w.x, z: w.z, y: -6 }); T.advance(20); }, w);
  return h.measure(60, null, { every: 2 });
});
writeFileSync(OUT + label + '.json', JSON.stringify(results, null, 1));
if (PAIRED) writeFileSync(OUT + label + '-raw.json', JSON.stringify(rawRes, null, 1));
console.log('\nsaved', OUT + label + '.json', ' console errors:', h.errors.length ? h.errors.slice(0, 5) : 'none');
await h.close();
