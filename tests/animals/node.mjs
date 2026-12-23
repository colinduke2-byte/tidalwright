// The big animals' bodies and the water (animalwater.js, swimpose.js, encounters.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/animals/node.mjs
//   1. the wave of a tail stroke travels from nose to tail in the right plane, and the head is steadier than the tail;
//   2. the beat follows from speed and length: every big swimmer goes a sensible part of its length with each beat, a big one
//      beats slower than a small one, and the beat never falls with speed;
//   3. the water: a body coming down throws drops and foam, a fin cuts a V, a whale leaves its footprint, a breath only comes from
//      what breathes; an animal deep down, far off or in a replayed catch-up makes nothing; the pool is never overrun;
//   4. the scripts on a real sea (waves of 0.6 m): whales, orcas, dolphins and a pod come up through the sea where it is, blow
//      at the surface, lift their flukes, keep off the bed, and two animals are never in step.
import * as THREE from 'three';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { SPECIES, speciesById } from '../../sealife.js';
import { spineAt } from '../../swimbend.js';
import { beatHz, tailDriven, PoseFilter } from '../../swimpose.js';
import { createAnimalWater, shapeOf, STATIONS, WK, liftShare } from '../../animalwater.js';
import { createEncounters } from '../../encounters.js';
import { setRegion } from '../../region.js';
import HOME from '../../regions/home/region.js';
import NORTH from '../../regions/north/region.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const TAU = Math.PI * 2;
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window ??= {};

// ---- 1 and 2: the stroke
const big = SPECIES.filter((sp) => tailDriven(sp) && sp.length > 1);
{
  let bad = [], plane = [], head = [];
  for (const sp of big) {
    const ax = sp.swim.mode === 'vertical' ? 1 : 0, W = sp.swim;
    const crest = (s) => { let b = -9, at = 0; for (let k = 0; k < 720; k++) { const v = spineAt(sp, s, k / 720 * TAU, 1, 0, 0)[ax] ; if (v > b) { b = v; at = k / 720 * TAU; } } return at; };
    const s0 = Math.max(W.start + 0.1, 0.45); let d = crest(s0 + 0.15) - crest(s0); d -= TAU * Math.round(d / TAU); if (!(d > 0.02)) bad.push(sp.id);   // the crest gets further back later
    if ((sp.family === 'cetacean') !== (W.mode === 'vertical') && /cetacean|shark/.test(sp.family)) plane.push(sp.id);
    const sw = (s) => { let m = 0; for (let k = 0; k < 64; k++) m = Math.max(m, Math.abs(spineAt(sp, s, k / 64 * TAU, 1, 0, 0)[ax])); return m; };
    if (!(sw(0.02) < 0.5 * sw(1))) head.push(sp.id);
  }
  ok(`the wave runs from nose to tail (${big.length} big swimmers)`, !bad.length, bad.join());
  ok('whales and dolphins beat up and down, sharks side to side', !plane.length, plane.join());
  ok('the head is steadier than the tail', !head.length, head.join());
  bad = []; let lo = 9, hi = 0;
  for (const sp of big) { const U = (sp.speed[0] + sp.speed[1]) / 2, st = U / beatHz(sp.length, U) / sp.length; lo = Math.min(lo, st); hi = Math.max(hi, st); if (st < 0.3 || st > 1.5) bad.push(`${sp.id} ${st.toFixed(2)}`); }
  ok('at its cruise each goes 0.3 to 1.5 of its length with a beat', !bad.length, bad.join() || `${lo.toFixed(2)} to ${hi.toFixed(2)}`);
  let mono = true; for (const L of [1, 2.6, 7, 13, 23]) for (let u = 0; u < 15; u += 0.1) if (beatHz(L, u + 0.1) < beatHz(L, u)) mono = false;
  ok('the beat never falls as an animal speeds up', mono);
  ok('a big whale is slow, a dolphin quick, at the same speed', beatHz(23, 3) < beatHz(13, 3) && beatHz(13, 3) < beatHz(7, 3) && beatHz(7, 3) < 0.6 * beatHz(2.6, 3), [23, 13, 7, 2.6].map((L) => beatHz(L, 3).toFixed(2)).join(' < ') + ' Hz');
  // the body of a whale lies along the path it swims: over the top of a rise its nose and tail hang
  const sp = speciesById('humpback'), P = new PoseFilter(1, sp); let worst = 0;
  for (let k = 0; k < 300; k++) { const t = k / 30, a = t * 0.5; P.step(0, 1 / 30, 0, 6 * Math.sin(a), 2.6 * t, 0, Math.atan2(3 * Math.cos(a), 2.6), 0); if (a > 1.2 && a < 1.9) worst = Math.min(worst, P.arch[0]); }
  ok('a whale going over the top bows its back', worst < -1, `arch ${worst.toFixed(2)}`);
}

