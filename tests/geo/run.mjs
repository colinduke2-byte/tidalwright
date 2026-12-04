// Seafloor numeric checks in the real page (index-geo.html). Usage: node tests/geo/run.mjs [section ...]
// Sections: sweep player caves dunes erupt air. Prints PASS / FAIL lines and exits 1 on any failure.
import { open } from './h.mjs';
const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
const h = await open();
let fail = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fail++; };
await h.ev(() => { const tw = window.__tw; tw.freeze = true; tw.state.g.time = 12 / 24 * 1200; localStorage.clear(); });

if (on('sweep')) {   // spheres pushed at the walls from many places and directions never get into the rock
  const r = await h.ev(() => {
    const s = __tw.seafloor, out = [];
    for (let i = 0; i < 2; i++) {
      const W = s.layout.WALLS[i]; let minD = 1e9, cross = 0, solid = 0, n = 0, runs = 0, reached = 0; let worst = null, worstD = null;
      for (let u = -W.len / 2 * 0.85; u <= W.len / 2 * 0.85; u += 6.5) {
        const f0 = s.faceAt(i, u, -40); if (f0.yT - f0.yB < 20) continue;
        for (let y = f0.yT - 1.5; y > f0.yB + 5; y -= 4.3) for (const [vy, du] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 14], [-0.4, -14]]) {
          const a = s.wallWorld(i, u + du, 27), b = s.wallWorld(i, u, -3), p = { x: a.x, y: y - vy * 20, z: a.z };
          let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l; const nl = Math.hypot(1, vy); runs++; let near = false;
          for (let k = 0; k < 140; k++) {
            p.x += dx * 0.3 / nl; p.z += dz * 0.3 / nl; p.y += vy * 0.3 / nl; s.collide(p, 0.45);
            const g = __tw.world.groundAt(p.x, p.z); if (p.y < g + 0.45) p.y = g + 0.45;
            const d = s.wallDist(i, p.x, p.y, p.z); if (d < minD) { minD = d; const l2 = s.wallLocal(i, p.x, p.z); worstD = { d, u: l2 && l2.u, s: l2 && l2.s, y: p.y, vy, du, k }; } if (d < 0.8) near = true; n++;
            const loc = s.wallLocal(i, p.x, p.z); if (loc) { const f = s.faceAt(i, loc.u, p.y); if (p.y < f.yT && p.y > f.yB && loc.s >= 0 && loc.s < f.s) { cross++; if (!worst || f.s - loc.s > worst.in) worst = { in: f.s - loc.s, u: loc.u, s: loc.s, y: p.y, yT: f.yT, yB: f.yB, f: f.s, vy, du, k }; } }
            if (s.solidAt(p.x, p.y, p.z) && d < 0.25) solid++;
          }
          if (near) reached++;
        }
      }
      out.push({ id: W.id, runs, reached, n, minD, cross, solid, worst, worstD });
    }
    return out;
  });
  for (const w of r) {
    if (w.cross || w.minD < 0.3) console.log('  worst:', JSON.stringify(w.worst), JSON.stringify(w.worstD));
    ok(w.cross === 0, `${w.id}: ${w.runs} sweeps (${w.n} steps of 0.3 m, ${w.reached} reached the rock): the sphere was behind the face ${w.cross} times`);
    ok(w.minD > 0.15, `${w.id}: closest the 0.45 m sphere's centre came to the rock: ${w.minD.toFixed(3)} m`);
  }
}

