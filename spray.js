// Phase 7 spray: wake spray thrown off the bow and the wake, and rain rings on the water. Look only (nothing here is read by the
// sailing). ocean.js builds one of these (ocean.sprayFx) and calls it in four places: ocean.update (steps it), createBoat's update
// (the player's boat: her wake only, as her bow and a catamaran's two bows throw from ocean.js createSpray), ocean.hulls.sync (every other boat in the water), and ocean.setWeather's rain (read from the uniform).
//
// Two pooled, instanced meshes (two draw calls however much there is, nothing allocated per frame):
//   tw-spray-fx      drops: thrown off the bow shoulders and the stern quarters, scaled by speed, sea state and boat size; a share
//                    of them make a small ring where they land. Rain splashes are the same pool (a tiny hop of 2 drops).
//   tw-rainrings-fx  rings lying on the water: spray landings and rain rings, only within about 7..15 m of the camera.
// The sea's own shader already draws a fine field of rings and splash points everywhere (RAIN_GLSL in ocean.js); these are
// the few solid ones near the camera, which stand up and hop. When to spawn and how much is in spray-rules.js (SPRAY table).
import { cutFlat, cutAir } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import { SHARED, PASS, LAMP_COUNT } from './shared.js';
import { SPRAY, sizeK, roughOf, bowRate, wakeRate, sheetCount, throwOut, throwUp, rainRate, rainRadius, rainOpen, rainAngle } from './spray-rules.js';

/** The light on flying water, for both spray materials (this file's and ocean.js createSpray's): the sun on the side of a drop that is turned
 *  to it, the glow of drops seen against the sun, and the lamps close by. vert: call sprayLight(world, view, dir) (dir: the drop's path on
 *  the screen); frag: sprayLit(q, drop), q: the place in the drop (-1..1, y along the path) -> x: shade of its own colour, y: sunlight added, z: lamplight. */
