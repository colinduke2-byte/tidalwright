// Measure note: the smoothness check is coarse (99th percentile of the step between smoothed pixels; glow orbs and marine snow
// count too), a hard cone edge steps well above 0.03; the screenshots are for the eye.
// The dive light: a head lamp on the diver (it follows the head in every pose) and a beam that is soft from every angle.
// node --import ./tests/zone/on-index.mjs tests/dive/divelight.mjs        (screenshots in p4shots/divelight/test-*.png)
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = ROOT + 'p4shots/divelight/'; mkdirSync(SHOTS, { recursive: true });
const h = await open('index.html', 'play=1&dl=1&mute=1');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const NIGHT = 23 / 24 * 1200;
await h.ev(() => { __tw.cam.debug.forceCapture?.(true); __tw.state.g.upgrades.diveLight = 1; });

// where the lamp is against the head, in the head's own frame, and how the light points against where the head faces
const probe = () => h.ev(() => {
  const T = __tw, P = T.player, rig = P.model.userData.rig, D = T.dive, V = T.camera.position.constructor;
  rig.head.updateWorldMatrix(true, false);
  const lens = D.debug.lamp.lens; const lp = lens.getWorldPosition(new V());
  const local = rig.head.worldToLocal(lp.clone());
  const hp = rig.head.getWorldPosition(new V());
  const L = D.light, dir = L.dir.clone(), ref = L.ref;
  return { mode: P.mode, on: L.on, k: +L.k.toFixed(2), local: local.toArray().map((v) => +v.toFixed(4)), toHead: +lp.distanceTo(hp).toFixed(3),
    lightToLens: +L.pos.distanceTo(lp).toFixed(4), dirVsHead: +(Math.acos(Math.min(1, dir.dot(ref))) * 180 / Math.PI).toFixed(1), off: [+(lp.x - P.position.x).toFixed(2), +(lp.z - P.position.z).toFixed(2)],
    spot: T.dive.debug.beam.mesh.visible, maskVisible: rig.mask.visible, attached: (() => { let o = D.debug.lamp.group; while (o && o !== P.model) o = o.parent; return !!o; })(),
    spotPos: [+L.pos.x.toFixed(2), +L.pos.y.toFixed(2), +L.pos.z.toFixed(2)] };
});
const same = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

// ---- 1. the lamp is part of the diver
await h.go(-200, -300, 6, 0.4, 0.2, 1.5, 'dive'); await h.ev((n) => { __tw.state.g.time = n; __tw.advance(0.6); }, NIGHT);
let base = await probe();
ok('the lamp is built on the diver (a child of the rig)', base.attached, JSON.stringify(base));
ok('the light comes from the lens of that lamp', base.lightToLens < 0.002 && base.on && base.k > 0.9, JSON.stringify(base));
ok('the lamp is on the head, forehead height, in front', base.toHead < 0.35 && base.local[1] > 0.15 && base.local[1] < 0.35 && base.local[2] > 0.1 && Math.abs(base.local[0]) < 0.02, JSON.stringify(base));

// ---- 2. it stays on the head in every pose
const poses = {};
const check = async (name) => {
  const p = await probe(); poses[name] = p;
  ok(`${name}: lamp fixed to the head (offset ${JSON.stringify(p.local)})`, same(p.local, base.local, 0.004) && p.lightToLens < 0.002 && p.toHead < 0.35, JSON.stringify(p));
  ok(`${name}: the beam is within 62 degrees of the lamp's axis (head, raised 35 degrees)`, p.dirVsHead < 62, p.dirVsHead + ' deg');
};
await check('dive, idle');
// swimming: hold forward
await h.ev(() => { __tw.keys['KeyW'] = true; }); await h.adv(1.2); await check('dive, swimming'); await h.ev(() => { __tw.keys['KeyW'] = false; });
await h.go(-200, -300, 6, 0.4, 1.1, 1.0, 'dive'); await h.adv(0.6); await check('dive, looking down');
await h.go(-200, -300, 6, 0.4, -1.0, 1.0, 'dive'); await h.adv(0.6); await check('dive, looking up');
// speargun raised, fired, reloading
await h.ev(() => { const T = __tw; T.state.g.upgrades.spear = 2; T.player.tool = 'spear'; T.player.breath = 1; });
await h.go(-200, -300, 6, 0.4, 0.2, 1.0, 'dive'); await h.page.mouse.move(640, 360);
await h.page.mouse.down({ button: 'right' }); await h.adv(0.5); await check('dive, speargun aimed');
await h.page.mouse.down(); await h.page.mouse.up(); await h.ev(() => __tw.advance(1 / 30)); await h.adv(0.1);
await h.page.mouse.up({ button: 'right' });
let sawLoad = false;
for (let i = 0; i < 120 && !sawLoad; i++) { await h.ev(() => __tw.advance(1 / 30)); sawLoad = await h.ev(() => __tw.player.spearKit.loadPhase >= 0 && __tw.player.spearKit.loadPhase > 0.4); }
await check('dive, reloading the gun' + (sawLoad ? '' : ' (reload phase not reached)'));
// the surface swim
await h.ev(() => { __tw.player.breath = 1; }); await h.go(-200, -300, 0, 0.4, 0.3, 1.5, 'swim'); await h.adv(0.5);
await check('swimming at the surface');

