// Camera numbers: mouse response, spear and rod aim along the crosshair ray, helm drift-back, collision, edge-pan.
// node numbers.mjs [section ...]   sections: look spear rod helm walk dive edge   (default: all)
import { launch, adv, ev, shot, r3 } from './lib.mjs';
const want = process.argv.slice(2); const on = (s) => !want.length || want.includes(s);
const L = await launch();
const J = (o) => JSON.stringify(o, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const st = (p) => ev(p, () => { const c = __tw.cam, s = c.debug.state; return { yaw: c.yaw, pitch: c.pitch, dist: c.distance, mode: c.mode, orbit: s.orbit, helmOff: s.helmOff }; });

if (on('look')) {
  const p = await L.open('mode=walk');
  await adv(p, 1);
  console.log('== look: mouse deltas -> yaw/pitch (0.0023 rad/px at sensitivity 100%)');
  const r = await ev(p, () => {
    const c = __tw.cam, out = {}; c.debug.forceCapture(true); c.sensitivity = 1; c.invertY = false;
    const y0 = c.yaw; __tw.advance(1 / 30); const p0 = c.pitch;
    c.look(100, 0); __tw.advance(1 / 30); out.right100px_dyaw = c.yaw - y0; out.expected_dyaw = -0.23;
    c.look(0, 50); __tw.advance(1 / 30); out.down50px_dpitch = c.pitch - p0; out.expected_dpitch = 0.115;
    c.sensitivity = 2; const y1 = c.yaw; c.look(-100, 0); __tw.advance(1 / 30); out.sens200_left100px_dyaw = c.yaw - y1; c.sensitivity = 1;
    c.invertY = true; const p1 = c.pitch; c.look(0, 50); __tw.advance(1 / 30); out.invertY_down50px_dpitch = c.pitch - p1; c.invertY = false;
    for (let i = 0; i < 40; i++) c.look(0, 100); __tw.advance(1 / 30); out.pitch_max_foot = c.pitch;
    for (let i = 0; i < 40; i++) c.look(0, -100); __tw.advance(1 / 30); out.pitch_min_foot = c.pitch;
    // facing follows the move direction relative to the camera: hold W after turning the camera 90 degrees right
    c.reset(1.0, 0.3); __tw.advance(0.2); c.look(Math.PI / 2 / 0.0023 / 5, 0); c.look(Math.PI / 2 / 0.0023 / 5, 0); c.look(Math.PI / 2 / 0.0023 / 5, 0); c.look(Math.PI / 2 / 0.0023 / 5, 0); c.look(Math.PI / 2 / 0.0023 / 5, 0);
    __tw.keys.add('KeyW'); const pos0 = __tw.player.position.clone(); const tr = [];
    for (let i = 0; i < 12; i++) { __tw.advance(1 / 30); tr.push(+__tw.player.facing.toFixed(2)); }
    __tw.keys.delete('KeyW'); const d = __tw.player.position.clone().sub(pos0);
    out.camYaw_after_90deg_right = c.yaw; out.move_heading = Math.atan2(d.x, d.z); out.facing_trace_12_steps = tr.join(' ');
    return out;
  });
  console.log(J(r));
  // settings rows in the panel
  const rows = await ev(p, () => { __tw.settings?.setOpen?.(true); return { sens: !!document.getElementById('twcSens'), inv: !!document.getElementById('twcInv'), val: document.getElementById('twcSensVal')?.textContent }; });
  console.log('settings rows present', J(rows));
  await ev(p, () => { const s = document.getElementById('twcSens'); s.value = '150'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  console.log('after slider -> 150%: cam.sensitivity', await ev(p, () => __tw.cam.sensitivity), 'saved', await ev(p, () => localStorage.getItem('tidewright.look.v1')));
  await shot(p, 'settings-rows');
  await ev(p, () => { __tw.cam.sensitivity = 1; });
  await p.close();
}

if (on('edge')) {
  const p = await L.open('mode=walk');
  await adv(p, 1);
  console.log('== edge-pan fallback (Pointer Lock refused)');
  const r = await ev(p, () => {
    const c = __tw.cam, out = {}; c.debug.forceFallback(); __tw.advance(1 / 30); out.mode = c.mode; out.hint = c.debug.state.hint; out.aimRayNull = c.aimRay === null;
    const run = (nx, ny) => { c.reset(1.0, 0.4); c.pointerAt(nx, ny); __tw.advance(1 / 30); const y = c.yaw, pi = c.pitch; __tw.advance(1); return [c.yaw - y, c.pitch - pi]; };
    out['cursor centre (0,0): dyaw,dpitch per s'] = run(0, 0);
    out['cursor at 87% (0.74): inside, no pan'] = run(0.74, 0);
    out['cursor 6% from right edge (0.88)'] = run(0.88, 0);
    out['cursor at right edge (1.0)'] = run(1, 0);
    out['cursor at left edge (-1.0)'] = run(-1, 0);
    out['cursor at top edge (y=1)'] = run(0, 1);
    out['cursor at bottom edge (y=-1)'] = run(0, -1);
    c.pointerAt(1, 0, false); const y = c.yaw; __tw.advance(1); out['cursor left the game: dyaw'] = c.yaw - y;
    return out;
  });
  console.log(J(r));
  // real events: move the real cursor to the right edge, then back
  await p.mouse.move(1270, 360); await p.waitForTimeout(150);
  const a = await st(p); await adv(p, 1); const b = await st(p);
  console.log('real cursor at x=1270 for 1 s: dyaw', r3(b.yaw - a.yaw));
  await shot(p, 'edge-pan');
  await p.mouse.move(640, 360); await p.waitForTimeout(150); await adv(p, 1); const c2 = await st(p);
  console.log('real cursor back at centre for 1 s: dyaw', r3(c2.yaw - b.yaw));
  // right-drag still works
  await ev(p, () => __tw.cam.reset(1.0, 0.4)); await adv(p, 0.1); const c3 = await st(p);
  await p.mouse.move(600, 360); await p.mouse.down({ button: 'right' }); await p.mouse.move(700, 380); await p.waitForTimeout(150); await p.mouse.up({ button: 'right' }); await adv(p, 0.1);
  const d = await st(p); console.log('right-drag +100 px, +20 px: dyaw', r3(d.yaw - c3.yaw), 'dpitch', r3(d.pitch - c3.pitch), '(expected -0.5, +0.1)');
  // touch: one-finger drag turns
  await ev(p, () => { const el = __tw.renderer.domElement, o = { bubbles: true, pointerType: 'touch', pointerId: 7, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: 500, clientY: 300 })); window.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: 560, clientY: 320 })); });
  await adv(p, 0.1); const t = await st(p);
  console.log('touch drag +60 px, +20 px: dyaw', r3(t.yaw - d.yaw), 'dpitch', r3(t.pitch - d.pitch), 'mode', t.mode, '(expected -0.33, +0.11)');
  await ev(p, () => { const o = { bubbles: true, pointerType: 'touch', pointerId: 7, button: 0 }; window.dispatchEvent(new PointerEvent('pointerup', o)); });
  // wheel zoom
  const z0 = await ev(p, () => __tw.cam.footZoom); await p.mouse.move(640, 300); await p.mouse.wheel(0, 100); await p.waitForTimeout(2500);
  console.log('wheel down once: footZoom', z0, '->', await ev(p, () => __tw.cam.footZoom));
  await p.close();
}