if (on('player')) {   // the real diver swims into and along both walls; the camera stays out of the rock and above the ground
  for (const [i, u, y] of [[0, 40, -40], [0, -60, -70], [0, 200, -30], [1, 0, -35], [1, -60, -60], [0, -150, -50]]) {
    const r = await h.ev(async ([i, u, y]) => {
      const tw = __tw, s = tw.seafloor, p0 = s.wallWorld(i, u, 20);
      window.__twTeleport(p0.x, p0.z, 'dive', y, p0.th + Math.PI, 0); s.buildNow(p0.x, p0.z, y); tw.advance(0.2);
      tw.player.breath = 1; tw.state.g.upgrades.tank = 1; tw.state.g.upgrades.lungs = 3;
      let minD = 1e9, camSolid = 0, camNear = 0, camUnder = 0, n = 0, minCam = 1e9; const c = tw.camera.position;
      const samp = () => { const p = tw.player.position, d = s.wallDist(i, p.x, p.y, p.z); if (d < minD) minD = d; n++; tw.player.breath = 1;
        if (s.solidAt(c.x, c.y, c.z, 0)) camSolid++; if (s.solidAt(c.x, c.y, c.z)) camNear++; const cg = c.y - tw.world.groundAt(c.x, c.z); if (cg < minCam) minCam = cg; if (cg < 0) camUnder++; };
      tw.keys.add('KeyW'); tw.keys.add('ShiftLeft');
      for (let k = 0; k < 240; k++) { tw.advance(1 / 30); samp(); }                       // straight in, fast
      for (let k = 0; k < 300; k++) { if (k < 40) tw.cam.look(12, 0); tw.advance(1 / 30); samp(); }   // turn and rake along it
      tw.keys.add('KeyC'); for (let k = 0; k < 240; k++) { if (k < 30) tw.cam.look(-8, 0); tw.advance(1 / 30); samp(); } tw.keys.delete('KeyC');   // down the face
      tw.keys.add('Space'); for (let k = 0; k < 300; k++) { tw.advance(1 / 30); samp(); } tw.keys.delete('Space');                               // and up under the ledges
      tw.keys.delete('KeyW'); tw.keys.delete('ShiftLeft');
      const p = tw.player.position;
      return { minD, camSolid, camNear, camUnder, n, minCam, end: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), mode: tw.player.mode };
    }, [i, u, y]);
    ok(r.minD > 0.15, `wall ${i} u=${u} y=${y}: diver's closest approach to the rock over ${r.n} steps: ${r.minD.toFixed(3)} m (ended at ${r.end}, ${r.mode})`);
    ok(r.camSolid === 0 && r.camUnder === 0, `wall ${i} u=${u} y=${y}: camera inside rock ${r.camSolid} steps (within 0.3 m of it ${r.camNear}), under the ground ${r.camUnder} steps (lowest ${r.minCam.toFixed(2)} m above it)`);
  }
}

if (on('caves')) {   // inside and around every rock place: the diver cannot enter rock, the camera never sits in it
  const ids = await h.ev(() => __tw.seafloor.recs.map((r) => r.d.id));
  for (const id of ids) {
    const r = await h.ev(async (id) => {
      const tw = __tw, s = tw.seafloor, rc = s.recs.find((q) => q.d.id === id), d = rc.d;
      s.buildNow(d.x, d.z, -10); if (rc.state !== 'live') return { err: 'not built: ' + rc.state };
      const solid = rc.res.solid, b = d.box; let inside = 0, close = 0, n = 0, camSolid = 0, camNear = 0, camUnder = 0, steps = 0, deepest = 1e9;
      // spheres fired through the place's box from all round
      for (let k = 0; k < 160; k++) {
        const a = k * 2.399, r0 = d.R + 6, p = { x: d.x + Math.sin(a) * r0, y: b.y0 + (b.y1 - b.y0) * ((k * 0.618) % 1), z: d.z + Math.cos(a) * r0 }, tx = d.x + Math.sin(k * 1.7) * 3, tz = d.z + Math.cos(k * 1.3) * 3, ty = b.y0 + (b.y1 - b.y0) * ((k * 0.37) % 1);
        let dx = tx - p.x, dy = ty - p.y, dz = tz - p.z; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
        for (let j = 0; j < 160; j++) { p.x += dx * 0.25; p.y += dy * 0.25; p.z += dz * 0.25; s.collide(p, 0.45); const g = tw.world.groundAt(p.x, p.z); if (p.y < g + 0.45) p.y = g + 0.45; const sd = solid(p.x, p.y, p.z); n++; if (sd < deepest) deepest = sd; if (sd < 0) inside++; else if (sd < 0.2) close++; }
      }
      // the real diver: dropped at the pocket (or beside the rock), spins the camera and swims about
      const sx = d.dome ? d.dome.x : d.x, sz = d.dome ? d.dome.z : d.z, sy = d.airY != null ? d.airY - 0.6 : null;
      const start = sy != null ? [sx, sz, sy] : [d.x + d.R + 3, d.z, (b.y0 + b.y1) / 2];
      window.__twTeleport(start[0], start[1], 'dive', start[2], 0, 0); tw.advance(0.2);
      const c = tw.camera.position; tw.keys.add('KeyW');
      for (let k = 0; k < 420; k++) { tw.cam.look(k % 140 < 100 ? 9 : -4, k % 60 < 30 ? 2 : -2); tw.advance(1 / 30); tw.player.breath = 1; steps++;
        if (s.solidAt(c.x, c.y, c.z, 0)) camSolid++; if (s.solidAt(c.x, c.y, c.z)) camNear++; if (c.y < tw.world.groundAt(c.x, c.z)) camUnder++;
        const p = tw.player.position, sd = solid(p.x, p.y, p.z); if (sd < deepest) deepest = sd; if (sd < 0) inside++; else if (sd < 0.2) close++; }
      tw.keys.delete('KeyW');
      return { n, inside, close, deepest, camSolid, camNear, camUnder, steps, air: sy != null };
    }, id);
    if (r.err) { ok(false, `${id}: ${r.err}`); continue; }
    ok(r.inside === 0, `${id}: ${r.n} sphere steps and ${r.steps} diver steps: centre inside the rock ${r.inside} times, nearer than 0.2 m ${r.close} times (closest ${r.deepest.toFixed(2)} m; the sphere is 0.45 m)`);
    ok(r.camSolid === 0 && r.camUnder === 0, `${id}: camera inside rock ${r.camSolid} of ${r.steps} steps (within 0.3 m of it ${r.camNear}), under the ground ${r.camUnder}${r.air ? ' (started inside the cave)' : ''}`);
  }
}

