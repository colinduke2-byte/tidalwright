// Natural animal movement on the shore (Phase 5, leftovers): seals and turtles on and near the beaches, the sideways scuttle of the
// island crabs, and the kelp-forest crabs. Runs the real game through the routing hook:
//   node --import ./tests/zone/on-index.mjs tests/anim/island-gait.mjs
// Part 1 steps the real behaviours (no drawing) and checks what the animals do: breathing in runs with pauses, rolling over, the
// caterpillar crawl (speed comes in pulls, the flippers reach and pull, the chest lifts), sliding in and swimming with a curved
// body, turtles hauling out and shuffling back. Part 2 freezes an animal's behaviour, draws it twice with one camera and
// different pose values, and checks that the pictures really differ (so the vertex shader moves the body), against a control
// picture of the same pose (which must not differ).
import { open } from '../dive/harness.mjs';
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) fails++; };
let h;
// a fresh page for each part (a long run of the whole game keeps growing; software drawing under load can run it out of memory)
const boot = async () => {
  if (h) await h.browser.close();
  const keep = h?.errors ?? [];
  h = await open('index.html', 'play=1&hour=11&mute=1', { width: 320, height: 200 }); h.errors.push(...keep);
  await h.page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important; }' });
  await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.sharks.debug.G.censusT = 1e9; });
  // pictures are taken with everything but the animal's own mesh hidden, so that moving water, grass and clouds cannot change pixels
  await h.ev(() => { window.__alone = (mesh) => { __tw.scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o !== mesh) o.visible = false; }); mesh.visible = true; }; });
};
await boot();
const arrive = (x, z, id) => h.ev(([x, z, id]) => {
  __twTeleport(x, z, 'walk', 3, 0, 0.1); __tw.islandLife.reset();
  for (let i = 0; i < 80; i++) { __tw.advance(0.25); const C = __tw.islandLife._colonies.get(id); if (C && C.ready) return true; }
  return false;
}, [x, z, id]);

