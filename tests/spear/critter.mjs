// The spear against critters.js bottom animals (agent Y). node tests/spear/critter.mjs
import { open } from '../dive/harness.mjs';
const h = await open('index-spear.html', 'play=1&hour=11&mute=1');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) { fails++; process.exitCode = 1; } };
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceFallback(); __tw.cam.debug.forceCapture(true); __tw.player.spearKit.rng = () => 0.3; __tw.player.spearKit.craft = false; });
const found = await h.ev(() => {
  const T = __tw, W = T.world, all = T.critters.GEN_SPECIES, sum = { species: all.length, spearable: all.filter((s) => s.catch && s.catch.spear).map((s) => s.id), protected: all.filter((s) => s.protect).map((s) => s.id) };
  const spots = [[W.reef.x, W.reef.z]]; for (let a = 0; a < 6.28; a += 0.7) for (const r of [60, 140, 260, 420]) spots.push([W.reef.x + Math.cos(a) * r, W.reef.z + Math.sin(a) * r]);
  const out = { sum, spear: null, prot: null, seen: {} };
  for (const [x, z] of spots) {
    const g = W.groundAt(x, z); if (g > -3) continue;
    T.player.breath = 1; T.player.setMode('dive', { x, z, y: g + 2, facing: 0 }); T.advance(0.4);
    for (const hh of T.critters.spearNear(x, g, z, 40)) { if (hh.client) continue; /* (Phase 14: the cleaner station's snapper are spear targets too; tests/spear/snapper.mjs shoots them) */ out.seen[hh.species.id] = (out.seen[hh.species.id] || 0) + 1; const rec = { id: hh.species.id, name: hh.species.name, x: hh.x, y: hh.y, z: hh.z, kg: hh.weight };
      rec.r = hh.radius; if (hh.species.protect) { if (!out.prot || rec.r > out.prot.r) out.prot = rec; } else out.spear ??= rec; }
  }
  return out;
});
console.log(JSON.stringify(found));
const shoot = (c, back = 3.5) => h.ev(([c, back]) => {
  const T = __tw, P = T.player, D = P.debug, el = T.renderer.domElement;
  T.state.g.bag.length = 0; P.breath = 1; P.setMode('dive', { x: c.x, z: c.z - back, y: c.y + 1.6, facing: 0 }); P.velocity.set(0, 0, 0); T.cam.reset(0, 0.4); T.cam.settle(); T.advance(0.6);
  const cur = () => T.critters.spearNear(c.x, c.y, c.z, 3).find((q) => q.species.id === c.id);
  const centre = () => { for (let k = 0; k < 8; k++) { const f = cur(); if (!f) return; const v = T.camera.position.clone().set(f.x, f.y, f.z).project(T.camera); T.cam.turn(v.x * 640 * 0.0011, -v.y * 360 * 0.0011); T.advance(1 / 30); } };
  centre(); el.dispatchEvent(new PointerEvent('pointerdown', { button: 0 })); T.advance(0.3); centre(); T.advance(0.4); centre();
  const locked = D.aim.locked, e0 = T.log.entries.length; P.message = '';
  window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
  let hit = false; for (let i = 0; i < 200; i++) { T.advance(1 / 30); if (D.spear.hit) hit = true; if (D.spear.state === 'hand' && i > 8) break; }
  const e = T.log.entries[T.log.entries.length - 1];
  return { locked, hit, caught: T.log.entries.length - e0, entry: e && T.log.entries.length > e0 ? { id: e.speciesId, method: e.method, kg: e.weight } : null, msg: P.message, bag: T.state.g.bag.map((b) => b.speciesId + ':' + b.method), gone: !cur() };
}, [c, back]);
if (found.spear) { const r = await shoot(found.spear); ok(`spear a ${found.spear.name}: hit, logged as a spear catch, gone from the seabed`, r.hit && r.caught === 1 && r.entry.method === 'spear' && r.entry.id === found.spear.id && r.gone, JSON.stringify(r)); } else ok('a spearable critter was found', false);
if (found.prot) { const r = await shoot(found.prot, 7.4);   /* no aim lock on protected animals: stand where the view ray reaches it at full range */ ok(`protected ${found.prot.name}: no catch, the protected message`, r.caught === 0 && !r.gone && /protected|Leave|Let it|not for/i.test(r.msg), JSON.stringify(r)); } else console.log('NOTE no protected critter near the reef to test');
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await h.close();
