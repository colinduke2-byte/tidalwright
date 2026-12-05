// A spear shot into a coral head stops at the rock (it used to fly on through it while only the fish behind was protected).
// node --import ./tests/zone/on-index.mjs tests/spear5/rock.mjs [tag]   (screenshots: p4shots/spear5/rock-<tag>-*.png)
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/spear5/', { recursive: true });
const tag = process.argv[2] || 'now';
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 960, height: 540 });
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -3, R.z - 6, 0, 0.2, 2);
// Real reef rock that the sea-floor height field does not contain: the reef's 3D colliders (arch, cave, ledges, overhangs).
// A level shot through the middle of one, over water where the floor is well below the shaft: only the rock itself can stop it.
const lines = await h.ev(() => {
  const T = __tw, g = T.world.groundAt, out = [];
  for (const c of T.world.reefColliders) {
    if (!(c.r >= 1.0 && c.y < -1.5)) continue;
    for (let k = 0; k < 16 && out.length < 4; k++) {
      const az = k * 0.3927, sx = Math.sin(az), sz = Math.cos(az); let clear = true;
      for (let d = -8; d <= c.r + 3 && clear; d += 0.5) clear = g(c.x + sx * d, c.z + sz * d) < c.y - 0.8;
      if (clear) out.push({ c: { x: c.x, y: c.y, z: c.z, r: c.r }, az });
    }
    if (out.length >= 4) break;
  }
  return out;
});
console.log('lines', JSON.stringify(lines)); ok('open lines to coral heads found', lines.length >= 2, String(lines.length));
const fire = ({ c, az }) => h.ev(async ({ c, az }) => {
  const T = __tw;
  const cy = c.y, sx = Math.sin(az), sz = Math.cos(az), P = T.player, S = P.debug.spear;
  // diver 7 m from the head's centre on the line, spear aimed level through the centre
  const hx = c.x - sx * 7, hz = c.z - sz * 7;
  P.position.set(hx, cy + 0.3, hz); P.velocity.set(0, 0, 0); T.cam.reset(az, 0); T.cam.settle(); T.advance(0.3);
  const pos = [hx, cy, hz];
  S.state = 'fly'; S.t = 0; S.d = 0; S.hit = null; S.dir.set(sx, 0, sz); S.start.set(...pos); S.pos.set(hx + sx * 0.5, cy, hz + sz * 0.5); S.prev.copy(S.pos);
  S.range = 16; S.v0 = 22; S.lock = null; S.lockIndex = -1; S.inWater = true; S.charge = 1; S.shot = null; S.trail = 0; S.stuck = false;
  let n = 0; while (S.state === 'fly' && n++ < 200) T.advance(0.03);
  const tip = [S.pos.x + sx * 1.2, S.pos.y, S.pos.z + sz * 1.2];
  return { c: { x: c.x, z: c.z, r: c.r }, state: S.state, stuck: S.stuck, along: (tip[0] - c.x) * sx + (tip[2] - c.z) * sz, d: S.d, range: S.range, steps: n };
}, { c, az });
for (const { c: cc, az } of lines) {
  const r = await fire({ c: cc, az });
  console.log(JSON.stringify(r));
  if (r.err) { ok('a coral head to shoot at', false, r.err); continue; }
  ok(`bearing ${az}: the shaft stops at rock and does not pass the collider's centre (tip ${r.along.toFixed(2)} m past the head centre, radius ${r.c.r.toFixed(2)})`, r.state !== 'fly' && r.stuck && r.along < 0 && r.d < r.range - 1);
  if (az === lines[0].az) { await h.page.evaluate(() => new Promise((r2) => requestAnimationFrame(() => requestAnimationFrame(r2)))); await h.page.screenshot({ path: ROOT + `p4shots/spear5/rock-${tag}-stopped.png`, timeout: 300000 }); }
}
// the coral heads of cover (the sphere covered() uses): entry fraction along a path, with a head put in open water
const U = await h.ev(() => {
  const K = __tw.player.spearKit; K.coverSource(() => [{ state: 'in', anchors: { heads: [{ x: 1000, y: -4, z: 1000, r: 2 }] } }]);
  const cy = -4 - 1, R = 1.9, hit = K.rockEntry(1000 - 6, cy, 1000, 1000 + 6, cy, 1000), miss = K.rockEntry(1000 - 6, cy, 1000 + 3, 1000 + 6, cy, 1000 + 3), short = K.rockEntry(1000 - 6, cy, 1000, 1000 - 3, cy, 1000);
  K.coverSource(null); return { hit, miss, short, expect: (6 - R) / 12 };
});
ok('a path through a coral head enters its face (not past it); a path beside it or one that stops short is clear', Math.abs(U.hit - U.expect) < 1e-6 && U.miss === -1 && U.short === -1, JSON.stringify(U));
console.log(h.errors.length ? h.errors.slice(0, 5).join('\n') : 'no console errors');
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