// ---- 3. the lamp moves with the head: turn the diver, the light follows with it
await h.go(-200, -300, 6, 0.0, 0.2, 1.0, 'dive'); await h.adv(0.5);
const a0 = await probe(); await h.go(-200, -300, 6, 2.2, 0.2, 1.0, 'dive'); await h.adv(0.8); const a1 = await probe();
const n0 = Math.hypot(...a0.off), n1 = Math.hypot(...a1.off);
const turn = Math.abs(Math.atan2(a1.off[0], a1.off[1]) - Math.atan2(a0.off[0], a0.off[1]));
ok('after the diver turns the lamp has gone round with the head (same offset, turned by the heading change)', a1.lightToLens < 0.002 && Math.abs(n1 - n0) < 0.2 && Math.abs(turn - 2.2) < 0.5, `offset ${n0.toFixed(2)} -> ${n1.toFixed(2)} m, turned ${turn.toFixed(2)} rad of 2.2`);

// ---- 4. the beam is soft: no hard edge from any side
// analysis in the page: smooth the screenshot (a 7x7 box, so marine snow and bubbles go) then the biggest step between
// neighbouring smoothed pixels (99th percentile, so the odd bright speck or glow orb does not count; a hard edge is a long line) in the region of the picture that holds the beam (the HUD is hidden while it is measured, see below)
const MAXSTEP = +(process.env.MAXSTEP || 0.03);
const analyse = async (name, clip) => {
  const buf = await h.page.screenshot({ clip });
  const r = await h.page.evaluate(async ([b64, W, H]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) L[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
    const R = 3, S = new Float32Array(W * H);
    for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) { let a = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) a += L[(y + j) * W + x + i]; S[y * W + x] = a / ((2 * R + 1) ** 2); }
    let mx = 0, mean = 0, bright = 0, n = 0; const st = [];
    for (let y = R + 1; y < H - R - 1; y++) for (let x = R + 1; x < W - R - 1; x++) { const k = y * W + x; { const m = Math.max(Math.abs(S[k] - S[k - 1]), Math.abs(S[k] - S[k - W])); mx = Math.max(mx, m); st.push(m); } mean += S[k]; bright = Math.max(bright, S[k]); n++; }
    st.sort((a, b) => a - b); const p99 = st[Math.floor(st.length * 0.99)];
    return { maxStep: +p99.toFixed(4), worst: +mx.toFixed(3), mean: +(mean / n).toFixed(4), bright: +bright.toFixed(3) };
  }, [buf.toString('base64'), clip.width, clip.height]);
  return r;
};
// a camera on a sphere round the middle of the beam, always looking at it. polar: angle off the beam axis as seen from the
// middle (180 = right behind the lamp), azimuth: round the axis
const camAt = (polar, azim, dist) => h.ev(([polar, azim, dist]) => {
  const T = __tw, c = T.camera, V = c.position.constructor, L = T.dive.light, M = L.pos.clone().addScaledVector(L.dir, 5);
  const ax = L.dir.clone(), up0 = Math.abs(ax.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0), u = new V().crossVectors(ax, up0).normalize(), v = new V().crossVectors(ax, u);
  const p = polar * Math.PI / 180, a = azim * Math.PI / 180, d = ax.clone().multiplyScalar(Math.cos(p)).addScaledVector(u, Math.sin(p) * Math.cos(a)).addScaledVector(v, Math.sin(p) * Math.sin(a));
  c.position.copy(M).addScaledVector(d, dist); c.lookAt(M); c.updateMatrixWorld(); T.noRender = false;
}, [polar, azim, dist]);
const frame = async () => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
// open water at 45 m at night (nothing but the beam) and the Blue Hole; the diver is hidden so only the light is measured
// the HUD is DOM text over the canvas (edge marker, toasts, cards): its letters are hard edges too, so hide it while the beam is measured (body.tw-nohud, hud.js)
await h.ev(() => document.body.classList.add('tw-nohud'));
const spots = { 'deep night': [-1200, -45, 5585], 'blue hole': [-1900, -50, -500] };
const views = [['behind', 172, 0, 9], ['left', 90, 0, 8], ['right', 90, 180, 8], ['above', 90, 90, 8], ['below', 90, 270, 8], ['front-ish', 62, 40, 9], ['behind-low', 150, 270, 8]];
for (const [sn, [x, y, z]] of Object.entries(spots)) {
  await h.go(x, y, z, 0.1, 0.3, 1.5, 'dive'); await h.ev((n) => { __tw.state.g.time = n; __tw.advance(1.0); __tw.noRender = true; __tw.player.model.visible = false; __tw.player.spearKit.debug.gun.visible = false; __tw.scene.getObjectByName('spear').visible = false; __tw.dive.debug.beam.glow.visible = false; __tw.dive.debug.beam.glow.onBeforeRender = () => {}; }, NIGHT);
  for (const [an, polar, azim, dist] of views) {
    await camAt(polar, azim, dist); await h.ev(() => { __tw.player.spearKit.debug.gun.visible = false; __tw.scene.getObjectByName('spear').visible = false; __tw.dive.debug.beam.glow.scale.setScalar(1e-4); }); await frame();
    await h.page.screenshot({ path: SHOTS + `test-${sn.replace(' ', '-')}-${an}.png` });
    const r = await analyse(sn + an, { x: 240, y: 190, width: 800, height: 300 });
    ok(`${sn}, from ${an}: beam shows (mean ${r.mean}) and has no hard edge (max step ${r.maxStep})`, r.maxStep < MAXSTEP && r.mean > 0.004, JSON.stringify(r));
    await h.ev(() => { __tw.noRender = true; });
  }
  await h.ev(() => { __tw.player.model.visible = true; });
}
// the camera inside the cone (the far side is drawn): lit, no errors
await h.go(-1200, -45, 5585, 0.1, 0.3, 1.5, 'dive'); await h.ev((n) => { __tw.state.g.time = n; __tw.advance(1.0); __tw.player.model.visible = false; }, NIGHT);
await h.ev(() => { const T = __tw, c = T.camera, L = T.dive.light; c.position.copy(L.pos).addScaledVector(L.dir, 3); c.lookAt(c.position.clone().add(L.dir)); c.updateMatrixWorld(); T.dive.update(0.01); T.noRender = false; });
await frame();
const inside = await h.ev(() => ({ side: __tw.dive.debug.beam.mat.side, depthTest: __tw.dive.debug.beam.mat.depthTest }));
await h.page.screenshot({ path: SHOTS + 'test-camera-inside.png' });
const ri = await analyse('inside', { x: 240, y: 190, width: 800, height: 300 });
ok('camera inside the cone: far side drawn, soft, lit', inside.side === 1 && inside.depthTest === false && ri.maxStep < MAXSTEP && ri.mean > 0.004, JSON.stringify({ inside, ri }));
await h.ev(() => { __tw.noRender = true; __tw.player.model.visible = true; document.body.classList.remove('tw-nohud'); });

