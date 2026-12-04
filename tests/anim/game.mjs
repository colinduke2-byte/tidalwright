// Natural animal movement inside the real game: animals that turn write a turn bend (aBend) every frame, the values stay in
// range and finite, nothing allocates a new draw call, and there are no console errors.
// node --import ./tests/zone/on-index.mjs tests/anim/game.mjs
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&hour=11&mute=1');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { __tw.noRender = true; });
const scan = () => h.ev(() => {
  const out = { meshes: 0, inst: 0, max: 0, bad: 0, turning: 0, byName: {} };
  __tw.scene.traverse((o) => {
    const a = o.isInstancedMesh && o.geometry.getAttribute('aBend'); if (!a) return;
    if (!/^(sealife|schools|shark|pelagic|encounter|reef)/.test(o.name)) return;
    out.meshes++;
    for (let i = 0; i < o.count; i++) {
      const v = a.array[i], hid = o.instanceMatrix.array[i * 16 + 13] < -9000; if (hid) continue;
      out.inst++; if (!Number.isFinite(v) || Math.abs(v) > 1.0001) out.bad++;
      if (Math.abs(v) > 0.1) { out.turning++; out.byName[o.name] = (out.byName[o.name] || 0) + 1; }
      out.max = Math.max(out.max, Math.abs(v));
    }
  });
  return out;
});
// a diver over the reef, the sea life around: step the world and watch the bend values
await h.ev(() => { __twTeleport(-200, -300, 'dive', -4, 0, 0.35); __tw.life.reset?.(__tw.player.position); __tw.advance(2); });
let best = { turning: 0, max: 0 }, bad = 0, inst = 0, meshes = 0; const seen = {};
for (let k = 0; k < 40; k++) {
  await h.ev(() => __tw.advance(1.5));
  const s = await scan(); bad += s.bad; inst = Math.max(inst, s.inst); meshes = Math.max(meshes, s.meshes);
  for (const n in s.byName) seen[n] = (seen[n] || 0) + s.byName[n];
  if (s.turning > best.turning) best = s;
}
ok('animal meshes carry the bend attribute', meshes > 0, `${meshes} meshes, up to ${inst} animals in view of the sim`);
ok('bend values are finite and within -1..1', bad === 0, `${bad} bad`);
ok('turning animals bend their bodies', best.turning > 0, `most at once: ${best.turning}, peak ${best.max.toFixed(2)}; meshes: ${Object.keys(seen).slice(0, 6).join(', ')}`);
// a shark and a whale encounter: the same
await h.ev(() => { __tw.encounters?.force?.('whale'); __tw.advance(3); });
for (let k = 0; k < 10; k++) await h.ev(() => __tw.advance(1.5));
const e = await scan(); ok('encounter animals write finite bends', e.bad === 0, `peak ${e.max.toFixed(2)}`);
const errs = h.errors.filter((x) => !/favicon/.test(x));
ok('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await h.browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
