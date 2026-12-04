// Lantern Cays lighthouse: numeric checks (agent X). node tests/light/checks.mjs [--shots]
//  1. every part is findable: teleport beside it in the right mode, the E prompt names it, E takes it, it is saved
//  2. the rusted door blocks the walker until the log's key opens it; the climb: door -> stair -> lamp room -> gallery
//  3. fitting every part, relighting (reward, celebration), save and load round trip
//  4. at night the beam flashes Fl(2) 10 s and is on screen from 5 km at sea; the compass shows its bearing; fog
//  5. zero console errors
import { open } from '../zone/harness.mjs';
const SHOTS = process.argv.includes('--shots');
const h = await open('index-light.html', 'play=1&hour=11');
await h.page.waitForTimeout(2500);   // the kelp cathedral site resolves asynchronously
const fails = []; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails.push(m); };
const shot = async (name) => { if (!SHOTS) return; await h.ev(() => { window.__tw.noRender = false; window.__tw.renderer.render(window.__tw.scene, window.__tw.camera); }); await h.page.screenshot({ path: `p4shots/light/${name}.png` }); };

await h.ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(0.5); });

// ---- helpers in the page
await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, P = tw.player;
  window.__lh = {
    pressE() { tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.advance(0.15); },
    walkTo(x, z, maxT = 12, tol = 0.35) {   // steer the walker with W toward (x, z)
      let t = 0; tw.keys.add('KeyW');
      while (t < maxT) { const dx = x - P.position.x, dz = z - P.position.z; if (Math.hypot(dx, dz) < tol) break; tw.cam.reset(Math.atan2(dx, dz)); tw.advance(1 / 30); t += 1 / 30; }
      tw.keys.delete('KeyW'); tw.advance(0.2); return Math.hypot(x - P.position.x, z - P.position.z);
    },
    climb(dir = 1, until, maxT = 60) {      // follow the spiral (dir 1 up, -1 down) until until() is true
      let t = 0, ymax = -9; tw.keys.add('KeyW');
      while (t < maxT && !until()) {
        const dx = P.position.x - T.X, dz = P.position.z - T.Z, th = Math.atan2(dx, dz), r = Math.hypot(dx, dz);
        const tx = Math.cos(th) * dir, tz = -Math.sin(th) * dir, k = (1.2 - r) * 1.5;
        tw.cam.reset(Math.atan2(tx + Math.sin(th) * k, tz + Math.cos(th) * k)); tw.advance(1 / 30); t += 1 / 30; ymax = Math.max(ymax, P.position.y);
      }
      tw.keys.delete('KeyW'); tw.advance(0.2); return { t, ymax, y: P.position.y };
    },
    at(a, r, y = null) { return { x: T.X + Math.sin(a) * r, z: T.Z + Math.cos(a) * r }; },
  };
});

// ---- 1. the door is rusted shut; the log in the cottage
let r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, P = tw.player, H = window.__lh;
  const o = H.at(T.DOOR_A, 6.5); window.__twTeleport(o.x, o.z, 'walk', null, T.DOOR_A + Math.PI); tw.advance(0.5);
  const near1 = (tw.advance(0.2), L.nearest);
  const i = H.at(T.DOOR_A, 1.0); H.walkTo(i.x, i.z, 6);
  const rIn = Math.hypot(P.position.x - T.X, P.position.z - T.Z);
  H.pressE(); const door1 = !!tw.state.g.light?.door;
  return { near1, rIn, door1 };
});
ok(r.rIn > 3.0, `the closed door keeps the walker out (stopped ${r.rIn.toFixed(2)} m from the centre)`);
ok(!r.door1, 'without the key the door stays shut');
await shot('ruined-tower');