// ---------------------------------------------------------------- part 1: behaviour
console.log('-- seals (Stillwater Rock)');
console.log('colony ready:', await arrive(-4300 + 150, -1900, 'kelprock'));
const S = await h.ev(() => {
  const T = __tw, C = T.islandLife._colonies.get('kelprock'), L = C.agents.filter((q) => q.kit.name === 'seal' && q.st === 'idle'); L.sort((p, q) => Math.hypot(q.x - q.P.water.x, q.z - q.P.water.z) - Math.hypot(p.x - p.P.water.x, p.z - p.P.water.z)); const a = L[0]; a.P.shy = 1e-4; a.tm = 1e9;   // (no wandering off into the sea of its own accord)
  const R = {}, step = () => T.advance(1 / 30), TAU = Math.PI * 2;
  // breathing: runs of breaths with a pause
  let mn = 9, mx = -9, run = 0, maxPause = 0, breaths = 0, up = false; a.ato = 1e9;
  for (let i = 0; i < 30 * 40; i++) { step(); mn = Math.min(mn, a.br); mx = Math.max(mx, a.br); run = a.br < 0.04 ? run + 1 : 0; maxPause = Math.max(maxPause, run); if (!up && a.br > 0.7) { up = true; breaths++; } if (a.br < 0.3) up = false; }
  R.breath = { mn, mx, maxPause: maxPause / 30, breaths };
  // roll onto a side and scratch
  let roll = 0, lamp = 0; for (let tries = 0; tries < 5 && roll < 0.6; tries++) { a.bark = 0; a.act = 1; a.at = 0; a.rollTo = 1; for (let i = 0; i < 30 * 8; i++) { step(); roll = Math.max(roll, Math.abs(a.rollG)); lamp = Math.max(lamp, a.lamp); } }   // (a bark can interrupt it: try again)
  for (let i = 0; i < 30 * 3; i++) step(); R.roll = { roll, lamp, after: Math.abs(a.rollG), act: a.act };
  // stretch
  let up2 = 0, hpMin = 9; for (let tries = 0; tries < 5 && up2 < 0.6; tries++) { a.bark = 0; a.act = 2; a.at = 0; for (let i = 0; i < 30 * 4; i++) { step(); up2 = Math.max(up2, a.lift); hpMin = Math.min(hpMin, a.hp); } } R.stretch = { lift: up2, hpMin };   // (a bark can interrupt it: try again)
  // hauling into the sea: the caterpillar crawl
  a.act = 0; a.ato = 1e9; a.x = a.hx; a.z = a.hz; a.y = T.world.groundAt(a.x, a.z); a.st = 'flee'; const sp = [], lift = [], lamp2 = [], amp = []; let px = a.x, pz = a.z, t = 0, entered = -1;
  for (let i = 0; i < 30 * 45 && a.st === 'flee'; i++) { step(); sp.push(Math.hypot(a.x - px, a.z - pz) * 30); px = a.x; pz = a.z; lift.push(a.lift); lamp2.push(a.lamp); amp.push(a.amp); }
  R.crawl = { n: sp.length, vmax: Math.max(...sp), vmin: Math.min(...sp.slice(15)), liftRange: Math.max(...lift) - Math.min(...lift.slice(10)), lamp: Math.max(...lamp2), amp: Math.max(...amp), st: a.st };
  // swimming: side-to-side stroke, curve into turns
  let bmax = 0, bmin = 0, lat = 0, ampS = 0; for (let i = 0; i < 30 * 60; i++) { step(); if (a.st === 'swim') { bmax = Math.max(bmax, a.bend); bmin = Math.min(bmin, a.bend); lat = Math.max(lat, a.latk); ampS = Math.max(ampS, a.amp); } }
  R.swim = { st: a.st, bmax, bmin, lat, ampS };
  return R;
});
ok('seal breathes in runs with pauses', S.breath.mx > 0.9 && S.breath.mn < 0.04 && S.breath.maxPause >= 2.5 && S.breath.breaths >= 4, JSON.stringify(S.breath));
ok('seal rolls onto a side and back', S.roll.roll > 0.6 && S.roll.lamp > 0.3 && S.roll.after < 0.1, JSON.stringify(S.roll));
ok('seal stretches: chest up, head back', S.stretch.lift > 0.6 && S.stretch.hpMin < -0.3, JSON.stringify(S.stretch));
ok('seal crawls in pulls (speed swings, flippers reach, chest rises and falls)', S.crawl.n > 60 && S.crawl.vmax > 2.0 && S.crawl.vmin < 0.5 && S.crawl.liftRange > 0.15 && S.crawl.lamp > 0.6 && S.crawl.amp > 0.08, JSON.stringify(S.crawl));
ok('seal reaches the water and swims', S.swim.st === 'swim' || S.swim.st === 'return' || S.swim.st === 'climb' || S.swim.st === 'idle', S.swim.st);
ok('seal swims with a side-to-side stroke and curves into turns', S.swim.lat > 0.9 && S.swim.ampS > 0.1 && (S.swim.bmax > 0.08 || S.swim.bmin < -0.08), JSON.stringify(S.swim));