if (on('dunes')) {
  const r = await h.ev(async () => {
    const tw = __tw, s = tw.seafloor, D = s.layout.DUNE, items = s.duneItems(), days = [], probe = [];
    const seen = items.map(() => ({ out: 0, mound: 0, deep: 0 }));
    for (let day = 1; day <= 14; day++) { tw.state.g.day = day; s.setPhase(day - 1); days.push(items.map((q) => q.st[0]).join('')); items.forEach((q, k) => seen[k][q.st]++); probe.push(+tw.world.groundAt(D.x + 7, D.z + 3).toFixed(2)); }
    tw.state.g.day = 1; s.setPhase(0);
    // the tiles follow: after a phase step the drawn terrain under the diver matches groundAt again
    window.__twTeleport(D.x, D.z, 'dive', tw.world.groundAt(D.x, D.z) + 3, 0, -0.3); s.buildNow(D.x, D.z, -15);
    for (let k = 0; k < 60; k++) { tw.advance(0.1); await new Promise((r) => setTimeout(r, 20)); }
    return { days, seen, probe, n: items.length };
  });
  console.log('  dune days (o = out, m = mound, d = deep), one letter per item:'); r.days.forEach((d, i) => console.log(`    day ${String(i + 1).padStart(2)}: ${d}`));
  const changes = r.days.slice(1).filter((d, i) => d !== r.days[i]).length;
  ok(changes >= 10, `dunes: the set of exposed items changed on ${changes} of 13 day steps`);
  ok(new Set(r.probe).size >= 10, `dunes: ground height at one point over 14 days: ${r.probe.join(' ')}`);
  const never = r.seen.filter((q) => q.out + q.mound === 0).length, neverOut = r.seen.filter((q) => q.out === 0).length;
  ok(never === 0, `dunes: ${r.n} items; never reachable (always deep) in 14 days: ${never}; never fully uncovered without fanning: ${neverOut}`);
  // terrain mesh follows a phase step, fanning a mound, taking what is under it
  const t = await h.ev(async () => {
    const tw = __tw, s = tw.seafloor, THREE_Ray = null, items = s.duneItems();
    const meshY = (x, z) => { const terr = tw.scene.getObjectByName('terrain'); let best = null;
      const rc = new s.THREE.Raycaster(new s.THREE.Vector3(x, 50, z), new s.THREE.Vector3(0, -1, 0)); const hits = rc.intersectObject(terr, true).filter((q) => q.object.visible); return hits.length ? hits[0].point.y : null; };
    let day = 0, q = null;
    for (day = 1; day <= 14 && !q; day++) { tw.state.g.day = day; s.setPhase(day - 1); q = items.find((o) => o.st === 'mound' && (o.type === 'amphora' || o.type === 'compass' || o.type === 'goblet' || o.type === 'ring')); }
    day = tw.state.g.day;
    window.__twTeleport(q.x + 1.2, q.z, 'dive', q.surf + 1.1, -Math.PI / 2, -0.3); s.buildNow(q.x, q.z, q.surf + 1);
    for (let k = 0; k < 80; k++) { tw.advance(0.05); await new Promise((r) => setTimeout(r, 25)); }
    window.__twTeleport(q.x + 1.2, q.z, 'dive', q.surf + 1.1, -Math.PI / 2, -0.3); tw.advance(0.3);
    const g0 = tw.world.groundAt(q.x, q.z), m0 = meshY(q.x, q.z), m0b = meshY(q.x + 9, q.z + 4), g0b = tw.world.groundAt(q.x + 9, q.z + 4), prompt0 = tw.player.prompt, cover0 = q.cover;
    tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.pressed.delete('KeyE');
    const dug = tw.state.g.found['geo:dig:' + q.k], st1 = q.st, g1 = tw.world.groundAt(q.x, q.z), toast1 = s.ui.last && s.ui.last.title;
    for (let k = 0; k < 80; k++) { tw.advance(0.05); await new Promise((r) => setTimeout(r, 25)); }
    const m1 = meshY(q.x, q.z); tw.advance(0.3); const prompt1 = tw.player.prompt, bag0 = tw.state.g.bag.length;
    tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.pressed.delete('KeyE');
    const got = tw.state.g.found[q.id], bag1 = tw.state.g.bag.length, saved = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => (localStorage.getItem(k) || '').includes('"found"'))) || '{}');
    // next day the pit is gone (the dunes moved on)
    tw.state.g.day = day + 1; tw.advance(0.1); const pitNext = q.pit;
    return { day, type: q.type, cover0, g0, m0, g0b, m0b, prompt0, dug, st1, g1, m1, toast1, prompt1, got, bag0, bag1, savedDig: saved.found && saved.found['geo:dig:' + q.k], savedGot: saved.found && saved.found[q.id], pitNext, phase: s.dyn.phase };
  });
  console.log('  ', JSON.stringify(t));
  ok(Math.abs(t.m0 - t.g0) < 0.12 && Math.abs(t.m0b - t.g0b) < 0.12, `dunes: after stepping to day ${t.day} the drawn terrain matches groundAt (mesh ${t.m0?.toFixed(2)} vs ${t.g0.toFixed(2)}; ${t.m0b?.toFixed(2)} vs ${t.g0b.toFixed(2)})`);
  ok(/fan the sand/.test(t.prompt0 || ''), `dunes: prompt at a mound over a buried ${t.type} (${t.cover0.toFixed(2)} m of sand): "${t.prompt0}"`);
  ok(t.dug === t.phase && t.st1 === 'out' && t.g1 < t.g0 - 0.2, `dunes: E fans it open: saved dig=${t.dug}, item now '${t.st1}', ground there ${t.g0.toFixed(2)} -> ${t.g1.toFixed(2)} m, toast "${t.toast1}"`);
  ok(Math.abs(t.m1 - t.g1) < 0.15, `dunes: the terrain tile rebuilt with the pit (mesh ${t.m1?.toFixed(2)} vs groundAt ${t.g1.toFixed(2)})`);
  ok(t.got != null && t.bag1 === t.bag0 + 1 && t.savedDig != null && t.savedGot != null, `dunes: E again takes it: prompt "${t.prompt1}", bag ${t.bag0} -> ${t.bag1}, in the save file: dig ${t.savedDig}, item ${t.savedGot}`);
  ok(t.pitNext === 0, `dunes: next day the pit has filled in (pit ${t.pitNext})`);
}