// ---- 3: the water
const sea = { t: 0, heightAt: (x, z, t = 0) => 0.6 * Math.sin(x * 0.12 + t * 0.8) + 0.2 * Math.sin(z * 0.3 - t) };
{
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(0, 3, 20);
  const W = createAnimalWater({ scene, ocean: sea, camera, ground: () => -40 }), F = W.fx, dt = 1 / 30;
  const count = (k) => { let n = 0; for (let i = 0; i < F.hi; i++) if (F.life[i] > 0 && F.kind[i] === k) n++; return n; };
  const run = (id, secs, f, s = 1) => { const G = shapeOf(speciesById(id)), b = {}; W.clear(); let max = 0; for (let k = 0; k * dt < secs; k++) { const t = k * dt, p = f(t); W.setTime(t); W.touch(b, G, p[0], p[1], p[2], p[3] ?? 0, p[4] ?? 0, p[5] ?? 0, s, dt); W.update(dt, t); max = Math.max(max, F.live); } return max; };
  ok('nothing alive: no draw at all', !F.mesh.visible && F.live === 0);
  run('humpback', 3, (t) => [0, -14, t * 2.5]); ok('a whale well below makes nothing', F.live === 0);
  run('humpback', 3, (t) => [900, -0.4, t * 2.5]); ok('nor does one 900 m off', F.live === 0);
  const flat = run('humpback', 1.2, (t) => [0, 3 - 4.9 * (t + 0.2) ** 2 + 0.5, t * 2, 0, 0, 1.4]), fl = flat; ok('a whale falling on its side throws sheets and leaves foam', fl > 250 && count(WK.foam) > 10, `${fl} quads, ${count(WK.foam)} of foam at the end`);
  ok('and the pool is never overrun', fl <= F.n);
  const nose = run('dolphin', 1.2, (t) => [0, 1.2 - 4.9 * t * t - 1 * t, t * 5, 0, -1.0]); const flatD = run('dolphin', 1.2, (t) => [0, 1.2 - 4.9 * t * t - 1 * t, t * 5, 0, 0, 1.4]);
  ok('a dolphin going in nose first splashes less than one on its side', nose < flatD * 0.8 && nose > 5, `${nose} against ${flatD}`);
  run('humpback', 8, (t) => [0, -1.9 + sea.heightAt(0, t * 2.4, t), t * 2.4]); ok('a whale just under leaves its smooth footprint', count(WK.slick) >= 2, `${count(WK.slick)} patches`);
  run('greatwhite', 3, (t) => [0, sea.heightAt(0, t * 2, t) - 0.75, t * 2]); ok('a fin cuts a V', count(WK.crest) >= 4 && count(WK.drop) < 25, `${count(WK.crest)} crests, ${count(WK.drop)} drops`);
  W.clear(); W.blow({}, shapeOf(speciesById('greatwhite')), 0, 0, 0, 0, 0, 1); W.update(dt, 0); W.update(dt, 0); ok('a shark has no breath to blow', F.live === 0);
  W.blow({}, shapeOf(speciesById('bluewhale')), 0, -1, 0, 0, 0, 1); let topY = 0; for (let k = 0; k < 90; k++) { W.update(dt, k * dt); for (let i = 0; i < F.hi; i++) if (F.life[i] > 0) topY = Math.max(topY, F.p[i * 3 + 1]); }
  ok('a blue whale\'s blow stands 6 to 12 m', topY > 6 && topY < 12, `${topY.toFixed(1)} m`);
  { const hi = (id, top, vz, roll) => { let h = 0, stay = 0; const G = shapeOf(speciesById(id)), b = {}; W.clear(); let y = top, vy = 0; for (let k = 0; k < 150; k++) { const t = k * dt; vy -= 9.8 * dt; if (y > -2) y += vy * dt; W.setTime(t); W.touch(b, G, 0, y + sea.heightAt(0, t * vz, t), t * vz, 0, roll ? 0 : Math.atan2(vy, vz), roll, 1, dt); W.update(dt, t); for (let i = 0; i < F.hi; i++) if (F.life[i] > 0) { if (F.kind[i] === WK.drop) h = Math.max(h, F.p[i * 3 + 1] - sea.heightAt(F.p[i * 3], F.p[i * 3 + 2], t)); if (k === 149 && F.kind[i] === WK.foam) stay++; } } return { h, stay }; };
    let told = 0; W.onBig = () => told++; const leap = hi('dolphin', 1.6, 6, 0), hop = hi('dolphin', 0.35, 2.5, 0), n1 = told, br = hi('humpback', 3, 1.6, 1.6); W.onBig = null;
    ok('a full leap throws water over a metre up and its foam is there 4 s later; a small hop does neither so far', leap.h > 1 && leap.stay >= 8 && hop.h < 0.75 * leap.h && hop.stay < leap.stay, `${leap.h.toFixed(1)} m and ${leap.stay} patches, a hop ${hop.h.toFixed(1)} m and ${hop.stay}`);
    ok('a breach throws it 3 to 9 m up', br.h > 3 && br.h < 9 && br.stay > 25, `${br.h.toFixed(1)} m, ${br.stay} patches`); ok('and only the big ones frighten what swims there', n1 === 1 && told === 2, `${n1}, ${told}`); }
  let off = 0; for (let k = 0; k < 40; k++) W.foamAt(k, 5, 1, 0.5, 5); for (let k = 0; k < 20; k++) { W.setTime(3); W.update(dt, 3); } for (let i = 0; i < F.hi; i++) if (F.life[i] > 0 && F.kind[i] === WK.foam) off = Math.max(off, Math.abs(F.p[i * 3 + 1] - sea.heightAt(F.p[i * 3], F.p[i * 3 + 2], 3)));
  ok('foam lies on the waves', off < 0.15, `${off.toFixed(3)} m off at most`);
  W.clear(); W.quiet = true; W.splash(0, 0, 1, 8); W.blow({}, shapeOf(speciesById('humpback')), 0, 0, 0, 0, 0, 1); W.update(dt, 0); ok('a replay being caught up makes none', F.live === 0); W.quiet = false;
  ok('the sea lifts what is at the surface, not what is deep', liftShare(-0.4, 13) === 1 && liftShare(2, 2.6) === 1 && liftShare(-12, 13) === 0 && liftShare(-7, 2.6) === 0);
  let bad = 0; for (const a of [F.p, F.v]) for (let i = 0; i < F.hi * 3; i++) if (!Number.isFinite(a[i])) bad++; ok('no broken numbers', bad === 0);
  W.dispose();
}