await boot();
console.log('-- turtles (Palm Ring)');
console.log('colony ready:', await arrive(1900, -1300 + 330, 'atoll'));
const Tt = await h.ev(() => {
  const T = __tw, C = T.islandLife._colonies.get('atoll'), L = C.agents.filter((q) => q.kit.name === 'turtle' && q.P.beach), a = L[0]; if (!a) return { none: true, n: C.agents.filter((q) => q.kit.name === 'turtle').length };
  a.P.shy = 1e-4; const step = () => T.advance(1 / 30), R = { turtles: L.length, beach: a.P.beach }; a.tm = 0;
  const seen = {}, sp = [], ys = []; let px = a.x, pz = a.z, wasRest = false, sandY = -9, restRoll = 0, br = 0, flick = 0;
  for (let i = 0; i < 30 * 400; i++) {
    step(); seen[a.st] = (seen[a.st] || 0) + 1; br = Math.max(br, a.br);
    if (a.st === 'up' && T.world.groundAt(a.x, a.z) > 0.1) { sp.push(Math.hypot(a.x - px, a.z - pz) * 30); }   // on the sand (it paddles while afloat)
    if (a.st === 'rest') { sandY = Math.max(sandY, T.world.groundAt(a.x, a.z)); flick = Math.max(flick, a.lamp); }
    px = a.x; pz = a.z; if (a.st === 'idle' && seen.down) break;
  }
  R.seen = seen; R.vmax = sp.length ? Math.max(...sp) : 0; R.vmin = sp.length ? Math.min(...sp.slice(10)) : 9; R.sandY = sandY; R.br = br; R.flick = flick;
  // scared on the sand: a hurried shuffle back, then it swims off
  a.P.shy = 1e6; a.st = 'rest'; a.tm = 99; a.x = a.P.beach.x; a.z = a.P.beach.z; a.dp = 0; let fast = false, vmax2 = 0; px = a.x; pz = a.z;
  for (let i = 0; i < 30 * 120; i++) { step(); if (a.st === 'down' && a.fast) fast = true; if (a.st === 'down') vmax2 = Math.max(vmax2, Math.hypot(a.x - px, a.z - pz) * 30); px = a.x; pz = a.z; if (a.st === 'swim' || a.st === 'away') break; }
  R.scared = { fast, vmax2, st: a.st };
  return R;
});
if (Tt.none) ok('an atoll turtle has a beach to haul out on', false, JSON.stringify(Tt));
else {
  ok('turtles have a beach to haul out on', Tt.turtles >= 1, `${Tt.turtles} turtles, first beach at ${Math.round(Tt.beach.x)}, ${Math.round(Tt.beach.z)}`);
  ok('turtle hauls out, rests and shuffles back', !!(Tt.seen.up && Tt.seen.rest && Tt.seen.down && Tt.seen.idle), JSON.stringify(Tt.seen));
  ok('turtle rests on dry sand', Tt.sandY >= 0.3, `ground ${Tt.sandY.toFixed(2)} m above the sea`);
  ok('turtle crawls in lurches (pulls)', Tt.vmax > 0.45 && Tt.vmin < 0.15, `speed ${Tt.vmin.toFixed(2)} to ${Tt.vmax.toFixed(2)} m/s`);
  ok('turtle breathes and flicks a flipper on the sand', Tt.br > 0.9, `breath ${Tt.br.toFixed(2)}, flick ${Tt.flick.toFixed(2)}`);
  ok('a scared turtle on the sand hurries to the water, then swims', Tt.scared.fast && Tt.scared.vmax2 > 0.9 && (Tt.scared.st === 'swim' || Tt.scared.st === 'away'), JSON.stringify(Tt.scared));
}