if (on('erupt')) {
  const r = await h.ev(async () => {
    const tw = __tw, s = tw.seafloor, S = s.layout.LOBE_SITES[0], B = s.layout.BENCH, out = {};
    const meshY = (x, z) => { const rc = new s.THREE.Raycaster(new s.THREE.Vector3(x, 50, z), new s.THREE.Vector3(0, -1, 0)); const hits = rc.intersectObject(tw.scene.getObjectByName('terrain'), true).filter((q) => q.object.visible); return hits.length ? hits[0].point.y : null; };
    tw.state.g.day = 3; const g0 = tw.world.groundAt(S.x, S.z);
    // start 5 m from the vent, not touching the keys: the rumble gives time, the eruption pushes back
    window.__twTeleport(S.x + 5, S.z, 'dive', g0 + 2, 0, 0); s.buildNow(S.x, S.z, g0 + 2); tw.advance(0.3);
    let hurts = 0; s.danger = { hurt: (a) => { hurts++; out.hurtAmount = a; } };
    out.started = s.erupt(0); out.toast0 = s.ui.last.title;
    const dist = () => Math.hypot(tw.player.position.x - S.x, tw.player.position.z - S.z, tw.player.position.y - (g0 + 2));
    const hold = () => { tw.player.breath = 1; };
    let t = 0; while (s.eruption.state === 'rumble' && t < 30) { tw.advance(0.5); t += 0.5; hold(); }
    out.rumbleS = t; out.hurtsInRumble = hurts; out.distAtErupt = dist();
    let minD = 1e9, tPush = 0; while (s.eruption.state === 'erupt' && t < 80) { tw.advance(1 / 30); t += 1 / 30; hold(); const d = dist(); if (d < minD) minD = d; if (d < 17 && tPush === 0) {} if (d >= 17 && !out.clearAt) out.clearAt = +(t - out.rumbleS).toFixed(2); }
    out.eruptS = +(t - out.rumbleS).toFixed(1); out.hurtsIdle = hurts; out.distAfter = dist(); out.gMid = tw.world.groundAt(S.x, S.z);
    // a diver who swims straight back in
    window.__twTeleport(S.x + 30, S.z, 'dive', g0 + 2, -Math.PI / 2, 0);
    while (s.eruption.state !== 'idle' && t < 160) { tw.advance(0.5); t += 0.5; hold(); }
    out.totalS = t; out.saved = tw.state.g.found['geo:lobe:0']; out.g0 = g0; out.g1 = tw.world.groundAt(S.x, S.z); out.lobes = s.dyn.lobes.length; out.toast1 = s.ui.last.title;
    out.loot = s.volc.set.list.filter((p) => p.id.startsWith('geo:lobe-0-')).map((p) => p.loot);
    const key = Object.keys(localStorage).find((k) => (localStorage.getItem(k) || '').includes('"found"')); out.inFile = JSON.parse(localStorage.getItem(key)).found['geo:lobe:0'];
    for (let k = 0; k < 100; k++) { tw.advance(0.05); await new Promise((r) => setTimeout(r, 25)); }
    out.mesh1 = meshY(S.x, S.z); out.mesh2 = meshY(S.x + 4, S.z + 3); out.g2 = tw.world.groundAt(S.x + 4, S.z + 3);
    // the diver in the hot zone during a second eruption: held at the vent by force, how often is he burned?
    // take the loot
    const p = s.volc.set.list.find((q) => q.id === 'geo:lobe-0-0'); window.__twTeleport(p.x + 0.8, p.z, 'dive', p.y + 0.9, -Math.PI / 2, -0.3); tw.advance(0.4);
    out.prompt = tw.player.prompt; const bag0 = tw.state.g.bag.length; tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.pressed.delete('KeyE'); out.bag = [bag0, tw.state.g.bag.length]; out.item = tw.state.g.bag[tw.state.g.bag.length - 1]?.name;
    // load the save again: the lobe is still there
    s.dyn.lobes.length = 0; out.loaded = tw.state.load(); out.lobesAfterLoad = s.dyn.lobes.length; out.gAfterLoad = tw.world.groundAt(S.x, S.z);
    return out;
  });
  console.log('  ', JSON.stringify(r));
  ok(r.started && r.rumbleS >= 12 && r.hurtsInRumble === 0, `eruption: warned first ("${r.toast0}"), ${r.rumbleS} s of rumble with no harm`);
  ok(r.clearAt != null && r.clearAt < 6, `eruption: a diver idling 5 m from the vent is pushed clear (17 m) ${r.clearAt} s into the eruption; hurt ${r.hurtsIdle} time(s), ${r.hurtAmount ?? 0} each; ends ${r.distAfter.toFixed(1)} m away`);
  ok(r.hurtsIdle <= 3, `eruption: never unfair: at most ${r.hurtsIdle} burns (${((r.hurtAmount ?? 0) * r.hurtsIdle * 100).toFixed(0)} % of health in total) for sitting on the vent through the whole warning`);
  ok(r.saved === 3 && r.inFile === 3 && r.lobes === 1, `eruption: finished after ${r.totalS} s ("${r.toast1}"); saved geo:lobe:0 = day ${r.saved}, in the save file: ${r.inFile}`);
  ok(r.g1 > r.g0 + 2.5, `eruption: the lobe raised the sea floor at the vent from ${r.g0.toFixed(2)} to ${r.g1.toFixed(2)} m`);
  ok(Math.abs(r.mesh1 - r.g1) < 0.2 && Math.abs(r.mesh2 - r.g2) < 0.2, `eruption: terrain tiles rebuilt (mesh ${r.mesh1?.toFixed(2)} vs groundAt ${r.g1.toFixed(2)}; ${r.mesh2?.toFixed(2)} vs ${r.g2.toFixed(2)})`);
  ok(r.loot.length === 3 && r.loot.includes('obsidian') && r.loot.includes('sulphur'), `eruption: mineral loot left round the lobe: ${r.loot.join(', ')}`);
  ok(r.bag[1] === r.bag[0] + 1, `eruption: E takes it ("${r.prompt}"): ${r.item}`);
  ok(r.loaded && r.lobesAfterLoad === 1 && Math.abs(r.gAfterLoad - r.g1) < 0.01, `eruption: after loading the save the lobe is still in the terrain (${r.gAfterLoad.toFixed(2)} m)`);
}

