// Legends and rarity hooks: node tests/school/legends.mjs
// For each legend: outside its conditions it never shows; under them it shows within a few minutes of play, the toast
// fires once and it is saved in state.g.found. Also: force hook, status(), bite weights through fishing BITE_HOOKS.
import { open } from '../zone/harness.mjs';
const h = await open('index-school.html', 'play=1&hour=12');
let fail = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fail++; };
await h.ev(() => { const T = __tw; T.freeze = true; T.noRender = true; T.__msgs = []; T.state.on('message', (m) => T.__msgs.push(m)); T.state.on('legend', (id) => T.__msgs.push('legend:' + id)); });
const CASES = [
  // id, where (x, z, mode, y), good conditions, bad conditions
  ['brassjaw', 'galleon', 'dive', -12, { hour: 21 }, { hour: 12 }],
  ['palerider', 'whalebone-sea', 'helm', 0, { weather: 'storm', storm: 0.8, zone: 'deep' }, { weather: 'calm', storm: 0, zone: 'deep' }],
  ['moonfish', 'trench', 'dive', -6, { moon: 0.5, hour: 23 }, { moon: 0.1, hour: 23 }],
  ['oldthunder', 'ball', 'dive', -6, { hour: 6 }, { hour: 12 }],
  ['kelpking', 'kelp', 'dive', -6, { weather: 'fog', fog: 0.8 }, { weather: 'calm', fog: 0 }],
];
for (const [id, where, mode, y, good, bad] of CASES) {
  const r = await h.ev(([id, where, mode, y, good, bad]) => {
    const T = __tw, pop = T.life.populations.find((p) => p.sp.id === id);
    if (!pop) return { missing: true };
    const P = { galleon: null, 'whalebone-sea': [700, 6400], trench: [600, 7000], ball: [3000, 1200], kelp: [-3900, -1700] }[where];
    let x, z;
    if (where === 'galleon') { const g = T.zones.wrecks.find((w) => w.id === 'galleon'); x = g.x - 20; z = g.z - 10; } else [x, z] = P;
    if (where === 'ball') T.schools.force({ x: x + 30, z, age: 60, drift: 0 }); else T.schools.force(null);
    const place = () => { if (mode === 'helm') { T.boat.position.set(x, 0, z); T.boat.speed = 0; T.player.setMode('helm'); } else { __twTeleport(x, z, 'dive', y, 0); } };
    const near = () => { const p = T.player.position; return T.life.fishNear(p.x, p.y, p.z, 140).some((h) => h.species.id === id); };
    // bad conditions: three minutes, it must never be in the water
    T.rarity.override(bad); place(); T.life.reset(T.player.position);
    let badSeen = 0;
    for (let s = 0; s < 180; s++) { if (mode !== 'helm') { T.player.position.set(x, y, z); T.player.velocity.set(0, 0, 0); T.player.breath = 1; } else { T.boat.position.set(x, 0, z); T.boat.speed = 0; } T.advance(1); if (pop.present > 0) badSeen++; }
    // good conditions: until it is close (up to six minutes)
    T.rarity.override(good);
    let t = -1;
    for (let s = 0; s < 360 && t < 0; s++) {
      if (mode !== 'helm') { T.player.position.set(x, y, z); T.player.velocity.set(0, 0, 0); T.player.breath = 1; } else { T.boat.position.set(x, 0, z); T.boat.speed = 0; }
      T.advance(1);
      if (pop.present > 0 && near()) t = s;
    }
    // bring the diver to it for the sighting toast
    let toast = false;
    if (t >= 0) {
      const g = pop.groups[0], k = g.i0 * 3; const fx = pop.p[k], fy = pop.p[k + 1], fz = pop.p[k + 2];
      if (mode === 'helm') { T.boat.position.set(fx + 6, 0, fz); T.boat.speed = 0; T.player.setMode('swim', { x: fx + 4, z: fz }); }
      T.player.setMode('dive', { x: fx - 5, z: fz, y: Math.min(-1.5, fy), facing: Math.PI / 2 }); T.player.velocity.set(0, 0, 0);
      for (let s = 0; s < 6 && !toast; s++) { T.advance(0.5); toast = T.__msgs.includes('legend:' + id); }
    }
    const saved = !!T.state.g.found['legend:' + id];
    T.rarity.override(null);
    return { badSeen, t, toast, saved, status: T.rarity.status().legends.find((l) => l.id === id) };
  }, [id, where, mode, y, good, bad]);
  if (r.missing) { check(false, `${id}: species missing`); continue; }
  check(r.badSeen === 0, `${id}: never out under the wrong conditions (${r.badSeen} s seen)`);
  check(r.t >= 0, `${id}: shows up under its conditions (${r.t} s)`);
  check(r.toast && r.saved, `${id}: first-sight toast and saved (${r.toast}, ${r.saved})`);
}
// toast only once
const again = await h.ev(() => { const T = __tw, n = T.__msgs.filter((m) => m.startsWith('legend:')).length; T.advance(5); return [n, T.__msgs.filter((m) => m.startsWith('legend:')).length]; });
check(again[0] === again[1], `legend toasts fire once (${again.join(' -> ')})`);
// force hook and bite weights
const b = await h.ev(async () => {
  const T = __tw, R = await import('/rarity.js'), F = await import('/fishing.js');
  const ws = T.life.populations.find((p) => p.sp.id === 'whaleshark')?.sp;
  const ctx = T.rarity.ctx(3000, 1200, 40);
  const w0 = R.spawnWeight(ws, ctx); T.rarity.force('whaleshark'); const w1 = R.spawnWeight(ws, ctx); T.rarity.force(null);
  const tuna = T.life.populations.find((p) => p.sp.id === 'tuna').sp;
  T.schools.force({ x: 3000, z: 1200, age: 60 }); T.advance(1.5);
  const tb = F.BITE_HOOKS.weight(tuna, 3000, 1200, 40), tf = F.BITE_HOOKS.weight(tuna, 3600, 1200, 40);
  const sp0 = F.BITE_HOOKS.speed(3000, 1200), sp1 = F.BITE_HOOKS.speed(3600, 1200);
  const legendBite = F.BITE_HOOKS.weight(T.life.populations.find((p) => p.sp.id === 'oldthunder').sp, 3000, 1200, 40);
  T.schools.force(null);
  return { w0, w1, tb, tf, sp0, sp1, legendBite, status: Object.keys(T.rarity.status()) };
});
check(b.w0 < 0.2 && b.w1 === 1, `force hook: rare weight ${b.w0.toFixed(3)} -> ${b.w1}`);
check(b.tb > b.tf, `tuna bites more at a bait ball (${b.tb.toFixed(2)} vs ${b.tf.toFixed(2)})`);
check(b.sp0 < 0.6 && b.sp1 === 1, `bites come faster at a bait ball (wait x${b.sp0.toFixed(2)}, away x${b.sp1})`);
console.log('status keys', b.status.join(', '), '; legend bite weight off-dawn', b.legendBite);
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
console.log(fail ? `${fail} FAILED` : 'all passed');
await h.close();
process.exit(fail ? 1 : 0);