export function sprayLight(look) {
  return {
    uniforms: { uSprSun: SHARED.sunDir, uGlint: look.glint, uSprKey: look.keyK, uTwLampPos: SHARED.lampPos, uTwLampCol: SHARED.lampCol },
    vert: /* glsl */`
      uniform vec3 uSprSun; uniform float uSprKey; uniform vec4 uTwLampPos[${LAMP_COUNT}]; uniform vec3 uTwLampCol[${LAMP_COUNT}]; varying vec3 vSun, vLamp;
      void sprayLight(vec3 w, vec3 v, vec2 dir) {
        vec3 s = (viewMatrix * vec4(uSprSun, 0.0)).xyz; float up = smoothstep(-0.02, 0.12, uSprSun.y) * uSprKey;
        vSun = vec3(dot(s.xy, vec2(dir.y, -dir.x)), dot(s.xy, dir), 0.0) * up;
        vSun.z = up * pow(max(dot(normalize(v), s), 0.0), 5.0);                      // against the sun they light up
        vLamp = vec3(0.0);
        for (int i = 0; i < ${LAMP_COUNT}; i++) { vec3 d = uTwLampPos[i].xyz - w; float q = max(1.0 - length(d) / max(uTwLampPos[i].w, 0.01), 0.0); vLamp += uTwLampCol[i] * q * q; }
      }`,
    frag: /* glsl */`
      uniform vec3 uGlint; varying vec3 vSun, vLamp;
      vec3 sprayLit(vec2 q, float drop) { float s = clamp(0.5 + 0.7 * dot(q, vSun.xy), 0.0, 1.0); return vec3(mix(0.92, 0.74 + 0.34 * s, drop), drop * (0.22 * s * s * length(vSun.xy) + 0.5 * vSun.z) + 0.06 * vSun.z, 0.35 + 0.5 * drop); }`,
  };
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** scene, sea { heightAt(x, z, t), profHalf(P, zb) half breadth of a hull profile, wave() the sea state }, look { spray: Color, wetK: {value}, bio: {value} } (ocean.js LOOK). */
export function createSprayFx(scene, sea, look) {
  const ND = SPRAY.pool.drops, NR = SPRAY.pool.rings;
  // ───────── pools (plain typed arrays; a slot is free when its life is 0) ─────────
  const dp = new Float32Array(ND * 3), dv = new Float32Array(ND * 3), dl = new Float32Array(ND), dm = new Float32Array(ND), ds = new Float32Array(ND), dk = new Uint8Array(ND), dsd = new Float32Array(ND);
  const rp = new Float32Array(NR * 3), rl = new Float32Array(NR), rm = new Float32Array(NR), rr = new Float32Array(NR), rs = new Float32Array(NR), rsd = new Float32Array(NR);
  let dNext = 0, rNext = 0, seed = 7331, lastT = null, dropsLive = 0, ringsLive = 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };   // deterministic: looks only, never the sailing

  // ───────── the two meshes ─────────
  const quad = (pos) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const mkAttr = (g, n, name, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const Q = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  const dg = quad(Q), dA = mkAttr(dg, ND, 'aA', 4), dB = mkAttr(dg, ND, 'aB', 4), dC = mkAttr(dg, ND, 'aC', 2);   // x y z size | velocity, age | seed, kind
  const rg = quad(Q), rA = mkAttr(rg, NR, 'aA', 4), rB = mkAttr(rg, NR, 'aB', 4);                  // x y z radius | age, seed, strength
  for (const g of [dg, rg]) { g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); }

  const light = sprayLight(look);
  const dropMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: look.spray }, uWet: look.wetK, uBio: look.bio, ...light.uniforms },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 aA, aB; attribute vec2 aC; varying vec2 vUv; varying vec3 vK; ${light.vert}
      void main() {
        float age = aB.w; vec4 c = viewMatrix * vec4(aA.xyz, 1.0);
        float far = smoothstep(25.0, 110.0, -c.z);
        float r = aA.w * mix(0.30 + 0.85 * aC.x * aC.x * aC.x, 1.0, aC.y) * (1.15 - 0.45 * age) * (1.0 + 0.8 * far);        // drops spread a little as they fall; far ones are drawn a little bigger (much bigger read as white balls)
        r = min(r, 0.012 - 0.045 * c.z);
        vec3 vv = (viewMatrix * vec4(aB.xyz, 0.0)).xyz; float sp = length(vv.xy);
        vec2 dir = sp > 1e-3 ? vv.xy / sp : vec2(0.0, 1.0);
        float st = min(sp * 0.028 * (1.0 - 0.7 * far), r * 3.2);  sprayLight(aA.xyz, c.xyz, dir);                    // drawn out along the path while it is fast
        c.xy += dir * (position.y * (r + st)) + vec2(dir.y, -dir.x) * (position.x * r);
        vUv = position.xy; vK = vec3(age, aC.y, 1.0 - smoothstep(110.0, 260.0, -c.z));
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol; uniform float uWet, uBio; varying vec2 vUv; varying vec3 vK; ${light.frag}
      void main() {
        float r2 = dot(vUv, vUv); if (r2 > 1.0) discard;
        float body = (1.0 - smoothstep(0.35, 1.0, r2)) * (0.55 + 0.45 * exp(-r2 * 4.0));   // a soft bright drop
        float a = body * (1.0 - smoothstep(0.55, 1.0, vK.x)) * smoothstep(0.0, 0.05, vK.x + 0.02) * vK.z * 0.5;   // (a fleck of spray, not a white dot on the sea)
        if (a <= 0.01) discard;
        float wk = uWet * uBio; vec3 li = sprayLit(vUv, body); vec3 sc = uCol * 1.02 * li.x + uGlint * li.y + vLamp * li.z;
        sc = mix(sc, vec3(dot(sc, vec3(0.3, 0.59, 0.11))) * (1.0 - 0.3 * wk), 0.65 * wk);
        gl_FragColor = vec4(sc, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const drops = new THREE.Mesh(dg, dropMat); drops.frustumCulled = false; drops.renderOrder = 3; drops.name = 'tw-spray-fx'; drops.visible = false; scene.add(drops);

  const ringMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: look.spray }, uWet: look.wetK, uBio: look.bio },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 aA, aB; varying vec2 vUv; varying vec3 vK;
      void main() {
        float age = aB.x, rad = aA.w * (0.25 + 0.75 * sqrt(age)), pad = 1.45;       // the ring widens fast, then slowly
        vec3 w = aA.xyz + vec3(position.x, 0.0, position.y) * rad * pad;
        vec4 c = viewMatrix * vec4(w, 1.0);
        vUv = position.xy * pad; vK = vec3(age, aB.z, 1.0 - smoothstep(30.0, 60.0, -c.z));
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol; uniform float uWet, uBio; varying vec2 vUv; varying vec3 vK;
      void main() {
        float d = length(vUv), age = vK.x;
        float w0 = 0.07 + 0.08 * age, w = max(w0, fwidth(d) * 1.3), keep = w0 / w;   // never finer than a pixel: fainter instead
        float x1 = (d - 1.0) / w, ring = exp(-x1 * x1);
        float x2 = (d - 0.6) / w, inner = exp(-x2 * x2) * 0.5 * smoothstep(0.1, 0.35, age);
        float a = (ring + inner) * keep * (1.0 - age) * (1.0 - age) * vK.y * vK.z * 0.8;
        if (a <= 0.01) discard;
        float wk = uWet * uBio; vec3 sc = uCol;
        sc = mix(sc, vec3(dot(sc, vec3(0.3, 0.59, 0.11))) * (1.0 - 0.3 * wk), 0.65 * wk);
        gl_FragColor = vec4(sc, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  cutFlat(ringMat, 'w'); cutAir(dropMat, 'aA.xyz');
  const rings = new THREE.Mesh(rg, ringMat); rings.frustumCulled = false; rings.renderOrder = 3; rings.name = 'tw-rainrings-fx'; rings.visible = false; scene.add(rings);

  // Where the camera is (the main pass only, not the water's mirror): rain rings fall round it.
  const cam = new THREE.Vector3(), camSeen = { ok: false }; let camLook = 0;   // camLook: the bearing the camera faces (rad, x/z plane)
  rings.onBeforeRender = (r, s, c) => { if (PASS.name === 'main') { cam.copy(c.position); camSeen.ok = true; const e = c.matrixWorld.elements; if (e[8] * e[8] + e[10] * e[10] > 1e-4) camLook = Math.atan2(-e[10], -e[8]); } };

  // ───────── emitters ─────────
  const put = (x, y, z, vx, vy, vz, size, life, kind) => {
    const i = dNext; dNext = (dNext + 1) % ND;
    dp[i * 3] = x; dp[i * 3 + 1] = y; dp[i * 3 + 2] = z; dv[i * 3] = vx; dv[i * 3 + 1] = vy; dv[i * 3 + 2] = vz;
    dl[i] = dm[i] = life; ds[i] = size; dk[i] = kind; dsd[i] = rnd();
  };
  const ring = (x, z, t, radius, life, strength) => {
    const i = rNext; rNext = (rNext + 1) % NR;
    rp[i * 3] = x; rp[i * 3 + 1] = sea.heightAt(x, z, t) + 0.05; rp[i * 3 + 2] = z;
    rl[i] = rm[i] = life; rr[i] = radius; rs[i] = strength; rsd[i] = rnd();
  };
  // n drops off the bow wave's shoulders. (bx, bz) the stem, f the way she heads, l her port side, half her half breadth there.
  function bowDrops(n, t, bx, bz, fx, fz, lx, lz, speed, L, half, rough) {
    const K = sizeK(L), Ks = Math.sqrt(K), out = throwOut(speed, L), up = throwUp(speed, L) * (1 + 0.25 * Math.min(1.5, rough));
    for (let k = 0; k < n; k++) {
      const side = rnd() < 0.5 ? -1 : 1, back = rnd() * rnd() * 1.1 * Ks, w = half + 0.1 + back * 0.42;     // the bow wave's ridge: 0.42 m out per metre aft
      const x = bx - fx * back + lx * side * w, z = bz - fz * back + lz * side * w;
      const fw = Math.abs(speed) * (0.3 + 0.3 * rnd()) * Math.sign(speed || 1), o = out * (0.5 + rnd() * 0.9);
      put(x, sea.heightAt(x, z, t) + 0.1, z, lx * side * o + fx * fw, up * (0.55 + rnd() * 0.9), lz * side * o + fz * fw,
        (0.055 + rnd() * 0.07) * (0.7 + 0.3 * K), (0.5 + rnd() * 0.5) * Ks, 0);
    }
  }
  // n drops lifted off the stern quarters and the churn behind. (sx, sz) the transom.
  function wakeDrops(n, t, sx, sz, fx, fz, lx, lz, speed, L, rough) {
    const K = sizeK(L), Ks = Math.sqrt(K), W = SPRAY.wake;
    for (let k = 0; k < n; k++) {
      const side = rnd() < 0.5 ? -1 : 1, aft = W.sternBack * Ks + rnd() * (1 + 0.5 * Math.abs(speed)) * Ks, xb = side * (0.6 * Ks + 0.1 * (L + aft)) * (0.85 + 0.3 * rnd());
      const x = sx - fx * aft + lx * xb, z = sz - fz * aft + lz * xb;
      put(x, sea.heightAt(x, z, t) + 0.08, z, lx * side * (0.2 + rnd() * 0.6) + fx * speed * 0.15, W.up * Ks * (0.5 + rnd() * 0.9) * (1 + 0.25 * Math.min(1.5, rough)), lz * side * (0.2 + rnd() * 0.6) + fz * speed * 0.15,
        (0.045 + rnd() * 0.06) * (0.7 + 0.3 * K), (0.4 + rnd() * 0.4) * Ks, 0);
    }
  }
  const room = (n) => Math.min(n, SPRAY.maxSpawnPerFrame);

  // The player's boat. s: persistent per-source state ({ bow, wake, cd } debts and the sheet cool-down), made by api.source().
  function boat(s, dt, t, bx, bz, sx, sz, fx, fz, lx, lz, speed, slam, wave, L, half) {
    if (!(dt > 0)) return;
    const rough = roughOf(wave);
    s.bow = Math.min(s.bow + bowRate(speed, slam, rough, L) * dt, 40); s.wake = 0;   /* no drops off the stern: from behind they read as dots bobbing up and down on the wake (player's note, v50) */ s.cd -= dt;
    if (s.noBow) s.bow = 0;   // (a boat whose bow spray is thrown elsewhere: the player's, ocean.js createSpray. One source at the bow, never two)
    const nb = room(Math.floor(s.bow)); s.bow -= nb; if (nb > 0) bowDrops(nb, t, bx, bz, fx, fz, lx, lz, speed, L, half, rough);
    const nw = room(Math.floor(s.wake)); s.wake -= nw; if (nw > 0) wakeDrops(nw, t, sx, sz, fx, fz, lx, lz, speed, L, rough);
    if (s.cd <= 0 && !s.noBow) { const n = sheetCount(slam, rough, L); if (n > 0) { bowDrops(n, t, bx, bz, fx, fz, lx, lz, Math.max(Math.abs(speed), 3) * 1.4, L, half * 1.4, rough + 0.5); s.cd = SPRAY.sheet.cooldown; } }
  }

  // Another boat in the water (ocean.hulls.sync calls this for each hull it draws): h.speed, h.slam, her matrix e (elements) and stations P.
  function hull(h, P, e, t) {
    const s = h._spray || (h._spray = { bow: 0, wake: 0, cd: 0, t: null, noBow: !!h.noBow });
    const dt = s.t === null ? 0 : Math.min(0.1, Math.max(0, t - s.t)); s.t = t;
    if (!(dt > 0)) return;
    const fl = Math.hypot(e[8], e[10]) || 1, pl = Math.hypot(e[0], e[2]) || 1, fx = e[8] / fl, fz = e[10] / fl, lx = e[0] / pl, lz = e[2] / pl;
    const V = Number.isFinite(h.speed) ? h.speed : 0, L = P.z1 - P.z0;
    boat(s, dt, t, e[12] + fx * P.z1, e[14] + fz * P.z1, e[12] + fx * P.z0, e[14] + fz * P.z0, fx, fz, lx, lz, V, h.slam || 0, sea.wave(), L, sea.profHalf(P, P.z1 - 0.45));
  }

  // Rain and the stepping. rain 0..1 from the weather; focus: where to fall if no camera has been drawn yet.
  let rainDebt = 0;
  function update(t, focus, rain) {
    let dt = lastT === null ? 0 : t - lastT; lastT = t;
    if (!(dt >= 0 && dt < 0.5)) dt = 0;
    const under = SHARED.diveMix.value > 0.5 || SHARED.uw.value.x > 0.5;
    const cx = camSeen.ok ? cam.x : focus.x, cy = camSeen.ok ? cam.y : focus.y + 3, cz = camSeen.ok ? cam.z : focus.z;
    // rain: rings (and a hop of two tiny drops) on the water round the camera
    const rate = rainOpen(SHARED.diveMix.value, SHARED.indoors.value, cy) ? rainRate(rain) : 0, R = SPRAY.rain;
    if (rate > 0 && dt > 0) {
      rainDebt = Math.min(rainDebt + rate * dt, 12);
      const rad = rainRadius(rain);
      while (rainDebt >= 1) {
        rainDebt -= 1;
        const a = rainAngle(rnd(), rnd(), camLook), d = rad * Math.pow(rnd(), 0.7), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        ring(x, z, t, (R.ringMin + (R.ringMax - R.ringMin) * rnd()) * (0.6 + 0.4 * rain), R.life * (0.8 + 0.4 * rnd()), 0.5 + 0.5 * rnd());
        if (rnd() < R.jumpOdds * rain + 0.1) for (let k = 0; k < 2; k++) put(x + (rnd() - 0.5) * 0.1, sea.heightAt(x, z, t) + 0.05, z + (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.6, 0.9 + rnd() * 0.9, (rnd() - 0.5) * 0.6, 0.022 + rnd() * 0.012, 0.28 + rnd() * 0.12, 1);
      }
    } else rainDebt = 0;
    // drops: fall, land (a ring, sometimes), die
    let n = 0, landBudget = Math.min(SPRAY.land.perSec * dt, 6);
    const A = dA.array, B = dB.array, C = dC.array;
    for (let i = 0; i < ND; i++) {
      if (dl[i] <= 0) continue;
      dl[i] -= dt; if (dl[i] <= 0) continue;
      const i3 = i * 3; dv[i3 + 1] -= 9 * dt;
      dp[i3] += dv[i3] * dt; dp[i3 + 1] += dv[i3 + 1] * dt; dp[i3 + 2] += dv[i3 + 2] * dt;
      const hs = sea.heightAt(dp[i3], dp[i3 + 2], t);
      if (dv[i3 + 1] < 0 && dp[i3 + 1] <= hs + 0.02) {
        if (dk[i] === 0 && landBudget >= 1 && rnd() < SPRAY.land.odds) { landBudget -= 1; ring(dp[i3], dp[i3 + 2], t, 0.1 + 0.9 * ds[i] * 2.2, 0.55, 0.55); }
        dl[i] = 0; continue;
      }
      A[n * 4] = dp[i3]; A[n * 4 + 1] = dp[i3 + 1]; A[n * 4 + 2] = dp[i3 + 2]; A[n * 4 + 3] = ds[i];
      B[n * 4] = dv[i3]; B[n * 4 + 1] = dv[i3 + 1]; B[n * 4 + 2] = dv[i3 + 2]; B[n * 4 + 3] = 1 - dl[i] / dm[i];
      C[n * 2] = dsd[i]; C[n * 2 + 1] = dk[i];
      n++;
    }
    dg.instanceCount = dropsLive = n; if (n) { dA.needsUpdate = dB.needsUpdate = dC.needsUpdate = true; }
    // rings: age, ride the swell
    const RA = rA.array, RB = rB.array; let m = 0;
    for (let i = 0; i < NR; i++) {
      if (rl[i] <= 0) continue;
      rl[i] -= dt; if (rl[i] <= 0) continue;
      const i3 = i * 3; rp[i3 + 1] = sea.heightAt(rp[i3], rp[i3 + 2], t) + 0.05;
      RA[m * 4] = rp[i3]; RA[m * 4 + 1] = rp[i3 + 1]; RA[m * 4 + 2] = rp[i3 + 2]; RA[m * 4 + 3] = rr[i];
      RB[m * 4] = 1 - rl[i] / rm[i]; RB[m * 4 + 1] = rs[i]; RB[m * 4 + 2] = rsd[i];
      m++;
    }
    rg.instanceCount = ringsLive = m; if (m) { rA.needsUpdate = rB.needsUpdate = true; }
    drops.visible = n > 0 && !under; rings.visible = m > 0 && !under;
  }

  // The origin moved (origin.js, Phase 11): every drop and ring, and what is drawn of them now, moves by (-dx, -dz).
  function shift(dx, dz) {
    for (let i = 0; i < ND * 3; i += 3) { dp[i] -= dx; dp[i + 2] -= dz; }
    for (let i = 0; i < NR * 3; i += 3) { rp[i] -= dx; rp[i + 2] -= dz; }
    for (const [attr, n] of [[dA, dg.instanceCount], [rA, rg.instanceCount]]) {
      const a = attr.array; for (let k = 0; k < n; k++) { a[k * 4] -= dx; a[k * 4 + 2] -= dz; }
      if (n) attr.needsUpdate = true;
    }
    cam.x -= dx; cam.z -= dz;
  }
  drops.userData.twOrigin = rings.userData.twOrigin = true;
  return {
    drops, rings, put, update, boat, hull, bowDrops, wakeDrops, room, shift,
    /** A fresh emitter state for one boat (the player's, or a hull from ocean.hulls). */
    source: ({ bow = true } = {}) => ({ bow: 0, wake: 0, cd: 0, t: null, noBow: !bow }),   // bow: false for a boat whose bow drops come from elsewhere (only her wake from here)
    /** Counts for the tests. */
    stats: () => ({ drops: dropsLive, rings: ringsLive, dropCap: ND, ringCap: NR }),
    dispose() { for (const o of [drops, rings]) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); } },
  };
}