// ---- 5. the beam starts at the lamp and ends softly; off when the light is off
await h.go(-1200, -45, 5585, 0.1, 0.3, 1.5, 'dive'); await h.adv(0.5);
const u = await h.ev(() => { const b = __tw.dive.debug.beam, L = __tw.dive.light; return { lp: b.u.uLP.value.distanceTo(L.pos), vis: b.mesh.visible, lamp: b.glow.visible, hit: b.u.uHit.value, apex: b.mesh.position.distanceTo(L.pos) }; });
ok('the beam cone starts exactly at the lamp', u.lp < 1e-6 && u.apex < 1e-6 && u.vis && u.lamp, JSON.stringify(u));
await h.ev(() => { __tw.dive.light.toggle(); __tw.advance(1.0); });
const off = await h.ev(() => ({ vis: __tw.dive.debug.beam.mesh.visible, glow: __tw.dive.debug.beam.glow.visible}));
ok('light off: no beam, no glow', !off.vis && !off.glow, JSON.stringify(off));
await h.ev(() => { __tw.dive.light.toggle(); __tw.advance(0.8); });

// ---- 6. it lights the seabed, rock and fish in a pool with falloff: the surface shading is the shared spot, at the lamp
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -5, R.z - 6, 0, 0.35, 1.5, 'dive'); await h.ev((n) => { __tw.state.g.time = n; __tw.advance(1.0); }, NIGHT);
const U = await h.ev(() => { const T = __tw; return { p: T.dive.debug.U.uSpotPos.value.toArray(), d: T.dive.debug.U.uSpotDir.value.toArray(), c: T.dive.debug.U.uSpotCol.value.toArray(), lp: T.dive.light.pos.toArray() }; });
ok('the surface light (all materials) is at the lamp, aimed along the beam, wide enough that its soft edge is far from the core', same(U.p.slice(0, 3), U.lp, 1e-4) && U.p[3] > 10 && U.d[3] < Math.cos(0.5) && U.c[0] > 0.5, JSON.stringify(U));
await h.ev(() => { __tw.noRender = true; });
await h.ev(() => { const T = __tw, c = T.camera, L = T.dive.light, a = T.player.facing + 1.5; c.position.set(L.pos.x + Math.sin(a) * 4, L.pos.y + 0.6, L.pos.z + Math.cos(a) * 4); c.lookAt(L.pos.x + L.dir.x * 3, L.pos.y + L.dir.y * 3, L.pos.z + L.dir.z * 3); c.updateMatrixWorld(); T.noRender = false; }); await frame(); await h.page.screenshot({ path: SHOTS + 'test-reef-side.png' }); await h.ev(() => { __tw.noRender = true; });

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