if (on('spear')) {
  const p = await L.open('mode=dive');
  await adv(p, 2);
  console.log('== spear: the crosshair ray picks the fish (cursor parked in a corner)');
  await p.mouse.move(60, 560);   // the cursor is far from the fish
  const find = () => ev(p, () => { const q = __tw.player.position, hs = __tw.life.fishNear(q.x, q.y, q.z, 60).filter((f) => f.species.family === 'bony' && f.y < -2.2 && f.species.beh.kind !== 'school'); const f = hs[0]; return f ? { x: f.x, y: f.y, z: f.z, name: f.species.name, r: f.radius } : null; });
  let f = await find(); console.log('fish', J(f));
  await ev(p, ([f]) => { const tw = __tw; tw.cam.debug.forceCapture(true); tw.cam.reset(0, 0.9); tw.player.setMode('dive', { x: f.x, y: Math.min(f.y + 0.6, -2.6), z: f.z - 5.5, facing: 0 }); tw.player.velocity.set(0, 0, 0); }, [f]);
  await adv(p, 1.0);
  // put the fish exactly on the crosshair ray by sliding the diver sideways/forward (3 passes; the fish drifts)
  const offRay = () => ev(p, () => { const tw = __tw, q = tw.player.position, hs = tw.life.fishNear(q.x, q.y, q.z, 60).filter((f) => f.species.family === 'bony' && f.y < -2.2 && f.species.beh.kind !== 'school'); const f = hs[0];
    const r = tw.cam.centreRay, v = { x: f.x - r.origin.x, y: f.y - r.origin.y, z: f.z - r.origin.z }, k = v.x * r.direction.x + v.y * r.direction.y + v.z * r.direction.z;
    const c = { x: r.origin.x + r.direction.x * k, y: r.origin.y + r.direction.y * k, z: r.origin.z + r.direction.z * k };
    // where the ray crosses the fish's depth
    const kk = (f.y - r.origin.y) / r.direction.y, hx = r.origin.x + r.direction.x * kk, hz = r.origin.z + r.direction.z * kk;
    return { d: Math.hypot(f.x - c.x, f.y - c.y, f.z - c.z), ox: f.x - hx, oz: f.z - hz, fish: { x: f.x, y: f.y, z: f.z, name: f.species.name }, range: Math.hypot(f.x - q.x, f.y - q.y, f.z - q.z) }; });
  for (let i = 0; i < 4; i++) { const o = await offRay(); await ev(p, ([o]) => { const q = __tw.player.position; __tw.player.setMode('dive', { x: q.x + o.ox, y: q.y, z: q.z + o.oz, facing: 0 }); __tw.player.velocity.set(0, 0, 0); }, [o]); await adv(p, 0.5); }
  let o = await offRay(); console.log('fish distance from the crosshair ray before the throw (m)', r3(o.d), 'range to fish (m)', r3(o.range));
  const proj = await ev(p, ([f]) => { const v = new (__tw.camera.position.constructor)(f.x, f.y, f.z).project(__tw.camera); return { sx: (v.x + 1) * 640, sy: (1 - v.y) * 360 }; }, [o.fish]);
  console.log('fish on screen (px; centre is 640,360)', J(proj), 'cursor at (60,560)');
  const S = () => ev(p, () => { const d = __tw.player.debug, L = d.aim.lock; return { s: d.spear.state, hit: !!d.spear.hit, locked: d.aim.locked, inReach: d.aim.inReach, lockName: L ? L.species.name : null, lockPos: L ? [d.aim.lockPos.x, d.aim.lockPos.y, d.aim.lockPos.z] : null, charge: __tw.player.charge, bag: __tw.state.g.bag.length, hold: __tw.state.g.hold.length, entries: __tw.log.entries.length }; });
  const before = await S();
  await p.mouse.down(); await adv(p, 0.3);
  o = await offRay(); const s1 = await S();
  console.log('charging 0.3 s', J(s1), 'locked fish is the one at the crosshair:', !!s1.lockPos && Math.hypot(s1.lockPos[0] - o.fish.x, s1.lockPos[1] - o.fish.y, s1.lockPos[2] - o.fish.z) < 0.3);
  await shot(p, 'spear-lock-at-crosshair');
  await adv(p, 0.35); console.log('full charge', J(await S())); await p.mouse.up(); await p.waitForTimeout(300);
  const tr = []; for (let i = 0; i < 60; i++) { await adv(p, 1 / 30); const s = await S(); tr.push(s.s + (s.hit ? '*' : '')); if (i === 6) await shot(p, 'spear-thrown'); if (s.s === 'hand' && i > 8) break; }
  const after = await S();
  console.log('throw trace:', tr.join(' '));
  console.log('catch log entries', before.entries, '->', after.entries, '| message:', await ev(p, () => __tw.player.message));
  // control: not captured, same cursor in the corner -> the cursor aims, no lock on that fish
  await ev(p, () => { __tw.cam.debug.forceCapture(false); __tw.cam.debug.forceFallback(); }); await adv(p, 1.5);
  await p.mouse.move(60, 560); await p.mouse.down(); await adv(p, 0.3); const s2 = await S(); await p.mouse.up(); await adv(p, 2);
  console.log('control, not captured (cursor in the corner aims):', J({ locked: s2.locked, lockName: s2.lockName, aimRay: await ev(p, () => __tw.player.aimRay === null) }));
  await p.close();
}

