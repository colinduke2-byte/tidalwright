// The tide that moves the sea (sealevel.js), a boat that takes the ground with it (ocean.js takeGround) and the tidal streams (tidestream.js).
//   node --import ./tests/zone/on-index.mjs tests/water/tide-node.mjs
import * as THREE from 'three';
const { SEA, TIDE_SEA } = await import('../../sealevel.js'), { createOcean, createBoat } = await import('../../ocean.js'), { SHARED } = await import('../../shared.js');
const { STREAM } = await import('../../tidestream.js'), { FORCE } = await import('../../seaforce.js'), { TIERS, applyTune } = await import('../../shipyard.js'), { poolTide } = await import('../../tide-wet.js'), T = await import('../../tides.js');
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
const R = 1.15, low = -R, high = R, DT = 1 / 30;
{ // the level itself
  ok('a program that never sets it has the old sea', SEA.y === 0 && !SEA.live && SEA.v === 0);
  SEA.update(low, 0.016); ok('the first call jumps to the level', Math.abs(SEA.y - low * TIDE_SEA.share) < 1e-9 && SEA.jump !== 0, SEA.y.toFixed(3));
  let y0 = SEA.y, most = 0; for (let i = 0; i < 621 * 60; i++) { const y = SEA.y; SEA.update(-R * Math.cos((i + 1) / (621 * 60) * Math.PI * 2), 1 / 60); most = Math.max(most, Math.abs(SEA.y - y) * 60); }
  ok('it moves slower than a finger\'s breadth a second', most < 0.006, (most * 1000).toFixed(1) + ' mm/s at springs'); ok('back where it began after a tide', Math.abs(SEA.y - y0) < 1e-3);
}
const scene = new THREE.Scene(), islands = [{ id: 'a', x: 0, z: 0, r: 300 }, { id: 'b', x: 470, z: 40, r: 110 }];
const groundOf = (x, z) => Math.max(-60, Math.max((300 - Math.hypot(x, z)) * 0.08, (110 - Math.hypot(x - 470, z - 40)) * 0.1));
const ocean = createOcean(scene), { createWaveField } = await import('../../wavefield.js'), WV = [[58, .05], [37, -.26], [21, .32], [12, -.12], [6.5, .55], [150, .18], [96, -.4], [70, .62]].map(([L, a]) => ({ k: 2 * Math.PI / L, dx: Math.cos(0.8 + a), dz: Math.sin(0.8 + a) }));
const field = createWaveField({ waves: WV, islands: () => islands }); field.attach({ groundAt: groundOf }); field.update({ x: 0, z: 0 }, true); ocean.field.near = field.near; ocean.field.at = field.at; ocean.field.update = () => {};   // (as wavefield-node.mjs has it: two round islands for the game's)
let t = 0; const step = (f, boat, n = 1, inp = {}) => { for (let i = 0; i < n; i++) { t += DT; SHARED.time.value = t; ocean.update(t, f); field.uniforms.uTwFlow.value.copy(ocean.uniforms.uTwFlow.value); if (boat) boat.update(DT, t, { rudder: 0, trim: 0, crewed: true, ...inp }); } };
const at = new THREE.Vector3();
let phase = 0; ocean.force.tide = () => phase; ocean.force.range = () => 1;
{ // the same waves on another level
  SEA.set(0); step(at); const P = [[900, 900], [330, 20], [-700, 100], [4000, 0]], A = P.map(([x, z]) => ocean.heightAt(x, z, t)), W = P.map(([x, z]) => ocean.waveAt(x, z, t));
  ok('at the mean level it is the sea of before, bit for bit', A.every((v, i) => v === W[i])); SEA.set(0.5);
  ok('and the level lifts it whole in deep water', Math.abs(ocean.heightAt(4000, 0, t) - A[3] - 0.5) < 1e-12);
}
{ // the streams
  const F = ocean.force, c = { x: 0, z: 0 };
  const v = (x, z) => { F.currentAt(x, z, t, c); return Math.hypot(c.sx, c.sz); }, cover = []; phase = 0.25;
  for (let x = -900; x <= 900; x += 15) for (let z = -900; z <= 900; z += 15) { const g = groundOf(x, z); if (g < -0.6) cover.push([v(x, z), x, z, g]); }
  cover.sort((a, b) => b[0] - a[0]); ok('it runs, and nowhere harder than its limit', cover[0][0] > 0.2 && cover[0][0] <= STREAM.most, `most ${cover[0][0].toFixed(2)} m/s in ${(-cover[0][3]).toFixed(1)} m at ${cover[0][1]}, ${cover[0][2]}`);
  const gap = v(330, 10), wide = v(-480, 10); ok('harder through a gap than off an open shore', gap > wide * 1.15, `${gap.toFixed(2)} and ${wide.toFixed(2)} m/s`);
  const still = Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { let m = 9; for (let a = k * 0.785; a < k * 0.785 + 0.785; a += 0.05) m = Math.min(m, v(Math.sin(a) * 330, Math.cos(a) * 330)); return m; })); ok('slack water where the stream divides', still < 0.08, still.toFixed(3));
  let into = 0; for (let a = 0; a < 6.28; a += 0.05) { const x = Math.sin(a) * 312, z = Math.cos(a) * 312; F.currentAt(x, z, t, c); into = Math.max(into, -(c.sx * Math.sin(a) + c.sz * Math.cos(a))); } ok('at the edge it runs along the shore, not into it', into < 0.12, into.toFixed(3));
  F.currentAt(330, 10, t, c); const f = [c.sx, c.sz]; phase = 0.75; F.currentAt(330, 10, t, c); ok('the ebb runs back the way the flood came', Math.abs(c.sx + f[0]) < 1e-9 && Math.abs(c.sz + f[1]) < 1e-9);
  for (const p of [0, 0.5]) { phase = p; ok(p ? 'slack at high water' : 'slack at low water', v(330, 10) < 1e-9); }
  phase = 0.25; ok('none in the open sea', v(6000, 6000) === 0);
  F.hush = true; step(at, null, 30 * 8); ok('a race is held at slack water', v(330, 10) === 0 && ocean.uniforms.uTwFlow.value.x === 0); F.hush = false; step(at, null, 30 * 8); ok('and the stream comes back after it', Math.abs(v(330, 10) - gap) < 1e-6);
}
{ // wind against the stream
  const F = ocean.force; phase = 0.25; const c = F.currentAt(330, 10, t, {}), dir = Math.atan2(-c.sx, -c.sz), rough = (d) => { ocean.setWeather({ windDir: d, windSpeed: 9 }); step(at); return ocean.field.at(330, 10)[8]; };
  const against = rough(dir), across = rough(dir + Math.PI / 2), along = rough(dir + Math.PI); ok('wind against stream: a short steep sea; with it: laid flat', against > across * 1.08 && along < across * 0.95, [against, across, along].map((x) => x.toFixed(2)).join(', '));
  ocean.setWeather({ windSpeed: 4 }); step(at);
}
{ // a boat left at anchor or at a berth, or sailed, on ground that dries
  for (const tier of [0, 1, 3, 5, 6]) {
    let bed = -3; const s2 = new THREE.Scene(), boat = createBoat(s2, ocean, { groundAt: () => bed, spawn: { x: 5000, z: 5000, heading: 0 } }); applyTune(boat, tier, {});
    const draw = boat.tune.ground, name = TIERS[tier].name; ocean.setWeather({ windSpeed: 3, wave: 0.3 }); phase = 0;
    boat.position.set(5000, 0, 5000); SEA.set(0.5); bed = 0.5 - draw - 0.25; step(boat.position, boat, 120, { crewed: false }); const afloat = boat.position.y - SEA.y; let jerk = 0, y = boat.position.y;
    for (let k = 0; k < 150 * 30; k++) { SEA.set(0.5 - Math.min(1, k / 3000)); step(boat.position, boat, 1, { crewed: false }); jerk = Math.max(jerk, Math.abs(boat.position.y - y) / DT); y = boat.position.y; }
    const sat = boat.position.y - SEA.y, moved = Math.hypot(boat.position.x - 5000, boat.position.z - 5000); ok(`${name}: the ebb sets her down softly`, sat > afloat + 0.45 && jerk < 0.6 && moved < 1.5, `stands ${(sat - afloat).toFixed(2)} m out of her lines, ${jerk.toFixed(2)} m/s at most, moved ${moved.toFixed(1)} m`);
    for (let k = 0; k < 150 * 30; k++) { SEA.set(-0.5 + Math.min(1, k / 3000)); step(boat.position, boat, 1, { crewed: false }); jerk = Math.max(jerk, Math.abs(boat.position.y - y) / DT); y = boat.position.y; }
    ok(`${name}: and the flood lifts her off again`, Math.abs(boat.position.y - SEA.y - afloat) < 0.25 && jerk < 0.6 && Math.abs(boat.debug.st.list) < 0.02, `${(boat.position.y - SEA.y - afloat).toFixed(2)} m, ${jerk.toFixed(2)} m/s`);
    SEA.update(low, 0); SEA.jump = SEA.y; step(boat.position, boat, 1, { crewed: false }); SEA.jump = 0; ok(`${name}: after a night she lies there already`, Math.abs(boat.position.y - (bed + draw - TIDE_SEA.sink)) < 0.7, (boat.position.y - bed).toFixed(2) + ' m above the bottom'); SEA.set(0);
  }
}
ok('rock pools: full after high water, never dry', Math.abs(poolTide(0.5) - 1) < 1e-9 && poolTide(0) < poolTide(0.6) && [...Array(100).keys()].every((i) => poolTide(i / 100) > 0.6 && poolTide(i / 100) <= 1 && Math.abs(poolTide(i / 100) - poolTide(((i + 1) % 100) / 100)) < 0.06));
{ // no stream holds anybody: the slowest swimmer there is (out of breath, chilled through) and a boat under oars make way against the hardest
  const { readFileSync } = await import('node:fs'), { COLD } = await import('../../coldwater.js'), slow = +/SWIM_SLOW = ([\d.]+)/.exec(readFileSync(new URL('../../player.js', import.meta.url), 'utf8'))[1] * COLD.swimAtFull;
  ok('no stream holds a swimmer', STREAM.most < 0.7 * slow, `${STREAM.most} against ${slow.toFixed(2)} m/s`); ok('nor a boat under oars', STREAM.most * 0.6 < 0.4 * 1.3);
  // shore birds keep to the water's edge: a beach of 1 in 12
  const { atTide } = await import('../../birds.js'), E = { g: (x) => x / 12 }, p = { x: -2.4, z: 0, h: -0.2 }; let off = 0;
  for (const y of [-0.5, -0.27, 0, 0.27, 0.5]) { SEA.set(y); const q = atTide(p, E); off = Math.max(off, Math.abs(E.g(q.x) - y + 0.2)); } ok('waders stand in the same depth at every tide', off < 0.05, off.toFixed(3));
}
{ // the tide's band (wet, weed, barnacles) is on what stands in the sea, and never on what floats
  const { mats } = await import('../../shore.js'), { twinMaterial, makeToonMaterial } = await import('../../shared.js'), M = mats();
  const on = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader }; m.onBeforeCompile(sh); return { on: sh.uniforms.uTwTide?.value ?? 0, text: sh.fragmentShader.includes('uTwTide > 0.5'), high: sh.uniforms.uTwHigh }; };
  const quay = on(twinMaterial(M.solid2, 'tide')), dock = on(twinMaterial(M.solid, 'plain')), rock = on(M.rock);
  ok('a quay, a dock and a shore rock have it', [quay, dock, rock].every((q) => q.on === 1 && q.text && q.high === SEA.high));
  ok('a hull, a buoy, driftwood and the kit\'s other things have not', [M.solid2, twinMaterial(M.solid2, 'plain'), twinMaterial(M.solid2, 'icol'), M.solid, twinMaterial(M.solid, 'icol'), makeToonMaterial({ key: 'ship-hull' }), makeToonMaterial({ key: 'player' })].every((m) => on(m).on === 0));
  ok('one program for the band and for none', twinMaterial(M.solid2, 'tide').customProgramCacheKey() === M.solid2.customProgramCacheKey());
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
