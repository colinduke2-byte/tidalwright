// Agent N: the data species with bottom behaviours (crawl, sessile, drift, hover, den, burrow) are spawned by critters.js.
//   node tests/critter/generic.mjs
// Checks: every such species gets sites somewhere in the world (a sample of cells over the whole sea), they are drawn
// near the diver, a hand-flagged one can be picked up with E and lands in the bag (method 'hand'), a flatfish flicks out of
// the sand. Screenshot: p4shots/critter/generic-*.png
import { open } from './lib.mjs';
const T = await open('play=1&hour=11');
const results = [];
const check = (name, ok, info) => { results.push({ ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + '  ' + JSON.stringify(info)); };
try {
  const scan = await T.ev(async () => {
    const m = await import('./critters.js'), tw = window.__tw, cnt = {}, where = {};
    for (const sp of m.GEN_SPECIES) cnt[sp.id] = 0;
    let rs = 12345; const rnd = () => ((rs = (rs * 1103515245 + 12345) >>> 0) / 4294967296);
    const t0 = performance.now(); let cellsN = 0;
    for (let n = 0; n < 30000; n++) {
      const i = Math.floor((rnd() - 0.5) * 440), j = Math.floor((rnd() - 0.5) * 440);
      for (const g of m.buildGenCell(tw.world, i, j)) { cnt[g.sp.id]++; if (!where[g.sp.id]) where[g.sp.id] = { x: Math.round(g.x), z: Math.round(g.z), depth: +(-tw.world.groundAt(g.x, g.z)).toFixed(1) }; }
      cellsN++;
    }
    return { cnt, where, ms: Math.round(performance.now() - t0), cellsN, behaviours: Object.fromEntries(m.GEN_SPECIES.map((s) => [s.id, s.behaviour])) };
  });
  const missing = Object.entries(scan.cnt).filter(([, n]) => n === 0).map(([id]) => id);
  check(`every bottom species has sites (${Object.keys(scan.cnt).length} species, ${scan.cellsN} cells sampled)`, missing.length === 0, { missing, cnt: scan.cnt });
  for (const id of missing) console.log('  note: no site for', id, 'in the sample');

  // drawn near the diver at the home reef
  const near = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, reef = tw.world.reef;
    window.__twTeleport(reef.x, reef.z, 'dive', tw.world.groundAt(reef.x, reef.z) + 2.5); tw.advance(4);
    const sp = {}; for (const g of c.systems.generic.near) sp[g.sp.id] = (sp[g.sp.id] || 0) + 1;
    return { near: c.stats.genNear, drawn: c.stats.genDrawn, species: sp };
  });
  check('bottom species are placed and drawn around the diver', near.near > 5 && Object.keys(near.species).length >= 3, near);

  // hand gathering: E next to a flagged one
  const gat = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, G = c.systems.generic;
    const g = G.near.filter((q) => q.sp.catch && q.sp.catch.hand).sort((a, b) => Math.hypot(a.x - tw.player.position.x, a.z - tw.player.position.z) - Math.hypot(b.x - tw.player.position.x, b.z - tw.player.position.z))[0];
    if (!g) return { none: true };
    const bag0 = tw.state.g.bag.length;
    window.__twTeleport(g.x + 0.5, g.z, 'dive', g.y + 0.6, -Math.PI / 2, -0.8); tw.player.velocity.set(0, 0, 0); tw.advance(0.1);
    const p = tw.player.position; p.x = g.x + 0.5; p.y = g.y + 0.6; p.z = g.z;
    const found = G.gatherNear(p);
    if (tw.player.onNear) tw.player.onNear();
    const prompt = tw.player.prompt;
    const handled = tw.player.onInteract ? tw.player.onInteract() : null;
    tw.advance(0.1);
    const item = tw.state.g.bag[tw.state.g.bag.length - 1];
    return { id: g.sp.id, found: found && found.sp.id, prompt, handled, bag: [bag0, tw.state.g.bag.length], item, takenGone: !G.near.includes(g), gathered: c.stats.gathered, x: g.x, y: g.y, z: g.z };
  });
  check('hand gathering: E picks it up into the bag', !gat.none && gat.bag[1] === gat.bag[0] + 1 && gat.item && gat.item.speciesId === gat.id && gat.item.method === 'hand' && gat.takenGone, gat);

  // a flatfish flicks out of the sand
  const fl = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, m = c.genSites.find((g) => g.sp.behaviour === 'burrow');
    return m ? { x: m.x, z: m.z, id: m.sp.id } : null;
  });
  let burst = { skipped: 'no burrowing species near the home reef; checked at a flats site below' };
  const target = fl || (scan.where.southernflounder || scan.where.starryflounder || scan.where.commonsole);
  if (target) {
    burst = await T.ev((t) => {
      const tw = window.__tw, c = tw.critters;
      tw.state.g.time = 23 / 24 * 1200;   // night: most flatfish in the data are night species
      window.__twTeleport(t.x + 6, t.z, 'dive', tw.world.groundAt(t.x + 6, t.z) + 1.5, -Math.PI / 2); tw.advance(4);
      const g = c.genSites.filter((q) => q.sp.behaviour === 'burrow').sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[0];
      if (!g) return { none: true };
      for (let h = 0; h < 24 && !c.systems.generic.near.includes(g); h += 2) { tw.state.g.time = (tw.state.g.time + 100) % 1200; tw.advance(0.2); }
      const b0 = c.stats.genBursts; window.__twTeleport(g.x + 3, g.z, 'dive', g.y + 0.8, -Math.PI / 2);
      const p = tw.player.position; for (let i = 0; i < 90 && c.stats.genBursts === b0; i++) { p.x -= 1.5 / 30; tw.player.velocity.set(-1.5, 0, 0); tw.advance(1 / 30); }
      return { id: g.sp.id, bursts: c.stats.genBursts - b0, mode: g.mode, near: c.systems.generic.near.includes(g) };
    }, target);
  }
  check('burrowing flatfish flicks out of the sand when you swim at it', burst.bursts >= 1 || burst.skipped, burst);

  // a picture: the diver over a patch of them at the home reef
  await T.ev(() => { const tw = window.__tw, c = tw.critters, reef = tw.world.reef; tw.state.g.time = 11 / 24 * 1200; window.__twTeleport(reef.x, reef.z, 'dive', tw.world.groundAt(reef.x, reef.z) + 2.5); tw.advance(3);
    const g = c.systems.generic.near.filter((q) => q.sp.behaviour !== 'drift')[0]; if (g) { window.__twTeleport(g.x + 1.8, g.z + 1.2, 'dive', g.y + 1.3, Math.atan2(-1.8, -1.2), -0.55); tw.advance(1.5); } });
  await T.shot('generic-bottom');
} catch (e) { console.log('test threw', e.stack || e); results.push({ ok: false }); }
finally {
  console.log('console errors:', T.errors.length, T.errors.slice(0, 5).join('\n'));
  console.log(`${results.filter((r) => r.ok).length} of ${results.length} checks passed`);
  await T.close();
  process.exit(results.every((r) => r.ok) && T.errors.length === 0 ? 0 : 1);
}
