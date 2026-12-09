// Moray dens and morays on the real sea floor (fix round: den rocks were found floating 1 to 5.5 m above the floor; avoid.js
// was steering them as if they were animals). Measures what is DRAWN (instance matrices after every system and avoid.js
// ran) against world.groundAt: every den rock (critters.js moray dens, octopus and cleaner rocks), every den mouth, every
// moray (critters.js and reef-life.js) must be on the floor: nothing floats more than 0.3 m. Also: the moray's behaviour
// (slides back in when you come close, lunges only when crowded, hunts along the bottom at night and goes home), no
// bubble streams from rock, and close-up screenshots (p8shots/eels/).
//   node --import ./tests/zone/on-index.mjs tests/critter/dens.mjs [floor|behave]   (no argument: both; the halves can be run
//   one at a time where memory is short)
import { open, ROOT } from './lib.mjs';
import { mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
const OUT = join(ROOT, 'p8shots/eels/'); mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, info) => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== undefined ? '  ' + JSON.stringify(info) : ''}`); };
const FLOAT = 0.3, PART = process.argv[2] || 'all';

// static: rock does not breathe out air (reef-life used to puff bubble streams out of every crevice)
{
  const src = readFileSync(join(ROOT, 'reef-life.js'), 'utf8'), cr = readFileSync(join(ROOT, 'critters.js'), 'utf8');
  check('no bubble streams from crevices or rocks (reef-life.js), no bubbles from eels (critters.js)', !/vents\[/.test(src) && !/\.bubbles\(/.test(cr.replace(/bubbles\(x, y, z, n = 3\)/, '')));
}

const T = await open('play=1&hour=11');
const shot = async (name, at, from, diver = from) => { await T.close_up(name, at, from, diver); console.log('shot', OUT + name + '.png'); };
T.shotDir = OUT;
// close_up writes to the critter OUT; point it here
const origShot = T.shot.bind(T);
T.shot = async (name) => { await T.page.evaluate(() => { window.__tw.noRender = false; }); await T.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await T.page.screenshot({ path: OUT + name + '.png', timeout: 240000 }); await T.page.evaluate(() => { window.__tw.noRender = true; }); };
void origShot;

// The measurement, in the page: every drawn den, rock and moray against the floor.
const MEASURE = () => {
  const tw = window.__tw, w = tw.world, c = tw.critters, g = (x, z) => w.groundAt(x, z), out = { dens: 0, lumps: 0, rocks: 0, morays: 0, free: 0, reef: 0, worst: 0, bad: [], kinds: {} };
  const meshes = {}; c.root.traverse((m) => { if (m.isInstancedMesh) meshes[m.name] = m; });
  const DL = c.denLumps, MY = c.denMouthY;
  const bad = (what, d, x, y, z) => { out.worst = Math.max(out.worst, d); if (d > 0.3) out.bad.push({ what, d: +d.toFixed(2), x: +x.toFixed(1), y: +y.toFixed(2), z: +z.toFixed(1), g: +g(x, z).toFixed(2) }); };
  const mat = (m, i) => { const A = m.instanceMatrix.array, o = i * 16; const sx = Math.hypot(A[o], A[o + 1], A[o + 2]), sy = Math.hypot(A[o + 4], A[o + 5], A[o + 6]), sz = Math.hypot(A[o + 8], A[o + 9], A[o + 10]);
    return { x: A[o + 12], y: A[o + 13], z: A[o + 14], sx, sy, sz, fx: A[o + 8] / sz, fy: A[o + 9] / sz, fz: A[o + 10] / sz, rx: A[o] / sx, rz: A[o + 2] / sx }; };
  // moray dens in reef rock: every rock (its lowest point) and the mouth
  const dr = meshes['critter-den-rock'];
  for (let i = 0; dr && i < dr.count; i++) {
    const q = mat(dr, i); out.dens++;
    bad('den mouth', Math.max(q.y - g(q.x, q.z), g(q.x, q.z) - q.y - 0.12), q.x, q.y, q.z);
    for (const [lx, ly, lz, , lsy, , onFloor] of DL) {
      if (!onFloor) continue;   // the cap stone rests on the rocks either side
      const x = q.x + (q.rx * lx + q.fx * lz) * q.sx, z = q.z + (q.rz * lx + q.fz * lz) * q.sx, bottom = q.y + (ly - lsy) * q.sy;
      out.lumps++; bad('den rock', bottom - g(x, z), x, bottom, z);
    }
  }
  const dw = meshes['critter-den-wreck'];
  for (let i = 0; dw && i < dw.count; i++) { const q = mat(dw, i); out.dens++; bad('wreck den mouth', Math.abs(q.y - g(q.x, q.z)), q.x, q.y, q.z); const x = q.x - q.fx * 0.2 * q.sx, z = q.z - q.fz * 0.2 * q.sx; bad('wreck den foot', q.y - 0.25 * q.sy - g(x, z), x, q.y, z); }
  // octopus and cleaner rocks: the rock's lowest point under every part of it
  const rk = meshes['critter-rocks'];
  for (let i = 0; rk && i < rk.count; i++) {
    const q = mat(rk, i), bottom = q.y - 0.25 * q.sy; out.rocks++;
    let worst = bottom - g(q.x, q.z); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; worst = Math.max(worst, bottom - g(q.x + Math.sin(a) * 0.7 * q.sx, q.z + Math.cos(a) * 0.7 * q.sx)); }
    bad('rock', worst, q.x, bottom, q.z);
  }
  // morays (critters.js): where the body meets the den, or the whole body when out hunting
  const mo = meshes['critter-moray'], aA = mo && mo.geometry.getAttribute('aA').array;
  for (let i = 0; mo && i < mo.count; i++) {
    const q = mat(mo, i), ext = aA[i * 4 + 3], L = q.sz;
    out.morays++;
    if (ext < 1.5) { const e = ext * L, x = q.x - q.fx * e, y = q.y - q.fy * e, z = q.z - q.fz * e; const gy = g(x, z); bad('moray at its den', Math.max(y - gy - MY * 1.5, gy - y), x, y, z); }
    else { out.free++; for (const t of [0, 0.5, 0.95]) { const x = q.x - q.fx * t * L, y = q.y - q.fy * t * L, z = q.z - q.fz * t * L; bad('moray out hunting', y - g(x, z) - 0.15, x, y, z); } }
  }
  for (const s of c.systems.morays.slots) if (s.on) out.kinds[s.kind.id] = (out.kinds[s.kind.id] || 0) + 1;
  // morays (reef-life.js): drawn where their hole is, and the hole on the reef rock or the floor
  const R = tw.reefLife && tw.reefLife.systems.morays;
  if (R && R.mesh.visible) {
    const A = R.mesh.instanceMatrix.array;
    R.holes.forEach((h, i) => {
      if (A[i * 16 + 13] < -9000) return; out.reef++;
      bad('reef moray moved off its hole', Math.hypot(A[i * 16 + 12] - h.x, A[i * 16 + 13] - h.y, A[i * 16 + 14] - h.z), h.x, h.y, h.z);
      const sup = Math.max(g(h.x, h.z), g(h.x - h.nx * 0.3, h.z - h.nz * 0.3), g(h.x - h.nx * 0.6, h.z - h.nz * 0.6));
      bad('reef moray hole', h.y - sup, h.x, h.y, h.z);
    });
  }
  return out;
};

try {
  // ---- 1. everything on the floor: the home reef, the seagrass shallows round Driftwood Key, and further out
  const spots = await T.ev(() => {
    const w = window.__tw.world, r = w.reef, out = [[r.x, r.z, 'home reef'], [w.wreck.x, w.wreck.z, 'home wreck']];
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.8, d = 80 + (k % 2) * 30; out.push([Math.sin(a) * d, Math.cos(a) * d, 'Driftwood Key shallows ' + k]); }
    return out;
  });
  const all = { dens: 0, lumps: 0, rocks: 0, morays: 0, free: 0, reef: 0, worst: 0, bad: [], kinds: {} };
  let denSpot = null, wreckSpot = null;
  if (PART === 'behave') spots.splice(0, spots.length, spots[3]);   // one place with a den is enough for the behaviour
  for (const [x, z, name] of spots) {
    const r = await T.ev(([x, z, M]) => {
      const tw = window.__tw; window.__twTeleport(x, z, 'dive', tw.world.groundAt(x, z) + 2); tw.advance(3);
      const out = (0, eval)('(' + M + ')')();
      const m = tw.critters.systems.morays.slots.filter((s) => s.on);
      out.slots = m.map((s) => ({ x: s.mx, y: s.my, z: s.mz, yaw: s.ryaw, den: s.den, L: s.L, kind: s.kind.id }));
      return out;
    }, [x, z, MEASURE.toString()]);
    for (const k of ['dens', 'lumps', 'rocks', 'morays', 'free', 'reef']) all[k] += r[k];
    all.worst = Math.max(all.worst, r.worst); all.bad.push(...r.bad.map((b) => ({ ...b, at: name })));
    for (const k in r.kinds) all.kinds[k] = (all.kinds[k] || 0) + r.kinds[k];
    denSpot = r.slots.find((s) => s.den === 'rock') || denSpot;   // the latest one: still loaded when the behaviour test starts
    if (!wreckSpot) wreckSpot = r.slots.find((s) => s.den === 'wreck');
    console.log(`  ${name}: dens ${r.dens}, rocks ${r.rocks}, morays ${r.morays}, reef morays ${r.reef}, worst ${r.worst.toFixed(2)} m${r.bad.length ? ' ' + JSON.stringify(r.bad.slice(0, 3)) : ''}`);
  }
  if (PART !== 'behave') check(`every den rock, rock and moray drawn on the floor (none floats more than ${FLOAT} m)`, all.bad.length === 0 && all.dens >= 3 && all.lumps >= 12 && all.morays >= 2 && all.reef >= 2,
    { dens: all.dens, lumps: all.lumps, rocks: all.rocks, morays: all.morays, reefMorays: all.reef, worst: +all.worst.toFixed(2), bad: all.bad.slice(0, 6) });
  if (PART !== 'behave') check('green and spotted morays from the species data', Object.keys(all.kinds).every((k) => k === 'greenmoray' || k === 'moray') && Object.keys(all.kinds).length >= 1, all.kinds);

  // ---- 2. behaviour at the den (the first rock den found)
  const m = PART === 'floor' ? null : denSpot;
  if (m) {
    const beh = await T.ev((m) => {
      const tw = window.__tw, c = tw.critters, S = c.stats, sys = c.systems.morays;
      window.__twTeleport(m.x + Math.sin(m.yaw) * 6, m.z + Math.cos(m.yaw) * 6, 'dive', m.y + 1); tw.advance(2);
      const o = sys.slots.find((s) => s.on && Math.abs(s.mx - m.x) < 0.01 && Math.abs(s.mz - m.z) < 0.01);
      const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), at = (d, dy = 0.3) => window.__twTeleport(m.x + fx * d, m.z + fz * d, 'dive', m.y + dy, m.yaw + Math.PI);
      if (!o) return { missing: true };
      const res = {};
      // resting: the front third out, breathing
      at(5); tw.advance(12); res.restExt = +o.ext.toFixed(2); res.restMode = o.mode;
      let gMin = 9, gMax = 0; for (let i = 0; i < 40; i++) { tw.advance(0.1); gMin = Math.min(gMin, o.gape); gMax = Math.max(gMax, o.gape); }
      res.gape = [+gMin.toFixed(2), +gMax.toFixed(2)];
      // a diver swims in to 1.4 m: it slides back in, and does not lunge
      const l0 = S.lunges; const p = tw.player.position;
      at(4); tw.advance(0.5);
      for (let i = 0; i < 60; i++) { const d = Math.max(1.4, 4 - i * 0.08); p.x = m.x + fx * d; p.z = m.z + fz * d; tw.player.velocity.set(-fx * 2.4, 0, -fz * 2.4); tw.advance(1 / 30); }
      tw.advance(1); res.approachMode = o.mode; res.approachExt = +o.ext.toFixed(2); res.lungesOnApproach = S.lunges - l0;
      // the diver stays right in its face: then (only then) a lunge
      at(0.75, 0.25); tw.player.velocity.set(0, 0, 0); const l1 = S.lunges; let maxExt = 0;
      for (let i = 0; i < 25 && S.lunges === l1; i++) { tw.advance(0.2); tw.player.velocity.set(0, 0, 0); }
      for (let i = 0; i < 6; i++) { tw.advance(0.1); maxExt = Math.max(maxExt, o.ext); }
      res.lunges = S.lunges - l1; res.lungeExt = +maxExt.toFixed(2);
      tw.advance(3); res.afterLunge = o.mode;
      // and not again at once, however long you stay
      const l2 = S.lunges; for (let i = 0; i < 20; i++) tw.advance(0.5); res.lungesAgain = S.lunges - l2;
      at(6); tw.advance(25); res.backOut = +o.ext.toFixed(2);
      return res;
    }, m);
    check('by day the head and front third lie out of the den, the mouth opening and closing slowly', beh.restExt >= 0.2 && beh.restExt <= 0.4 && beh.gape[1] - beh.gape[0] > 0.15, beh);
    check('a diver coming close makes it slide back in, without a lunge', (beh.approachMode === 'back' || beh.approachExt < 0.1) && beh.lungesOnApproach === 0, beh);
    check('a diver crowding the den gets one lunge, then it hides and does not lunge again at once', beh.lunges === 1 && beh.lungeExt > beh.restExt && beh.lungesAgain === 0, beh);
    check('it comes back out once the diver has gone', beh.backOut > 0.15, beh);
    // screenshots by day
    const S = (d, side, up) => ({ x: m.x + Math.sin(m.yaw + side) * d, y: m.y + up, z: m.z + Math.cos(m.yaw + side) * d });
    await shot('den-day-front', { x: m.x + Math.sin(m.yaw) * 0.4, y: m.y + 0.15, z: m.z + Math.cos(m.yaw) * 0.4 }, S(1.9, 0.35, 0.35), S(7, 0, 2));
    await shot('den-day-side', { x: m.x + Math.sin(m.yaw) * 0.3, y: m.y + 0.1, z: m.z + Math.cos(m.yaw) * 0.3 }, S(1.5, 1.3, 0.2), S(7, 0, 2));
    await shot('den-day-wide', { x: m.x, y: m.y + 0.2, z: m.z }, S(5, 0.6, 1.6), S(12, 0, 3));
    await T.ev((m) => { const tw = window.__tw, o = tw.critters.systems.morays.slots.find((s) => s.on && Math.abs(s.mx - m.x) < 0.01); o.gape = 0.42; }, m);
    await shot('head-close', { x: m.x + Math.sin(m.yaw) * 0.45, y: m.y + 0.2, z: m.z + Math.cos(m.yaw) * 0.45 }, S(1.05, 0.5, 0.25), S(7, 0, 2));
  } else if (PART !== 'floor') check('a rock den to test', false);
  if (wreckSpot && PART !== 'behave') {
    const w = wreckSpot, S = (d, side, up) => ({ x: w.x + Math.sin(w.yaw + side) * d, y: w.y + up, z: w.z + Math.cos(w.yaw + side) * d });
    await T.ev((w) => window.__twTeleport(w.x + Math.sin(w.yaw) * 8, w.z + Math.cos(w.yaw) * 8, 'dive', w.y + 2), w); await T.ev(() => window.__tw.advance(8));
    await shot('den-wreck', { x: w.x, y: w.y + 0.2, z: w.z }, S(2.4, 0.4, 0.5), S(8, 0, 2));
  } else console.log('  (no wreck den near the places visited: no wreck screenshot)');

  // ---- 3. at night the morays go out hunting along the bottom, still on the floor, and go home by morning
  if (m) {
    const night = await T.ev(([m, M]) => {
      const tw = window.__tw, sys = tw.critters.systems.morays, o = sys.slots.find((s) => s.on && Math.abs(s.mx - m.x) < 0.01);
      o.hunter = true; tw.state.g.time = 23 * 50;
      window.__twTeleport(m.x + Math.sin(m.yaw) * 12, m.z + Math.cos(m.yaw) * 12, 'dive', m.y + 3);
      let hunted = 0, maxD = 0; const modes = new Set();
      for (let i = 0; i < 90; i++) { tw.advance(1); modes.add(o.mode); if (o.mode === 'hunt') { hunted++; maxD = Math.max(maxD, Math.hypot(o.x - o.mx, o.z - o.mz)); } tw.state.g.time = 23 * 50; }
      const meas = (0, eval)('(' + M + ')')();
      const res = { modes: [...modes], hunted, maxD: +maxD.toFixed(1), free: meas.free, bad: meas.bad.slice(0, 4), x: o.x, y: o.y, z: o.z, yaw: o.yaw };
      return res;
    }, [m, MEASURE.toString()]);
    check('at night it leaves the den and hunts along the bottom nearby, on the floor', night.hunted > 10 && night.maxD > 1.5 && night.free >= 1 && night.bad.length === 0, night);
    if (night.hunted) await shot('night-hunting', { x: night.x, y: night.y, z: night.z }, { x: night.x + Math.sin(night.yaw + 1.2) * 2.6, y: night.y + 1, z: night.z + Math.cos(night.yaw + 1.2) * 2.6 }, { x: night.x + 9, y: night.y + 3, z: night.z });
    const morning = await T.ev((m) => {
      const tw = window.__tw, sys = tw.critters.systems.morays, o = sys.slots.find((s) => s.on && Math.abs(s.mx - m.x) < 0.01);
      tw.state.g.time = 8 * 50; const modes = new Set();
      for (let i = 0; i < 120 && o.mode !== 'rest'; i++) { tw.advance(1); modes.add(o.mode); tw.state.g.time = 8 * 50; }
      return { mode: o.mode, ext: +o.ext.toFixed(2), modes: [...modes] };
    }, m);
    check('by morning it is home in its den again', morning.mode === 'rest' && morning.ext < 0.45, morning);
  }

  // ---- 4. the home reef's own morays (reef-life.js) in their holes
  const rh = PART === 'behave' ? null : await T.ev(() => { const tw = window.__tw, h = tw.reefLife.systems.morays.holes[0]; tw.state.g.time = 11 * 50; if (!h) return null; window.__twTeleport(h.x + h.nx * 4, h.z + h.nz * 4, 'dive', h.y + 1.5); tw.advance(4); return { x: h.x, y: h.y, z: h.z, nx: h.nx, nz: h.nz }; });
  if (rh) await shot('reef-moray', { x: rh.x + rh.nx * 0.5, y: rh.y + 0.1, z: rh.z + rh.nz * 0.5 }, { x: rh.x + rh.nx * 2.2 + rh.nz * 0.8, y: rh.y + 0.5, z: rh.z + rh.nz * 2.2 - rh.nx * 0.8 }, { x: rh.x + rh.nx * 3, y: rh.y + 1, z: rh.z + rh.nz * 3 });
  check('no console errors', T.errors.length === 0, T.errors.slice(0, 3));
} catch (e) { console.log('test threw', e.stack || e); results.push({ name: 'threw', ok: false }); }
finally {
  await T.close();
  console.log(`${results.filter((r) => r.ok).length} of ${results.length} checks passed`);
  process.exitCode = results.every((r) => r.ok) ? 0 : 1;
}
