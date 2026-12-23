// The keel on the bottom: each boat draws her own draught wherever the seabed is, with plain warnings first.
//   node --import ./tests/zone/on-index.mjs tests/damage/bottom.mjs
import { open } from '../zone/harness.mjs';
const rows = []; const ok = (name, pass, info = '') => rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`);
const h = await open('index.html', 'play=1&hour=11', { width: 960, height: 540 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 600)));
const r = await h.ev(async () => {
  const tw = __tw, { boat, world, yard, damage, player, state } = tw, o = { runs: {} }; tw.freeze = true; tw.noRender = true; state.g.money = 1e6;
  boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); tw.advance(0.2);
  for (let t = 1; t < 6; t++) { yard.buyTier(t); tw.advance(0.2); }
  // a flat patch of seabed of about this depth (the seagrass flats)
  const spot = (d) => {
    for (let x = -1500; x < 6000; x += 9) for (let z = -3500; z < 3500; z += 9) {
      const g = (a, b) => -world.groundAt(a, b);
      if (Math.abs(g(x, z) - d) < 0.08 && [-8, 8, 16].every((k) => Math.abs(g(x + k, z) - d) < 0.4)) return { x, z, d: +g(x, z).toFixed(2) };
    }
    return null;
  };
  o.spots = { s12: spot(1.2), s22: spot(2.7), s32: spot(3.2), s06: spot(0.6) };
  const run = (tier, sp, speed, secs = 4) => {
    if (yard.record.tier !== tier) { boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); boat.speed = 0; yard.buyTier(tier); tw.advance(0.3); }
    __twTeleport(sp.x - 6, sp.z, 'helm', null, 0); boat.position.set(sp.x - 6, 0, sp.z); boat.heading = Math.PI / 2;
    const w0 = yard.wear(tier).hull; damage.debug.reset(); player.message = ''; const msgs = [];
    for (let i = 0; i < secs * 20; i++) { boat.speed = speed; tw.advance(0.05); if (player.message && msgs[msgs.length - 1] !== player.message) msgs.push(player.message); }
    return { msgs, hull: yard.wear(tier).hull - w0, clear: damage.clearance };
  };
  for (const [name, tier] of [['sloop', 0], ['schooner', 2], ['threemaster', 3], ['dinghy', 4], ['skiff', 5]]) {
    o.runs[name] = {};
    for (const [k, sp, v] of [['d12', o.spots.s12, 2.5], ['d12slow', o.spots.s12, 1.0], ['d22', o.spots.s22, 2.5], ['d32', o.spots.s32, 3.0], ['d32fast', o.spots.s32, 6.2]]) if (sp) o.runs[name][k] = run(tier, sp, v);
  }
  return o;
});
console.log(JSON.stringify(r.spots)); for (const [n, v] of Object.entries(r.runs)) for (const [k, x] of Object.entries(v)) console.log(n, k, JSON.stringify(x));
const R = r.runs;
const deep = (x) => x.msgs.filter((m) => /keel|shallow|bottom|aground|drawing/i.test(m)).length === 0;   // nothing about the depth (a bird frenzy in the offing may speak up at any time)
ok('found test seabed', r.spots.s12 && r.spots.s22 && r.spots.s32, r.spots);
ok('three-master touches bottom in 1.2 m, damaged, told why', R.threemaster.d12.hull > 0 && R.threemaster.d12.msgs.some((m) => /The keel touched the bottom at \d+ knots?\./.test(m) && /She was drawing \d\.\d m at that speed and there was 1\.\d m\./.test(m)), R.threemaster.d12);
ok('schooner too', R.schooner.d12.hull > 0 && R.schooner.d12.msgs.some((m) => /keel touched the bottom/.test(m)), R.schooner.d12);
ok('slow (1 m/s) touch does nothing', R.threemaster.d12slow.hull === 0, R.threemaster.d12slow);
ok('warning in plain words before she touches (2.7 m)', R.threemaster.d22.hull === 0 && R.threemaster.d22.msgs.some((m) => /The water is shallow: \d\.\d m under the keel\./.test(m)), R.threemaster.d22);
ok('3.2 m of water is safe for the three-master (1.2 m to spare): no damage, no warning', R.threemaster.d32.hull === 0 && deep(R.threemaster.d32), R.threemaster.d32);
ok('dinghy and skiff barely draw anything: no damage in 1.2 m', R.dinghy.d12.hull === 0 && R.skiff.d12.hull === 0, { dinghy: R.dinghy.d12, skiff: R.skiff.d12 });
ok('at 12 knots she squats: 3.2 m earns the three-master a plain warning, the skiff nothing', R.threemaster.d32fast.msgs.some((m) => /shallow: \d\.\d m under the keel/.test(m)) && deep(R.skiff.d32fast), { t: R.threemaster.d32fast, s: R.skiff.d32fast });
ok('skiff over 3.2 m: silent about the depth', deep(R.skiff.d32) && deep(R.dinghy.d32));
console.log(rows.join('\n')); console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
const failed = rows.filter((x) => x.startsWith('FAIL')).length; console.log(failed ? `${failed} FAILED` : 'all passed');
await h.close(); process.exit(failed || h.errors.length ? 1 : 0);