r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, P = tw.player, H = window.__lh, s = L.sites.log;
  const c = T.cottage; window.__twTeleport(c.x - 5, c.z, 'walk', null, Math.PI / 2); tw.advance(0.5);
  H.walkTo(s.x - 0.9, s.z, 8, 0.3);
  const nearest = L.nearest, prompt = P.prompt;
  H.pressE();
  return { nearest, prompt, log: tw.state.g.light?.p?.log, hinted: L.parts.filter((p) => p.hinted).map((p) => p.id), mapHints: (tw.world.mapPlaces || []).filter((m) => m.id.startsWith('lh-')).map((m) => m.kind + ':' + m.name) };
});
ok(r.nearest === 'log' && /keeper/.test(r.prompt), `the log in the cottage: walked in through the doorway, prompt "${r.prompt}"`);
ok(r.log === 2, 'E takes the keeper\'s log (saved in state.g.light.p.log)');
ok(r.hinted.length === 6, `the log hints every part (${r.hinted.join(', ')})`);
ok(r.mapHints.length >= 5, `map marks: ${r.mapHints.join('; ')}`);

// ---- 2. the door opens, the climb
r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, P = tw.player, H = window.__lh;
  const o = H.at(T.DOOR_A, 5.5); window.__twTeleport(o.x, o.z, 'walk', null, T.DOOR_A + Math.PI); tw.advance(0.3);
  const d = H.at(T.DOOR_A, 4.0); H.walkTo(d.x, d.z, 4);
  H.pressE(); tw.advance(2);
  const door = tw.state.g.light.door;
  const i = H.at(T.DOOR_A, 1.2); const miss = H.walkTo(i.x, i.z, 6);
  const inside = Math.hypot(P.position.x - T.X, P.position.z - T.Z), yIn = P.position.y;
  const up = H.climb(1, () => P.position.y > T.TOP - 0.05, 70);
  const lamp = { y: P.position.y, level: L.debug.level, r: Math.hypot(P.position.x - T.X, P.position.z - T.Z) };
  return { door, inside, yIn, floor: T.FLOOR, up, lamp, top: T.TOP };
});
ok(r.door === 1, 'the log\'s key opens the door');
ok(r.inside < 1.6 && Math.abs(r.yIn - r.floor) < 0.1, `through the door onto the ground floor (r ${r.inside.toFixed(2)}, y ${r.yIn.toFixed(2)})`);
ok(r.up.y > r.top - 0.1 && r.up.t < 60, `climbed the spiral stair to the lamp room in ${r.up.t.toFixed(1)} s (y ${r.up.y.toFixed(2)} of ${r.top.toFixed(2)})`);
await shot('lamp-room');

r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, P = tw.player, H = window.__lh;
  const a = H.at(T.GAL_A, 1.4); H.walkTo(a.x, a.z, 8, 0.3);
  const b = H.at(T.GAL_A, 3.0); H.walkTo(b.x, b.z, 6, 0.3);
  const g = { y: P.position.y, r: Math.hypot(P.position.x - T.X, P.position.z - T.Z) };
  // walk round the gallery and push outward at the rail: never off the edge
  let rmax = 0, ymin = 99; tw.keys.add('KeyW');
  for (let i = 0; i < 240; i++) { const th = Math.atan2(P.position.x - T.X, P.position.z - T.Z); tw.cam.reset(th + (i < 120 ? 0.9 : 0.2)); tw.advance(1 / 30); rmax = Math.max(rmax, Math.hypot(P.position.x - T.X, P.position.z - T.Z)); ymin = Math.min(ymin, P.position.y); }
  tw.keys.delete('KeyW');
  return { g, rmax, ymin, top: T.TOP, rail: T.RAIL };
});
ok(Math.abs(r.g.y - r.top) < 0.1 && r.g.r > 2.4 && r.g.r < 3.3, `out through the lantern door onto the gallery (r ${r.g.r.toFixed(2)}, y ${r.g.y.toFixed(2)})`);
ok(r.rmax < r.rail && r.ymin > r.top - 0.1, `the rail holds: furthest ${r.rmax.toFixed(2)} m, lowest ${r.ymin.toFixed(2)}`);
await shot('gallery-view');
r = await h.ev(() => {   // and back down
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, P = tw.player, H = window.__lh;
  const a = H.at(T.GAL_A, 3.0); H.walkTo(a.x, a.z, 8, 0.3); const b = H.at(T.GAL_A, 1.2); H.walkTo(b.x, b.z, 6, 0.3);
  const holeMid = T.TH0 + (T.HOLE0 + 4) * T.DTH, c = H.at(holeMid + 1.2, 1.25); H.walkTo(c.x, c.z, 8, 0.3);
  const down = H.climb(-1, () => P.position.y < T.FLOOR + 0.1, 80);
  return { down, floor: T.FLOOR };
});
ok(r.down.y < r.floor + 0.15, `walked back down the stair in ${r.down.t.toFixed(1)} s (y ${r.down.y.toFixed(2)})`);

