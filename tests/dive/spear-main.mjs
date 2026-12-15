// Spear fishing with the dive camera: by the cursor (Pointer Lock refused) and by the crosshair (mouse captured).
// node tests/dive/spear.mjs
import { open } from './harness.mjs';
const h = await open('index.html', 'play=1&hour=11&mute=1');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceFallback(); });
// (agent Y) shots now roll for whether the fish holds and whether it jinks: fix the dice so this test checks the controls, not luck
await h.ev(() => { if (__tw.player.spearKit) __tw.player.spearKit.rng = () => 0.5; });
await h.page.mouse.move(640, 300); await h.page.mouse.down(); await h.page.mouse.up(); await h.adv(0.2);   // one throwaway click
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -3, R.z - 6, 0, 0.2, 3);
// (hand-net-only aquarium fish are not spear targets, so the spear test must not pick one)
const find = () => h.ev(async () => { const { handNetOnly } = await import('./fight.js'); const p = __tw.player.position; const hs = __tw.life.fishNear(p.x, p.y, p.z, 60).filter((f) => f.species.family === 'bony' && f.y < -1.5 && f.species.beh.kind !== 'school' && !handNetOnly(f.species)); const f = hs[0]; return f ? { x: f.x, y: f.y, z: f.z, name: f.species.name } : null; });
const S = () => h.ev(() => { const d = __tw.player.debug; return { s: d.spear.state, hit: !!d.spear.hit, locked: d.aim.locked, reach: d.aim.inReach, dirY: +d.aim.dir.y.toFixed(2), charge: +__tw.player.charge.toFixed(2), entries: __tw.log.entries.length, mode: __tw.player.mode, cam: __tw.cam.mode }; });
const proj = (p) => h.ev((p) => { const v = __tw.camera.position.clone().set(p.x, p.y, p.z).project(__tw.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, z: v.z }; }, p);
const place = (f, back, up) => h.ev(([f, back, up]) => { const T = __tw; T.player.breath = 1; T.player.setMode('dive', { x: f.x, z: f.z - back, y: f.y + up, facing: 0 }); T.player.velocity.set(0, 0, 0); T.cam.reset(0, 0.2); T.cam.settle(); T.advance(0.8); }, [f, back, up]);
async function throwAt(aim) {
  const e0 = (await S()).entries;
  await aim(); await h.page.mouse.down(); await h.adv(0.25); await aim(); await h.adv(0.3); await aim(); await h.adv(0.2);
  const full = await S();
  await h.page.mouse.up();
  let hit = false; const tr = [];
  for (let i = 0; i < 70; i++) { await h.adv(1 / 30); const s = await S(); tr.push(s.s[0] + (s.hit ? '*' : '')); if (s.hit) hit = true; if (s.s === 'hand' && i > 10) break; }
  const end = await S();
  return { full, hit, caught: end.entries - e0, trace: tr.join('') };
}
// 1. cursor aiming (the fallback): put the cursor on a fish from behind the diver
let f = await find(); if (!f) { console.log('no fish found'); await h.close(); process.exit(1); }
await place(f, 5, 0.6);
const r1 = await throwAt(async () => { const ff = await find(); const s = await proj(ff ?? f); await h.page.mouse.move(s.x, s.y); });
ok('cursor on a fish: locks, flies, hits', r1.full.cam === 'edge' && r1.full.locked && r1.hit && r1.caught === 1, JSON.stringify(r1));
// 2. crosshair aiming (mouse captured): turn the view until the crosshair is on a fish
await h.ev(() => { __tw.cam.debug.forceCapture(true); });
f = await find(); await place(f, 5, 0.4);
const centre = async () => { for (let k = 0; k < 6; k++) { const ff = await find(); const s = await proj(ff ?? f); await h.ev(([dx, dy]) => { __tw.cam.turn(dx * 0.0011, dy * 0.0011); __tw.advance(1 / 30); }, [s.x - 640, s.y - 360]); } };
const r2 = await throwAt(centre);
ok('crosshair on a fish: locks, flies, hits', r2.full.cam === 'locked' && r2.full.locked && r2.hit && r2.caught === 1, JSON.stringify(r2));
// 3. no fish in the way: the spear goes where you look, steeply down as well
await h.ev(() => { const T = __tw; T.player.breath = 1; T.player.setMode('dive', { x: -200, z: -300, y: -4, facing: 0 }); T.player.velocity.set(0, 0, 0); T.cam.reset(0, 1.0); T.cam.settle(); T.life.reset?.(T.player.position); T.advance(0.5); });
await h.page.mouse.down(); await h.adv(0.6); const s3 = await S(); await h.page.mouse.up(); await h.adv(1.5);
ok('looking down, the throw goes down', s3.dirY < -0.6 && !s3.locked, JSON.stringify(s3));
await h.ev(() => { __tw.cam.debug.forceCapture(false); });
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
