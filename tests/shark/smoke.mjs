// node tests/shark/smoke.mjs : sharks appear at the cays, none at home (usually); no console errors.
import { open } from './lib.mjs';
const h = await open();
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
const spot = await h.findWater(4300, -300, 7);
console.log('cays spot', spot);
await h.ev((s) => { __twTeleport(s.x, s.z, 'dive', -3, 0, 0.1); __tw.life.reset(__tw.player.position); }, spot);
for (let i = 0; i < 12; i++) {
  await h.adv(5);
  console.log(await h.ev(() => JSON.stringify({ t: +__tw.clock.t.toFixed(0), mode: __tw.player.mode, want: __tw.sharks.want, n: __tw.sharks.list.length,
    s: __tw.sharks.list.map((s) => [s.K.id, s.state, +s.dist.toFixed(1), +s.esc.toFixed(2), +s.interest.toFixed(2), +s.y.toFixed(1)]), c: __tw.sharks.counts, hp: __tw.player.health, msg: __tw.player.message })));
  await h.ev(() => { __tw.player.breath = 1; });
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