if (on('rod')) {
  const p = await L.open('mode=walk&tool=rod');
  await adv(p, 1);
  console.log('== rod: the cast lands where the crosshair ray meets the water');
  const cast = async (pitch, label, yaw = Math.PI, captured = true, hold = 0.35) => {
    await ev(p, ([pitch, yaw, captured]) => { const tw = __tw, d = tw.world.dock; tw.cam.debug.forceCapture(captured); tw.player.setMode('walk', { x: d.x, z: d.zend + 1.2, facing: yaw }); tw.cam.reset(yaw, pitch); }, [pitch, yaw, captured]);
    await adv(p, 2.5);
    const exp = await ev(p, () => { const r = __tw.cam.centreRay, k = -r.origin.y / r.direction.y, q = __tw.player.position; return { x: r.origin.x + r.direction.x * k, z: r.origin.z + r.direction.z * k, fromPlayer: Math.hypot(r.origin.x + r.direction.x * k - q.x, r.origin.z + r.direction.z * k - q.z), state: __tw.fishing.state, max: 5 + (__tw.state.stat('castRange') - 5) }; });
    await p.mouse.move(captured ? 100 : 640, captured ? 600 : 250); await p.waitForTimeout(200); await p.mouse.down(); await adv(p, hold);
    const mid = await ev(p, () => ({ state: __tw.fishing.state, aim: { ...__tw.fishing.debug.aim }, power: __tw.fishing.debug.power }));
    if (label.includes('shot')) await shot(p, 'rod-marker-at-crosshair');
    await p.mouse.up(); let s = '';
    for (let i = 0; i < 60; i++) { await adv(p, 0.1); s = await ev(p, () => __tw.fishing.state); if (s === 'wait' || s === 'idle') break; }
    const got = await ev(p, () => { const b = __tw.fishing.lookAt; return b ? { x: b.x, z: b.z } : null; });
    console.log(label, J({ pitch, crosshairWater: exp, castRangeMax: exp.max, chargeAim: mid.aim, power: mid.power, landed: got, missFromCrosshair: got ? Math.hypot(got.x - exp.x, got.z - exp.z) : null, state: s }));
    await p.keyboard.press('Escape'); await ev(p, () => __tw.pressed.add('Escape')); await adv(p, 3);
  };
  await cast(0.3, 'captured, pitch 0.30 (shot)');
  await cast(0.18, 'captured, pitch 0.18');
  await cast(0.5, 'captured, pitch 0.50 (near: min range 5 m)');
  await cast(0.07, 'captured, pitch 0.07 (beyond range: clamped)');
  await cast(0.3, 'captured, crosshair on the beach (snap-to-water rule)', 0.5);
  await ev(p, () => __tw.cam.debug.forceFallback());
  await cast(0.3, 'not captured: hold-for-distance as before, hold 0.35 s', Math.PI, false);
  await p.close();
}

