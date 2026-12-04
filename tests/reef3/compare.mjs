// Home reef before/after: the same views on index.html with the original reef.js + reef-life.js (tests/reef3/baseline,
// copies taken before agent J's changes) and with the current ones. node tests/reef3/compare.mjs
import { open, ROOT } from './harness.mjs';
const views = [
  { name: 'boat', go: () => { __tw.boat.position.set(60, 0, -150); __tw.boat.heading = 0.2; __tw.player.setMode('helm'); __tw.cam.reset(0.2); __tw.cam.settle(); } },
  { name: 'dive', go: () => { __tw.player.setMode('dive', { x: 64, z: -96, y: -4, facing: 3.3 }); __tw.cam.reset(3.3); __tw.cam.settle(); } },
  { name: 'wall', go: () => { __tw.player.setMode('dive', { x: 66, z: -138, y: -9, facing: 0 }); __tw.cam.reset(0); __tw.cam.settle(); } },
];
for (const [label, override] of [['before', { '/reef.js': ROOT + 'tests/reef3/baseline/reef.js', '/reef-life.js': ROOT + 'tests/reef3/baseline/reef-life.js' }], ['after', {}]]) {
  const h = await open('index.html', 'play=1&hour=11', { override });
  for (const v of views) {
    await h.ev(v.go); await h.adv(2);
    const info = await h.info(), reef = await h.without('^reef-|^reef$'), life = await h.without('^reeflife');
    console.log(label.padEnd(7), v.name.padEnd(5), 'frame tris', info.tris, 'calls', info.calls, '| reef coral+rock tris', reef.delta, 'calls', reef.dCalls, '| reef life tris', life.delta);
    await h.shot('cmp-' + v.name + '-' + label);
  }
  console.log(label, h.errors.length ? 'ERRORS: ' + h.errors.slice(0, 5).join(' | ') : 'no console errors');
  await h.close();
}