// ---- 3. every part findable and saved, then fitted
r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, P = tw.player, H = window.__lh, out = {};
  for (const id of ['lens', 'weights', 'lamp', 'bell']) {
    const s = L.sites[id], g = tw.world.groundAt(s.x, s.z), mode = g < -1.2 ? 'dive' : 'walk';
    window.__twTeleport(s.x + 1.2, s.z, mode, mode === 'dive' ? s.y + 0.8 : null, -Math.PI / 2); P.velocity.set(0, 0, 0); tw.advance(0.4);
    if (mode === 'dive') { P.position.set(s.x + 1.2, s.y + 0.8, s.z); tw.advance(0.2); }
    const nearest = L.nearest, prompt = P.prompt; H.pressE();
    out[id] = { mode, depth: +g.toFixed(1), nearest, prompt, state: tw.state.g.light.p[id] };
  }
  out.oilNoFish = (() => { const m0 = tw.state.g.money; tw.state.g.money = 0; const r1 = L.buyOil(); tw.state.g.money = m0 + 50; const r2 = L.buyOil(); return { r1, r2, oil: tw.state.g.light.p.oil }; })();
  return out;
});
for (const id of ['lens', 'weights', 'lamp', 'bell']) ok(r[id].nearest === id && r[id].state === 1, `${id}: found by ${r[id].mode} at ${r[id].depth} m with "${r[id].prompt}"`);
ok(!r.oilNoFish.r1.ok && /Not enough money/.test(r.oilNoFish.r1.reason) && r.oilNoFish.r2.ok && r.oilNoFish.oil === 1, `lamp oil: refused with no money ("${r.oilNoFish.r1.reason}"), bought with money`);

r = await h.ev(() => {   // try-pot on a fresh game: renders 6 kg of fish into oil
  const tw = window.__tw, L = tw.lighthouse, S = tw.state, saved = JSON.stringify(S.g);
  S.g.light.p.oil = 0; const bag0 = S.g.bag.length;
  S.g.bag.push({ id: 9001, speciesId: 'x', name: 'Test fish', weight: 4, length: 0.5 }, { id: 9002, speciesId: 'x', name: 'Test fish', weight: 3, length: 0.5 });
  const used = L.use('trypot'); const res = { used, oil: S.g.light.p.oil, bag: S.g.bag.length - bag0 };
  return res;
});
ok(r.used && r.oil === 1 && r.bag === 0, 'the try-pot renders 7 kg of fish from the bag into lamp oil');

r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, P = tw.player, H = window.__lh, S = tw.state;
  window.__twTeleport(T.X + 1.0, T.Z + 1.0, 'walk', T.TOP, 0); P.position.set(T.X + Math.sin(T.GAL_A) * 1.2, T.TOP, T.Z + Math.cos(T.GAL_A) * 1.2); tw.advance(0.4);
  const labels = []; const money0 = S.g.money;
  for (let i = 0; i < 6; i++) { tw.advance(0.15); labels.push(P.prompt); H.pressE(); }
  tw.advance(10);
  return { labels, lit: S.g.light.lit, money: S.g.money - money0, fitted: L.parts.filter((p) => p.state === 2).map((p) => p.id), isLit: L.isLit };
});
ok(r.fitted.length === 6, `fitted in the lamp room: ${r.labels.join(' | ')}`);
ok(r.isLit && r.lit >= 1 && r.money === 600, `relit: lit on day ${r.lit}, reward ${r.money} coins`);