if (on('helm')) {
  const p = await L.open('');
  console.log('== helm: orbit and drift back behind the boat');
  await ev(p, () => { __tw.keys.add('KeyW'); }); await adv(p, 6); await ev(p, () => { __tw.keys.delete('KeyW'); });
  await ev(p, () => __tw.cam.debug.forceCapture(true));
  const H = () => ev(p, () => { const c = __tw.cam, s = c.debug.state, b = __tw.boat; return { t: __tw.clock.t, spd: b.speed, orbit: s.orbit, helmOff: s.helmOff, yawMinusHeading: Math.atan2(Math.sin(c.yaw - b.heading), Math.cos(c.yaw - b.heading)), pitch: c.pitch }; });
  console.log('before', J(await H()));
  await ev(p, () => { const c = __tw.cam; for (let i = 0; i < 4; i++) c.look(100, -30); });   // 400 px right, 120 px up
  await adv(p, 1 / 30); console.log('after 400 px right, 120 px up (expected orbit -0.92, helmOff -0.276)', J(await H()));
  await shot(p, 'helm-orbit');
  for (const s of [1, 0.9, 0.5, 1, 2, 3, 4]) { await adv(p, s); console.log('  +' + s + ' s', J(await H())); }
  await shot(p, 'helm-drifted-back');
  // stopped boat: no drift back
  const hold0 = () => ev(p, (n) => { for (let i = 0; i < n; i++) { __tw.boat.speed = 0; __tw.advance(1 / 30); } }, 180);
  await hold0();
  await ev(p, () => { const c = __tw.cam; for (let i = 0; i < 4; i++) c.look(100, 0); }); await adv(p, 1 / 30);
  const a = await H(); await hold0(); const b = await H();
  console.log('boat held still: orbit after look', r3(a.orbit), 'and 6 s later', r3(b.orbit), 'speed', r3(b.spd));
  await p.close();
}

