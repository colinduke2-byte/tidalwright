// Nothing of the sea inside a hull (hullcut.js): rings, foam, crests, slicks, rain rings, bubbles and drops are laid all over a boat, and no pixel they
// change may lie inside her. Your own boat below, in the cockpit and in an open boat, and another boat beside you (a friend's is cut the same way);
// at her berth, sailing, and in rain. Each picture is drawn three times: without them, with them, and with them and no cut (that one must fail,
// or the test sees nothing; 'wake' is a light stern lifted clear, with the water under her keel: set
// against her footprint, not her sections; a deck hides the water inside from above, so a decked boat is looked at from below, or (bare) with her model hidden).
// Drops and mist are cut below her sheer only: over her deck they fly on, so from above only what lies on the water must be gone, and below decks both. Every pixel is followed down to the sea and set against the hull's own stations.
//   bash blane.sh timeout 240 node --import ./tests/zone/on-index.mjs tests/water/hullcut.mjs [case,case]     SHOTS=dir: the pictures
import { open } from '../zone/harness.mjs'; import fs from 'node:fs';
const CASES = { below: { tier: 10, view: 'below' }, berth: { tier: 10, view: 'below', berth: 1, rain: 1 }, sailing: { tier: 10, view: 'below', v: 4, rain: 1 }, open: { tier: 5, view: 'above', v: 2.5, rain: 1 }, cat: { tier: 8, view: 'above', rain: 1, bare: 1 }, wake: { tier: 14, view: 'above', v: 6.5, wake: 1 }, friend: { tier: 0, view: 'friend', rain: 1, bare: 1 } };
const want = (process.argv[2] || Object.keys(CASES).join(',')).split(','), SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, { recursive: true });
const h = await open('index.html', 'play=1&mute=1', { width: 640, height: 400 }); let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };
for (const id of want) {
  const r = await h.ev(async (C) => {
    const tw = __tw, THREE = await import('three'), { touch } = await import('./watertouch.js'), { HULL, HULLX } = await import('./ocean.js'), AW = await import('./animalwater.js'), { WK } = AW, B = tw.boat, cam = tw.camera, R = tw.renderer;
    tw.freeze = true; tw.noRender = true;
    if (tw.cabins.below) { tw.cabins.goUp(); tw.advance(2); }
    tw.__berth ??= [B.position.x, B.position.z, B.heading];
    tw.yard.preview({ tier: C.tier, owned: [C.tier], up: {}, look: {}, paid: {}, name: '', cloth: 0 }); tw.weather.force(C.rain ? 'squall' : 'calm', { instant: true });
    tw.state.g.time = 11 * 50; tw.player.setMode('helm'); if (C.berth) { B.position.set(tw.__berth[0], 0, tw.__berth[1]); B.heading = tw.__berth[2]; } else { B.position.set(160, 0, -260); B.heading = 2.2; } B.speed = C.v || 0; tw.advance(1.5); if (C.wake) for (let i = 0; i < 120; i++) { B.speed = C.v; tw.advance(1 / 30); } if (C.v) B.speed = C.v;
    let F = null; if (C.view === 'friend') {
      const K = await import('./boatkit.js'), kit = K.createBoatKit({ scene: tw.scene, ocean: tw.ocean, LOOK: tw.ocean.look }); F = kit.build('cutter');
      F.root.position.set(B.position.x + 14, 0, B.position.z + 3); F.root.rotation.y = 0.7; if (!F.root.parent) tw.scene.add(F.root); if (F.hull) F.hull.on = true;
    }
    if (C.view === 'below') { tw.player.setMode('crew'); tw.crew.standAt(0, -0.9); tw.advance(0.2); tw.cabins.goBelow(); tw.advance(3); }
    tw.advance(0.4); const O = F ? F.root : B.group; O.updateMatrixWorld(true);
    const at = (x, z) => new THREE.Vector3(x, 0, z).applyMatrix4(O.matrixWorld), t = tw.time ?? tw.state.g.time;
    const lay = () => { for (let z = -6; z <= 6; z += 1.5) for (const x of [-0.8, 0, 0.8]) { const p = at(x, z); touch.ring(p.x, p.z, 1.6, 3, 1); touch.foam(2, p.x, p.z, 0.6, 0.6, 3, 0.9); touch.drops(3, p.x, p.y - 0.1, p.z, 0.4, 0.3, 0.2, 0.05, 0, 0); touch.bubbles(2, p.x, p.y - 0.3, p.z, 0.3);
      const W = AW.SEA; if (W) W.fx.spawn(WK.slick, p.x, p.y + 0.03, p.z, 0, 0, 0, 0.8, 4, 1, 0, 0); } };
    if (!C.wake) { lay(); for (let i = 0; i < 5; i++) tw.advance(0.05); lay(); tw.advance(0.05); } if (C.wake) O.position.y += 0.28; O.updateMatrixWorld(true); if (C.wake) HULL.uHullInv.value.copy(O.matrixWorld).invert();   // (her light stern lifts clear at speed: here all of her, every time)
    if (F) for (let i = 0; i < 3; i++) tw.ocean.hulls.sync?.(tw.time);
    const L = O.matrixWorld;
    if (C.view !== 'below') { cam.position.copy((C.wake ? new THREE.Vector3(0.05, 7, -2.6) : new THREE.Vector3(3.2, 8, -4.5)).applyMatrix4(L)); cam.up.set(0, 1, 0); cam.fov = 55; cam.updateProjectionMatrix(); cam.lookAt(new THREE.Vector3(0, 0, C.wake ? -2.5 : 0).applyMatrix4(L)); }
    else { const P = tw.cabins.plan.walk; tw.cabins.standAt(0, P.z0 + 0.1); tw.cabins.debug.roomCam.fp = 1; tw.cabins.debug.roomCam.first = true; for (let i = 0; i < 4; i++) { (tw.cam || tw.camCtl || {}).reset?.(B.heading, 0.8); tw.advance(0.05); } }
    cam.updateMatrixWorld(); const p0 = cam.position.clone(), q0 = cam.quaternion.clone(); if (C.view !== 'below') B.viewFade?.(cam.position, null, false, 0.016);
    const W = 640, H = 400, rt = new THREE.WebGLRenderTarget(W, H), fx = []; rt.texture.colorSpace = THREE.SRGBColorSpace; tw.scene.traverse((o) => { if (o.material && o.material.userData?.hullCut && o.visible) fx.push(o); });
    const draw = () => { const b = new Uint8Array(W * H * 4); cam.position.copy(p0); cam.quaternion.copy(q0); cam.updateMatrixWorld(); R.setRenderTarget(rt); R.render(tw.scene, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, b); R.setRenderTarget(null); return b; };
    tw.fx.prepass(); if (C.bare) O.visible = false; draw(); const vis = fx.map((o) => o.visible); fx.forEach((o) => { o.visible = false; }); const none = draw(); fx.forEach((o, i) => { o.visible = vis[i]; }); const on = draw(); fx.forEach((o, i) => { o.visible = vis[i] && o.material.userData.hullCut !== 'air'; }); const flat = draw(); fx.forEach((o, i) => { o.visible = vis[i]; });
    const off = { value: new THREE.Vector4(0, 1, 0, 0) }, zero = { value: 0 }, keep = fx.map((o) => { const u = o.material.uniforms; return u && [u.uHullZ, u.uHullXN]; }); fx.forEach((o) => { const u = o.material.uniforms; if (u) { u.uHullZ = off; u.uHullXN = zero; } });
    const raw = draw(); fx.forEach((o, i) => { if (keep[i]) [o.material.uniforms.uHullZ, o.material.uniforms.uHullXN] = keep[i]; });
    // inside: is the point of the sea under a pixel within a hull (0.12 m in from her side: a pixel's own breadth, and the waves)
    const N = HULL.uHull.value.length, X = HULLX.uHullXTex.value.image.data, hf = THREE.DataUtils.fromHalfFloat, v = new THREE.Vector3();
    const gap = (b, st, Z) => { const hb = st[0] * Math.pow(Math.min(1, Math.max(C.wake ? 0.3 : 0, (b.y - st[2]) / Math.max(st[1] - st[2], 1e-3))), st[3]); return Math.max(Math.abs(b.x) - hb, Z.x - b.z, b.z - Z.y); };
    const sta = (get, Z, z) => { const u = Math.min(1, Math.max(0, (z - Z.x) / (Z.y - Z.x))) * (N - 1), i = Math.min(N - 2, Math.floor(u)); return [0, 1, 2, 3].map((k) => get(i, k) * (1 - u + i) + get(i + 1, k) * (u - i)); };
    const IN = -0.12;
    const inside = (w) => { const Z = HULL.uHullZ.value; if (Z.z > 0.5) { v.copy(w).applyMatrix4(HULL.uHullInv.value); if (gap(v, sta((i, k) => HULL.uHull.value[i].getComponent(k), Z, v.z), Z) < IN) return true; }
      for (let q = 0; q < HULLX.uHullXN.value; q++) { const Zx = HULLX.uHullXZ.value[q]; if (Zx.z < 0.5) continue; v.copy(w).applyMatrix4(HULLX.uHullXInv.value[q]); if (gap(v, sta((i, k) => hf(X[(q * N + i) * 4 + k]), Zx, v.z), Zx) < IN) return true; } return false; };
    const count = (a, mark = null) => { let n = 0, all = 0; const d = new THREE.Vector3(), y = tw.ocean.heightAt(O.position.x, O.position.z, tw.clock?.t ?? t);   // (the sea as it stands at her: the tide and the swell)
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = (j * W + i) * 4; if (Math.abs(a[o] - none[o]) + Math.abs(a[o + 1] - none[o + 1]) + Math.abs(a[o + 2] - none[o + 2]) < 12) continue; all++;
      d.set((i + 0.5) / W * 2 - 1, (j + 0.5) / H * 2 - 1, 0.5).unproject(cam).sub(cam.position); if (d.y >= -1e-4) continue; const D = d.clone(); let Y = y; for (let q = 0; q < 3; q++) { d.copy(D).multiplyScalar((Y - cam.position.y) / D.y).add(cam.position); Y = tw.ocean.heightAt(d.x, d.z, tw.clock?.t ?? t); }   // (to the wave under that pixel)
      if (inside(d)) { n++; if (mark) { mark[o] = 255; mark[o + 1] = 0; mark[o + 2] = 255; } } } return [n, all]; };
    // (the pictures show what is still inside her in magenta)
    const pic = (b) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), im = g.createImageData(W, H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = ((H - 1 - j) * W + i) * 4, o = (j * W + i) * 4; for (let k = 0; k < 3; k++) im.data[o + k] = b[s + k]; im.data[o + 3] = 255; } g.putImageData(im, 0, 0); return c.toDataURL('image/jpeg', 0.85); };
    const out = { on: count(on), flat: count(flat, on), raw: count(raw), fx: fx.map((o) => o.name), slots: HULLX.uHullXN.value, own: HULL.uHullZ.value.z, pics: { on: pic(on), raw: pic(raw) } };
    O.visible = true; rt.dispose(); if (F) { F.hull?.remove?.(); F.root.removeFromParent(); if (F.hull) F.hull.on = false; } return out;
  }, CASES[id]);
  if (SH) for (const k of ['on', 'raw']) fs.writeFileSync(`${SH}/${id}-${k}.jpg`, Buffer.from(r.pics[k].split(',')[1], 'base64'));
  console.log(`     ${id}: ${r.fx.join(', ')}; own ${r.own}, others ${r.slots}; changed ${r.on[1]}, without the cut ${r.raw[1]}`);
  ok(r.raw[0] > 40, `${id}: without the cut the water shows inside her (${r.raw[0]} pixels)`); ok(r.flat[0] <= 3, `${id}: with it nothing on the water does (${r.flat[0]} pixels)`);
  if (CASES[id].view === 'below') ok(r.on[0] <= 3, `${id}: nor a drop (${r.on[0]} pixels)`); else console.log(`     ${id}: with the drops flying over her ${r.on[0]} (above her rail they may)`);
}
const bad = h.errors.filter((e) => !/404|Failed to load/.test(e)); ok(!bad.length, `no page errors ${bad.slice(0, 3).join(' | ').slice(0, 1500)}`);
await h.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
