// Stalking in numbers (agent Y): swim at one fish from 12 m and note how near you get before it bolts (flight distance),
// by pace and by side; then lie still on the bottom and count the fish that come in. node tests/spear/stalk.mjs [page] [trials]
import { open } from '../dive/harness.mjs';
const page = process.argv[2] ?? 'index.html', N = +(process.argv[3] ?? 6);
const h = await open(page, 'play=1&hour=11&mute=1');
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceFallback(); __tw.cam.debug.forceCapture(true); try { localStorage.clear(); } catch (e) {} });
if (process.argv[4] === 'nocraft') await h.ev(() => { if (__tw.player.spearKit) __tw.player.spearKit.craft = false; });   // the old behaviour, same places
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -3, R.z - 6, 0, 0.2, 3);
const stalk = (pace, side, seed, pressure) => h.ev(([pace, side, seed, pressure]) => {
  const T = __tw, P = T.player, kit = P.spearKit;
  if (kit) { kit.data().pressure = {}; kit.K.huntT = 1; kit.K.pressT = 0; }   // (as a hunter: a throw was made in the last minutes)
  const pick = () => { const p = P.position; return T.life.fishNear(p.x, p.y, p.z, 70).filter((f) => f.species.family === 'bony' && f.y < -2 && f.species.beh.kind !== 'school'); };
  const fs = pick(); if (!fs.length) return null;
  const f0 = fs[seed % Math.min(fs.length, 8)], key = (f) => f.pop === f0.pop && f.index === f0.index;
  const yaw = f0.pop.yaw[f0.index], s = side === 'behind' ? -1 : 1, D0 = 12;   // behind: we come up its tail; front: it sees us coming
  const x = f0.x + Math.sin(yaw) * D0 * s, z = f0.z + Math.cos(yaw) * D0 * s;
  if (pressure && kit) kit.addPressure(f0.x, f0.z, pressure);
  P.breath = 1; P.setMode('dive', { x, z, y: Math.max(f0.y - (side === 'behind' ? 0.8 : 0), T.world.groundAt(x, z) + 0.7), facing: 0 }); P.velocity.set(0, 0, 0); T.advance(0.3);
  if (pace === 'sprint') T.keys.add('ShiftLeft');
  let min = 99, bolt = null, sp = 0, n = 0;
  for (let i = 0; i < 300; i++) {
    const f = pick().find(key); if (!f) break;
    const a = Math.atan2(f.x - P.position.x, f.z - P.position.z), dy = f.y - P.position.y, dh = Math.hypot(f.x - P.position.x, f.z - P.position.z);
    T.cam.reset(a, -Math.atan2(dy, dh)); if (pace === 'slow' && i % 3 === 2) T.keys.delete('KeyW'); else T.keys.add('KeyW');
    P.breath = 1; const p0 = P.position.clone(); T.advance(1 / 15); sp += P.position.distanceTo(p0) * 15; n++;
    const k = f.index * 3, fl = Math.hypot(f.pop.fl[k], f.pop.fl[k + 1], f.pop.fl[k + 2]), d = Math.hypot(f.x - P.position.x, f.y - P.position.y, f.z - P.position.z);
    min = Math.min(min, d); if (bolt == null && fl > 0.6) bolt = d;
    if (d < 1.2 || i > 60 && d > 16) break;
  }
  T.keys.delete('KeyW'); T.keys.delete('ShiftLeft');
  if (min > 50) return null;
  return { min, bolt, speed: sp / Math.max(1, n), sp: f0.species.name };
}, [pace, side, seed, pressure]);
for (const [pace, side, pr] of [['slow', 'front', 0], ['swim', 'front', 0], ['sprint', 'front', 0], ['swim', 'behind', 0], ['slow', 'behind', 0], ['swim', 'front', 5]]) {
  let n = 0, min = 0, bolt = 0, nb = 0, sp = 0; const names = new Set();
  for (let i = 0; i < N; i++) { const r = await stalk(pace, side, i, pr); if (!r) continue; n++; min += r.min; sp += r.speed; if (r.bolt != null) { bolt += r.bolt; nb++; } names.add(r.sp); }
  console.log('stalk', JSON.stringify({ pace, side, pressure: pr, n, speed: +(sp / n).toFixed(2), closest: +(min / n).toFixed(2), bolted: nb, boltAt: nb ? +(bolt / nb).toFixed(2) : null, species: [...names].join(', ') }));
}
// lying still on the bottom for 20 s: fish within 2.5 m and 4 m, and the nearest, over the last 8 s (three spots)
const still = await h.ev(([R]) => {
  const T = __tw, P = T.player, out = [];
  for (const [dx, dz, scratch] of [[0, -4, 0], [5, 0, 0], [-4, 3, 0], [0, 5, 0], [0, -4, 1], [5, 0, 1], [-4, 3, 1], [0, 5, 1]]) {
    const x = R.x + dx, z = R.z + dz, g = T.world.groundAt(x, z); P.breath = 1; P.setMode('dive', { x, z, y: g + 0.7, facing: 0 }); P.velocity.set(0, 0, 0); T.cam.reset(0, 0.05); T.cam.settle(); T.life.reset(P.position); T.advance(1);
    const cnt = (r) => T.life.fishNear(P.position.x, P.position.y, P.position.z, r).filter((f) => f.species.family === 'bony').length;
    const b8 = cnt(8); let in25 = 0, in4 = 0, near = 0, n = 0;
    for (let i = 0; i < 40; i++) { P.breath = 1; if (scratch && (i === 4 || i === 16)) T.pressed.add('KeyG'); T.advance(0.5); if (i < 24) continue; const a = T.life.fishNear(P.position.x, P.position.y, P.position.z, 30).filter((f) => f.species.family === 'bony'); in25 += a.filter((f) => f.dist < 2.5).length; in4 += a.filter((f) => f.dist < 4).length; near += a[0]?.dist ?? 30; n++; }
    out.push({ scratch, start8: b8, within2_5: +(in25 / n).toFixed(1), within4: +(in4 / n).toFixed(1), nearest: +(near / n).toFixed(2), hide: P.spearKit ? +P.spearKit.hide.toFixed(2) : null });
  }
  return out;
}, [R]);
for (const s of still) console.log('still', JSON.stringify(s));
await h.close();