async function sweep(p, label, pts, pitches, mode) {
  const r = await ev(p, ([pts, pitches, mode]) => {
    const tw = __tw, c = tw.cam, cam = tw.camera.position; c.debug.forceCapture(true);
    let minG = 1e9, minW = 1e9, n = 0, worst = null, pulled = 0, minDist = 1e9;
    for (const [x, z, y] of pts) for (let a = 0; a < 8; a++) for (const pi of pitches) {
      tw.player.setMode(mode, y != null ? { x, z, y } : { x, z }); tw.player.velocity.set(0, 0, 0);
      c.reset(a * Math.PI / 4, pi); tw.advance(0.4);
      const g = cam.y - tw.world.groundAt(cam.x, cam.z), w = cam.y - tw.ocean.heightAt(cam.x, cam.z, tw.clock.t);
      n++; if (c.debug.state.pull < 0.98) pulled++; minDist = Math.min(minDist, c.distance);
      if (g < minG) { minG = g; worst = { x, z, yaw: a * Math.PI / 4, pitch: pi, mode: tw.player.mode, camY: cam.y, pull: c.debug.state.pull }; }
      minW = Math.min(minW, w);
    }
    return { views: n, minAboveGround: minG, minAboveWater: minW, boomShortenedIn: pulled, shortestBoom: minDist, worst };
  }, [pts, pitches, mode]);
  console.log(label, J(r));
}

if (on('walk')) {
  const p = await L.open('mode=walk');
  await adv(p, 1);
  console.log('== collision: walking around the island');
  const pts = []; for (let i = 0; i < 12; i++) for (const r of [8, 20, 32, 42, 50]) { const a = i * Math.PI / 6; pts.push([Math.sin(a) * r * 1.1, Math.cos(a) * r]); }
  await sweep(p, 'grid: 60 spots x 8 headings x 4 tilts', pts, [0.06, 0.3, 0.8, 1.4], 'walk');
  // a continuous walk: from the dock over the hill and around, turning the camera all the time
  const r = await ev(p, () => {
    const tw = __tw, c = tw.cam, cam = tw.camera.position, d = tw.world.dock; c.debug.forceCapture(true);
    tw.player.setMode('walk', { x: d.x, z: d.zroot - 2 }); c.reset(0, 0.12); tw.advance(0.5); tw.keys.add('KeyW'); tw.keys.add('ShiftLeft');
    let minG = 1e9, minW = 1e9, maxJump = 0, maxBoomStep = 0, minPull = 1, px = cam.x, py = cam.y, pz = cam.z, pd = c.distance, dist = 0, lx = tw.player.position.x, lz = tw.player.position.z; const modes = {};
    for (let i = 0; i < 30 * 90; i++) {
      c.look(Math.sin(i * 0.011) * 9 + 2.5, Math.sin(i * 0.004) * 1.2);   // wander left and right, slowly up and down
      const y0 = c.yaw, p0 = c.pitch; tw.advance(1 / 30);
      const g = cam.y - tw.world.groundAt(cam.x, cam.z), w = cam.y - tw.ocean.heightAt(cam.x, cam.z, tw.clock.t);
      minG = Math.min(minG, g); minW = Math.min(minW, w); minPull = Math.min(minPull, c.debug.state.pull);
      maxBoomStep = Math.max(maxBoomStep, Math.abs(c.distance - pd)); pd = c.distance;
      maxJump = Math.max(maxJump, Math.hypot(cam.x - px, cam.y - py, cam.z - pz)); px = cam.x; py = cam.y; pz = cam.z;
      dist += Math.hypot(tw.player.position.x - lx, tw.player.position.z - lz); lx = tw.player.position.x; lz = tw.player.position.z;
      modes[tw.player.mode] = (modes[tw.player.mode] || 0) + 1;
    }
    tw.keys.delete('KeyW'); tw.keys.delete('ShiftLeft');
    return { seconds: 90, walked_m: dist, stepsByMode: modes, minAboveGround: minG, minAboveWater: minW, shortestBoomFraction: minPull, maxBoomChangePerStep_m: maxBoomStep, maxCameraMovePerStep_m: maxJump };
  });
  console.log('continuous 90 s run with the camera turning', J(r));
  // screenshot: back to a slope, camera low: the boom is pulled in
  await ev(p, () => { const tw = __tw; tw.player.setMode('walk', { x: 6, z: -8 }); tw.cam.reset(Math.PI, 0.06); }); await adv(p, 1);
  console.log('slope shot', J(await ev(p, () => ({ pull: __tw.cam.debug.state.pull, dist: __tw.cam.distance, camY: __tw.camera.position.y, ground: __tw.world.groundAt(__tw.camera.position.x, __tw.camera.position.z) }))));
  await shot(p, 'collision-hill-low-camera');
  await p.close();
}

