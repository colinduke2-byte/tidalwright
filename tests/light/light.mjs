// Light and water checks: the water's mirrored pass (reflect.js) and the far shadow layer (farshadow.js).
//   node --import ./tests/zone/on-index.mjs tests/light/light.mjs
// 1. far shadows are where the land puts them: sea points round Emberpeak at dusk, each checked against a ray marched
//    from the point towards the sun over the terrain's own height field;
// 2. nothing swims: the far map is not redrawn (and its matrix does not change) while the focus moves inside one step,
//    and both shadow boxes sit on whole texels of the light's own grid;
// 3. the mirrored picture holds the island (where its peak projects) and nothing where there is only sea, and the water
//    shows it: the sea under the island is darker with reflections on than off;
// 4. the sea in the island's shadow is darker with far shadows on than off;
// 5. under water the mirrored pass is skipped; the two settings switch both passes off (no draws at all).
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=19.85', { width: 960, height: 540 });
const rows = await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, P = tw.player, R = tw.renderer, W = tw.world, C = tw.camera, fx = tw.fx; tw.freeze = true;
  const THREE = await import('/vendor/three.module.js'); const { SHARED } = await import('/shared.js'); const { ISLANDS } = await import('/atlas.js');
  const out = [], check = (ok, name, detail) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? '  (' + detail + ')' : ''}`);
  const I = ISLANDS.find((q) => q.id === 'volcano'), H = W.field.meshHeight;
  const setT = (hr) => { tw.state.g.time = hr / 24 * 1200; };
  tw.weather.force('calm', { instant: true }); setT(19.85); tw.advance(0.2);
  const sun = SHARED.sunDir.value.clone(), sl = Math.hypot(sun.x, sun.z), hx = sun.x / sl, hz = sun.z / sl;
  // the boat down-sun of the island, inside its shadow
  B.position.set(I.x - hx * (I.r * 0.55 + 220), 0, I.z - hz * (I.r * 0.55 + 220)); B.heading = Math.atan2(hx, hz); B.speed = 0; P.setMode('helm');
  tw.advance(3); tw.cam.reset(B.heading); tw.cam.settle();
  for (let k = 0, calm = 0; k < 80 && calm < 3; k++) { calm = W.stats.tiles.queued > 0 || W.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); }
  setT(19.85); tw.advance(0.2); fx.land.prime(B.position);
  const draw = (force = false) => { fx.prepass(force); R.render(tw.scene, C); };
  draw(true); draw(true);

  // ---- 1. the far map against the height field
  const far = fx.farShadow, M = SHARED.farMat.value, info = SHARED.farInfo.value, px = new Uint8Array(4), q = new THREE.Vector3();
  const mapShade = (x, z) => {
    q.set(x, 0.2 + info.w, z).applyMatrix4(M);
    R.readRenderTargetPixels(far.target, Math.floor(q.x * far.target.width), Math.floor(q.y * far.target.height), 1, 1, px);
    const d = px[0] / 255 * 5.9371814e-8 + px[1] / 255 * 1.5199184e-5 + px[2] / 255 * 3.8909912e-3 + px[3] / 255 * 0.99609375;
    return q.z - info.z > d;
  };
  const rayShade = (x, z, sink) => { for (let s = 3; s < 1600; s += 2.5) { const y = 0.2 + sun.y * s; if (y > 400) break; if (H(x + sun.x * s, z + sun.z * s) - sink > y) return true; } return false; };
  let agree = 0, n = 0, shaded = 0, edge = 0;
  for (let i = 0; i < 420; i++) {
    const a = (i * 0.618034) % 1, b = (i * 0.754877) % 1;
    const x = I.x - hx * (a * 1150 - 150) + hz * (b - 0.5) * 560, z = I.z - hz * (a * 1150 - 150) - hx * (b - 0.5) * 560;
    if (H(x, z) > -0.5) continue;                                   // sea points only
    const lo = rayShade(x, z, 5), hi = rayShade(x, z, -1);
    if (lo !== hi) { edge++; continue; }                            // within a few metres of the shadow's edge: either answer is right
    n++; if (lo) shaded++; if (mapShade(x, z) === lo) agree++;
  }
  check(n > 120 && shaded > 30 && n - shaded > 30 && agree / n >= 0.97, 'far shadows lie where the land casts them', `${agree} of ${n} sea points agree with a ray marched over the terrain (${shaded} shaded, ${edge} edge points left out)`);

  // ---- 2. nothing swims
  { const r0 = far.stats.renders, m0 = M.clone(); let changes = 0;
    for (let k = 0; k < 24; k++) { B.position.x += 0.9; B.position.z -= 0.5; tw.advance(1 / 30); setT(19.85); fx.prepass(); if (!M.equals(m0)) { changes++; m0.copy(M); } }
    // (the focus moves 25 m, less than one 80 m step of the box; the light may turn past its 0.05 degree threshold, and the box may cross a step, once)
    const redraws = far.stats.renders - r0;
    check(redraws <= 2 && changes === redraws, 'the far map holds still while the focus moves inside one step', `${redraws} redraws and ${changes} matrix changes over 24 frames and 25 m`);
    const S = tw.sun, sc = S.shadow.camera, dir = SHARED.sunDir.value, ax = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(), ay = new THREE.Vector3().crossVectors(dir, ax);
    const tex = (sc.right - sc.left) / S.shadow.mapSize.x, t = S.target.position, u = t.dot(ax) / tex, v = t.dot(ay) / tex;
    const off = Math.max(Math.abs(u - Math.round(u)), Math.abs(v - Math.round(v)));
    check(off < 1e-3, 'the near shadow box sits on whole texels of the light', `off the grid by ${off.toExponential(1)} texel, texel ${(tex * 100).toFixed(1)} cm`);
    const cp = far.camera.position, fu = cp.dot(ax) / far.stats.texel, fv = cp.dot(ay) / far.stats.texel;
    // (the far camera keeps the direction it was last drawn with; measure in that direction's axes)
    const fd = new THREE.Vector3(); far.camera.getWorldDirection(fd).negate(); const bx = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fd).normalize(), by = new THREE.Vector3().crossVectors(fd, bx);
    const gu = cp.dot(bx) / far.stats.texel, gv = cp.dot(by) / far.stats.texel, foff = Math.max(Math.abs(gu - Math.round(gu)), Math.abs(gv - Math.round(gv)));
    void fu; void fv;
    check(foff < 2e-3, 'the far shadow box sits on whole texels of the light', `off the grid by ${foff.toExponential(1)} texel, texel ${far.stats.texel} m`);
  }

  // ---- 3 and 4. what the water shows. A low camera 500 m off the island's sunlit flank looks at it across the water.
  const gl = R.getContext(), pix = new Uint8Array(4);
  const lum = (wx, wz) => {   // mean luminance of the canvas round a sea point (11 x 5 pixels)
    q.set(wx, 0, wz).project(C); const cx = Math.round((q.x + 1) / 2 * gl.drawingBufferWidth), cy = Math.round((q.y + 1) / 2 * gl.drawingBufferHeight); let L = 0, k = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -5; dx <= 5; dx++) { gl.readPixels(cx + dx * 2, cy + dy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix); L += 0.2126 * pix[0] + 0.7152 * pix[1] + 0.0722 * pix[2]; k++; }
    return L / k;
  };
  const place = (x, y, z, lx, ly, lz) => { C.position.set(x, y, z); C.lookAt(lx, ly, lz); C.updateMatrixWorld(); };
  const both = (key, fn) => { tw.settings.setFx({ [key]: true }); draw(true); draw(true); const on = fn(); tw.settings.setFx({ [key]: false }); draw(true); draw(true); const off = fn(); tw.settings.setFx({ [key]: true }); return [on, off]; };
  { // the mirrored picture: from the sunlit side, 6 m up, 450 m off the shore
    const d = I.r * 0.55 + 450, cx = I.x + hx * d, cz = I.z + hz * d;
    B.position.set(cx + hz * 40, 0, cz - hx * 40); tw.advance(0.1); setT(19.85);
    place(cx, 6, cz, I.x, 30, I.z); draw(true); draw(true);
    let peak = -1e9, pxw = 0, pzw = 0; for (let a = -200; a <= 200; a += 20) for (let b = -200; b <= 200; b += 20) { const y = H(I.x + a, I.z + b); if (y > peak) { peak = y; pxw = I.x + a; pzw = I.z + b; } }
    const U = tw.ocean.uniforms, rm = U.uReflMat.value, T = fx.mirror.target, v4 = new THREE.Vector4();
    const alphaAt = (x, y, z) => { v4.set(x, y, z, 1).applyMatrix4(rm); const u = v4.x / v4.w, v = v4.y / v4.w; if (!(v4.w > 0) || u < 0 || u > 1 || v < 0 || v > 1) return -1;
      R.readRenderTargetPixels(T, Math.floor(u * T.width), Math.floor(v * T.height), 1, 1, px); return px[3] / 255; };
    const aLand = alphaAt(pxw, peak * 0.6, pzw), all = new Uint8Array(T.width * T.height * 4); R.readRenderTargetPixels(T, 0, 0, T.width, T.height, all);
    let cover = 0; for (let i = 3; i < all.length; i += 4) if (all[i] > 127) cover++; cover /= T.width * T.height;
    check(aLand > 0.5 && cover > 0.01 && cover < 0.5 && U.uReflK.value > 0.9, 'the mirrored picture holds the island and leaves the sky to the water', `cover ${aLand.toFixed(2)} at the mountain's flank, ${(cover * 100).toFixed(1)}% of the picture covered, peak ${peak.toFixed(0)} m`);
    // the water between the camera and the shore mirrors the dark flank instead of the bright sky
    const wx = cx - hx * 200, wz = cz - hz * 200, [on, off] = both('reflections', () => lum(wx, wz));
    check(on < off - 6, 'the island shows in the water', `sea under the island: luminance ${on.toFixed(1)} with reflections, ${off.toFixed(1)} without (0..255)`);
  }
  { // the shadow on the sea: from above, down-sun of the island
    const sx0 = I.x - hx * (I.r * 0.55 + 200), sz0 = I.z - hz * (I.r * 0.55 + 200);
    B.position.set(sx0 + hz * 30, 0, sz0 - hx * 30); tw.advance(0.1); setT(19.85);
    place(sx0 - hx * 120, 90, sz0 - hz * 120, sx0, 0, sz0); draw(true); draw(true);
    const inShade = rayShade(sx0, sz0, 5), [on, off] = both('farShadows', () => lum(sx0, sz0));
    check(inShade && on < off - 4, 'the island\'s shadow lies on the sea', `sea 200 m down-sun of the shore (${inShade ? 'in' : 'NOT in'} the shadow by the ray): luminance ${on.toFixed(1)} with far shadows, ${off.toFixed(1)} without`);
  }

  // ---- 5. under water, and the switches
  { const U = tw.ocean.uniforms;
    place(B.position.x, -3, B.position.z + 20, B.position.x, -3, B.position.z); const r0 = fx.mirror.stats.renders; fx.prepass();
    check(U.uReflK.value === 0 && fx.mirror.stats.renders === r0, 'under water the mirrored pass is skipped', `strength ${U.uReflK.value}`);
    place(B.position.x, 5, B.position.z + 20, B.position.x, 0, B.position.z);
    tw.settings.setFx({ reflections: false, farShadows: false });
    const r1 = fx.mirror.stats.renders, f1 = far.stats.renders; fx.prepass(true); fx.prepass(true);
    check(U.uReflK.value === 0 && info.y === 0 && fx.mirror.stats.renders === r1 && far.stats.renders === f1, 'the two settings switch both passes off', `mirror strength ${U.uReflK.value}, far shadow strength ${info.y}, no draws`);
    tw.settings.setFx({ reflections: true, farShadows: true }); fx.prepass(true); fx.prepass(true);
    check(U.uReflK.value > 0.9 && info.y > 0, 'and on again', `mirror strength ${U.uReflK.value.toFixed(2)}, far shadow strength ${info.y.toFixed(2)}`);
  }
  return out;
});
for (const r of rows) console.log(r);
const fails = rows.filter((r) => r.startsWith('FAIL')).length;
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
if (fails || h.errors.length) { console.log(`${fails} check(s) failed`); process.exit(1); }
console.log('light: ALL PASS');
