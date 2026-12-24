// The Key's walls, floors and build moment in the running home.js (stand-in.mjs), on the game's own ground. Node only, about a minute:
//   node --import ./tests/zone/on-index.mjs tests/home/place-node.mjs          prints PASS / FAIL, exits 1 on a failure
// 1. Colliders and floors: only the built buildings' in world.boxes and world.obstacles, each once, on build, upgrade, load, new game,
//    joining a host, the host leaving, and changes made while away from home. Nobody else's are touched.
// 2. The player: standing anywhere on a plot when the walls or a raised floor come, they end clear of every wall, on a floor, with a way out,
//    alone and as a guest; standing well outside, nothing moves them. A save made inside a later wall is put right after the load.
// 3. The E point of every plot at every step, and before anything is built: dry, clear, and to be walked to.
// 4. The build moment: seven seconds; the old step's walls count until the new one's do and never neither; the old and new meshes trade
//    places part for part; nothing of it is left after. A guest who joins in the middle sees it as far as it is.
// 5. The floor under the walker: right heights, the terrace under a platform, and cheap.
// 6. The guest's Key is the host's: the same boxes and floors to a millimetre from the published block alone.
import * as THREE from 'three';
const { W } = await import('../layout/world-node.mjs');
import { readdirSync, readFileSync } from 'node:fs';
const { mkHome, mkPlayer, mkState, createHome, defaultHome, migrateHome, IDS, PLOTS, BUILD_SECONDS } = await import('./stand-in.mjs');
const { standNear, clearOf, WALKER, WORK, shownAt, workOrder, countBelow } = await import('../../home.js');
const { REGION, setRegion: switchRegion } = await import('../../region.js');
let bad = 0; const ok = (c, m, info = '') => { if (!c) { bad++; process.exitCode = 1; } console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c || info === '' ? '' : ' : ' + JSON.stringify(info).slice(0, 400)}`); };
const ALL = (n) => Object.fromEntries(IDS.map((id) => [id, n]));
const mineOf = (L) => L.filter((b) => b.home), world0 = { b: W.boxes.length, o: W.obstacles.length };
const loadLv = (S, lv) => { S.g.home = { ...defaultHome(), claimed: true, lv }; S.emit('load', S.g); };
const R = 0.35, clear = (x, z) => clearOf(x, z, W.boxes, W.obstacles, R - 0.01);

// ---- 1. colliders come and go cleanly
const A = await mkHome(W, {}); const { home, state, player } = A;
const consistent = (tag, H = home) => {
  const b = mineOf(W.boxes), o = mineOf(W.obstacles), P = H._placed;
  ok(b.length === P.boxes.length && new Set(b).size === b.length && b.every((x) => P.boxes.includes(x)) && o.length === P.obstacles.length && o.every((x) => P.obstacles.includes(x))
    && W.boxes.length - b.length === world0.b && W.obstacles.length - o.length + P.under.length === world0.o && P.under.every((x) => !W.obstacles.includes(x)), `${tag}: exactly the standing buildings' colliders, once each (${b.length} boxes, ${o.length} posts), and everyone else's as before`, { b: b.length, p: P.boxes.length, others: W.boxes.length - b.length, world0 });
};
consistent('nothing built'); ok(!mineOf(W.boxes).length && home._placed.floors.length === 0, 'nothing built: no walls or floors');
for (const n of [1, 2, 3]) { loadLv(state, ALL(n)); A.frame(0.1); consistent(`everything at step ${n} (a load)`); const ids = new Set([...mineOf(W.boxes), ...mineOf(W.obstacles)].map((b) => b.home)); ok(IDS.every((id) => ids.has(id) || home._placed.floors.some((f) => f.id === id)), `step ${n}: every building stops or carries the walker`, IDS.filter((id) => !ids.has(id) && !home._placed.floors.some((f) => f.id === id))); }
ok(mineOf(W.boxes).every((b) => Math.abs(b.r - Math.hypot(b.hw, b.hd)) < 1e-9 && b.top > W.groundAt(b.x, b.z) + 0.2 && b.top < 40), 'every box carries its reach and its height for the camera');
{ const others = W.boxes.slice(); const late = { x: 200, z: 200, hw: 1, hd: 1, rot: 0 }; W.boxes.push(late); world0.b++; loadLv(state, { house: 1 }); A.frame(0.1); ok(W.boxes.includes(late) && [...new Set(mineOf(W.boxes).map((b) => b.home))].join() === 'house', 'a wall someone else adds later stays; only the hut\'s own are left of ours'); W.boxes.splice(W.boxes.indexOf(late), 1); world0.b--; void others; }
state.g = { ...state.g, home: null }; state.emit('load', state.g); A.frame(0.1); consistent('a new game'); ok(!mineOf(W.boxes).length && !home.claimed, 'a new game: nothing of the last one is left');

// a build in order, each step
const upTo = (H, id, n) => { while (H.level(id) < n) { const r = H.build(id, { free: true, instant: true }); if (!r.ok) throw new Error(id + ' ' + r.reason); } };
home.claim(); upTo(home, 'house', 1); upTo(home, 'docks', 1); upTo(home, 'workshop', 3); A.frame(0.1); consistent('built one by one');

// a load in the middle of a build: that build is over, its step stands
{ home.build('smokehouse', { free: true }); A.frame(2); ok(!!home.building && !!home._group.getObjectByName('home-rising'), 'the smoke shed is going up');
  const saved = JSON.parse(JSON.stringify(state.g.home)); state.g.home = saved; state.emit('load', state.g); A.frame(0.1);
  ok(!home.building && !home._group.getObjectByName('home-rising') && !home._group.getObjectByName('home-scaffold') && home.level('smokehouse') === 1, 'loading a save made during it: the shed stands, the work is gone'); consistent('after that load');
  home.build('garden', { free: true }); A.frame(1); state.g.home = null; state.emit('load', state.g); A.frame(8); ok(!home.building && home.level('garden') === 0 && !mineOf(W.boxes).length, 'a new game during a build: it does not finish in the new game'); consistent('after that new game'); }

// ---- 1b. away from home (regions): a change there waits for the Key's own ground
{
  const homePkg = REGION.pkg;
  loadLv(state, { house: 1, workshop: 2, trophy: 2 }); A.frame(0.1); const g0 = home._placed.boxes.slice();
  switchRegion({ id: 'north-test', at: { x: 0, z: 0 }, atlas: { islands: [], zones: [] }, seabed: () => -60 });
  state.emit('catch', { speciesId: 'tuna', name: 'Tuna', weight: 80, length: 1.8, caughtDay: 3 });
  const r = home.build('garden', { free: true });
  ok(r.ok && home._placed.boxes.length === g0.length && home._placed.boxes.every((b, i) => b === g0[i]), 'a catch and a build while away: the Key is left as it is');
  switchRegion(homePkg); A.frame(0.1); consistent('back home after changes made away');
  const P = home._group.getObjectByName('home-buildings').geometry.attributes.position.array; let lo = 1e9; for (let i = 1; i < P.length; i += 3) lo = Math.min(lo, P[i]);
  ok(lo > -12, `drawn on the Key's own ground, not the other region's sea floor (lowest corner ${lo.toFixed(1)} m)`); A.frame(8); ok(!home.building && home.level('garden') === 1, 'the bed laid out while away is finished at home');
}

// ---- 2. nobody ends up in a wall
/** Clear of walls, on the floor there, and a way out of the place. */
const fine = (p, H) => { if (!clear(p.x, p.z)) return 'in a wall'; const h = W.walkHeight(p.x, p.z), g = W.groundAt(p.x, p.z); if (p.y < g - 0.05) return 'under the ground'; if (h > p.y + 0.1 && h - g < WALKER.head) return `under a floor ${(h - p.y).toFixed(2)} m up`;
  if (p.y - g > WALKER.head) return ''; const q = standNear(p.x, p.z, p.y, { surface: (x, z) => W.walkHeight(x, z), ground: (x, z) => W.groundAt(x, z), boxes: W.boxes, posts: W.obstacles, R: 11 }); return q ? 'shut in' : ''; };
{ const worst = []; let n = 0, moved = 0, far = 0, tMax = 0, tSum = 0;
  for (const lv of [1, 2, 3]) for (const id of IDS) {
    const p = PLOTS[id], before = lv > 1 ? { [id]: lv - 1 } : {}, bits = [];
    for (let u = -1.2; u <= 1.21; u += 0.48) for (let v = -1.2; v <= 1.21; v += 0.48) bits.push([u * p.w / 2, v * p.d / 2]);
    for (const [lx, lz] of bits) {
      const c = Math.cos(p.ry), s = Math.sin(p.ry), x = p.x + lx * c + lz * s, z = p.z - lx * s + lz * c;
      player.position.set(500, 0, 500); loadLv(state, before); A.frame(0.05); if (W.walkHeight(x, z) < WALKER.wade || !clear(x, z)) continue;
      player.mode = 'walk'; player.position.set(x, W.walkHeight(x, z), z); state.g.home.lv = { [id]: lv };
      home.refresh(); const t0 = performance.now(); A.frame(0.05); tMax = Math.max(tMax, performance.now() - t0); tSum += performance.now() - t0; n++;
      const w = fine(player.position, home), d = Math.hypot(player.position.x - x, player.position.z - z); if (d > 0.01) moved++; far = Math.max(far, d); if (w) worst.push([id, lv, +lx.toFixed(1), +lz.toFixed(1), w]);
    }
  }
  ok(!worst.length, `${n} places on the plots when a step appears: the player ends standing free each time (${moved} moved, at most ${far.toFixed(1)} m)`, worst.slice(0, 8)); ok(far < 14, 'never far'); console.log(`     (the check took ${(tSum / n).toFixed(1)} ms on average, once a change)`);
}
{ player.position.set(500, 0, 500); loadLv(state, {}); A.frame(0.05); const p = PLOTS.house, x = p.x + 14, z = p.z - 3; player.position.set(x, W.groundAt(x, z), z); player.velocity.set(1, 0, 1); loadLv(state, ALL(3)); A.frame(0.05); ok(player.position.x === x && player.position.z === z && player.velocity.x === 1, 'someone well clear of it all is not touched');
  const left = []; for (const m of ['helm', 'crew', 'dive']) { player.mode = m; player.position.set(PLOTS.house.x, 3, PLOTS.house.z); loadLv(state, ALL(2)); A.frame(0.05); if (player.position.x !== PLOTS.house.x) left.push(m); } ok(!left.length, 'at the helm, on deck and diving: left alone', left); player.mode = 'walk'; }
{ // a save made where a wall stands now: put right once the world is placed, not before
  state.worldHeld = true; loadLv(state, { house: 3 }); player.position.set(PLOTS.house.x, 6, PLOTS.house.z); A.frame(0.2); const still = player.position.x === PLOTS.house.x; player.position.y = W.groundAt(PLOTS.house.x, PLOTS.house.z); state.worldHeld = false; A.frame(0.1); ok(still && !fine(player.position, home), 'a save made inside a later wall: moved out after the load, once the world is placed', fine(player.position, home)); }

// ---- 3. the E points
{ const wrong = [], E = (id) => state.interactables.find((i) => i.id === 'home-plot-' + id); player.position.set(500, 0, 500); let tAll = 0;
  for (const n of [0, 1, 2, 3]) { loadLv(state, n ? ALL(n) : {}); A.frame(0.05);
    for (const id of IDS) { const it = E(id), t0 = performance.now(), x = it.x, z = it.z; tAll += performance.now() - t0; const y = W.walkHeight(x, z), p = PLOTS[id], d = Math.hypot(x - p.x, z - p.z);
      const q = standNear(x, z, y, { surface: (a, b) => W.walkHeight(a, b), ground: (a, b) => W.groundAt(a, b), boxes: W.boxes, posts: W.obstacles, R: 14, min: 0.1 }); if (!clear(x, z) || y < 0.1 || q || d > 12) wrong.push([id, n, y.toFixed(2), clear(x, z) ? 'clear' : 'in a wall', q === null ? 'reached' : 'no way there', d.toFixed(1)]); } }
  ok(!wrong.length, 'every plot\'s E point, unbuilt and at each step: dry, clear and to be walked to', wrong); console.log(`     (48 of them found in ${tAll.toFixed(0)} ms)`);
  const shut = []; for (const n of [1, 2, 3]) { loadLv(state, ALL(n)); A.frame(0.05); for (const id of IDS) { const d = home.spot(id, 'door'), it = E(id); if (d && Math.hypot(d.x - it.x, d.z - it.z) > 0.05) shut.push([id, n]); } }
  ok(!shut.length, 'and it is the door itself where there is one (a door that cannot be walked to sends E to the nearest place that can)', shut);
  // the veranda house: up the stone stair in the bank, and along the grass from either side, in plain straight lines at a walk
  { const p = PLOTS.house, c = Math.cos(p.ry), sn = Math.sin(p.ry), stop = []; loadLv(state, ALL(3)); A.frame(0.05);
    for (const [name, L] of Object.entries({ 'up the stair': [[-0.95, 9], [-0.95, 2.3]], 'from the right': [[5, 3.75], [-0.95, 3.75], [-0.95, 2.3]], 'from the left': [[-4.6, 3.75], [-0.95, 3.75], [-0.95, 2.3]] })) {
      let y = null; for (let i = 0; i + 1 < L.length; i++) for (let t = 0; t <= 1; t += 0.02) { const lx = L[i][0] + (L[i + 1][0] - L[i][0]) * t, lz = L[i][1] + (L[i + 1][1] - L[i][1]) * t, x = p.x + lx * c + lz * sn, z = p.z - lx * sn + lz * c, h = W.walkHeight(x, z); if (!clear(x, z) || (y !== null && Math.abs(h - y) > 0.32)) stop.push([name, +lx.toFixed(2), +lz.toFixed(2), clear(x, z) ? (h - y).toFixed(2) : 'wall']); y = h; } }
    ok(!stop.length, 'the veranda house: you walk straight to its door up the stair, from the right and from the left', stop.slice(0, 6)); }
  loadLv(state, ALL(3)); A.frame(0.05); const inside = home._spots.filter((s) => !clear(s.x, s.z)).map((s) => s.id); ok(!inside.length, 'no driftwood, stone or fronds to gather inside a finished building', inside);
  loadLv(state, ALL(1)); A.frame(0.05); }

// ---- 4. the build moment
{ const G = home._group, drawn = (n) => { const m = G.getObjectByName(n); return m && m.visible ? { from: m.geometry.drawRange.start / 3, n: Math.min(m.geometry.drawRange.count, m.geometry.attributes.position.count - m.geometry.drawRange.start) / 3, all: m.geometry.attributes.position.count / 3 } : null; };
  const lasting = () => G.children.filter((m) => m.visible && (m.isMesh || m.isPoints) && !m.isInstancedMesh).map((m) => m.name).sort().join();
  const probs = [];
  for (const id of IDS) for (const lv of [1, 2, 3]) {
    player.position.set(500, 0, 500); loadLv(state, { house: 1, docks: 1, workshop: 3, ...(id === 'workshop' ? {} : {}), [id]: lv - 1 }); if (id === 'house' && lv === 1) state.g.home.lv = {}; if (id === 'workshop') state.g.home.lv.workshop = lv - 1; home.refresh(); A.frame(0.05);
    const own = () => mineOf(W.boxes).filter((b) => b.home === id).length + mineOf(W.obstacles).filter((b) => b.home === id).length, n0 = own(), names0 = lasting();
    const r = home.build(id, { free: true }); if (!r.ok) { probs.push([id, lv, r.reason]); continue; }
    let swaps = 0, last = own(), t = 0, seen = -1, gone = -1; const fresh = [];
    while (home.building && t < 9) {
      const f = drawn('home-rising'), o = drawn('home-replaced'); fresh.push(f.n / f.all);
      if (f.n < seen) probs.push([id, lv, 'the new step shrinks']); seen = f.n; if (o) { if (o.from < gone) probs.push([id, lv, 'the old step comes back']); gone = o.from; }
      if (lv > 1 && !o) probs.push([id, lv, 'the old step vanishes', t]); if (lv > 1 && n0 && !own()) probs.push([id, lv, 'no walls at all', t]); if (lv > 1 && home._placed.of[id] == null) probs.push([id, lv, 'neither step counts', t]);
      if (own() !== last) { swaps++; last = own(); } A.frame(0.1, 0.1); t += 0.1;
    }
    if (Math.abs(t - BUILD_SECONDS) > 0.11) probs.push([id, lv, 'took', t]); if (swaps > 1) probs.push([id, lv, 'walls changed more than once', swaps]);
    if (fresh[0] > 0.02 || fresh[fresh.length - 1] < 1 || Math.max(...fresh.map((v, i) => (i ? v - fresh[i - 1] : 0))) > 0.65) probs.push([id, lv, 'not a steady growth', Math.max(...fresh.map((v, i) => (i ? v - fresh[i - 1] : 0)))]);
    if (drawn('home-rising') || drawn('home-replaced') || drawn('home-scaffold') || home._placed.of[id] !== home._placed.info[id]) probs.push([id, lv, 'left over']); if (home.level(id) !== lv) probs.push([id, lv, 'level']);
    if (names0 && lasting().split(',').length > 7) probs.push([id, lv, 'more draws than before', lasting()]);
  }
  ok(!probs.length, 'every step of every building goes up in seven seconds, over the old one, with one change of walls and nothing left behind', probs.slice(0, 8)); consistent('after all that building');
  ok(new Set(G.children.map((m) => m.name)).size === G.children.length, 'no mesh is there twice', G.children.map((m) => m.name));
  // order: what is up is always under what is still to come, and the panes do not stay lit
  const t3 = []; for (let i = 0; i < 9; i++) t3.push(shownAt(i)); ok(t3.every((v, i) => !i || v >= t3[i - 1]) && t3[0] === 0 && t3[7] === 1, 'the share that stands grows from none to all');
  const key = Float32Array.from([0.1, 0.2, 0.2, 0.9]); ok(countBelow(key, 0.2) === 1 && countBelow(key, 1) === 4 && countBelow(key, 0) === 0, 'countBelow');
  const pl = { x: 5, y: 2, z: 5, ry: 0.7 }, tri = (y) => [5, y, 5, 6, y, 5, 5, y + 0.2, 6], o = workOrder(Float32Array.from([...tri(5), ...tri(2.5), ...tri(3.5)]), pl, 4); ok(o.key.every((v, i) => (!i || v >= o.key[i - 1]) && v >= 0 && v <= 1) && [...o.order].sort().join() === '0,1,2', 'workOrder: every triangle once, keys ascending');
}

// ---- 5. the floor under the walker
{ loadLv(state, ALL(3)); A.frame(0.05); const wrong = [];
  for (const id of IDS) { const p = home._plots[id]; for (const w of home._placed.of[id].walk) { const lx = (w.x0 + w.x1) / 2, lz = (w.z0 + w.z1) / 2, c = Math.cos(p.ry), s = Math.sin(p.ry), x = p.x + lx * c + lz * s, z = p.z - lx * s + lz * c, h = W.walkHeight(x, z); if (h < w.y - 1e-6) wrong.push([id, 'low', h, w.y]);
    player.mode = 'walk'; player.position.set(x, w.y, z); const h2 = W.walkHeight(x, z), g = W.groundAt(x, z); if (h2 > w.y + 0.75 || h2 < Math.max(g, w.y) - 1e-6) wrong.push([id, 'for someone on it', h2, w.y]); } }
  ok(!wrong.length, 'every terrace, tread and deck carries whoever is on it, also under a higher one', wrong.slice(0, 5)); player.position.set(500, 0, 500);
  const xs = Array.from({ length: 2000 }, (_, i) => [Math.sin(i * 12.9) * 55, Math.cos(i * 78.2) * 55]); let sum = 0; for (const [x, z] of xs) sum += W.walkHeight(x, z);
  const time = () => { const t0 = performance.now(); for (let k = 0; k < 40; k++) for (const [x, z] of xs) sum += W.walkHeight(x, z); return (performance.now() - t0) / (40 * xs.length) * 1000; }; const full = Math.min(time(), time(), time()); loadLv(state, {}); A.frame(0.05); const none = Math.min(time(), time(), time());
  ok(full - none < 2 && Number.isFinite(sum), `the whole Key adds ${(full - none).toFixed(2)} microseconds to a ground query (${none.toFixed(2)} without)`); }

// ---- 5a. nothing of the island's own stands in the way on a deck (shore boulders lie under the jetty and the boat shed)
{ const stuck = []; for (const n of [1, 2, 3]) { loadLv(state, ALL(n)); A.frame(0.05); const J = home.jetty(), hx = Math.sin(J.heading), hz = Math.cos(J.heading); for (let d = 0; d < J.len - 0.5; d += 0.25) if (![-0.7, -0.35, 0, 0.35, 0.7].some((k) => clearOf(J.root.x + hx * d + hz * k, J.root.z + hz * d - hx * k, W.boxes, W.obstacles, R))) stuck.push([n, d]); }
  ok(!stuck.length, 'you can walk the jetty to its end at every step', stuck.slice(0, 6)); loadLv(state, {}); A.frame(0.05); ok(W.obstacles.length === world0.o, 'with nothing built the rocks are all solid again'); }

// ---- 5b. night: windows, spill and light points come up with the dusk, and a higher step is brighter
{ const { SHARED } = await import('../../shared.js'), G = home._group, cols = (n) => { const m = G.getObjectByName(n); return m ? Array.from(m.geometry.attributes.color.array) : []; }, sum = (n) => cols(n).reduce((v, q) => v + q, 0);
  loadLv(state, ALL(3)); const at = (n) => { SHARED.night.value = n; A.frame(0.05); return ['home-glass', 'home-glow', 'home-lights'].map(sum); }, day = at(0), dusk = at(0.35), dark = at(1), day2 = at(0);
  ok(dark.every((v, i) => v > day[i] + 1 && dusk[i] > day[i] && dusk[i] < dark[i] && Math.abs(day2[i] - day[i]) < 1e-3 * (1 + day[i])), 'panes, spill and light points: off by day, half up at dusk, full by night, off again', { day, dusk, dark });
  ok(day[2] === 0 && G.getObjectByName('home-glow').material.visible, 'by day no light points; the spill layer is drawn for the sheen on the pools');
  loadLv(state, { house: 3 }); at(0); ok(!G.getObjectByName('home-glow').material.visible, 'by day, with no pool built, the spill is not drawn'); loadLv(state, ALL(3)); at(1); ok(G.getObjectByName('home-glow').material.visible, 'by night it is');
  const dim = [], light = {}; for (const id of IDS) { light[id] = []; for (const n of [1, 2, 3]) { loadLv(state, { [id]: n }); const g = (N) => { SHARED.night.value = N; A.frame(0.05); return [cols('home-glass'), cols('home-glow')]; }, d = g(0), v = g(1), up = (k) => v[k].reduce((t, q, i) => t + Math.max(0, q - d[k][i]), 0); light[id].push(Math.round(up(0) + 3 * up(1))); } if (!(light[id][1] >= light[id][0] && light[id][2] > light[id][1])) dim.push(id); }
  ok(!dim.length, 'by night every building is brighter a step up', Object.fromEntries(dim.map((id) => [id, light[id]]))); SHARED.night.value = 0; }

// ---- 5c. far away: the shells, with the same silhouette as the buildings, and the shadow cast by the same shells near by
{ const G = home._group, seen = (d) => { A.frame(0.05, 0.05, { x: d, z: 0 }); return ['home-buildings', 'home-far', 'home-shadow', 'home-lights'].map((n) => (G.getObjectByName(n).visible ? 1 : 0)).join(''); }, S0 = [];
  loadLv(state, ALL(3)); S0.push(seen(0), seen(519), seen(530), seen(700), seen(530), seen(500), seen(3300));
  ok(S0.join() === '1011,1011,1011,0101,0101,1011,0000' || S0.join() === '1011,1011,0101,0101,0101,1011,0000', 'near: the buildings with the shells\' shadow; past 520 m the shells; past 3.2 km nothing; no flicker at the edge', S0);
  ok(G.getObjectByName('home-shadow').geometry === G.getObjectByName('home-far').geometry && G.getObjectByName('home-shadow').castShadow && !G.getObjectByName('home-buildings').castShadow, 'the shadow is the shells\' own geometry');
  const off = []; for (const id of IDS) for (const n of [1, 2, 3]) { loadLv(state, { [id]: n }); A.frame(0.05); const p = home._plots[id], ext = (m) => { const P = G.getObjectByName(m).geometry.attributes.position.array, c = Math.cos(p.ry), s = Math.sin(p.ry); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9; for (let i = 0; i < P.length; i += 3) { const dx = P[i] - p.x, dz = P[i + 2] - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c; y1 = Math.max(y1, P[i + 1] - p.y); if (P[i + 1] - p.y < 0.8) continue; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); } return [x0, x1, z0, z1, y1]; };
    const both = (u, v) => u.map((q, i) => (i % 2 || i === 4 ? Math.max(q, v[i]) : Math.min(q, v[i]))), a = both(both(ext('home-buildings'), ext('home-detail')), G.getObjectByName('home-leaves') ? ext('home-leaves') : ext('home-detail')), b = ext('home-far'); if ((b[4] < a[4] * 0.6 - 0.3 && id !== 'docks' && id !== 'garden') || b[4] > a[4] + 0.8 || b[1] - b[0] > a[1] - a[0] + 1.2 || b[3] - b[2] > a[3] - a[2] + 1.2) off.push([id, n, 'top ' + a[4].toFixed(1) + ' / ' + b[4].toFixed(1), 'wide ' + (a[1] - a[0]).toFixed(1) + ' / ' + (b[1] - b[0]).toFixed(1), 'deep ' + (a[3] - a[2]).toFixed(1) + ' / ' + (b[3] - b[2]).toFixed(1)]); }
  ok(!off.length, 'each shell is as high as its building (but for the jetty\'s lamp posts and the garden\'s poles) and no wider (building / shell)', off); }

// ---- 5d. the small parts: with the big ones they are the whole building, near by all of them, from the sea none, and one more draw at most
{ const G = home._group, by = (n) => G.getObjectByName(n), count = (n) => { const m = by(n); if (!m || !m.visible) return 0; const g = m.geometry; return Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position.count) / 3; };
  loadLv(state, ALL(3)); const at = (x, z) => { A.frame(0.05, 0.05, { x, z }); return [count('home-buildings'), count('home-detail'), count('home-glass')]; }, draws = () => G.children.filter((m) => m.visible && !m.isInstancedMesh && m.name.startsWith('home-')).length;
  const sea = at(190, 60), d0 = draws(), D = by('home-detail').geometry, small = D.attributes.position.count / 3, panes = by('home-glass').geometry.attributes.position.count / 3; ok(sea[1] === 0 && !by('home-detail').visible && sea[2] < panes, `from the sea ${sea[0] + sea[2]} triangles in walls and panes, ${small} small ones and ${panes - sea[2]} in the pools put away`, sea);
  const wrong = [], tri = (i) => { const v = D.index.array.subarray(i * 3, i * 3 + 3), P = D.attributes.position.array; return [(P[v[0] * 3] + P[v[1] * 3] + P[v[2] * 3]) / 3, (P[v[0] * 3 + 2] + P[v[1] * 3 + 2] + P[v[2] * 3 + 2]) / 3]; }; let most = 0;
  for (const id of IDS) { const p = PLOTS[id], [, n] = at(p.x, p.z), seen = new Set(); for (let i = 0; i < n; i++) seen.add(D.index.array[i * 3]); if (seen.size !== n) wrong.push([id, 'one twice']); most = Math.max(most, n);
    let all = 0, here = 0; const q = home._near.detail.of.find((o) => o.id === id), len = q.ends[q.ends.length - 1] - q.ends[0]; for (let i = 0; i < len; i++) { all++; if (seen.has((q.at + i) * 3)) here++; } if (here !== all) wrong.push([id, 'missing at the door', all - here]); for (let i = 0; i < n; i += 7) { const [x, z] = tri(i); if (Math.hypot(x - p.x, z - p.z) > 110) wrong.push([id, 'one far off']); } }
  ok(!wrong.length && draws() <= d0 + 1, `standing by any building all of it is drawn, each part once (at most ${most} small ones in all), in one more draw`, wrong);
  const J = home.jetty(), end = at(J.root.x + Math.sin(J.heading) * J.len, J.root.z + Math.cos(J.heading) * J.len)[1]; ok(end > 0, 'at the end of the jetty too');
  { const L = []; for (let x = 60; x < 130; x += 0.5) L.push(at(x, 8)[1]); const B = []; for (let x = 130; x > 60; x -= 0.5) B.push(at(x, 8)[1]); B.reverse(); ok(L.every((v, i) => !i || v <= L[i - 1] + 700) && L.at(-1) === 0 && L.some((v, i) => v > B[i]) && L.every((v, i) => v >= B[Math.min(i + 1, B.length - 1)]), 'they go a size at a time as you leave, and come back a little nearer than they went: no flicker'); }
  const lens = await mkHome(W, { camera: { fov: 38, position: new THREE.Vector3(190, 4, 60) } }), LG = lens.home._group, up = (fov) => { lens.camera.fov = fov; lens.frame(0.05); return LG.getObjectByName('home-detail').visible; }; lens.state.g.home = { ...defaultHome(), claimed: true, lv: ALL(3) }; lens.state.emit('load', lens.state.g); const bare = up(38), glass = up(38 / 8), after = up(38); lens.state.g.home = null; lens.state.emit('load', lens.state.g); lens.frame(0.05); LG.visible = false;
  ok(!bare && glass && !after, 'through a lens from the sea the small parts show, and go when it is lowered');
  loadLv(state, { house: 2, garden: 1 }); const two = at(PLOTS.house.x, PLOTS.house.z); ok(two[1] > 0 && home._near.detail.of.length === 2, 'with two buildings only theirs'); loadLv(state, {}); A.frame(0.05); ok(!by('home-detail'), 'with none there is no such mesh'); consistent('after the lens');
  const P = [], { smallParts } = await import('../../home.js'); loadLv(state, ALL(3)); A.frame(0.05); const B0 = by('home-buildings').geometry.attributes.position.array.slice(0, 6000 * 9); for (let i = 0; i < 9; i++) { const t0 = performance.now(); smallParts(B0, home._plots.house); P.push(performance.now() - t0); } P.sort((a, b) => a - b); ok(P[4] < 12, `sorting a building of 6,000 triangles takes ${P[4].toFixed(1)} ms, once`);
}

// ---- 6. co-op: a guest on the host's Key
{ const gW = () => JSON.parse(JSON.stringify(sharedW.home)), sharedW = {}, fns = [], hNet = { mode: 'host', peers: () => [], on() {}, onRequest() {}, hostPresence: () => null };
  loadLv(state, {}); A.frame(0.05); A.home._group.visible = false;
  // the host's module on a world of its own (its colliders would mix with the guest's in the one world here)
  const wall = () => { const V = { ...Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(W)).filter(([k]) => !['boxes', 'obstacles', 'walkHeight', 'boxesNear', 'obstaclesNear'].includes(k)).map(([k, d]) => [k, d.get ? d.get.call(W) : d.value])), boxes: W.boxes.filter((b) => !b.home), obstacles: W.obstacles.filter((b) => !b.home), walkHeight: (x, z) => W.groundAt(x, z) }; return V; };
  const Wh = wall(), Wg = wall(), Hh = await mkHome(Wh, { net: hNet, sharedW }), gp = { w: {} };
  const gNet = { mode: 'solo', peers: () => [], on: (e, f) => fns.push(f), onRequest() {}, hostPresence: () => (gNet.mode === 'guest' ? { w: gp.w } : null), request: () => 1 }, Gg = await mkHome(Wg, { net: gNet });
  const sync = () => { gp.w = { home: gW() }; }, both = (s) => { for (let t = 0; t < s; t += 0.1) { Hh.frame(0.1, 0.1); sync(); Gg.frame(0.1, 0.1); } };
  const sameKey = () => { const f = (w) => JSON.stringify([w.boxes, w.obstacles].map((L) => mineOf(L).map((b) => [b.home, +b.x.toFixed(3), +b.z.toFixed(3), +(b.hw || b.r).toFixed(3), +(b.hd || 0).toFixed(3)]))), a = f(Wh), b = f(Wg); return a === b && JSON.stringify(Hh.home._placed.floors.map((q) => [q.id, ...q.r])) === JSON.stringify(Gg.home._placed.floors.map((q) => [q.id, ...q.r])); };
  Gg.state.g.home = { ...defaultHome(), claimed: true, lv: { garden: 2 } }; Gg.state.emit('load', Gg.state.g); Gg.frame(0.1); ok(mineOf(Wg.boxes).every((b) => b.home === 'garden') && mineOf(Wg.boxes).length > 0, 'before joining: the guest\'s own garden');
  Hh.state.g.home = { ...defaultHome(), claimed: true, lv: { ...ALL(2), house: 1, garden: 1 } }; Hh.state.emit('load', Hh.state.g); Hh.frame(1.2); sync(); gNet.mode = 'guest'; for (const f of fns) f('guest'); Gg.frame(0.6); ok(sameKey(), 'after joining: the host\'s walls and floors exactly');
  Gg.player.mode = 'walk'; const hp = PLOTS.garden, gx = hp.x, gz = hp.z; const o0 = JSON.stringify(Object.keys(sharedW.home).sort());
  Hh.home.build('house', { free: true }); both(1.5); ok(Gg.home.building && Gg.home.building.id === 'house' && Gg.home._group.getObjectByName('home-rising') && Gg.home._group.getObjectByName('home-replaced') && mineOf(Wg.boxes).some((b) => b.home === 'house'), 'the guest sees the cottage go up, the hut standing meanwhile with its walls', Gg.home.building);
  const p1 = PLOTS.house; Gg.player.position.set(p1.x + 3, Wg.walkHeight(p1.x + 3, p1.z), p1.z); both(7.5); ok(!Gg.home.building && !Hh.home.building && sameKey(), 'and it stands for both, the same'); ok(clearOf(Gg.player.position.x, Gg.player.position.z, Wg.boxes, Wg.obstacles, 0.34), 'the guest standing there is moved out of the new wall');
  Hh.home.build('garden', { free: true }); both(3.5); const late = await mkHome(wall(), { net: { ...gNet, on() {} } }); late.frame(0.3); const lm = late.home._group.getObjectByName('home-rising'); ok(late.home.building && late.home.building.t > 3 && lm.geometry.drawRange.count > 0, 'one who joins in the middle of a build sees it as far as it is', late.home.building);
  ok(JSON.stringify(Object.keys(sharedW.home).sort()) === o0 && o0 === '["b","c","cr","f","l","m","mt"]', 'the published block has the same fields as before', o0);
  gNet.mode = 'solo'; gp.w = {}; for (const f of fns) f('solo'); Gg.frame(8); ok(!Gg.home.building && mineOf(Wg.boxes).every((b) => b.home === 'garden') && Gg.home.level('garden') === 2 && Gg.home.level('house') === 0, 'the host leaves in the middle: the guest\'s own Key again, with nothing of the host\'s'); void gx; void gz;
  gNet.mode = 'solo'; Gg.home.claim(); Gg.home.build('house', { free: true }); Gg.frame(1); let evs = 0; Gg.state.on('home-built', () => evs++); sync(); gNet.mode = 'guest'; for (const f of fns) f('guest'); ok(evs === 1 && Gg.state.g.home.lv.house === 1 && !Gg.home.building, 'joining a friend while your own hut goes up: it counts as built in your save'); }

// ---- 7. old saves keep every building
{ const dir = new URL('../saves/fixtures/', import.meta.url), files = []; const walk = (u) => { for (const e of readdirSync(u, { withFileTypes: true })) if (e.isDirectory()) walk(new URL(e.name + '/', u)); else if (e.name.endsWith('.json')) files.push(new URL(e.name, u)); }; walk(dir);
  let n = 0; const lost = []; for (const f of files) { let g; try { g = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { continue; } const find = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 4) return; if (o.lv && o.taken && 'claimed' in o) { n++; const m = migrateHome(o); if (o.claimed) for (const id of IDS) if ((o.lv[id] | 0) !== (m.lv[id] | 0)) lost.push([f.pathname.split('/').pop(), id]); state.g.home = o; state.emit('load', state.g); A.frame(0.05); if (o.claimed) for (const id of IDS) if ((o.lv[id] | 0) !== home.level(id)) lost.push([f.pathname.split('/').pop(), id, 'shown']); return; } for (const k in o) find(o[k], d + 1); }; find(g); }
  ok(n > 0 && !lost.length, `${n} saved Keys in the fixtures: every building kept and shown`, lost); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