if (on('dive')) {
  const p = await L.open('mode=dive');
  await adv(p, 1);
  console.log('== collision: diving along the reef wall');
  const R = await ev(p, () => __tw.world.reef);
  const pts = []; for (let i = 0; i < 16; i++) for (const k of [0.6, 1.0, 1.25]) { const a = i * Math.PI / 8, x = R.x + Math.sin(a) * R.rx * k, z = R.z + Math.cos(a) * R.rz * k; pts.push([x, z]); }
  const withY = await ev(p, ([pts]) => pts.map(([x, z]) => [x, z, Math.min(-1.2, __tw.world.groundAt(x, z) + 1.3)]), [pts]);
  await sweep(p, 'grid: 48 spots near the seabed x 8 headings x 3 tilts', withY, [0.5, 1.0, 1.45], 'dive');
  const r = await ev(p, () => {
    const tw = __tw, c = tw.cam, cam = tw.camera.position, R = tw.world.reef; c.debug.forceCapture(true);
    tw.state.g.upgrades && 0; let minG = 1e9, minW = 1e9, maxJump = 0, px = 0, py = 0, pz = 0, deep = 0, n = 0; const modes = {};
    for (let lap = 0; lap < 2; lap++) for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, x = R.x + Math.sin(a) * R.rx * 1.05, z = R.z + Math.cos(a) * R.rz * 1.05;
      tw.player.setMode('dive', { x, z, y: Math.min(-1.5, tw.world.groundAt(x, z) + 1.5) }); tw.player.breath = 1; c.reset(a + Math.PI / 2, lap ? 0.5 : 1.0); tw.advance(0.4);
      tw.keys.add('KeyW'); px = cam.x; py = cam.y; pz = cam.z;
      for (let k = 0; k < 75; k++) {
        c.look(Math.sin(k * 0.07) * 6, Math.cos(k * 0.05) * 3); tw.advance(1 / 30); tw.player.breath = 1;
        minG = Math.min(minG, cam.y - tw.world.groundAt(cam.x, cam.z)); minW = Math.min(minW, cam.y - tw.ocean.heightAt(cam.x, cam.z, tw.clock.t));
        maxJump = Math.max(maxJump, Math.hypot(cam.x - px, cam.y - py, cam.z - pz)); px = cam.x; py = cam.y; pz = cam.z;
        deep = Math.max(deep, -tw.player.position.y); n++; modes[tw.player.mode] = (modes[tw.player.mode] || 0) + 1;
      }
      tw.keys.delete('KeyW');
    }
    return { steps: n, stepsByMode: modes, deepest_m: deep, minAboveGround: minG, minAboveWater: minW, maxCameraMovePerStep_m: maxJump };
  });
  console.log('continuous: 32 legs of 2.5 s along the wall, camera turning', J(r));
  await ev(p, () => { const tw = __tw, R = tw.world.reef, x = R.x + R.rx * 1.02, z = R.z; tw.player.setMode('dive', { x, z, y: Math.min(-1.5, tw.world.groundAt(x, z) + 1.5) }); tw.player.breath = 1; tw.cam.reset(-Math.PI / 2, 0.55); }); await adv(p, 1.2);
  await shot(p, 'dive-reef-wall-flat-tilt');
  await ev(p, () => { __tw.cam.reset(-Math.PI / 2, 1.4); __tw.player.breath = 1; }); await adv(p, 1.2);
  await shot(p, 'dive-reef-top-down');
  await p.close();
}
console.log('console errors:', JSON.stringify(L.errors));
await L.browser.close();
