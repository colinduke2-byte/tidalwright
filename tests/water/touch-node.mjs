// What people, gear and small things do to the water (watertouch.js, footmarks.js, wet.js stepWash): the pools they share, that they stay
// where they are when the origin moves, that nothing is drawn or written when nothing happens, and what a frame of it costs.
//   node --import ./tests/zone/on-index.mjs tests/water/touch-node.mjs
import * as THREE from 'three';
const R = new URL('../../', import.meta.url).href, imp = (f) => import(R + f);
const { touch } = await imp('watertouch.js'), AW = await imp('animalwater.js'), { createRipples } = await imp('ripples.js'), { createFootmarks, MARKS } = await imp('footmarks.js'), { stepWash, WET } = await imp('wet.js');
let bad = 0, n = 0; const ok = (name, c, info = '') => { n++; if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? '  ' + info : ''}`); };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(0, 2, 6);
const ocean = { heightAt: (x, z, t) => 0.3 * Math.sin(x * 0.3 + t), wind: { dir: 1, speed: 6 } };
touch.ring(0, 0, 1); touch.splash(0, 0, 0, 30, 3); touch.entry(0, 0, 5); ok('before init every call does nothing', scene.children.length === 0 && !AW.SEA);
const rip = createRipples({ scene, ocean, camera }), drawn = () => { let c = 0; scene.traverse((o) => { if (o.isMesh && o.visible && (o.geometry.instanceCount ?? 1) > 0) c++; }); return c; };
touch.init({ scene, ocean, camera, ripples: () => rip });
let t = 0; const run = (s) => { for (let i = 0; i < s * 60; i++) { t += 1 / 60; touch.update(1 / 60, t); rip.update(1 / 60, t); } };
run(0.1); const none = drawn(); ok('nothing in the water: nothing drawn', none === 0, none);
touch.splash(0, 0, 0, 20, 2.4); touch.ring(0, 0, 1); run(0.05); const W = AW.SEA; ok('a splash fills the shared pools: one draw each', W && W.stats().live > 8 && drawn() === 2, `${W && W.stats().live} drops, ${drawn()} draws`);
run(6); ok('and they empty by themselves', W.stats().live === 0 && drawn() === 0, `${W.stats().live} left`);
const live = (f) => { W.clear(); f(); run(0.05); return W.stats().live; };
const head = live(() => touch.entry(0, 0, 6, 0.95)), flat = live(() => touch.entry(0, 0, 6, 0.1)); ok('a flat fall throws more than a clean header', flat > head * 1.2, `${head} against ${flat}`);
ok('a harder fall throws more', live(() => touch.entry(0, 0, 10, 0.4)) > live(() => touch.entry(0, 0, 3, 0.4)) * 1.2);
{ let hi = 0; for (let i = 0; i < 400; i++) { touch.entry(Math.sin(i), Math.cos(i), 9, 0.1); touch.splash(1, 0, 1, 60, 4); } run(0.05); hi = W.stats().live; ok('a flood of calls never outgrows the pool', hi <= W.stats().cap, `${hi} of ${W.stats().cap}`); W.clear(); }
ok('far from the camera nothing is made', live(() => { touch.entry(900, 0, 6, 0.4); touch.splash(900, 0, 0, 30, 3); touch.drip(900, 3, 0); }) === 0);
// drips: they fall and ring where they land
{ W.clear(); run(3); const c0 = touch.stats.calls; for (let i = 0; i < 6; i++) touch.drip(0.1 * i, 1, 0); run(1); ok('six drops fall and leave six rings', touch.stats.calls - c0 === 6, touch.stats.calls - c0); }
{ const o = { soak: 1 }; let s = 0; while (o.soak > 0 && s < 100) { touch.runoff(o, 0, 0.5, 0, 0.1); s += 0.1; } ok('someone out of the water has dripped dry in under half a minute', s > 15 && s < 30, s.toFixed(1) + ' s'); }
// a friend jumps in, swims, wades out
{ const o = {}, c0 = touch.stats.calls; let y = 2; for (let i = 0; i < 20; i++) { y -= 0.1; touch.body(o, 'walk', 0, y, 0, 0, 0, 1 / 60); } touch.body(o, 'swim', 0, -0.1, 0, 0, 0, 1 / 60); const c1 = touch.stats.calls; ok('a friend who jumps in makes a splash', c1 > c0, c1 - c0); for (let i = 0; i < 240; i++) touch.body(o, 'swim', 0, -0.1, i * 0.025, 0, 1.5, 1 / 60); ok('and each stroke leaves its mark', touch.stats.calls - c1 >= 5, touch.stats.calls - c1); }
// streams and falls: made only near the eye, gone when their island is
{ W.clear(); run(3); const off = touch.source({ x: 3, z: 0, dx: 0, dz: 1, w: 2 }), far = touch.source({ x: 600, z: 0, w: 5, kind: 'fall' }); run(4); const k = W.stats().live; ok('a stream works the sea where it comes in, with a few flecks', k > 3 && k < 40, k); off(); far(); run(6); ok('and stops when its island goes', W.stats().live === 0, W.stats().live); }
// a wave takes the prints near the sea and leaves those higher up
{ let sea = -1; const M = createFootmarks({ scene, boat: null, ground: (x, z) => 0.5 - 0.1 * z, sea: () => sea }); let t = 50; M.update(t); M.step(0, 0, 3, 0, 1, 'sand'); M.step(0, 0, -4, 0, 1, 'sand'); const A = M.land.a.array, left = (i) => 1 - (t - A[i * 4]) / A[i * 4 + 1]; for (let i = 0; i < 180; i++) M.update(t += 1 / 60); const l0 = left(0); sea = 0.3; let jump = 0, was = l0; for (let i = 0; i < 90; i++) { M.update(t += 1 / 60); jump = Math.max(jump, was - left(0)); was = left(0); } ok('the next wave smooths a print away, softly', l0 > 0.7 && left(0) <= 0 && jump < 0.05, `${l0.toFixed(2)} left before it, most a frame ${jump.toFixed(3)}`); ok('one higher up stays', left(1) > 0.9); }
// two hulls: one burst a touch, not one a frame
{ const id = {}, c0 = touch.stats.calls; for (let i = 0; i < 30; i++) { touch.squeeze(id, 0, 0, 1, 0, 1.5); run(1 / 60); } const c = touch.stats.calls - c0; ok('hulls that lie together for half a second throw water once', c > 0 && c < 30, c); }
// prints
{ const ground = (x, z) => 0.5 - 0.1 * z, boat = { group: new THREE.Group(), heading: 0 }; scene.add(boat.group); const M = createFootmarks({ scene, boat, ground }); M.update(t = 100);
  ok('no print: no mesh drawn', !M.land.m.visible && !M.deck.m.visible); for (let i = 0; i < 200; i++) M.step(0, 0, i * 0.02, 0, i % 2 ? 1 : -1, 'sand');
  ok('prints on sand, in a pool that goes round', M.land.m.count === MARKS.n && M.land.m.visible); ok('dry feet leave none on a deck', !M.step(0, 1, 0, 0, 1, 'deck', 0) && M.deck.m.count === 0); ok('wet feet do', M.step(0, 1, 0, 0, 1, 'deck', 0.9) && M.deck.m.count === 1);
  ok('nor on a cliff or under water', !createFootmarks({ scene, boat, ground: (x) => 1 + x * 2 }).step(0, 1, 0, 0, 1, 'sand') && !createFootmarks({ scene, boat, ground: () => -0.4 }).step(0, 0, 0, 0, 1, 'sand'));
  const x0 = M.land.m.instanceMatrix.array[12]; M.shift(4096, 0); ok('they stay where they are when the origin moves', Math.abs(M.land.m.instanceMatrix.array[12] - x0 + 4096) < 0.01); M.update(t += 200); ok('and they are gone in time', !M.land.m.visible && !M.deck.m.visible); }
// the deck
{ const v = new THREE.Vector4(); stepWash(v, 1 / 60, 0, 0.2); ok('a dry deck stays dry', v.x === 0 && v.y === 0); for (let i = 0; i < 30; i++) stepWash(v, 1 / 60, 0.7, 0.2); ok('a sea aboard wets it at once', v.x > 0.9 && v.y > 0.5, `${v.x.toFixed(2)} ${v.y.toFixed(2)}`); let s = 0; while (v.y > 0 && s < 60) { stepWash(v, 0.1, 0, 0.2); s += 0.1; } ok('it runs off in seconds', s < 8, s.toFixed(1)); ok('and is still damp then', v.x > 0.8); while (v.x > 0 && s < 200) { stepWash(v, 0.1, 0, 0.2); s += 0.1; } ok('and dry in a minute and a half', s > 60 && s < 120, s.toFixed(0)); }
// a line under load: it cuts the sea; coming taut it throws beads; a slack one still in the water does nothing
{ const fly = (T0, T1, v) => { W.clear(); run(3); const o = {}; let x = 0; const c0 = touch.stats.calls; let k = 0; for (let i = 0; i < 120; i++) { x += v / 60; touch.line(o, x, 0, x + 3, 2.5, 0, i < 30 ? T0 : T1, 1 / 60); run(1 / 60); k = Math.max(k, W.stats().live); } return k + touch.stats.calls - c0; };
  const slack = fly(0.1, 0.1, 0), taut = fly(0.1, 0.8, 0), fight = fly(0.8, 0.8, 3); ok('a slack line at rest leaves the water alone', slack <= 1, slack); ok('one that comes taut throws drops', taut > slack + 4, taut); ok('one that races through a fight works the water more', fight > taut, fight); ok('and never floods it', fight < 160, fight); }
// something big turns under the surface
{ const c0 = touch.stats.calls, k = live(() => touch.boil(0, 0, 1.3, 1)); ok('a boil: a smooth patch, torn foam round it, rings', k > 6 && k < 30 && touch.stats.calls - c0 >= 3, k); }
// rings are seen from above (their quad faces down as it is laid: for a long time none was ever drawn)
ok('a ring is drawn from above', rip.mesh.material.side === THREE.DoubleSide);
// the wake of a tight circle: each row farther from her than the last, no wider inside than the circle, so it never crosses over itself
{ const { createWake, createLongWake } = await imp('ocean.js'), sea = { heightAt: () => 0, uniforms: { uDetailK: { value: 1 } } }, sc = new THREE.Scene(), Rt = 7, w = createWake(sc, sea), lw = createLongWake(sc, sea); let a = 0, tt = 0; const go = (f) => { for (let i = 0; i < 400; i++) { tt += 1 / 30; a -= 4 / Rt / 30; f(tt, Rt * Math.sin(a), Rt * Math.cos(a), Math.sin(a), Math.cos(a)); } };
  // she turns about (0, 0) with it to starboard: port is outward
  go((t, x, z, lx, lz) => w.update(t, x, z, lx, lz, 1)); const P = w.mesh.geometry.attributes.position.array, A = w.mesh.geometry.attributes.aData.array, rows = w.mesh.geometry.drawRange.count / 6; let grow = true, inn = 9e9; for (let i = 1; i < rows; i++) { if (A[i * 8 + 3] < A[i * 8 - 5] - 1e-3) grow = false; for (const j of [0, 1]) inn = Math.min(inn, Math.hypot(P[(i * 2 + j) * 3], P[(i * 2 + j) * 3 + 2])); }
  ok('the wake knows how far astern each row lies', grow && A[(rows - 1) * 8 + 3] > 20, A[(rows - 1) * 8 + 3].toFixed(0) + ' m'); ok('and keeps off the middle of a tight circle', inn > 0.4, inn.toFixed(2) + ' m of ' + Rt);
  { const slow = createWake(sc, sea), L = 3.4; for (let i = 0; i < 1500; i++) slow.update(i / 30, 0, i / 30 * 2, 1, 0, 0.6, 2.6, L); const q = slow.mesh.geometry.attributes.aData.array, m = slow.mesh.geometry.drawRange.count / 6; let at = 0; while (at < m && q[at * 8 + 3] < 7.2) at++; let up = true; for (let i = 1; i < m; i++) if (q[i * 8 + 1] < q[i * 8 - 7] - 1e-4) up = false; ok("a slow ship's foam is still young where it leaves her stern", q[at * 8 + 1] < 0.25 && up, q[at * 8 + 1].toFixed(2)); }
  if (lw) { tt = 0; a = 0; go((t, x, z, lx, lz) => lw.update(t, x, z, lx, lz, 4)); const Q = lw.mesh.geometry.attributes.position.array, m = lw.mesh.geometry.drawRange.count / 4; let r0 = 9e9; for (let i = 0; i < m; i++) if (i > 1) r0 = Math.min(r0, Math.hypot(Q[i * 3], Q[i * 3 + 2])); ok('nor does the long one', r0 > 0.4, r0.toFixed(2)); } }
// the anchor chain: its foam and drips are at the links as drawn, not on a straight line to the anchor
{ const n = 40, M = new Float32Array(n * 16); for (let i = 0; i < n; i++) { const u = i / (n - 1); M[i * 16 + 12] = 10 * u; M[i * 16 + 13] = 1.2 - 6 * (1 - (1 - u) ** 4); M[i * 16 + 14] = 0; }
  const b = { group: new THREE.Group(), heading: 0, speed: 0, wetness: 0, position: new THREE.Vector3(0, 0, -4), debug: { st: { bump: 0 }, anc: { state: 'raising', x: 10, y: -4.8, z: 0 }, roller: () => ({ x: 0, y: 1.2, z: 0 }), gear: { chain: { visible: true, count: n, instanceMatrix: { array: M } } } } };
  const f0 = touch.foam, d0 = touch.drip, F = [], G = []; touch.foam = (k, x) => { F.push(x); }; touch.drip = (x, y) => { G.push([x, y]); }; for (let i = 0; i < 240; i++) { t += 1 / 60; touch.boat(b, 1 / 60); } touch.foam = f0; touch.drip = d0;
  const sea = G.filter((q) => q[1] < -0.35 || q[0] > 1).length; ok('a chain coming up drips from its own links', G.length > 60 && sea === 0, `${G.length} drops, ${sea} off it`); ok('and breaks the water where it goes under', F.length > 3 && F.every((x) => x > 0.2 && x < 1), F.slice(0, 3).map((x) => x.toFixed(2)).join(' ')); }
// every ship's foam starts at her own stern (the brig once laid the sloop's: narrower than her hull, and faded before it left her)
{ const Y = await imp('shipyard.js'), off = []; Y.TIERS.forEach((q, i) => { const b = { tune: {} }; Y.applyTune(b, i, {}); const T = b.tune, len = (T.bow || 3.6) + 3.3; if (!T.twin && T.wakeL && len > 5 && (Math.abs(len / T.wakeL - 7) > 1.6 || T.wakeW < 0.85 * Math.min(T.bw || 1, 4.4))) off.push(q.id); }); ok('each ship lays a wake of her own size', off.length === 0, off.join(' ')); }
// weed and drift are pushed out of her way, by no more than it takes, and close behind her
{ const A = touch.lane, k = { ...A }, q = { x: 0, z: 0 }; Object.assign(A, { on: true, b: 1.2, bx: 0, bz: 4, sx: 0, sz: -4, tx: 0, tz: -14 }); let inside = 0, jump = 0, last = null, far = 0;
  for (let x = -6; x <= 6; x += 0.05) { touch.aside(x, 0, 0.5, q); const at = x + q.x; if (Math.abs(at) < 1.1) inside++; if (last !== null && Math.sign(x) === Math.sign(x - 0.05)) jump = Math.max(jump, Math.abs(at - last)); last = at; if (Math.abs(x) > 5) far = Math.max(far, Math.abs(q.x)); }
  ok('nothing afloat lies inside her hull', inside === 0, inside); ok('what is well clear of her does not move', far < 0.01, far.toFixed(3)); ok('and it slides, never jumps', jump < 0.12, jump.toFixed(3)); touch.aside(0.2, -13.9, 0.5, q); ok('the lane is closed where she was some seconds ago', Math.hypot(q.x, q.z) < 0.75, Math.hypot(q.x, q.z).toFixed(2)); Object.assign(A, k); }
// cost
{ W.clear(); run(4); const T = (f, k = 4000) => { for (let i = 0; i < 500; i++) f(); const a = performance.now(); for (let i = 0; i < k; i++) f(); return (performance.now() - a) / k * 1000; }; const boat = { group: new THREE.Group(), heading: 0, speed: 3, wetness: 0, debug: { st: { bump: 0 }, anc: { state: 'up', x: 0, y: 0, z: 0 }, roller: () => new THREE.Vector3() } };
  const idle = T(() => { t += 1 / 60; touch.boat(boat, 1 / 60); touch.update(1 / 60, t); }); ok('an idle frame costs next to nothing', idle < 60, idle.toFixed(1) + ' us'); }
console.log(bad ? `${bad} of ${n} FAILED` : `all ${n} ok`); process.exit(bad ? 1 : 0);
