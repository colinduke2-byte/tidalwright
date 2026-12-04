// node tests/dive/shots.mjs [names,comma] [query] : screenshots of the dive camera and the underwater look -> p3shots/dive/
import { open } from './harness.mjs';
const only = process.argv[2] || '';
const h = await open('index-dive.html', 'play=1&hour=11&' + (process.argv[3] || ''));
const W = await h.ev(() => { const w = __tw.world; return { reef: { x: w.reef.x, z: w.reef.z }, wreck: w.wreck, cave: w.reefApi?.cave, arch: w.reefApi?.arch }; });
console.log(JSON.stringify(W));
// a drop-off near home: the steepest seabed between 6 and 30 m deep within 400 m
const drop = await h.ev(() => { let best = null; const g = __tw.world.groundAt;
  for (let x = -400; x <= 400; x += 8) for (let z = -400; z <= 400; z += 8) { const a = g(x, z); if (a > -5 || a < -14) continue;
    for (let k = 0; k < 8; k++) { const dx = Math.cos(k * Math.PI / 4), dz = Math.sin(k * Math.PI / 4), b = g(x + dx * 14, z + dz * 14); const s = a - b; if (!best || s > best.s) best = { x, z, dx, dz, s, a, b }; } }
  return best; });
console.log('drop', JSON.stringify(drop));
const R = W.reef, C = W.cave ?? R, WK = W.wreck ?? R;
const want = (n) => !only || only.split(',').some((o) => n.includes(o));
const S = async (name, ...a) => { if (!want(name)) return; const extra = typeof a[a.length - 1] === 'function' ? a.pop() : null; const r = await h.go(...a); if (extra) await extra(); console.log(name, JSON.stringify(r), JSON.stringify(await h.shot(name))); };
await S('01-reef', R.x, -3, R.z - 6, 0, 0.2);
await S('02-look-up', R.x - 30, -9, R.z - 34, 0.6, -0.95);
await S('02b-look-up-steep', R.x - 30, -5, R.z - 34, 2.6, -1.25);
await S('03-coral-close', R.x + 3, -5.6, R.z + 2, 2.2, 0.35);
if (drop) await S('04-drop-off', drop.x - drop.dx * 3, drop.a + 2.5, drop.z - drop.dz * 3, Math.atan2(drop.dx, drop.dz), 0.75);
await S('05-home-wreck', WK.x - 7, -8, WK.z - 3, 1.2, 0.15);
await S('06-cave', C.x, C.y ?? -6, C.z, 0.5, 0.1);
await S('07-galleon', 3100 + 150 - 22, -14, -3200 - 40 - 4, 1.6, 0.15, 5);
await S('08-deep', -1200, -34, 5585, 0.1, 0.5, 4);
await S('09-deep-light', -1200, -34, 5585, 0.1, 0.5, 2, async () => { await h.ev(() => { __tw.state.g.upgrades.diveLight = 1; if (!__tw.dive.light.on) __tw.dive.light.toggle(); __tw.advance(0.6); }); });
await S('10-galleon-light', 3100 + 150 - 22, -14, -3200 - 40 - 4, 1.6, 0.15, 5);
await S('11-night-reef-light', R.x, -4, R.z - 6, 0, 0.2, 2, async () => { await h.ev(() => { __tw.state.g.time = 23 / 24 * 1200; __tw.advance(0.5); }); });
await h.close();