r = await h.ev(() => {   // save, wipe, load
  const tw = window.__tw, S = tw.state, L = tw.lighthouse; S.save();
  const raw = JSON.parse(localStorage.getItem('tidewright.save.v1')).light;
  S.newGame(); tw.advance(0.1); const after = { lit: L.isLit, n: L.parts.filter((p) => p.state > 0).length };
  S.load(); tw.advance(0.1);
  return { raw, after, back: { lit: L.isLit, n: L.parts.filter((p) => p.state === 2).length, door: S.g.light.door } };
});
ok(r.raw && r.raw.lit && Object.keys(r.raw.p).length === 6, `saved: ${JSON.stringify(r.raw.p)} lit ${r.raw.lit}`);
ok(!r.after.lit && r.after.n === 0 && r.back.lit && r.back.n === 6 && r.back.door === 1, 'a new game starts dark; loading the save brings the relit light back');
await shot('lamp-room-lit');

// ---- 4. night: the beam from 5 km, the flash pattern, the compass bearing
r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, B = tw.boat, P = tw.player, S = tw.state;
  S.g.time = 23 / 24 * 1200; tw.weather.force('calm', { instant: true });
  const a = 2.6, x = T.X + Math.sin(a) * 5000, z = T.Z + Math.cos(a) * 5000;
  B.position.set(x, 0, z); B.heading = Math.atan2(T.X - x, T.Z - z); B.speed = 0; P.setMode('helm'); tw.advance(2); tw.cam.reset(B.heading); tw.cam.settle && tw.cam.settle();
  tw.cam.turn(0, -1); tw.advance(0.5);   // the player tilts the helm view up to the horizon (the default chase view looks down at the boat)
  const samples = []; const v = new tw.camera.position.constructor();
  let peak = 0, tPeak = -1, inView = true;
  for (let i = 0; i < 720; i++) {
    tw.cam.turn(0, -1); /* hold the view up: sailing, the helm view drifts back */ tw.advance(1 / 30); const d = L.debug; samples.push(+d.flash.toFixed(3));
    const fl = L.root.getObjectByName('lh-flare'); fl.getWorldPosition(v); v.project(tw.camera); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) inView = false;
    if (d.flash > peak) { peak = d.flash; tPeak = i / 30; }
  }
  // flash groups: count rising edges over 12 s
  const on = samples.map((f) => f > 0.3); let edges = []; for (let i = 1; i < on.length; i++) if (on[i] && !on[i - 1]) edges.push(i / 30);
  tw.compass.update(0.016); const cm = tw.compass.debug.markers.find((m) => m.id === 'lh-light');
  const brg = ((Math.atan2(T.X - B.position.x, -(T.Z - B.position.z)) * 180 / Math.PI) + 360) % 360;
  return { dist: L.debug.dist, vis: L.debug.visibility, scale: L.debug.scale, camFar: tw.camera.far, peak, tPeak, edges, inView, on: L.isOn, cm, brg, night: L.debug.onK };
});
ok(r.on && r.dist > 4900 && r.dist < 5100, `at night, 5 km off (${Math.round(r.dist)} m), the lamp is on (visibility ${r.vis.toFixed(2)}, drawn at scale ${r.scale.toFixed(2)} inside a ${Math.round(r.camFar)} m far plane)`);
const gaps = r.edges.slice(1).map((e, i) => +(e - r.edges[i]).toFixed(2));
ok(r.edges.length >= 2 && gaps.some((g) => Math.abs(g - 0.9) < 0.15) && gaps.some((g) => Math.abs(g - 9.1) < 0.4), `flash pattern Fl(2) 10 s: flashes at ${r.edges.map((e) => e.toFixed(2)).join(', ')} s (gaps ${gaps.join(', ')})`);
ok(r.inView && r.peak > 0.8, `the flare stays on screen from 5 km with the view tilted to the horizon (peak flash ${r.peak.toFixed(2)})`);
ok(r.cm && Math.abs(((r.cm.bearing - r.brg + 540) % 360) - 180) < 1.5, `compass: "Lantern light" at ${r.cm ? r.cm.bearing.toFixed(1) : '?'} degrees (true bearing ${r.brg.toFixed(1)})`);

