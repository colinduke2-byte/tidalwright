// Dive camera and underwater module, numerically. node tests/dive/numbers.mjs
import { open } from './harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11&mute=1');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) { fails++; process.exitCode = 1; } };
await h.ev(() => { __tw.noRender = true; });

// 1. the lens is never inside anything: many spots, headings and tilts around the reef, the arch, the cave, the wrecks
const r1 = await h.ev(() => {
  const T = __tw, W = T.world, spots = [], rnd = (() => { let s = 12345; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); })();
  const add = (x, z, n, r) => { for (let i = 0; i < n; i++) spots.push([x + (rnd() - 0.5) * r, z + (rnd() - 0.5) * r]); };
  add(W.reef.x, W.reef.z, 60, 70); const A = W.reefApi?.arch, C = W.reefApi?.cave; if (A) add(A.x, A.z, 30, 14); if (C) add(C.x, C.z, 30, 10); if (W.wreck) add(W.wreck.x, W.wreck.z, 30, 24);
  let bad = 0, worst = 0, n = 0, minDist = 9, close = 0; const list = [];
  for (const [x, z] of spots) {
    const g = W.groundAt(x, z); if (g > -1.5) continue;
    const y = g + 0.6 + rnd() * Math.max(0, -g - 1.4), yaw = rnd() * 6.283, pitch = -1.25 + rnd() * 2.6;
    T.player.breath = 1; T.player.setMode('dive', { x, z, y, facing: yaw }); T.player.velocity.set(0, 0, 0); T.cam.reset(yaw, pitch); T.cam.settle();
    for (let k = 0; k < 20; k++) {
      T.advance(1 / 30); if (T.player.mode !== 'dive') break;
      const c = T.camera.position, t = T.clock.t;
      const inGround = W.groundAt(c.x, c.z) + 0.25 - c.y, inAir = c.y - (T.ocean.heightAt(c.x, c.z, t) - 0.1), rock = T.cam.debug.diveBlocked(c, 0.2);
      n++; const d = c.distanceTo(T.player.position); minDist = Math.min(minDist, d); if (d < 1.6) close++;
      if (inGround > 0 || inAir > 0 || rock) { bad++; worst = Math.max(worst, inGround, inAir); if (list.length < 6) list.push([+x.toFixed(1), +y.toFixed(1), +z.toFixed(1), +yaw.toFixed(2), +pitch.toFixed(2), +inGround.toFixed(2), +inAir.toFixed(2), rock]); }
    }
  }
  return { n, bad, worst, minDist, close, list };
});
ok('lens clear of seabed, rock, hulls and the air', r1.bad === 0, JSON.stringify(r1));

// 2. the wreck field (zones): inside and around the galleon
const r2 = await h.ev(async () => {
  const T = __tw, W = T.world; let bad = 0, n = 0, tight = 1;
  T.player.setMode('dive', { x: 3228, z: -3244, y: -14, facing: 1.6 }); T.advance(5);
  const wk = T.zones.wrecks.find((w) => w.cw) ?? null; if (!wk) return { none: true };
  for (let i = 0; i < 80; i++) {
    const a = i * 0.7, r = (i % 8) * 1.6, x = wk.x + Math.cos(a) * r, z = wk.z + Math.sin(a) * r, g = W.groundAt(x, z), y = g + 1 + (i % 5) * 1.3;
    T.player.breath = 1; T.player.setMode('dive', { x, z, y, facing: a }); T.player.velocity.set(0, 0, 0); T.cam.reset(a + i, -0.8 + (i % 7) * 0.3); T.cam.settle();
    for (let k = 0; k < 12; k++) { T.advance(1 / 30); const c = T.camera.position; n++; if (T.cam.debug.diveBlocked(c, 0.2) || c.y < W.groundAt(c.x, c.z) + 0.25) bad++; tight = Math.min(tight, T.cam.debug.dive.tight); }
  }
  return { n, bad, tight, colliders: wk.cw.length / 4 };
});
ok('lens clear inside and around a wreck', r2.none || r2.bad === 0, JSON.stringify(r2));