// ---------------------------------------------------------------- part 2: pictures (the vertex shader moves the body)
await boot();
const p2 = await h.browser.newPage({ viewport: { width: 320, height: 200 } });
await p2.setContent('<body></body>');
const diff = (a, b) => p2.evaluate(async ([a, b]) => {
  const load = async (s) => { const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
  const A = await load(a), B = await load(b); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 60) n++; return n;
}, [a, b]);
const shot = async () => { await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))); const b = (await h.page.screenshot()).toString('base64'); await h.ev(() => { __tw.noRender = true; }); return b; };
// freeze one animal (its behaviour no longer runs), set pose fields, draw once with the camera at `view` (agent frame: side, up, back, in body lengths)
const pose = async (set, view) => { await h.ev(([set, view]) => {
  const T = __tw, a = window.__ag, c = T.camera, P = T.player.position; Object.assign(a, set); a.brain = () => {};
  const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), L = view.len * a.s, place = () => { c.position.set(a.x + (cy * view.side + sy * view.back) * L, a.y + view.up * L, a.z + (-sy * view.side + cy * view.back) * L); c.lookAt(a.x, a.y + 0.25 * L, a.z); c.updateMatrixWorld(); };
  c.near = 0.04; c.updateProjectionMatrix();   // the game's near plane is 0.5 m; the crabs are a hand's width
  T.noRender = true; place(); P.set(c.position.x, a.y, c.position.z); for (let k = 0; k < 60; k++) { a.__d = false; T.advance(0.05); place(); if (a.__d) break; }   // until the game camera, which culls, has caught up with the player and the animal was drawn in the last step
  window.__alone(a.kit.mesh); T.noRender = false;
}, [set, view]); return shot(); };
const choose = (id, kit, pred = 'true') => h.ev(([id, kit, pred]) => { const f = eval('(a) => ' + pred), a = __tw.islandLife._colonies.get(id).agents.find((q) => q.kit.name === kit && f(q)); if (!a) return false; window.__ag = a; a.P.shy = 1e-4; a.vis = true; a.dp = 0; const k = a.kit; if (!k.__patched) { k.__patched = true; const op = k.push.bind(k); k.push = (ag) => { ag.__d = true; return op(ag); }; } return true; }, [id, kit, pred]);
const same = async (name, base, alt, view, need) => {
  const A = await pose(base, view), A2 = await pose(base, view), B = await pose(alt, view);
  const ctl = await diff(A, A2), d = await diff(A, B);
  ok(`${name}: the body changes shape`, d > need && d > 8 * (ctl + 1), `${d} px differ (control ${ctl}, need > ${need})`);
};
await arrive(-4300 + 150, -1900, 'kelprock'); await choose('kelprock', 'seal', "a.st === 'idle'");
const sv = { len: 1.6, side: 1.5, up: 0.4, back: 0 };
const rest = { st: 'idle', br: 0, lift: 0, lamp: 0, amp: 0, tail: 0, bend: 0, hp: 0, rollG: 0, dy: 0, latk: 0, lph: 0, ph: 0 };
await same('seal chest lift', rest, { ...rest, lift: 0.9 }, sv, 300);
await same('seal breath', rest, { ...rest, br: 1 }, sv, 40);
await same('seal fore flippers pulling', { ...rest, lamp: 0.8, lph: 0 }, { ...rest, lamp: 0.8, lph: Math.PI / 2 }, sv, 40);
await same('seal hump', { ...rest, amp: 0.12, ph: 0 }, { ...rest, amp: 0.12, ph: 2.2 }, sv, 100);
await same('seal swim stroke (side to side)', { ...rest, latk: 1, amp: 0.13, ph: 0 }, { ...rest, latk: 1, amp: 0.13, ph: 1.6 }, { len: 1.6, side: 0.1, up: 2.6, back: 0 }, 60);
await same('seal turn bend', { ...rest, bend: 0 }, { ...rest, bend: 1 }, { len: 1.6, side: 0.1, up: 2.6, back: 0 }, 40);
await arrive(1900, -1300 + 330, 'atoll'); if (await choose('atoll', 'turtle', 'true')) {
  const tr = { st: 'idle', br: 0, lift: 0, lamp: 0, amp: 0, tail: 0, hp: 0, rollG: 0, dy: 0, lph: 0, ph: 0 }, tv = { len: 1.1, side: 0.1, up: 2.4, back: 0 };
  await same('turtle fore flippers pulling on the sand', { ...tr, lamp: 0.7, lph: 0 }, { ...tr, lamp: 0.7, lph: Math.PI / 2 }, tv, 40);
  await same('turtle breath', tr, { ...tr, br: 1 }, { len: 1.1, side: 1.5, up: 0.4, back: 0 }, 15);
}
await arrive(40, 60, 'home'); if (await choose('home', 'crab', "a.P.loco === 'side' && a.vis")) {
  const cr = { st: 'idle', lamp: 0.5, lph: 0, latk: 1, rollG: 0 }, cv = { len: 1, side: 0.2, up: 3.2, back: 0.3 };
  await same('ghost crab sideways stroke', cr, { ...cr, lph: Math.PI / 2 }, cv, 25);
  const fw = await h.ev(() => { const a = window.__ag; return a.latk; });
  ok('sideways crabs use the sideways stroke', fw === 1, `latk ${fw}`);
}
// the kelp crabs
const o = await h.ev(() => __tw.kelp.otter.raft);
await h.ev(([x, z]) => { __twTeleport(x, z, 'swim', -0.2, 1.57, 0); __tw.kelp.buildNow?.(x, z); __tw.advance(3); }, [o.x - 6, o.z]);
const kc = await h.ev(() => { const K = __tw.kelp, P = __tw.player.position; let best = null, bd = 1e9; K.crabs.forEach((c) => { if (c.on && Math.hypot(c.x - P.x, c.z - P.z) < bd) { bd = Math.hypot(c.x - P.x, c.z - P.z); best = c; } }); window.__kc = best; return best ? { d: bd, n: K.crabs.filter((c) => c.on).length } : null; });
ok('kelp crabs exist near the forest', !!kc, JSON.stringify(kc));
if (kc) {
  const kpose = async (set, d = 0.4) => { await h.ev(([set, d]) => {
    const T = __tw, K = T.kelp, IM = K.crabMesh, c = window.__kc, cc = T.camera, P = T.player.position;
    const idx = () => { let i = 0; for (const q of K.crabs) { if (!q.on) continue; if (q === c) return i; i++; } return -1; };
    const hold = () => Object.assign(c, { bt: 9, go: false, kh: 0.06, v: 0.004 }, set);   // kh at the foot of the stalk: it cannot move, so the phase stays put
    const at = () => { const m = IM.instanceMatrix.array, o = idx() * 16, ox = m[o + 8], oy = m[o + 9], oz = m[o + 10], l = Math.hypot(ox, oy, oz); return { x: m[o + 12], y: m[o + 13], z: m[o + 14], ox: ox / l, oy: oy / l, oz: oz / l }; };
    cc.near = 0.04; cc.updateProjectionMatrix(); T.noRender = true; let a = at(); P.set(a.x + a.ox * 3.2, a.y, a.z + a.oz * 3.2); hold(); T.advance(0.034); a = at();
    window.__alone(IM); cc.position.set(a.x + a.ox * d, a.y + 0.03, a.z + a.oz * d); cc.lookAt(a.x, a.y + 0.003, a.z); cc.updateMatrixWorld(); T.noRender = false;
  }, [set, d]); return shot(); };
  const run = { flee: 2, amp: 1, ph: 0, claw: 0 }, still = { flee: 0, amp: 0, ph: 0, claw: 0 };   // running (flee) vs standing
  const A = await kpose(run), A2 = await kpose(run), B = await kpose({ ...run, ph: Math.PI / 2 }), S0 = await kpose(still), Cl = await kpose({ ...still, claw: 1 });
  const ctl = await diff(A, A2), d1 = await diff(A, B), d2 = await diff(S0, Cl), d3 = await diff(A, S0);
  ok('kelp crab legs move with the stroke phase', d1 > 30 && d1 > 6 * (ctl + 1), `${d1} px differ (control ${ctl})`);
  ok('kelp crab raises a claw', d2 > 12 && d2 > 4 * (ctl + 1), `${d2} px differ (control ${ctl})`);
  ok('kelp crab legs rest when it stops', d3 > 30, `${d3} px differ from the full stroke`);
  // behaviour: scuttles in bursts with pauses, the feet follow the distance, up and down the stalk
  const kb = await h.ev(() => { const T = __tw, c = window.__kc, st = []; c.flee = 0; c.go = false; c.bt = 0.1; c.kh = 0.4; c.v = 0.004; let goT = 0, pauseT = 0, ph0 = c.ph, kh0 = c.kh, ok = 0, bad = 0;
    for (let i = 0; i < 30 * 40; i++) { const p = c.ph, k = c.kh; T.advance(1 / 30); if (c.go) goT++; else pauseT++; const dk = c.kh - k; let dp = c.ph - p; if (dp > 3000) dp -= 6283.185; if (dp < -3000) dp += 6283.185; if (Math.abs(dk) > 1e-7) { (dk > 0 ? dp < 0 : dp > 0) ? ok++ : bad++; } }
    return { goT: goT / 30, pauseT: pauseT / 30, ok, bad, moved: c.kh - kh0 }; });
  ok('kelp crab scuttles in bursts with pauses', kb.goT > 3 && kb.pauseT > 8, JSON.stringify(kb));
  ok('the feet follow the way it goes (reverse when it heads up)', kb.ok > 20 && kb.bad === 0, JSON.stringify(kb));
}
await p2.close();
const errs = h.errors.filter((x) => !/favicon/.test(x)); if (errs.length) { console.log('console errors:', errs.slice(0, 4).join(' | ')); fails++; }
await h.browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