// pixels at the flare at the flash peak, against the sky beside it
r = await h.ev(async () => {
  const tw = window.__tw, L = tw.lighthouse; let best = 0;
  for (let i = 0; i < 330 && !(L.debug.flash > 0.95); i++) { tw.cam.turn(0, -1); tw.advance(1 / 30); }
  const fl = L.root.getObjectByName('lh-flare'), v = new tw.camera.position.constructor(); fl.getWorldPosition(v); v.project(tw.camera);
  tw.noRender = false; tw.renderer.render(tw.scene, tw.camera);
  const gl = tw.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = Math.round((v.x + 1) / 2 * W), py = Math.round((v.y + 1) / 2 * H), buf = new Uint8Array(4);
  const read = (x, y) => { gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf); return buf[0] + buf[1] + buf[2]; };
  const at = read(px, py), beside = Math.max(read(px + 60, py + 40), read(px - 60, py + 40));
  tw.noRender = true; return { flash: L.debug.flash, at, beside, px, py };
});
ok(r.at > r.beside + 120, `rendered from 5 km: the flash is bright on screen (${r.at} against ${r.beside} beside it)`);
if (SHOTS) {
  await h.ev(() => { const tw = window.__tw, L = tw.lighthouse; for (let i = 0; i < 330 && !(L.debug.flash > 0.9); i++) { tw.cam.turn(0, -1); tw.advance(1 / 30); } });
  await shot('beam-5km');
  await h.ev(() => { const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, B = tw.boat; const a = 2.2, x = T.X + Math.sin(a) * 700, z = T.Z + Math.cos(a) * 700; B.position.set(x, 0, z); B.heading = Math.atan2(T.X - x, T.Z - z); tw.advance(3); tw.cam.reset(B.heading); tw.cam.settle && tw.cam.settle(); for (let i = 0; i < 300 && !(L.debug.flash > 0.02 && L.debug.flash < 0.2); i++) { tw.cam.turn(0, -1); tw.advance(1 / 30); } });
  await shot('beam-night-sea');
  await h.ev(() => { const tw = window.__tw, L = tw.lighthouse; for (let i = 0; i < 300 && !(Math.abs(Math.sin(L.debug.psi - L.debug.bearingToCam - 0.5)) < 0.05); i++) { tw.cam.turn(0, 0.02); tw.advance(1 / 30); } });
  await shot('beam-sweep-reef-lights');
}

// fog: by day the lamp burns in fog; the beam lights the fog close in and the far range drops
r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, B = tw.boat, S = tw.state;
  S.g.time = 13 / 24 * 1200; tw.weather.force('fog', { instant: true }); tw.advance(3);
  const a = 2.2, x = T.X + Math.sin(a) * 400, z = T.Z + Math.cos(a) * 400; B.position.set(x, 0, z); B.heading = Math.atan2(T.X - x, T.Z - z); tw.advance(2); tw.cam.reset(B.heading);
  const near = { on: L.isOn, vis: L.debug.visibility, fog: tw.weather.state.fog, cone: L.root.getObjectByName('lh-beam').children[0].children[0].material.uniforms.uI.value };
  const x2 = T.X + Math.sin(a) * 5000, z2 = T.Z + Math.cos(a) * 5000; B.position.set(x2, 0, z2); tw.advance(1);
  return { near, farVis: L.debug.visibility };
});
ok(r.near.on && r.near.cone > 0.4, `fog by day: the lamp burns (fog ${r.near.fog.toFixed(2)}), the beam lights the fog (cone ${r.near.cone.toFixed(2)} against 0.16 in clear air)`);
ok(r.farVis < 0.1, `fog hides it from 5 km (visibility ${r.farVis.toFixed(3)})`);
if (SHOTS) {
  await h.ev(() => { const tw = window.__tw, L = tw.lighthouse, T = L.TOWER, B = tw.boat; const a = 2.2, x = T.X + Math.sin(a) * 260, z = T.Z + Math.cos(a) * 260; B.position.set(x, 0, z); B.heading = Math.atan2(T.X - x, T.Z - z); tw.state.g.time = 21.5 / 24 * 1200; tw.advance(3); tw.cam.reset(B.heading); for (let i = 0; i < 300 && !(Math.abs(Math.cos(L.debug.psi - L.debug.bearingToCam)) < 0.5 && Math.sin(L.debug.psi - L.debug.bearingToCam) > 0); i++) { tw.cam.turn(0, -1); tw.advance(1 / 30); } });
  await shot('beam-fog');
}

console.log('errors', h.errors);
ok(h.errors.length === 0, 'zero console errors');
await h.close();
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