if (on('air')) {
  for (const id of ['tooth', 'bore']) {
    const r = await h.ev(async (id) => {
      const tw = __tw, s = tw.seafloor, rc = s.recs.find((q) => q.d.id === id), d = rc.d; s.buildNow(d.x, d.z, -10);
      const x = d.dome ? d.dome.x : d.x, z = d.dome ? d.dome.z : d.z;
      tw.state.g.upgrades.tank = 0; tw.state.g.upgrades.lungs = 0;
      window.__twTeleport(x, z, 'dive', d.airY - 3, 0, 0); tw.advance(0.1); tw.player.breath = 0.4;
      tw.advance(3); const below = tw.player.breath, airBelow = s.airAt(tw.player.position), yBelow = tw.player.position.y;
      tw.keys.add('Space'); tw.advance(4); tw.keys.delete('Space');
      const yUp = tw.player.position.y, inAir = s.airAt(tw.player.position), b0 = tw.player.breath; tw.advance(20); const b1 = tw.player.breath;
      tw.keys.add('Space'); tw.advance(5); tw.keys.delete('Space');
      return { below, airBelow, yBelow, yUp, inAir, b0, b1, airY: d.airY, yEnd: tw.player.position.y, mode: tw.player.mode, chained: tw.player.airAt(tw.player.position), toast: s.ui.last && s.ui.last.title };
    }, id);
    console.log('  ', id, JSON.stringify(r));
    ok(r.below < 0.4 && !r.airBelow, `${id}: 3 m under the pocket the breath runs down (0.40 -> ${r.below.toFixed(3)})`);
    ok(r.inAir && r.chained && r.b1 > r.below + 0.3 && r.b1 > 0.95, `${id}: risen into the pocket (y ${r.yUp.toFixed(2)}, air surface ${r.airY.toFixed(2)}): seafloor.airAt and the chained player.airAt are true, breath ${r.below.toFixed(2)} -> ${r.b0.toFixed(2)} after 4 s, ${r.b1.toFixed(2)} after 24 s`);
    ok(r.yEnd <= r.airY + 0.01 && r.mode === 'dive', `${id}: the diver stays in the water under the roof (y ${r.yEnd.toFixed(2)}, mode ${r.mode})`);
  }
}
ok(h.errors.length === 0, `console errors: ${h.errors.length} ${h.errors.slice(0, 4).join(' | ')}`);
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
await h.close(); process.exit(fail ? 1 : 0);