// ---- 4: the scripts on the sea
const script = (id, secs, { depth = -60, seed = 7, speed = 0, dt = 1 / 30 } = {}) => {
  setRegion(id === 'orcas' ? NORTH : HOME);   // (the orcas are the north's)
  const real = Math.random; let s = seed; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * 11 / 24;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000), boat = { position: new THREE.Vector3(2000, 0, 2000), speed, heading: 0.3, hullBow: 3.5 };
  const player = { mode: 'helm', position: boat.position, prompt: '', say() {} };
  const enc = createEncounters({ scene, world: { groundAt: () => depth }, ocean: sea, camera, player, boat, state }); let t = 0; const rows = [], blows = [], b0 = enc.water.blow; let top = 0;
  enc.water.blow = (b, G, x, y, z, ...r) => { blows.push({ t, y: y + Math.sin(r[1]) * G.hole * (r[2] ?? 1) - sea.heightAt(x, z, t), up: G.up[2], s: r[2] ?? 1 }); return b0(b, G, x, y, z, ...r); };
  enc.force(id);
  for (let k = 0; k * dt < secs && enc.active.length; k++) {
    t += dt; boat.position.x += Math.sin(boat.heading) * speed * dt; boat.position.z += Math.cos(boat.heading) * speed * dt; camera.position.set(boat.position.x, 4, boat.position.z);
    state.g.time += dt; enc.update(dt, t); top = Math.max(top, enc.water.stats().live); const fr = []; scene.traverse((o) => { if (o.isInstancedMesh && /^encounter-(humpback|orca|dolphin)$/.test(o.name)) { const e = o.instanceMatrix.array, w = o.geometry.attributes.aSwim.array; for (let i = 0; i < o.count; i++) { const q = i * 16; if (e[q + 13] < -900) continue; const sc = Math.hypot(e[q + 8], e[q + 9], e[q + 10]); fr.push({ x: e[q + 12], y: e[q + 13], z: e[q + 14], f: [e[q + 8] / sc, e[q + 9] / sc, e[q + 10] / sc], s: sc, ph: w[i * 2], sea: sea.heightAt(e[q + 12], e[q + 14], t) }); } } }); rows.push(fr);
  }
  enc.stop(); enc.water.dispose(); Math.random = real; return { rows, blows, top };
};
for (const [id, sid, secs, speed] of [['whale', 'humpback', 75, 0], ['orcas', 'orca', 80, 0], ['dolphins', 'dolphin', 50, 5], ['pod', 'humpback', 70, 0]]) {
  const G = shapeOf(speciesById(sid)), R = script(id, secs, { speed }), n = R.rows[5]?.length ?? 0; let broken = 0, out = 0, step = 0;
  for (let k = 0; k < R.rows.length; k++) for (let i = 0; i < R.rows[k].length; i++) { const a = R.rows[k][i]; if (![a.x, a.y, a.z, a.ph].every(Number.isFinite)) broken++; if (a.y + G.up[2] * a.s > a.sea + 0.05) out++; const b = R.rows[k - 1]?.[i]; if (b && k > 90) step = Math.max(step, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 30); }
  ok(`${id}: ${n} animals, every number sound`, n > 0 && !broken);
  ok(`${id}: they show their backs`, out > 30, `${out} animal frames with a back out`);
  ok(`${id}: they breathe, and only with the back at the sea's own surface`, R.blows.length >= 2 && R.blows.every((b) => b.y > -G.up[2] * b.s - 0.55 && b.y < 1.6), `${R.blows.length} breaths, middles ${Math.min(...R.blows.map((b) => b.y)).toFixed(2)} to ${Math.max(...R.blows.map((b) => b.y)).toFixed(2)} m from the sea`);
  let same = 0, pairs = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { let d = 0, m = 0; for (let k = 60; k < R.rows.length; k += 5) { const a = R.rows[k][i], b = R.rows[k][j]; if (a && b) { d += Math.cos(a.ph - b.ph); m++; } } pairs++; if (d / m > 0.97) same++; }
  ok(`${id}: no two beat in step`, same === 0, `${pairs} pairs`);
  ok(`${id}: the water stays in its pool`, R.top > 10 && R.top <= 2200, `at most ${R.top} quads`);
  if (id === 'whale') {
    let up = 0, hi = -9; for (const fr of R.rows) { const a = fr[0]; if (!a) continue; const ty = a.y + a.f[1] * G.z[6] - a.sea; if (a.f[1] < -0.6) { hi = Math.max(hi, ty); if (ty > 0.8) up++; } }
    ok('whale: the flukes stand clear of the sea as it sounds', up / 30 > 0.8 && hi > 1.2 && hi < 6, `${(up / 30).toFixed(1)} s, ${hi.toFixed(1)} m up`);
    const br = Math.max(...R.rows.map((fr) => (fr[0] ? fr[0].y - fr[0].sea : -9))); ok('whale: it breaches', br > 2, `middle ${br.toFixed(1)} m over the sea`);
  }
}
{ // no two meetings alike, the same one for host and guest; and a boat bearing down on a whale moves it, one far off does not
  const sig = (seed) => { const R = script('dolphins', 100, { speed: 5, seed }); let top = -9, air = 0; for (const fr of R.rows) for (const a of fr) { top = Math.max(top, a.y - a.sea); if (a.y - a.sea > 0.7) air++; } return `${R.rows[5].length} for ${(R.rows.length / 30).toFixed(0)} s, ${top.toFixed(1)} m, ${(air / 30).toFixed(0)} s in the air`; };
  const S = [3, 11, 29, 47, 71].map(sig); ok('five dolphin meetings, five different ones', new Set(S).size === 5, S.join(' | ')); ok('the same seed gives the same one', sig(29) === S[2]);
  const A = script('whale', 40, { seed: 5 }), B = script('whale', 40, { seed: 5 }); let d = 0; for (let k = 0; k < A.rows.length; k++) d = Math.max(d, Math.hypot(A.rows[k][0].x - B.rows[k][0].x, A.rows[k][0].y - B.rows[k][0].y)); ok('and the same whale', d < 1e-6);
  let hop = 0; for (const seed of [2, 3, 4]) { const O = script('orcas', 110, { seed }); for (const fr of O.rows) for (const a of fr) if (a.f[1] > 0.75 && a.y > -4) hop++; }
  ok('orcas passing a boat that lies quiet: now and then one stands up for a look', hop > 30, `${(hop / 30).toFixed(0)} s in three passes`);
}
{ const R = script('whale', 75, { depth: -16 }); let low = 9; const G = shapeOf(speciesById('humpback')); for (const fr of R.rows) for (const a of fr) low = Math.min(low, a.y + Math.min(a.f[1] * G.z[0], a.f[1] * G.z[6]) * a.s + 16); ok('over a bed 16 m down nose and tail stay out of the sand', low > 0, `closest ${low.toFixed(1)} m`); }
// ---- flying fish: never through the player's hull, small or great, and clear of the waves
for (const hullShape of [null, { a: 3.55, b: 1.25, c: 0.1 }, { a: 14, b: 3.4, c: 0.5 }]) {
  const { createPelagic } = await import('../../pelagic.js'), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000), boat = { position: new THREE.Vector3(), heading: 0.6, speed: 7, hullShape };
  const p = createPelagic({ scene, world: { groundAt: () => -40 }, ocean: sea, camera, boat, landmarks: null, birds: false }); p.seed(5);
  const A = hullShape?.a ?? 3.55, B = hullShape?.b ?? 1.25, c = hullShape?.c ?? 0.1; let seen = 0, inside = 0, low = 9;
  for (let i = 0; i < 30 * 180; i++) {
    const t = i / 30, fx = Math.sin(boat.heading), fz = Math.cos(boat.heading); boat.heading += 0.12 * Math.sin(t * 0.4) / 30; boat.position.x += fx * boat.speed / 30; boat.position.z += fz * boat.speed / 30;
    camera.position.set(boat.position.x, 4, boat.position.z); p.update(1 / 30, t, boat.position, 'helm');
    for (const f of p.flyingFish([])) { const X = f.x - boat.position.x, Z = f.z - boat.position.z, lz = X * Math.sin(boat.heading) + Z * Math.cos(boat.heading) - c, lx = X * Math.cos(boat.heading) - Z * Math.sin(boat.heading); seen++; if ((lz / A) ** 2 + (lx / B) ** 2 < 1) inside++; low = Math.min(low, f.y - sea.heightAt(f.x, f.z, t)); }
  }
  ok(`flying fish keep out of a hull of ${(A * 2).toFixed(0)} m`, seen > 500 && inside === 0, `${seen} seen, ${inside} inside`); ok('and in the air they are over the waves', low > -0.05, `lowest ${low.toFixed(2)} m`);
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
