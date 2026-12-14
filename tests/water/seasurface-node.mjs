// The sea surface pass, the parts that need no browser: the chop and lace texture made in code (seadetail.js), the
// switch that turns it off on Low quality, and the long Kelvin wake behind the player's boat (ocean.js createLongWake).
//   node --import ./tests/zone/on-index.mjs tests/water/seasurface-node.mjs
// What it looks like is checked in a browser (docs/BACKLOG.md, sea surface): glitter, moon road, lace, streaks, the wake.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
const { SHARED } = await import('../../shared.js');
const { SEA_DETAIL, chopRms, seaDetailFields, makeSeaDetailTexture, seaDetailUniforms, SEA_DETAIL_GLSL } = await import('../../seadetail.js');
const { createOcean, createBoat, LONG_WAKE, kelvinWidth, divergingWavelength, createLongWake } = await import('../../ocean.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

// ───────── the chop and lace texture ─────────
{
  const F = seaDetailFields(), N = F.N;
  ok('texture is the size in the table', N === SEA_DETAIL.size && F.sx.length === N * N);
  let mx = 0, my = 0, vx = 0, vy = 0;
  for (let i = 0; i < N * N; i++) { mx += F.sx[i]; my += F.sy[i]; }
  mx /= N * N; my /= N * N;
  for (let i = 0; i < N * N; i++) { vx += (F.sx[i] - mx) ** 2; vy += (F.sy[i] - my) ** 2; }
  const rms = Math.sqrt((vx + vy) / (2 * N * N));
  ok('the chop slope averages to nothing (no tilt of the whole sea)', Math.abs(mx) < 0.02 && Math.abs(my) < 0.02, `mean ${mx.toFixed(3)}, ${my.toFixed(3)}`);
  ok('the chop slope is scaled to unit rms', Math.abs(rms - 1) < 0.05, `rms ${rms.toFixed(3)}`);
  // tileable: the step across each seam is no bigger than the largest step inside, in the same direction
  for (const [k, a] of [['slope x', F.sx], ['slope y', F.sy], ['lace', F.lace], ['patch', F.patch]]) {
    let sh = 0, sv = 0, ih = 0, iv = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = y * N + x, h = Math.abs(a[y * N + (x + 1) % N] - a[o]), v = Math.abs(a[((y + 1) % N) * N + x] - a[o]);
      if (x === N - 1) sh = Math.max(sh, h); else ih = Math.max(ih, h);
      if (y === N - 1) sv = Math.max(sv, v); else iv = Math.max(iv, v);
    }
    ok(`${k} tiles with no seam`, sh <= ih * 1.1 + 1e-6 && sv <= iv * 1.1 + 1e-6, `seams ${sh.toFixed(3)} ${sv.toFixed(3)}, inside ${ih.toFixed(3)} ${iv.toFixed(3)}`);
  }
  let lo = 1, hi = 0, plo = 1, phi = 0;
  for (let i = 0; i < N * N; i++) { lo = Math.min(lo, F.lace[i]); hi = Math.max(hi, F.lace[i]); plo = Math.min(plo, F.patch[i]); phi = Math.max(phi, F.patch[i]); }
  ok('lace and patch fields use their range', lo >= 0 && hi <= 1 && hi - lo > 0.6 && plo >= 0 && phi <= 1 && phi - plo > 0.5, `lace ${lo.toFixed(2)}..${hi.toFixed(2)}, patch ${plo.toFixed(2)}..${phi.toFixed(2)}`);
  const tex = makeSeaDetailTexture(), tex2 = makeSeaDetailTexture(), d = tex.image.data;
  let clip = 0; for (let i = 0; i < N * N; i++) for (let c = 0; c < 2; c++) if (d[i * 4 + c] === 0 || d[i * 4 + c] === 255) clip++;
  ok('few slope texels are clipped at the ends of the byte', clip / (N * N * 2) < 0.005, `${(100 * clip / (N * N * 2)).toFixed(2)} %`);
  ok('the texture is the same every time (seeded)', d.length === tex2.image.data.length && d.every((v, i) => v === tex2.image.data[i]));
  ok('the texture repeats and is mipmapped', tex.wrapS === THREE.RepeatWrapping && tex.wrapT === THREE.RepeatWrapping && tex.generateMipmaps && tex.minFilter === THREE.LinearMipmapLinearFilter);
  ok('no texture means the detail is off', seaDetailUniforms(null).uDetailK.value === 0 && seaDetailUniforms(tex).uDetailK.value === 1);
  ok('chop grows with the wind and is gentle in a calm', chopRms(0) < chopRms(1) && chopRms(1) < chopRms(2) && chopRms(0) <= SEA_DETAIL.rmsCalm + 1e-6, `${chopRms(0).toFixed(3)} ${chopRms(1).toFixed(3)} ${chopRms(2).toFixed(3)}`);
  ok('the shader functions are there', /twSeaDetail\(/.test(SEA_DETAIL_GLSL) && /twSeaLace\(/.test(SEA_DETAIL_GLSL) && /twSeaStreak\(/.test(SEA_DETAIL_GLSL) && /uniform float uDetailK/.test(SEA_DETAIL_GLSL));
}

// ───────── the water uses it, and Low quality turns it off ─────────
{
  const scene = new THREE.Scene(), ocean = createOcean(scene), U = ocean.uniforms;
  const water = scene.children.find((o) => o.material && o.material.uniforms === U) || scene.getObjectByProperty('isMesh', true);
  const frag = (water && water.material.fragmentShader) || '';
  ok('the water shader samples the chop, lace and streaks', /twSeaDetail\(/.test(frag) && /twSeaLace\(/.test(frag) && /twSeaStreak\(/.test(frag));
  ok('the water starts with the detail on', ocean.seaDetail.enabled && U.uDetailK.value === 1 && U.uSeaDetail.value && U.uSeaDetail.value.name === 'tw-sea-detail');
  ocean.seaDetail.enabled = false;
  ok('switching it off sets the shader back to the old look', U.uDetailK.value === 0 && !ocean.seaDetail.enabled);
  ocean.seaDetail.enabled = true;
  const src = readFileSync(new URL('../../settings.js', import.meta.url), 'utf8');
  ok('settings: Reflections off (Low quality) turns the sea detail off', /fx\.seaDetail\.enabled\s*=\s*!!st\.reflections/.test(src));
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  ok('index.html hands the switch to settings', /seaDetail:\s*ocean\.seaDetail/.test(html));
}

// ───────── the long wake ─────────
{
  const t35 = Math.tan(LONG_WAKE.halfAngle * Math.PI / 180);
  ok('Kelvin wedge: half angle 19.47 degrees', Math.abs(kelvinWidth(10) - 10 * t35) < 1e-9 && Math.abs(t35 - 1 / Math.sqrt(8)) < 1e-4);
  ok('the wedge stops widening at its widest', kelvinWidth(1000) === LONG_WAKE.widthMax && kelvinWidth(1000, 0.5) === LONG_WAKE.widthMax * 0.5);
  const L5 = divergingWavelength(5), want = 2 * Math.PI * 25 / 9.81 * Math.cos(35.26 * Math.PI / 180) ** 2;
  ok('diverging waves: wavelength 2 pi v^2 / g cos^2 35 degrees', Math.abs(L5 - want) < 1e-6 && Math.abs(divergingWavelength(10) / L5 - 4) < 1e-9, `${L5.toFixed(2)} m at 5 m/s`);

  const scene = new THREE.Scene(), ocean = createOcean(scene), lw = createLongWake(scene, ocean);
  const waterOrder = Math.max(...scene.children.filter((o) => o.name === 'tw-water').map((o) => o.renderOrder));
  ok('one mesh, named, drawn after the water and before the white wake', lw.mesh.name === 'tw-long-wake' && lw.mesh.renderOrder > waterOrder && lw.mesh.renderOrder < 2 && scene.children.includes(lw.mesh), `water ${waterOrder}, long wake ${lw.mesh.renderOrder}`);
  const pos0 = lw.mesh.geometry.attributes.position.array, dat0 = lw.mesh.geometry.attributes.aData.array;
  let t = 0, x = 0;
  for (; t < 60; t += 1 / 30) { x += 5 / 30; lw.update(t, x, 0, 0, -1, 5); }
  ok('the trail is bounded', lw.samples > 20 && lw.samples <= LONG_WAKE.max - 1, `${lw.samples} samples`);
  ok('buffers are not reallocated as she sails', lw.mesh.geometry.attributes.position.array === pos0 && lw.mesh.geometry.attributes.aData.array === dat0);
  ok('the drawn range covers the trail', lw.mesh.geometry.drawRange.count === lw.samples * 12);
  const L = lw.uniforms.uWaveL.value;
  ok('crest spacing follows her speed', Math.abs(L - divergingWavelength(5)) < 0.05, `${L.toFixed(2)} m`);
  // the wedge opens astern: the outer vertices at the end are wider than near the bow, and never past the widest
  const P = pos0, last = lw.samples;
  const half = (i) => Math.hypot(P[(i * 3) * 3] - P[(i * 3 + 2) * 3], P[(i * 3) * 3 + 2] - P[(i * 3 + 2) * 3 + 2]) / 2;
  ok('the wedge opens astern', half(1) < half(10) && half(last) <= LONG_WAKE.widthMax + 1e-6 && half(10) > 0, `${half(1).toFixed(1)} m, ${half(10).toFixed(1)} m, ${half(last).toFixed(1)} m`);
  ok('the wake lies on the water', Math.abs(P[10 * 9 + 1] - ocean.heightAt(P[10 * 9], P[10 * 9 + 2], t - 1 / 30) - 0.03) < 0.05);
  const before = lw.samples;
  lw.update(t, x + 200, 0, 0, -1, 5);
  ok('a jump (teleport, respawn) starts a fresh wake', lw.samples === 1 && before > 1);
  lw.update(t + 1, x + 202.5, 0, 0, -1, 0);
  ok('a boat that stops leaves a faint wake (strength from speed)', lw.mesh.geometry.attributes.aData.array[2] === 0);
  ocean.seaDetail.enabled = false;
  lw.update(t + 2, x + 205.5, 0, 0, -1, 5);
  ok('Low quality: no long wake, and it does no work', !lw.mesh.visible && lw.samples === 0);
  ocean.seaDetail.enabled = true;
  lw.update(t + 3, x + 208.5, 0, 0, -1, 5);
  ok('and it comes back with the detail', lw.mesh.visible && lw.samples === 1);
  lw.clear();
  ok('clear empties it', lw.samples === 0 && lw.mesh.geometry.drawRange.count === 0);
}

// ───────── only the player's boat makes one ─────────
{
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  const boat = createBoat(scene, ocean, { groundAt: () => -40, spawn: { x: 0, z: 0, heading: 0 } });
  let t = 0;
  for (let i = 0; i < 300; i++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.crewed = true; boat.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true }); }
  const meshes = []; scene.traverse((o) => { if (o.name === 'tw-long-wake') meshes.push(o); });
  ok('the player\'s boat has one long wake', meshes.length === 1);
  ok('it follows her', meshes[0] && meshes[0].geometry.drawRange.count > 0, `${meshes[0] ? meshes[0].geometry.drawRange.count / 12 : 0} samples`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