// 3. tight places bring the camera in; open water lets it out again
const r3 = await h.ev(() => {
  const T = __tw, C = T.world.reefApi?.cave; if (!C) return null; T.player.breath = 1;
  T.player.setMode('dive', { x: C.x, z: C.z, y: C.y, facing: 0.5 }); T.player.velocity.set(0, 0, 0); T.cam.reset(0.5, 0.1); T.cam.settle(); T.advance(3);
  const inCave = { ...T.cam.debug.dive }, d1 = T.camera.position.distanceTo(T.player.position), hid = !T.player.model.visible;
  T.player.breath = 1; T.player.setMode('dive', { x: -200, z: -300, y: -8, facing: 0 }); T.player.velocity.set(0, 0, 0); T.advance(4);
  return { caveTight: inCave.tight, caveDist: d1, hidInCave: hid, openTight: T.cam.debug.dive.tight, openDist: T.camera.position.distanceTo(T.player.position), shownOpen: T.player.model.visible };
});
ok('camera moves in inside the cave and back out in open water', r3 && r3.caveTight < 0.75 && r3.caveDist < 3.2 && r3.openTight > 0.97 && r3.openDist > 5 && r3.shownOpen, JSON.stringify(r3));

// 4. free pitch, crisp look: the view direction is exactly yaw and pitch; W swims where you look
const r4 = await h.ev(() => {
  const T = __tw, out = {}; const v = new T.camera.position.constructor();
  for (const [name, pitch] of [['up', -1.1], ['level', 0.1], ['down', 1.1]]) { T.player.breath = 1;
    T.player.setMode('dive', { x: -200, z: -300, y: -12, facing: 0 }); T.player.velocity.set(0, 0, 0); T.cam.reset(0, pitch); T.cam.settle(); T.advance(0.5);
    T.camera.getWorldDirection(v); const y0 = T.player.position.y;
    T.keys.add('KeyW'); T.advance(2); T.keys.delete('KeyW');
    out[name] = { dirY: +v.y.toFixed(3), want: +(-Math.sin(pitch)).toFixed(3), dy: +(T.player.position.y - y0).toFixed(2), lookY: +T.cam.lookY.toFixed(2) };
  }
  // turning by the mouse moves the view at once (no lag on the look itself)
  T.cam.reset(0, 0.2); T.cam.settle(); T.advance(0.2); T.cam.look(100, 0); T.advance(1 / 30); T.camera.getWorldDirection(v);
  out.turn = +Math.atan2(v.x, v.z).toFixed(4); out.yaw = +T.cam.yaw.toFixed(4);
  return out;
});
ok('view direction follows the tilt exactly', Math.abs(r4.up.dirY - r4.up.want) < 0.02 && Math.abs(r4.down.dirY - r4.down.want) < 0.02, JSON.stringify(r4));
ok('W swims up when looking up, down when looking down, level when level', r4.up.dy > 1.5 && r4.down.dy < -1.5 && Math.abs(r4.level.dy) < 0.5);
ok('mouse look is immediate', Math.abs(r4.turn - r4.yaw) < 0.03);

// 5. crossing the surface: under flag, effects, lens and fov; and back
const r5 = await h.ev(() => {
  const T = __tw, D = T.dive, S = D.debug.S, out = []; T.player.breath = 1;
  T.player.setMode('swim', { x: -200, z: -300, facing: 0 }); T.cam.reset(0, 0.3); T.cam.settle(); T.advance(1.5);
  out.push({ under: D.under, uw: T.cam.diveBlend, fov: T.camera.fov, near: T.camera.near, vis: D.debug.backdrop.visible, ocean: T.ocean.mesh.material.visible });
  T.keys.add('KeyC'); T.pressed.add('KeyC'); let wash = 0, lineSeen = false;
  for (let i = 0; i < 90; i++) { T.advance(1 / 30); wash = Math.max(wash, S.wash); if (D.debug.lens.u.uLine.value < 2) lineSeen = true; }
  T.keys.delete('KeyC');
  out.push({ mode: T.player.mode, under: D.under, uw: T.cam.diveBlend, fov: +T.camera.fov.toFixed(1), near: T.camera.near, vis: D.debug.backdrop.visible, surf: D.debug.underside?.visible, ocean: T.ocean.mesh.material.visible, wash, lineSeen, depth: +D.depth.toFixed(1), uwx: D.debug.U.uUw.value.x, sway: D.debug.U.uUw.value.z });
  T.keys.add('Space'); let wet = 0; for (let i = 0; i < 240 && (T.player.mode === 'dive' || T.cam.diveBlend > 0); i++) { T.advance(1 / 30); wet = Math.max(wet, S.wet); } T.keys.delete('Space'); T.advance(3);
  out.push({ mode: T.player.mode, under: D.under, uw: T.cam.diveBlend, fov: +T.camera.fov.toFixed(1), near: T.camera.near, far: T.camera.far, vis: D.debug.backdrop.visible, ocean: T.ocean.mesh.material.visible, wet, uwx: D.debug.U.uUw.value.x, sway: D.debug.U.uUw.value.z, fogFar: T.scene.fog.far });
  return out;
});
ok('above: nothing of the underwater look is on', !r5[0].under && r5[0].uw === 0 && r5[0].fov === 38 && r5[0].near === 0.5 && !r5[0].vis && r5[0].ocean, JSON.stringify(r5[0]));
ok('going under: lens under, wash and waterline shown, wider fov, surface from below', r5[1].under && r5[1].uw === 1 && r5[1].fov > 44 && r5[1].vis && r5[1].surf && r5[1].wash > 0.5 && r5[1].lineSeen && r5[1].uwx === 1 && r5[1].sway > 0, JSON.stringify(r5[1]));
ok('coming up: everything back as it was, water runs off the lens', r5[2].mode === 'swim' && !r5[2].under && r5[2].uw === 0 && r5[2].fov === 38 && r5[2].near === 0.5 && r5[2].far >= 2000 && !r5[2].vis && r5[2].ocean && r5[2].wet > 0.5 && r5[2].uwx === 0 && r5[2].sway === 0 && r5[2].fogFar > 300, JSON.stringify(r5[2]));

// 6. the dive light: only when owned; L toggles; cone uniforms follow the view
const r6 = await h.ev(() => {
  const T = __tw, D = T.dive, sp = D.debug.U.uSpotPos.value, out = {};
  T.player.breath = 1; const key = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL' }));
  T.player.setMode('dive', { x: -200, z: -300, y: -10, facing: 0 }); T.cam.reset(0, 0.2); T.cam.settle(); T.advance(0.5);
  out.owned0 = D.light.owned; key(); T.advance(0.5); out.on0 = D.light.on; out.reach0 = sp.w; out.msg0 = T.player.message;
  T.state.g.upgrades.diveLight = 1; out.owned1 = D.light.owned; key(); T.advance(0.6); out.on1 = D.light.on; out.reach1 = sp.w; out.msg1 = T.player.message;
  const d = D.debug.U.uSpotDir.value, c = T.cam.centreRay.direction; out.align = +(d.x * c.x + d.y * c.y + d.z * c.z).toFixed(3); out.beam = D.debug.beam.mesh.visible;
  T.cam.turn(1.2, 0.6); T.advance(0.8); out.align2 = +(d.x * c.x + d.y * c.y + d.z * c.z).toFixed(3);
  key(); T.advance(0.6); out.on2 = D.light.on; out.reach2 = sp.w; delete T.state.g.upgrades.diveLight;
  return out;
});
ok('no dive light until it is owned', !r6.owned0 && !r6.on0 && r6.reach0 === 0 && /no dive light/.test(r6.msg0), JSON.stringify(r6));
ok('owned: L turns it on and off, the cone follows the view', r6.owned1 && r6.on1 && r6.reach1 > 10 && r6.align > 0.95 && r6.align2 > 0.95 && r6.beam && !r6.on2 && r6.reach2 === 0);

// 7. breath bubbles and cost
const r7 = await h.ev(() => {
  const T = __tw, D = T.dive; T.player.breath = 1; T.player.setMode('dive', { x: -200, z: -300, y: -10, facing: 0 }); T.cam.settle(); T.advance(4);
  const st = { ...D.stats }, bubbles = D.debug.bub.pts.visible; let t0 = performance.now(); for (let i = 0; i < 300; i++) D.update(1 / 60); const ms = (performance.now() - t0) / 300;
  t0 = performance.now(); for (let i = 0; i < 300; i++) T.cam.update(1 / 60); const camMs = (performance.now() - t0) / 300;
  return { stats: st, bubbles, updateMs: +ms.toFixed(4), camMs: +camMs.toFixed(4) };
});
ok('breath bubbles rise; module cost', r7.bubbles && r7.updateMs < 0.5 && r7.camMs < 0.5, JSON.stringify(r7));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
