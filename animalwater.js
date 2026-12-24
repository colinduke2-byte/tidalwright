// Tidewright animal water: what the big animals do to the sea, and what it does to them. Looks only: nothing here is read by a
// script, a catch or a save, and it draws no random number of the game's (its own generator), so co-op replays stay the same.
//
//   WaterFx            one pooled, instanced mesh of quads (one draw call however much there is, none when nothing is alive;
//                      nothing allocated per frame): drops, foam, mist, fish, bubbles, a whale's smooth footprint, small crests
//   createAnimalWater  the shared one (encounters.js makes it; encounters.water), with
//     touch(b, G, x, y, z, yaw, pitch, roll, scale, dt)   one animal this frame, wherever its script put it: where its body comes
//                      through the sea it opens a crown of drops, a back that is out sheds water down its flanks, a fluke lets a
//                      curtain fall, a body that drops back throws a sheet along its whole length (so a dolphin that goes in nose
//                      first makes a small clean hole and a whale on its side a wall), a fin cuts a small V, a whale leaves its
//                      smooth footprint. b: a small object the caller keeps for the animal; G: shapeOf(species)
//     blow(b, G, ...)  a breath: a column of fine drops and thin mist that swells, leans with the wind and fades
//     lift(x, z, y, L) how much the real sea (its waves) lifts an animal whose script was written for a flat one
//     splash, foamAt, crown, mist, bubbles  the pieces, for scripts that know better
//     update(dt, t), shift(dx, dz), stats()
//
// Everything stands on ocean.heightAt (the sea as it is drawn). An animal deep down, far off or high up costs one comparison.
import { cutFlat, cutAir } from './hullcut.js';   // nothing of the sea inside a hull
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { SHARED } from './shared.js';
import { bodyFrame } from './fishrig.js';
import { sprayLight } from './spray.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, k) => a + (b - a) * k;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Kinds of quad:
 *    0 drop    a small translucent drop, drawn out along its path, falling under gravity
 *    1 foam    a lacy patch lying on the water (it rides the sea), spreading and thinning as it ages
 *    2 fish    a herring in the air: a small silver sliver along its path
 *    3 mist    a thin puff of fine drops: a blow, the haze over a splash. Never a solid white body
 *    4 bubble  a bubble under water, rising
 *    5 slick   the smooth round patch a whale's tail leaves on the sea, with a faint edge
 *    6 crest   a short low wave lying on the water, its length along `turn`
 *    7 sheet   a thin wall of water thrown up from the sea: a clear film fanning out from its foot under a white rim, which breaks into
 *              drops from the rim down; the drops fall back. size: its height, `turn`: its half width over its height
 *    8 spray   a flying clot of drops, drawn out in streaks along its path and lit by the sun (the bow's spray, ocean.js createSpray) */
export const WK = { drop: 0, foam: 1, fish: 2, mist: 3, bubble: 4, slick: 5, crest: 6, sheet: 7, spray: 8 };

const LOOKS = { col: new THREE.Color('#e6f4f7'), sea: new THREE.Color('#5fa8b8') }, LIGHT = sprayLight({ glint: { value: new THREE.Color('#fff6e0') }, keyK: { value: 1 } });
let WATER_MAT = null;
/** The one material (kept: a disposed one would release its program). Lit by the hour through the sea's own spray colour. */
export function waterMaterial(look = null) {
  if (WATER_MAT) { if (look) { WATER_MAT.uniforms.uCol.value = look.col; WATER_MAT.uniforms.uSea.value = look.sea; if (look.light) for (const k in LIGHT.uniforms) if (look.light[k]) WATER_MAT.uniforms[k] = look.light[k]; } return WATER_MAT; }
  WATER_MAT = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: (look || LOOKS).col }, uSea: { value: (look || LOOKS).sea }, ...LIGHT.uniforms },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 aA, aB, aC; varying vec2 vUv; varying vec4 vK; varying vec3 vFar; ${LIGHT.vert}
      void main() {
        vSun = vLamp = vec3(0.0); float kind = aC.x, u = aB.w; vec4 c; vFar = vec3(1.0, 0.0, 1.0); vec4 wq = vec4(aA.xyz, 0.0);   // wq: where on the sea, and 1 when it lies there
        if ((kind > 0.5 && kind < 1.5) || kind > 4.5 && kind < 6.5) {       // lying on the water: foam, slick, crest
          float a = kind > 5.5 ? aC.w : aC.y * 6.2832, cs = cos(a), sn = sin(a), r = aA.w * (kind > 5.5 ? 1.0 : 0.5 + 0.5 * sqrt(u));
          vec2 e = kind > 5.5 ? vec2(0.24 + 0.2 * u, 1.0) * r : kind < 1.5 ? vec2(1.25, 0.82) * r : vec2(r), p = position.xy * e;
          vec2 q = vec2(p.x * cs + p.y * sn, -p.x * sn + p.y * cs);
          wq = vec4(aA.x + q.x, aA.y, aA.z + q.y, 1.0); c = viewMatrix * wq;
          c.xyz *= 1.0 - min(0.02, 0.12 / max(-c.z, 1.0));    // a hair nearer the eye, or a wave's back hides it far off
        } else if (kind > 7.5) {                              // spray: it swells as its drops fly apart, drawn out along its path while it is fast
          c = viewMatrix * vec4(aA.xyz, 1.0); float far = smoothstep(30.0, 130.0, -c.z), sw = 1.0 + 1.7 * u * sqrt(u), r = min(aA.w * sw * (1.0 + 0.4 * far), 0.02 - 0.06 * c.z);
          vec3 vv = (viewMatrix * vec4(aB.xyz, 0.0)).xyz; float sp = length(vv.xy); vec2 dir = sp > 1e-3 ? vv.xy / sp : vec2(0.0, 1.0); float st = min(sp * 0.03 * (1.0 - 0.6 * u), r * 1.6);
          c.xy += dir * (position.y * (r + st)) + vec2(dir.y, -dir.x) * (position.x * r); vFar.xy = vec2(sw, 1.0 / (1.0 + min(sp * 0.42 * (1.0 - 0.7 * u), 2.4) * (1.0 - 0.6 * far))); sprayLight(aA.xyz, c.xyz, dir);
        } else if (kind > 6.5) {                              // a sheet stands on the sea, turned to the eye about its own upright
          float q = 0.14 + 0.86 * u, hh = aA.w * 4.0 * q * (1.0 - q);
          c = viewMatrix * vec4(aA.xyz, 1.0); c.xyz += (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * (position.y * 0.5 + 0.5) * hh; c.x += position.x * aA.w * aC.w * (0.65 + 0.6 * u); vFar = vec3(aC.w, 4.0 * q * (1.0 - q), clamp(sqrt(aA.w / 0.5), 0.8, 2.6)); sprayLight(aA.xyz, c.xyz, vec2(0.0, 1.0));
        } else {                                              // the rest face the camera
          c = viewMatrix * vec4(aA.xyz, 1.0);
          float far = smoothstep(25.0, 170.0, -c.z), r = aA.w * (1.0 + 1.5 * far);
          if (kind > 2.5 && kind < 3.5) r = aA.w * (0.4 + 1.5 * sqrt(u)); else r = max(r * (kind < 0.5 ? mix(0.5, 1.0, smoothstep(5.0, 22.0, -c.z)) : 1.0), min(-c.z * 0.0011, aA.w * 3.0));   // (a drop is never drawn under about a pixel: 30 m off, half the splash was too fine to be drawn)
          vec3 vv = (viewMatrix * vec4(aB.xyz, 0.0)).xyz; float sp = length(vv.xy);
          vec2 dir = sp > 1e-3 ? vv.xy / sp : vec2(0.0, 1.0);
          float st = kind < 0.5 ? min(sp * 0.014, r * 2.0) : (kind > 1.5 && kind < 2.5 ? r * 1.5 : 0.0);
          c.xy += dir * (position.y * (r + st)) + vec2(dir.y, -dir.x) * (position.x * r);
          vFar.xy = vec2(kind > 3.5 ? exp(0.035 * c.z) : 1.0, far);
        }
        vUv = position.xy; vK = vec4(u, kind, aC.z, aC.y);
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol, uSea; varying vec2 vUv; varying vec4 vK; varying vec3 vFar; ${LIGHT.frag}
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        float r2 = dot(vUv, vUv), kind = vK.y; if (r2 > 1.0 && (kind < 6.5 || kind > 7.5)) discard;
        float u = vK.x, a; vec3 col = uCol;
        float fade = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.6, 1.0, u));
        if (kind < 0.5) { a = (1.0 - smoothstep(0.15, 1.0, r2)) * 0.8 * fade; }
        else if (kind < 1.5) {
          // white water that opens into lace as it ages: a torn outline, then holes in it, then a net of threads that thins away
          vec2 p = vUv * 1.9 + vK.w * 37.0; float n1 = vn(p), n2 = vn(p * 2.7 + 11.0), n3 = vn(p * 6.5 + 5.0), n = n1 * 0.5 + n2 * 0.32 + n3 * 0.18;
          float edge = (1.0 - smoothstep(0.15, 0.95, r2 * (0.4 + 1.1 * vn(p * 1.3 + 3.0) + 1.3 * vn(p * 4.3 - 9.0)))) * (1.0 - smoothstep(0.8, 1.0, r2));
          vec2 q = p + 0.4 * (vec2(n2, vn(p * 2.0 - 7.0)) - 0.5); float w = max(0.3 - 0.2 * smoothstep(0.0, 0.6, u), min(0.3, 2.5 * fwidth(p.x)));
          float net = 1.0 - smoothstep(w * 0.35, w, min(abs(vn(q * 3.1 + 3.0) - 0.5), 1.25 * abs(vn(q * 6.3 - 8.0) - 0.5)));
          a = smoothstep(0.20 + 0.14 * u, 0.74 + 0.22 * u, n * edge * 1.5) * mix(1.0, net, 0.35 + 0.65 * smoothstep(0.0, 0.2, u)) * (0.8 + 0.2 * n3) * smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.4, 1.0, u)) * 0.8;
          col = mix(uCol, uSea, 0.12 + 0.3 * u);
        } else if (kind < 2.5) { a = (1.0 - smoothstep(0.55, 1.0, r2)) * (1.0 - smoothstep(0.85, 1.0, u)); col = uCol * mix(vec3(0.44, 0.52, 0.6), vec3(1.0), smoothstep(-0.5, 0.4, vUv.x)); }
        else if (kind < 3.5) {
          // fine drops, one to a cell of a jittered grid, in a haze torn into wisps: light passes through it
          vec2 g = vUv * 3.4 + vK.w * 37.0, id = floor(g), h = h22(id); float rad = (0.07 + 0.12 * h.x) / (0.6 + u), re = max(rad, fwidth(vUv.x) * 3.4 * 0.7);
          float drop = (1.0 - smoothstep(re * 0.5, re, length(fract(g) - 0.5 - (h - 0.5) * 0.6))) * (rad * rad) / (re * re) * (1.0 - vFar.y);
          float wisp = smoothstep(0.22, 0.78, vn(vUv * 1.7 + vK.w * 19.0 + u * 0.6) * 0.65 + vn(vUv * 4.1 - vK.w * 23.0) * 0.35);
          float haze = exp(-r2 * 2.6) * (1.0 - r2);
          a = (haze * wisp * 0.62 + drop * haze * 0.8 * (1.0 - smoothstep(0.3, 0.8, u))) * smoothstep(0.0, 0.05, u) * (1.0 - u) * (1.0 - u * u);
          col *= 0.94 + 0.08 * vUv.y;
        } else if (kind < 4.5) { a = (0.25 + 0.6 * smoothstep(0.45, 0.95, r2)) * (1.0 - smoothstep(0.9, 1.0, r2)) * fade * vFar.x; col = uCol * vec3(0.76, 0.92, 0.97); }
        else if (kind < 5.5) {
          // glass smooth inside a soft uneven edge; the edge carries a thread of foam while it is young
          float r = sqrt(r2) + (vn(vUv * 2.6 + vK.w * 31.0) - 0.5) * 0.24, in1 = 1.0 - smoothstep(0.62, 0.86, r), rim = exp(-pow(abs((r - 0.74) * 6.0), 2.0));
          float br = rim * smoothstep(0.45, 0.85, vn(vUv * 6.0 + vK.w * 11.0)) * (1.0 - smoothstep(0.1, 0.4, u)) * 0.26;
          a = max(in1 * 0.2, br) * smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.45, 1.0, u)) * (1.0 - smoothstep(0.88, 1.0, sqrt(r2)));
          col = mix(uSea, uCol, br / max(in1 * 0.2 + br, 1e-3));
        } else if (kind > 7.5) {
          // the drops: one to a cell of a jittered grid whose cells lie along the path, a few big ones among many fine; they tear finer as they fly (ocean.js createSpray)
          float sw = vFar.x, fine = mix(1.9, 3.3, fract(vK.w * 7.13)), edge = 1.0 - smoothstep(0.5, 1.0, r2); vec2 cs = vec2(fine * 1.35, fine * 0.75), g = vUv * cs + vK.w * 37.0, id = floor(g), h = h22(id);
          float big = fract(h.x * 7.3 + h.y); big *= big * big; float rad = (0.07 + 0.22 * big) * (1.3 - 0.7 * u) / (fine * sw), re = max(rad, fwidth(vUv.x) * 1.1);
          vec2 q = (fract(g) - 0.5 - (h - 0.5) * vec2(0.55, 0.3)) / cs; q.y *= vFar.y; float ql = length(q), drop = (1.0 - smoothstep(re * 0.35, re, ql)) * (rad * rad) / (re * re) * step(0.2, fract(h.x * 3.7 + h.y * 5.1)) * edge;
          vec3 li = sprayLit(ql > 1e-4 ? q / max(re, 1e-4) : vec2(0.0), drop); a = (drop * (1.0 - 0.45 * u) + (exp(-r2 * 3.0) - 0.05) * edge * (0.10 + 0.05 * u)) * smoothstep(0.0, 0.05, u + 0.02) * (1.0 - smoothstep(0.65, 1.0, u));
          col = uCol * (1.04 - 0.12 * u) * li.x + uGlint * li.y + vLamp * li.z;
        } else if (kind > 6.5) {
          // The wall of a crown: a clear film that fans out from its foot, thick and white along a soft scalloped rim. It breaks from the rim
          // down: where the film has gone its drops go on up, hang and fall, streaked along their way. Never upright spikes: the rim is broad
          // tongues, every line in it leans outward from the foot, and the foot is lost in the broken water.
          float y = vUv.y * 0.5 + 0.5, sd = vK.w * 41.0, H = vFar.y, Y = y * H, side = sqrt(max(1.0 - vUv.x * vUv.x, 0.0)), fan = vUv.x * vFar.x / (0.55 + 0.6 * y), px = vUv.x * vFar.x;
          float rim = (0.52 + 0.34 * vn(vec2(fan * 1.7 + sd, 1.3)) + 0.14 * vn(vec2(fan * 4.6 - sd, 4.0))) * (0.25 + 0.75 * side), tear = smoothstep(0.12, 0.62, u), low = rim * (1.0 - 0.8 * tear);   // (low: how high the film still stands)
          float web = vn(vec2(fan * 6.5 + sd, Y * 2.6 - u * 1.5)) * 0.55 + vn(vec2(fan * 15.0 - sd, Y * 6.5 - u * 2.5)) * 0.45, thin = smoothstep(0.62 - 0.55 * tear, 0.95 - 0.45 * tear, 1.0 - web);
          float film = (1.0 - smoothstep(low - 0.10, low, y + 0.12 * (web - 0.5))) * (1.0 - thin * 0.9), lip = film * smoothstep(low - 0.26, low - 0.05, y);
          float af = film * (0.16 + 0.34 * smoothstep(0.45, 0.75, web)) + lip * 0.30;
          float drops = 0.0; vec3 lt = vec3(1.0, 0.0, 0.0); vec2 qn = vec2(0.0);
          for (int k = 0; k < 2; k++) {   // two sizes of drop, in the wall's own measure from its top down: they come down with it
            float n = (k == 0 ? 7.0 : 13.0) * vFar.z; vec2 cs = vec2(n, n * 0.62), g = vec2(fan * 0.8 + sd, Y - H * 1.05 + float(k) * 3.7) * cs; g.y += 0.9 * vn(vec2(g.x * 0.8, sd)); g.x += 5.3 * h21(vec2(floor(g.y), sd)); vec2 id = floor(g), h = h22(id); float b = fract(h.x * 7.3 + h.y); b *= b;
            float rad = (0.09 + 0.24 * b) * (1.15 - 0.7 * u) / n, re = max(rad, fwidth(px) * 1.1); vec2 q = (fract(g) - 0.5 - (h - 0.5) * vec2(0.72, 0.55)) / cs; q.x *= 0.55 + 0.6 * y; q.y *= mix(0.45, 0.75, u); float l = length(q);
            float d = (1.0 - smoothstep(re * 0.35, re, l)) * rad * rad / (re * re) * step(0.30 + 0.42 * u, fract(h.x * 3.7 + h.y * 5.1)); if (d > drops) { drops = d; qn = q / re; }
          }
          float cloud = smoothstep(low - 0.22, low + 0.02, y) * (1.0 - smoothstep(rim * 0.8, rim + 0.16, y)) * smoothstep(0.02, 0.30, side) * (0.35 + 0.65 * smoothstep(0.05, 0.3, u));
          lt = sprayLit(qn, drops); float ad = drops * cloud * 0.95;
          a = max(af, ad) * smoothstep(0.0, 0.16, y - 0.05 * web) * smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.78, 1.0, u));
          col = mix(mix(uSea, uCol, 0.35 + 0.65 * smoothstep(0.35, 0.8, web * 0.8 + lip)), uCol * lt.x + uGlint * lt.y * 0.6, step(af, ad)) + vLamp * 0.4;
        } else {
          float e = (1.0 - smoothstep(0.2, 1.0, abs(vUv.y))) * (0.35 + 0.95 * smoothstep(0.3, 0.7, vn(vUv * vec2(2.5, 5.0) + vK.w * 29.0))), l = exp(-pow(abs((vUv.x - 0.1) * 4.0), 2.0)), d = exp(-pow(abs((vUv.x + 0.45) * 3.4), 2.0));
          a = (l * 0.5 + d * 0.22) * e * smoothstep(0.0, 0.12, u) * (1.0 - u); col = mix(uSea * 0.55, uCol, l / max(l + d * 0.45, 1e-3));
        }
        a *= vK.z; if (a <= 0.006) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  WATER_MAT.name = 'encounter-water';
  cutFlat(WATER_MAT, 'wq.xyz', 'wq.w > 0.5'); cutAir(WATER_MAT, 'aA.xyz', 'wq.w < 0.5');
  return WATER_MAT;
}

export class WaterFx {
  constructor(scene, n = 2600, look = null) {
    this.n = n; this.scene = scene;
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.aA = at('aA'); this.aB = at('aB'); this.aC = at('aC'); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mesh = new THREE.Mesh(g, waterMaterial(look)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.name = 'encounter-water'; this.mesh.castShadow = false;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.age = new Float32Array(n); this.life = new Float32Array(n);
    this.size = new Float32Array(n); this.kind = new Uint8Array(n); this.seed = new Float32Array(n); this.alpha = new Float32Array(n);
    this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.floor = new Float32Array(n); this.turn = new Float32Array(n);
    this.next = 0; this.hi = 0; this.live = 0; this.foam = 0; this.frame = 0; this.wx = 0; this.wz = 0;   // (wx, wz: the wind the mist drifts to, m/s)
    scene.add(this.mesh);
  }
  /** One quad of `kind` at (x, y, z) moving at (vx, vy, vz): size (m, its radius), life (s), alpha; a drop or a fish ends at `floor` (the sea). */
  spawn(kind, x, y, z, vx, vy, vz, size, life, alpha = 1, grav = 9.8, drag = 0.4, floor = -1e9, turn = 0) {
    let i = this.next, tries = 0;
    while (this.life[i] > 0 && tries++ < 8) i = (i + 1) % this.n;   // a free slot near the cursor, else the oldest there is overwritten
    this.next = (i + 1) % this.n; if (i + 1 > this.hi) this.hi = i + 1;
    const k = i * 3; this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.kind[i] = kind; this.seed[i] = (i * 0.61803398875) % 1; this.alpha[i] = alpha;
    this.grav[i] = grav; this.drag[i] = drag; this.floor[i] = floor; this.turn[i] = turn;
  }
  /** Step and draw. surf(x, z): the sea's height (what lies on the water rides it; a third of it is re-read each frame). */
  update(dt, surf) {
    if (!this.hi && !this.live) return;   // nothing alive: nothing to do, nothing drawn
    const A = this.aA.array, B = this.aB.array, C = this.aC.array, f3 = this.frame++ % 3;
    let j = 0, foam = 0, hi = 0;
    for (let i = 0; i < this.hi; i++) {
      if (this.life[i] <= 0) continue;
      const age = (this.age[i] += dt), u = age / this.life[i], k = i * 3, kd = this.kind[i];
      if (u >= 1) { this.life[i] = 0; continue; }
      const dr = Math.exp(-this.drag[i] * dt), w = kd === WK.mist ? 1 - dr : 0;   // mist is slowed to the wind's own pace, not to a stop
      this.v[k] = this.v[k] * dr + this.wx * w; this.v[k + 2] = this.v[k + 2] * dr + this.wz * w; this.v[k + 1] = this.v[k + 1] * dr - this.grav[i] * dt;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      if (kd === WK.foam || kd > WK.bubble) { if (kd === WK.foam) foam++; if (i % 3 === f3) this.p[k + 1] = surf(this.p[k], this.p[k + 2]) + (kd === WK.slick ? 0.04 : 0.07); }
      else if (this.p[k + 1] < this.floor[i]) {
        if (kd !== WK.drop || this.size[i] < 0.013 || (i + this.frame) % 6 || this.live > this.n * 0.6) { this.life[i] = 0; continue; }
        this.kind[i] = WK.foam; this.age[i] = 0; this.life[i] = 1.1; this.size[i] = 0.06 + this.size[i] * 1.8; this.alpha[i] = 0.6; this.grav[i] = 0; this.v[k] *= 0.1; this.v[k + 1] = 0; this.v[k + 2] *= 0.1; this.p[k + 1] = surf(this.p[k], this.p[k + 2]) + 0.07; continue;   // some drops patter: a fleck of white where they fall
      }
      hi = i + 1;
      const o = j * 4; j++;
      A[o] = this.p[k]; A[o + 1] = this.p[k + 1]; A[o + 2] = this.p[k + 2]; A[o + 3] = this.size[i];
      B[o] = this.v[k]; B[o + 1] = this.v[k + 1]; B[o + 2] = this.v[k + 2]; B[o + 3] = u;
      C[o] = kd; C[o + 1] = this.seed[i]; C[o + 2] = this.alpha[i]; C[o + 3] = this.turn[i];
    }
    this.hi = hi; this.live = j; this.foam = foam; this.geo.instanceCount = j; this.mesh.visible = j > 0;
    if (j) { this.aA.needsUpdate = this.aB.needsUpdate = this.aC.needsUpdate = true; for (const a of [this.aA, this.aB, this.aC]) { a.clearUpdateRanges?.(); a.addUpdateRange?.(0, j * 4); } }
  }
  shift(dx, dz) { for (let i = 0; i < this.hi * 3; i += 3) { this.p[i] -= dx; this.p[i + 2] -= dz; } const A = this.aA.array; for (let k = 0; k < this.live; k++) { A[k * 4] -= dx; A[k * 4 + 2] -= dz; } if (this.live) this.aA.needsUpdate = true; }
  clear() { this.life.fill(0); this.hi = this.live = this.foam = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); }
}

// ---------------------------------------------------------------------------------------------
// The shape of an animal as the water sees it: seven stations along the body with how far it reaches up, down and out there, its
// tallest back fin, its tail's half span, and how it breathes.
export const STATIONS = [0.03, 0.14, 0.3, 0.46, 0.64, 0.82, 0.97];
const NS = STATIONS.length;
const BLOW = {   // height (m) and width of a blow, how far forward it leans, how many puffs, seconds it lasts
  humpback: { h: 3.0, w: 1.0, lean: 0, n: 22, T: 0.9 }, bluewhale: { h: 8.5, w: 0.7, lean: 0, n: 34, T: 1.3 }, spermwhale: { h: 3.4, w: 0.8, lean: 0.85, side: 0.35, n: 22, T: 0.9 },
  graywhale: { h: 3.0, w: 1.05, lean: 0, n: 20, T: 0.8 }, orca: { h: 2.0, w: 0.7, lean: 0, n: 14, T: 0.5 },
};
const shapes = new WeakMap(), HALF = (G) => G.w;
export function shapeOf(sp) {
  let G = shapes.get(sp); if (G) return G;
  const F = bodyFrame(sp), L = sp.length, T = sp.tail && sp.tail.kind !== 'none' ? sp.tail : null, cet = sp.family === 'cetacean';
  G = { L, id: sp.id, cet, seal: sp.family === 'seal', z: [], up: [], down: [], w: [], fin: null, tail: T ? (T.span ?? 0.2) * L * 0.5 : 0, flat: cet,   // flat: the tail lies level (a fluke)
    print: cet && L > 5 && L * 0.16, blow: cet && !/manatee|dugong/.test(sp.id) ? BLOW[sp.id] ?? { h: clamp(L * 0.35, 0.5, 3), w: 0.6, lean: 0, n: 6, T: 0.22 } : null, hole: L * (0.42 - (sp.id === 'spermwhale' ? 0.02 : 0.13)) };
  for (const s of STATIONS) { const q = F.sec(Math.min(1, s / F.bodyEnd)); G.z.push(F.zOf(s)); G.up.push(q.cy + q.dt); G.down.push(q.db - q.cy); G.w.push(q.w); }
  for (const f of sp.fins || []) if (f.t === 'dorsal' && f.h * L > 0.03 * L && !(G.fin && G.fin.h > f.h * L)) { const q = F.sec(Math.min(1, f.at / F.bodyEnd)); G.fin = { z: F.zOf(f.at + (f.root ?? 0.05) * 0.7), h: f.h * L, top: q.cy + q.dt + f.h * L * 0.92, root: (f.root ?? 0.06) * L }; }
  if (cet && L > 6) { const f = (sp.fins || []).find((q) => q.t === 'pectoral'); if (f) { const q = F.sec(Math.min(1, f.at / F.bodyEnd)), e = (f.elev ?? -25) * Math.PI / 180, h = f.h * L * 0.9; G.flip = { z: F.zOf(f.at + (f.root ?? 0.05) / 2), x: q.w * 0.9, y: q.cy - q.db * 0.35, tx: q.w * 0.9 + Math.cos(e) * h, ty: q.cy - q.db * 0.35 + Math.sin(e) * h, back: (f.sweep ?? 0.5) * h * 0.4 }; } }   // a whale's flippers, shoulder to tip: rolled over, one stands in the air
  if (Math.max(...G.w) > 0.6 * L) G.w = G.w.map((v) => Math.min(v, 0.2 * L));   // (a ray's wing is a thin blade: it parts no more water than a body a fifth as broad)
  shapes.set(sp, G); return G;
}
/** How much of the sea's height an animal takes on: all of it at the surface and in the air, none well below (y: its height in its script, L its length). */
export const liftShare = (y, L) => 1 - sstep(0.3 * L + 1.2, 0.5 * L + 5, -y);

/** The one that createEncounters made (null before that, and in tests without one): sealife.js, sharks.js and pelagic.js use it. */
export let SEA = null;

export const REACH = 240;   // metres from the eye within which animals move the water
export const FAR_REACH = 1400;   // and within which a whale's great landing still throws its crown up: it is seen as far off as she is

export function createAnimalWater({ scene, ocean, camera, ground = null, n = 2200 }) {
  const tint = ocean && ocean.sprayFx && ocean.sprayFx.drops ? ocean.sprayFx.drops.material.uniforms.uCol.value : LOOKS.col;   // sky.js tints it by the hour
  const mid = ocean && ocean.uniforms && ocean.uniforms.uMid ? ocean.uniforms.uMid.value : LOOKS.sea;
  const fx = new WaterFx(scene, n, { col: tint, sea: mid, light: ocean && ocean.sprayFx && ocean.sprayFx.drops ? ocean.sprayFx.drops.material.uniforms : null });
  fx.mesh.name = 'animal-water'; fx.mesh.visible = false; fx.mesh.userData.twOrigin = true;
  let T = 0, seed = 24036583, quiet = false;
  const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, rr = (a, b) => a + (b - a) * r();
  const surf = (x, z) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, T) : 0);
  const jets = []; for (let i = 0; i < 10; i++) jets.push({ t: 1, T: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, fx: 0, fz: 0, B: null, s: 1, acc: 0 });

  const near = (x, z) => { const c = camera.position, d = Math.hypot(x - c.x, z - c.z); return d < REACH ? 1 - 0.65 * sstep(60, REACH, d) : 0; };   // the share of the drops made at a place
  const foamAt = (x, z, rad, size, life, alpha = 0.8, drift = 0.4) => { const a = r() * TAU, q = rad * Math.sqrt(r()), px = x + Math.sin(a) * q, pz = z + Math.cos(a) * q, d = drift * r(); fx.spawn(WK.foam, px, surf(px, pz) + 0.07, pz, Math.sin(a) * d + fx.wx * 0.2, 0, Math.cos(a) * d + fx.wz * 0.2, size * rr(0.7, 1.25), life * rr(0.75, 1.2), alpha, 0, 0.3); };
  const sheet = (x, z, h, wide, life, vx, vz, alpha = 0.9) => fx.spawn(WK.sheet, x, surf(x, z), z, vx, 0, vz, h * rr(0.85, 1.15), life, alpha, 0, 0.8, -1e9, wide);
  // what follows a moment after the blow: the hole closing, the heavier burst, the foam that stays (a small pool, stepped in update)
  const after = []; for (let i = 0; i < 24; i++) after.push({ t: 0, what: 0, x: 0, z: 0, vx: 0, vz: 0, w: 0, v: 0, k: 0 });
  const later = (t, what, x, z, vx, vz, w, v, k) => { for (const q of after) if (q.t <= 0) { q.t = t; q.what = what; q.x = x; q.z = z; q.vx = vx; q.vz = vz; q.w = w; q.v = v; q.k = k; return; } };
  const drop = (x, y, z, vx, vy, vz, size, sea) => fx.spawn(WK.drop, x, y, z, vx, vy, vz, size * rr(0.6, 1.25), rr(0.6, 1.5), rr(0.4, 0.75), 9.8, 0.3, sea - 0.1);
  const crown = (m, x, y, z, rad, up, out, size, vx = 0, vz = 0) => { for (let k = 0; k < m; k++) { const a = r() * TAU, o = out * rr(0.3, 1), q = rad * rr(0.6, 1.1); drop(x + Math.sin(a) * q, y + 0.05, z + Math.cos(a) * q, Math.sin(a) * o + vx, up * rr(0.4, 1.1), Math.cos(a) * o + vz, size, y); } };
  /** m clots of drops thrown from a circle of rad m, up and out m/s: they arch over, tear apart along their way and are gone where they fall. */
  const spray = (m, x, y, z, rad, up, out, size, vx = 0, vz = 0, alpha = 0.95) => { for (let k = 0; k < m; k++) { const a = r() * TAU, e = r(), v = up * (0.45 + 0.6 * e), o = out * rr(0.55, 1.15) * (1.25 - 0.5 * e), q = rad * rr(0.7, 1.1); fx.spawn(WK.spray, x + Math.sin(a) * q, y + 0.05, z + Math.cos(a) * q, Math.sin(a) * o + vx, v, Math.cos(a) * o + vz, size * rr(0.6, 1.4), v / 9.8 * 2.1 + 0.12, alpha, 9.8, 0.25, y - size); } };
  const mist = (m, x, y, z, rad, up, size, life, alpha = 0.3) => { for (let k = 0; k < m; k++) { const a = r() * TAU, q = rad * r(); fx.spawn(WK.mist, x + Math.sin(a) * q, y + rr(0, 0.4) * size, z + Math.cos(a) * q, Math.sin(a) * rr(0, 0.6), up * rr(0.5, 1.1), Math.cos(a) * rr(0, 0.6), size * rr(0.7, 1.3), life * rr(0.7, 1.2), alpha, 0.25, 1.3); } };
  const bubbles = (m, x, y, z, rad, size = 0.05, up = 0.9) => { for (let k = 0; k < m; k++) fx.spawn(WK.bubble, x + rr(-rad, rad), y + rr(-rad, rad) * 0.6, z + rr(-rad, rad), rr(-0.15, 0.15), up * rr(0.7, 1.2), rr(-0.15, 0.15), size * rr(0.5, 1.4), clamp(-y / up, 0.4, 3), 0.7, 0, 0.1); };
  const crest = (x, z, dir, vx, vz, size, life, alpha) => fx.spawn(WK.crest, x, surf(x, z) + 0.07, z, vx, 0, vz, size, life, alpha, 0, 0.35, -1e9, dir);

  /** A body of half breadth w (m), length L, meeting the sea at V m/s going (vx, vz) over it. clean 1: nose first down its own line (a small
   *  neat crown, then a thin jet as the hole closes behind it); 0: flat or on its side (a wide low sheet out and forward, then a heavier burst). */
  function impact(x, z, w, L, V, vx, vz, clean, k, long = 0) {
    V = Math.min(V, 14); const sea = surf(x, z), q = Math.sqrt(w / 0.25), flat = 1 - clean, sp = Math.hypot(vx, vz) || 1, ux = vx / sp, uz = vz / sp;
    // big: how much of an event it is. 0 a small roll, a bird or a fish; 1 a big body back from a full leap: a tall crown, more and heavier drops, foam that stays
    const W1 = sstep(5, 10, L), big = long * sstep(4.8, 7.2, V * (1 + 0.4 * W1)) * sstep(0.07, 0.15, w), h = Math.min(6.2, (0.2 + 0.095 * V) * q * (1 - 0.35 * flat) * (1 + big * (0.95 + 0.35 * flat + 1.5 * W1))), ds = (0.008 + 0.0095 * Math.min(q, 2.5)) * (1 + 0.35 * big);
    const T1 = big > 0 ? lerp(0.42 + 0.045 * V * Math.sqrt(q), 1.9 * Math.sqrt(2 * h / 9.8), big) : 0.42 + 0.09 * V * Math.sqrt(q) * 0.5;   // (a sheet h high is up and down again in 2 sqrt(2h/g))
    const ns = (clean > 0.5 ? 3 : 5) + Math.round(big * (3 + 4 * sstep(2, 8, L)));
    for (let i = 0; i < ns; i++) {   // the first thin sheet
      const a = (i + rr(0.1, 0.6)) / ns * TAU, e = flat * rr(-0.45, 0.45) * L, o = 0.25 + V * (0.05 + 0.13 * flat) + 0.5 * big, low = big > 0 ? (i % 3 === 2 ? 0.55 : i % 4 === 0 ? 1.3 : 0.95) : 1;   // (some lower and wider, some shot up: the crown is uneven)
      sheet(x + Math.sin(a) * w * (0.9 + 0.9 * big) + ux * e, z + Math.cos(a) * w * (0.9 + 0.9 * big) + uz * e, h * 0.72 * low * rr(0.75, 1.15), (clean > 0.5 ? 0.95 : 1.5 - 0.3 * big) / low, T1 * Math.sqrt(low) * rr(0.85, 1.15), Math.sin(a) * o + vx * (0.12 + 0.3 * flat), Math.cos(a) * o + vz * (0.12 + 0.3 * flat));
    }
    spray(Math.min(46, Math.round(k * (5 + 0.9 * V * q) * (1 + 1.6 * big))), x + ux * L * 0.08 * flat, sea, z + uz * L * 0.08 * flat, w * (0.9 + 0.8 * big), Math.sqrt(2 * 9.8 * h) * 1.02, (0.5 + 0.2 * V) * (0.8 + 0.6 * flat) * (0.8 + 0.2 * q), (0.09 + 0.05 * big) * Math.sqrt(q) * (1 + 0.5 * W1 * big), vx * (0.1 + 0.25 * flat), vz * (0.1 + 0.25 * flat));   // flung out of the rim in arches
    const m = Math.min(90 + 130 * big, Math.round(k * (8 + 6 * V * Math.min(q, 2.2) * (0.95 + 1.1 * flat)) * (1 + 0.8 * big))), up1 = Math.sqrt(2 * 9.8 * h);   // its rim breaks into drops of all sizes
    for (let i = 0; i < m; i++) {
      const a = r() * TAU, e = flat * rr(-0.5, 0.5) * L, o = V * rr(0.06, 0.2 + 0.3 * flat), up = lerp(V * rr(0.22, 0.62) * (1 - 0.3 * flat), up1 * rr(0.45, 1.12), big), g = r();
      drop(x + Math.sin(a) * w * 0.9 + ux * e, sea + 0.05, z + Math.cos(a) * w * 0.9 + uz * e, Math.sin(a) * o + vx * (0.1 + 0.3 * flat), up, Math.cos(a) * o + vz * (0.1 + 0.3 * flat), ds * (0.55 + 1.0 * g * g * g), sea);
    }
    if (V > 3) mist(2 + Math.round(2 * big), x, sea + 0.1 + 0.3 * h * big, z, w, V * 0.25, h * 0.6, 1.3 + 0.6 * big, 0.16 + 0.06 * big);
    const cx = x + vx * 0.12, cz = z + vz * 0.12;
    if (flat > 0.35) later(0.1, 1, cx, cz, vx, vz, w * (0.8 + flat), V * (1 + 0.25 * big), k * flat);
    later(0.24 + 0.05 * V * Math.sqrt(q) * 0.5, 2, cx, cz, vx * 0.12, vz * 0.12, w, V * (0.45 + 0.55 * clean) * (1 + 0.3 * big), k);
    later(0.16, 3, cx, cz, vx, vz, w, V, k); if (long) later(0.5, 3, cx, cz, vx, vz, w * 0.8, V, k);
    if (big > 0.2) {   // the sea it pushed aside: a few low broken swells going out; and when the thrown water has come down, the white patch it leaves
      for (let i = 0; i < 6; i++) { const a = (i + rr(0, 0.7)) / 6 * TAU, d = w * 2 + 0.3; crest(x + Math.sin(a) * d, z + Math.cos(a) * d, a + Math.PI / 2, Math.sin(a) * (0.9 + 0.5 * q), Math.cos(a) * (0.9 + 0.5 * q), (0.5 + 0.35 * q) * rr(0.8, 1.2), 2 + 0.5 * q, 0.7 * big); }
      later(T1 * 0.75, 4, cx, cz, vx * 0.2, vz * 0.2, w, V, k * big); later(T1 * 1.15, 4, cx, cz, vx * 0.35, vz * 0.35, w * 1.5, V, k * big);
      if (api.onBig) api.onBig(x, z, big, L);
    }
  }
  function stepAfter(dt) {
    for (const q of after) {
      if (q.t <= 0 || (q.t -= dt) > 0) continue;
      const { x, z, w, v, k } = q, sea = surf(x, z), s = Math.sqrt(w / 0.25), ds = 0.008 + 0.0095 * Math.min(s, 2.5);
      if (q.what === 1) {   // the heavier burst under a flat landing
        sheet(x, z, (0.2 + 0.1 * v) * s, 0.9, 0.55 + 0.05 * v, q.vx * 0.3, q.vz * 0.3); sheet(x + q.vx * 0.05, z + q.vz * 0.05, (0.14 + 0.08 * v) * s, 1.3, 0.5 + 0.05 * v, q.vx * 0.45, q.vz * 0.45);
        spray(Math.min(24, Math.round(k * (3 + v * Math.min(s, 2.2)))), x, sea, z, w, v * 0.62, 0.4 + 0.16 * v, 0.1 * Math.sqrt(s), q.vx * 0.3, q.vz * 0.3);
        const m = Math.min(60, Math.round(k * (8 + 6 * v * Math.min(s, 2.2)))); for (let i = 0; i < m; i++) { const a = r() * TAU, o = v * rr(0.03, 0.22), e = r(); drop(x + Math.sin(a) * w, sea + 0.05, z + Math.cos(a) * w, Math.sin(a) * o + q.vx * 0.3, v * rr(0.3, 0.75), Math.cos(a) * o + q.vz * 0.3, ds * (0.6 + 2 * e * e * e), sea); }
        mist(2, x, sea + 0.15, z, w, v * 0.35, 0.3 * s + 0.1, 1.6, 0.2);
      } else if (q.what === 2) {   // the hole closes: one thin column, straight up
        const u = Math.min(6, 1.2 + 0.33 * v * Math.sqrt(s)); sheet(x, z, u * u / 19.6 * 0.6, 0.7, 0.15 + u / 9.8 * 1.3, q.vx, q.vz, 0.7); spray(Math.round(k * (4 + 2 * s)), x, sea, z, 0.07 * s, u * 0.98, 0.25 * s, 0.07 * Math.sqrt(s), q.vx, q.vz);
        const m = Math.round(k * (8 + 5 * Math.min(s, 3))); for (let i = 0; i < m; i++) { const e = r(); drop(x + rr(-0.06, 0.06) * s, sea + 0.05, z + rr(-0.06, 0.06) * s, q.vx + rr(-0.3, 0.3), u * rr(0.45, 1.05), q.vz + rr(-0.3, 0.3), ds * (0.6 + 1.5 * e * e), sea); }
      } else if (q.what === 4) {   // a big one's falling water beats the sea white: a wide torn patch that opens into lace and stays some seconds, and the drops still coming down on it
        const R = Math.min(7, 0.5 + 1.5 * s * Math.sqrt(w * 4)), m = Math.min(22, Math.round((6 + 5 * s) * Math.min(1, k + 0.3))); for (let i = 0; i < m; i++) foamAt(x + q.vx * r(), z + q.vz * r(), R, (0.5 + 0.26 * s) * (0.7 + 0.7 * r()), rr(5.5, 10), 0.95, 0.45);
        for (let i = Math.round(k * 14 * s); i > 0; i--) { const a = r() * TAU, d = R * Math.sqrt(r()); drop(x + Math.sin(a) * d, sea + rr(0.2, 0.5 + 0.7 * s), z + Math.cos(a) * d, rr(-0.4, 0.4), rr(-1.5, 0.5), rr(-0.4, 0.4), ds * rr(0.7, 1.6), sea); }
      } else {   // the white water that is left: several torn patches along the way it went, thinning over some seconds
        const m = Math.min(16, Math.round(5 + 0.6 * v * Math.min(s, 2.5))); for (let i = 0; i < m; i++) { const e = r() * 0.22, g = r(); foamAt(x + q.vx * e, z + q.vz * e, w * 1.3 + 0.1 + 0.05 * v * g, (0.27 + 0.03 * v) * Math.sqrt(s) * (1.1 - 0.7 * g), rr(3.2, 6.5), 0.85, 0.35); }   // (one broken patch, big pieces in the middle and crumbs about them)
      }
    }
  }

  /** A breath from the animal b of shape G at its blowhole. s: its scale. (b.vx, b.vz from touch: the column leaves a moving animal.) */
  function blow(b, G, x, y, z, yaw, pitch, s = 1) {
    if (quiet || !G.blow) return; const far = Math.hypot(x - camera.position.x, z - camera.position.z); if (far > (G.L > 5 ? 900 : REACH)) return; const k = near(x, z);   // (a great whale's breath is seen from far off: thinner, without its drops)
    const fz = Math.cos(yaw), fxx = Math.sin(yaw), hx = x + fxx * Math.cos(pitch) * G.hole * s, hz = z + fz * Math.cos(pitch) * G.hole * s;
    let j = jets[0]; for (const q of jets) { if (q.t >= q.T) { j = q; break; } if (q.t > j.t) j = q; }
    j.t = 0; j.T = G.blow.T * (0.7 + 0.3 * s); j.x = hx; j.z = hz; j.y = Math.max(surf(hx, hz) + 0.05, y + Math.sin(pitch) * G.hole * s); j.vx = b && Number.isFinite(b.vx) ? b.vx : 0; j.vz = b && Number.isFinite(b.vz) ? b.vz : 0; j.fx = fxx; j.fz = fz; j.B = G.blow; j.s = s; j.acc = 0; j.k = k; j.a = 0.44 * (1 - 0.6 * sstep(150, 800, far));
  }
  function stepJets(dt) {
    for (const j of jets) {
      if (j.t >= j.T) continue;
      const u = j.t / j.T, B = j.B, s = Math.sqrt(j.s), H = B.h * s, D = 2.7, v0 = H * D * (1 - 0.55 * u) * 1.05; j.t += dt; j.x += j.vx * dt; j.z += j.vz * dt;
      const ln = B.lean, sd = B.side || 0, dx = (j.fx * ln + j.fz * sd), dz = (j.fz * ln - j.fx * sd);
      j.acc += B.n / j.T * dt * (1.5 - u); let m = Math.min(6, Math.floor(j.acc)); j.acc -= m;
      for (; m > 0; m--) {   // puffs shot up in a tight column that slow, swell and hang; each with some fine drops about it
        const a = r() * TAU, o = H * 0.12 * B.w * r(), v = v0 * rr(0.45, 1.08);
        fx.spawn(WK.mist, j.x, j.y + 0.1, j.z, j.vx + dx * v * 0.8 + Math.sin(a) * o * D, v, j.vz + dz * v * 0.8 + Math.cos(a) * o * D, H * 0.21 * B.w * rr(0.7, 1.25), rr(1.5, 2.9) * (0.6 + 0.4 * s), j.a, 0.35, D);
        for (let q = 0; q < 3 * j.k; q++) { const c = r() * TAU, e = H * 0.35 * r() * B.w; drop(j.x, j.y + 0.1, j.z, j.vx + dx * v * 0.6 + Math.sin(c) * e, v0 * rr(0.35, 0.72), j.vz + dz * v * 0.6 + Math.cos(c) * e, 0.018 + 0.008 * H, j.y - 0.4); }
      }
    }
  }

  /** A great whale past REACH: only what is seen from there, the crown and the white patch of a landing from the air, with few drops. */
  function farTouch(b, G, x, y, z, yaw, pitch, s, dt, L) {
    b.on = false; const f = b.far ??= { y, x, z, up: 0, t: -9 }, c = camera.position, vy = (y - f.y) / dt, vx = (x - f.x) / dt, vz = (z - f.z) / dt, cp = Math.cos(pitch), n = G.z[1] * s; f.y = y; f.x = x; f.z = z;
    if (Math.hypot(x - c.x, z - c.z) > FAR_REACH || T - f.t > 1 || Math.hypot(vx, vz) > 30) { f.t = T; f.up = 0; return; } f.t = T;
    const px = x + Math.sin(yaw) * cp * n, pz = z + Math.cos(yaw) * cp * n, ny = y + Math.sin(pitch) * n - surf(px, pz) - G.down[2] * s; f.up = Math.max(f.up * Math.exp(-dt * 0.3), ny);
    if (f.up > 1.5 && ny < 0.3 && vy < -0.8) { f.up = 0; const w = Math.max(...HALF(G)) * s; impact(px, pz, Math.min(w, 0.13 * L), L, Math.hypot(vx, vy, vz) * 1.15, clamp(vx, -6, 6), clamp(vz, -6, 6), 0.5, 0.12, 1); }
  }
  /** One animal's body and the sea, this frame (see the header). The pose is the drawn one: nose +z, pitch > 0 lifts the nose. */
  function touch(b, G, x, y, z, yaw, pitch, roll, s, dt) {
    const L = G.L * s, c = camera.position;
    if (quiet || !(dt > 0) || y < -0.62 * L - 1.5 || y > L + 12 || Math.abs(x - c.x) > REACH || Math.abs(z - c.z) > REACH) { if (L > 5 && dt > 0 && !quiet) farTouch(b, G, x, y, z, yaw, pitch, s, dt, L); else b.on = false; return; }
    const k = near(x, z); if (!(k > 0)) { if (L > 5) farTouch(b, G, x, y, z, yaw, pitch, s, dt, L); else b.on = false; return; }
    if (!b.out) { b.out = new Uint8Array(NS); b.wet = new Float32Array(NS); b.top = new Float32Array(NS); b.acc = new Float32Array(9); b.vx = b.vz = b.vy = 0; b.slick = 0; }
    const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw), fxx = sy * cp, fzz = cy * cp, lx = cy, lz = -sy;   // f: the nose, l: its left
    const cr = Math.abs(Math.cos(roll)), sr = Math.abs(Math.sin(roll)), belly = Math.cos(roll) < 0;
    const zn = G.z[0] * s, zt = G.z[NS - 1] * s, seaN = surf(x + fxx * zn, z + fzz * zn), seaT = L > 3 ? surf(x + fxx * zt, z + fzz * zt) : seaN;
    const first = !b.on || Math.hypot(x - b.x, z - b.z) > 6 + 30 * dt;   // new here (or it was moved): no wake from nowhere
    if (first) { b.on = true; b.roll = b.tip0 = b.tip1 = undefined; b.vx = b.vz = b.vy = 0; b.slick = 1; b.high = 0; b.trail = 0; } else { b.vy += ((y - b.y) / dt - b.vy) * Math.min(1, dt * 14); const q = Math.min(1, dt * 6); b.vx += ((x - b.x) / dt - b.vx) * q; b.vz += ((z - b.z) / dt - b.vz) * q; }
    b.x = x; b.y = y; b.z = z;
    const U = Math.min(12, Math.hypot(b.vx, b.vz)), big = Math.min(1.6, Math.sqrt(L / 13)), ds = 0.008 + 0.024 * big, A = b.acc;   // ds: a drop's size
    let front = -1, back = -1, spill = 0, clear = 0;
    if (b.trail > 0) b.trail -= dt;
    const V3 = Math.hypot(b.vx, b.vy, b.vz), clean = V3 > 1 ? sstep(0.72, 0.95, (fxx * b.vx + sp * b.vy + fzz * b.vz) / V3) : 1;   // clean: it goes along its own line, nose first
    for (let i = 0; i < NS; i++) {
      const zi = G.z[i] * s, up = (belly ? G.down[i] : G.up[i]) * s, dn = (belly ? G.up[i] : G.down[i]) * s, w = G.w[i] * s, half = cr * up + sr * w, low = cr * dn + sr * w, wide = Math.max(0.03, cr * w + sr * (up + dn) * 0.5);
      const sea = seaN + (seaT - seaN) * (i / (NS - 1)), my = y + sp * zi, top = my + cp * half - sea, bot = my - cp * low - sea, px = x + fxx * zi, pz = z + fzz * zi;
      const vs = first ? 0 : (top - b.top[i]) / dt, was = b.out[i]; b.top[i] = top;
      const now = top <= 0.02 ? 0 : bot > 0 ? 2 : 1;   // under, awash, clear
      if (!now) { b.wet[i] = 1; } else b.wet[i] *= Math.exp(-dt / (0.7 + 0.8 * big));
      if (now === 2) clear++;
      if (!first && now !== was) {
        if (now > was && vs > 0.9) {   // coming up through it: a crown of drops, a little foam
          const v = Math.min(vs, 9), m = Math.round(k * wide * v * (now === 2 ? 9 : 6)) + 2; crown(Math.min(m, 60), px, sea, pz, wide, v * 0.62, v * 0.3 + 0.3, ds, b.vx * 0.5, b.vz * 0.5); if (wide > 0.1) foamAt(px, pz, wide, 0.25 + wide * 0.8, 1.6 + 2.2 * big, 0.7);
          if (vs > 2.2 && L < 6 && i < 3 && !(b.sheetT > T - 0.35 && b.sheetT <= T)) { b.sheetT = T; for (let q = 0; q < 2; q++) sheet(px + rr(-1, 1) * wide * 0.7, pz + rr(-1, 1) * wide * 0.7, 0.12 + 0.07 * vs, 0.7, 0.5, b.vx * 0.45, b.vz * 0.45); }
        } else if (now < was && was === 2 && vs < -1) spill += splashAt(px, sea, pz, lx, lz, wide, L / NS, -vs, k * (L < 6 ? 0.6 - 0.52 * clean : 0.75), ds, big);
        if (now < was && vs < -1 && b.high >= (L < 6 ? 4 : 3) && b.vy < -1 && !(b.trail > 0) && (L < 6 || i <= 2)) {   // (a whale topples: the great blow is when the chest comes down, not the tail that never quite left)
            // back from the air: the one blow of the whole body, and the bubbles it drags down
          b.high = 0; b.trail = 1.5; b.hit = V3 * (1 + (1 - clean)); impact(px, pz, Math.min(Math.max(...HALF(G)) * s, 0.13 * L) * (0.8 + 0.4 * (1 - clean)), L, V3, b.vx, b.vz, clean, k, 1);
        }   // coming down on it
        b.out[i] = now;
      } else if (first) b.out[i] = now;
      if (now) {
        if (front < 0) front = i; back = i;
        // the water it carried up runs off: down its flanks, and off a level fluke as a curtain
        const fl = i === NS - 1 && G.flat && top > 0.1, wt = b.wet[i];
        if (wt > 0.04 && top > 0.06) {
          let m = k * wt * dt * (fl ? 150 * G.tail * s * 0.45 : (L < 6 ? 80 : 46) * Math.sqrt(wide) * Math.min(1, top * 1.5)); m = Math.floor(m) + (r() < m % 1 ? 1 : 0);
          for (; m > 0; m--) {
            if (fl) { const e = rr(-1, 1) * G.tail * s; drop(px + lx * e - fxx * rr(0, 0.05) * L, my + rr(-0.05, 0.05), pz + lz * e - fzz * rr(0, 0.05) * L, b.vx * 0.5, rr(-0.8, 0.1), b.vz * 0.5, ds, sea); }
            else { const sd = r() < 0.5 ? -1 : 1, e = rr(-0.5, 0.5) * L / NS, h = Math.max(0.03, Math.min(top * 0.6, top - half * 0.75)); drop(px + fxx * e + lx * sd * wide * 0.95, sea + h * rr(0.5, 1.1), pz + fzz * e + lz * sd * wide * 0.95, b.vx * 0.6 + lx * sd * rr(0, 0.5), rr(-0.7, 0.2), b.vz * 0.6 + lz * sd * rr(0, 0.5), ds * 0.9, sea); }
          }
        }
        // white water where the skin meets the sea, more the faster it goes
        if (now === 1) { let m = k * dt * (0.25 + Math.min(U, 5) * 0.42) * (0.7 + big) * (L > 3 ? 2.6 : 1); m = r() < m ? 1 : 0; if (m) { const sd = r() < 0.5 ? -1 : 1, ex = lx * sd, ez = lz * sd; const qx = px + ex * wide, qz = pz + ez * wide; fx.spawn(WK.foam, qx, sea + 0.07, qz, ex * 0.25 + b.vx * 0.08, 0, ez * 0.25 + b.vz * 0.08, (0.14 + 0.42 * wide + (L > 3 ? 0.25 : 0)) * rr(0.7, 1.3), rr(1.6, 2.8) * (0.6 + 0.6 * big), 0.62, 0, 0.5); } }
      }
    }
    b.high = Math.max(b.high, clear); if (!clear && back < 0) b.high = 0;
    if (G.fin && b.wet[3] > 0.1 && b.out[3]) { const n = k * b.wet[3] * dt * 26; if (r() < n) { const F = G.fin, q = r(), e = F.z * s; drop(x + fxx * e - fxx * F.root * s * q, y + sp * e + cp * Math.cos(roll) * F.top * s * rr(0.7, 1), z + fzz * e - fzz * F.root * s * q, b.vx * 0.55, rr(-0.4, 0.2), b.vz * 0.55, ds * 0.8, seaN); } }   // the fin streams
    if (back >= 0 && U > 0.5) {   // a thin broken thread of white where the skin meets the sea
      A[3] += dt * k * (5 + 2.2 * Math.min(U, 6)); while (A[3] > 1) { A[3] -= 1; const i = front + Math.floor(r() * (back - front + 1)); if (b.out[i] !== 1) continue; const zi = G.z[i] * s + rr(-0.5, 0.5) * L / NS, sd = r() < 0.5 ? -1 : 1, w = G.w[i] * s * 0.97; crest(x + fxx * zi + lx * sd * w, z + fzz * zi + lz * sd * w, yaw, b.vx * 0.55, b.vz * 0.55, L / NS * rr(0.5, 0.9), rr(0.4, 0.8), 0.95); }
    }
    if (G.cet && L < 5 && U > 3 && front < 0) {   // carried on the bow wave: a pressed swell of water stands over and ahead of the head
      const e = G.z[0] * s + 0.3, hy = y + sp * e - seaN; if (hy > -1.1) { A[4] += dt * 7 * k; if (A[4] > 1) { A[4] = 0; crest(x + fxx * e, z + fzz * e, yaw + Math.PI / 2 + rr(-0.25, 0.25), b.vx, b.vz, 0.5 + 0.1 * Math.min(U, 7), 0.8, 0.75 * (1 + hy / 1.1)); } }
    }
    if (L > 3 && back >= 0 && U > 0.9 && b.vy < 3 && Math.abs(pitch) < 0.9) {   // a big body swimming half out: water piles up before its shoulders and pours off to both sides, and a broken white road stays behind it
      let i = front; while (i < back && b.out[i] === 2) i++;   // (where the skin meets the sea: its head may be clear of it)
      const v = Math.min(U, 6), w = G.w[i] * s, zi = G.z[i] * s; A[6] += dt * k * (1.2 + v) * 0.9; if (A[6] > 1 && b.out[i] === 1) {
        A[6] = 0; for (let sd = -1; sd <= 1; sd += 2) { const e = w * rr(0.8, 1.05), q = zi + rr(-0.5, 0.3) * L / NS, qx = x + fxx * q + lx * sd * e, qz = z + fzz * q + lz * sd * e, o = 0.09 * v;
          fx.spawn(WK.foam, qx, seaN + 0.08, qz, b.vx * 0.3 + lx * sd * o, 0, b.vz * 0.3 + lz * sd * o, (0.16 + 0.26 * big) * rr(0.5, 1.4), rr(1, 2), 0.6, 0, 0.9);
          crest(qx + lx * sd * 0.12, qz + lz * sd * 0.12, yaw + sd * 0.35, b.vx * 0.5 + lx * sd * o * 2, b.vz * 0.5 + lz * sd * o * 2, (0.35 + 0.45 * big) * rr(0.7, 1.3), rr(0.8, 1.4), 1);
          if (v > 1.6 && r() < 0.6) sheet(qx, qz, (0.1 + 0.075 * v) * (0.6 + 0.7 * big), 0.9, 0.5, b.vx * 0.6 + lx * sd * o, b.vz * 0.6 + lz * sd * o, 0.6);
          for (let n = Math.floor(v * 0.8 * k + r()); n > 0; n--) drop(qx, seaN + 0.05, qz, b.vx * 0.7 + lx * sd * rr(0.2, 0.9), rr(0.3, 0.45) * v, b.vz * 0.7 + lz * sd * rr(0.2, 0.9), ds * 0.9, seaN); } }
      A[7] += dt * k * (0.4 + 0.5 * v); if (A[7] > 1) { A[7] = 0; const q = G.z[back] * s, e = G.w[back] * s + 0.15; foamAt(x + fxx * q, z + fzz * q, e, (0.18 + 0.32 * big) * rr(0.6, 1.4), 2.6 + 1.6 * big, 0.6, 0.15); }
    }
    // the first of it to part the water, and a back fin on its own, push a small V
    const h = Math.atan2(b.vx, b.vz);
    if (U > 0.6 && front >= 0 && b.out[front] === 1 && Math.abs(pitch) < 0.7) { A[0] += dt * (1.5 + U) * 0.9; if (A[0] > 1) { A[0] = 0; const zi = G.z[front] * s; vee(x + fxx * zi, z + fzz * zi, h, U, G.w[front] * s + 0.05, 0.32 + 0.85 * big, (L > 3 ? 0.95 : 0.8) * k, L > 3 ? 1.35 : 1); } }
    if (G.fin && U > 0.35 && (front < 0 || !G.cet)) {
      const F = G.fin, fy = y + sp * F.z * s + cp * Math.cos(roll) * F.top * s, qx = x + fxx * F.z * s, qz = z + fzz * F.z * s, sea = seaN + (seaT - seaN) * 0.4;
      const o = fy - sea; if (o > 0.02 && o < 3) {
        A[1] += dt * (2 + 1.6 * U); if (A[1] > 1) { A[1] = 0; vee(qx, qz, h, U, 0.03 + 0.02 * L, 0.42 + 0.7 * big, 1.5 * k, 1.8); crest(qx + Math.sin(h) * 0.06 * L, qz + Math.cos(h) * 0.06 * L, h + Math.PI / 2, b.vx, b.vz, 0.12 + 0.12 * big, 0.5, 1.1 * k); }
        A[2] += dt * (1 + 1.5 * U) * k; if (A[2] > 1) { A[2] = 0; fx.spawn(WK.foam, qx - fxx * F.root * s, sea + 0.07, qz - fzz * F.root * s, 0, 0, 0, (0.2 + 0.34 * big) * rr(0.7, 1.3), rr(2.6, 4.6), 0.9, 0, 0.5); if (U > 1.4) drop(qx, sea + 0.05, qz, b.vx * 0.5 + rr(-0.3, 0.3), rr(0.5, 1.1), b.vz * 0.5 + rr(-0.3, 0.3), 0.022, sea); }
      }
    }
    if (back >= 0 && U < (L < 3 ? 1.7 : 0.9)) {   // lying there, awash: the swell laps at it and small broken wavelets go out from its sides
      A[5] += dt * k * 1.6; if (A[5] > 1) { A[5] = rr(-0.5, 0.2); const i = front + Math.floor(r() * (back - front + 1)), sd = r() < 0.5 ? -1 : 1, w = G.w[i] * s + 0.05, a = yaw + sd * (Math.PI / 2 + rr(-0.5, 0.5)); for (let q = 0; q < 2; q++) { const e = w + q * (0.16 + 0.12 * big); crest(x + fxx * G.z[i] * s + Math.sin(a) * e, z + fzz * G.z[i] * s + Math.cos(a) * e, a + Math.PI / 2, Math.sin(a) * 0.3, Math.cos(a) * 0.3, (0.32 + 0.25 * big) * rr(0.8, 1.3), rr(1.3, 2.1), 1.15 - 0.35 * q); } foamAt(x + fxx * G.z[i] * s + Math.sin(a) * w, z + fzz * G.z[i] * s + Math.cos(a) * w, 0.05, 0.12 + 0.2 * big, rr(1.8, 3), 0.8, 0.1); }
    }
    if (G.flip && back >= 0 && !first) rolling(b, G, x, y, z, fxx, fzz, sp, cp, lx, lz, roll, s, dt, k, ds, big, seaN, front, back);
    // a whale's footprint: each beat of the fluke close under the sea turns up a round smooth patch, and one more as it goes under
    if (G.print) {
      const ty = y + sp * G.z[5] * s; b.slick -= dt * (0.35 + 0.3 * Math.min(U, 3));
      if (b.slick <= 0 && ty < -0.02 * L + seaT && ty > seaT - 0.22 * L && U > 0.3) { b.slick = 1; fx.spawn(WK.slick, x + fxx * G.z[5] * s, seaT + 0.04, z + fzz * G.z[5] * s, 0, 0, 0, G.print * s * rr(0.85, 1.2), rr(9, 13), 0.9 * Math.min(1, 1 + (ty - seaT) / (0.25 * L)) + 0.1, 0, 1); }
    }
    if (c.y < 0 && b.trail > 0 && y < 0.4) for (let q = Math.floor(dt * 130 * k * b.trail + r()); q > 0; q--) { const e = rr(zt, zn * 0.6); fx.spawn(WK.bubble, x + fxx * e + rr(-0.2, 0.2), Math.min(-0.1, y + sp * e + rr(-0.15, 0.15)), z + fzz * e + rr(-0.2, 0.2), b.vx * 0.25 + rr(-0.4, 0.4), b.vy * 0.2 + rr(0.2, 1), b.vz * 0.25 + rr(-0.4, 0.4), rr(0.008, 0.045) * (0.7 + big), rr(0.8, 2.2), 0.7, -0.5, 0.8); }   // the silver trail it drags down: it slows, scatters and rises
    if (c.y < 0 && y < 0.5 && U > 1.5 && back >= 0 && r() < dt * 14 * k) bubbles(1 + (U > 4 ? 2 : 0), x + fxx * zt * rr(-0.6, 0.6), Math.min(-0.25, y - 0.1), z + fzz * zt * rr(-0.6, 0.6), 0.12 + 0.1 * big, 0.02 + 0.03 * big);
    b.spill = spill;   // how hard it came down this frame (m2/s2 of body, about): for its sound
  }
  /** A whale turning over at the surface: the side that comes up lifts the sea and sheds it in sheets, the side that goes down draws a lip of
   *  white along her, and the flipper that stands up streams from its edge and is laid down along its length. */
  function rolling(b, G, x, y, z, fxx, fzz, sp, cp, lx, lz, roll, s, dt, k, ds, big, sea, front, back) {
    const rate = Math.max(-1.2, Math.min(1.2, (roll - (b.roll ?? roll)) / dt)), P = G.flip, sr = Math.sin(roll), cr = Math.cos(roll), o = b.flip ??= [0, 0], hi = b.flipHi ??= [0, 0], A = b.acc; b.roll = roll; b.rr = (b.rr ?? 0) + (rate - (b.rr ?? 0)) * Math.min(1, dt * 5);
    const turn = Math.min(1, Math.abs(b.rr) / 0.5), upSide = b.rr > 0 ? 1 : -1;
    if (turn > 0.15) {
      A[8] += dt * k * turn * 16;
      while (A[8] > 1) { A[8] -= 1; const i = Math.round(rr(front, back)), q = G.z[i] * s + rr(-0.5, 0.5) * G.L * s / NS, w = (Math.abs(cr) * G.w[i] + Math.abs(sr) * G.up[i]) * s, sd = r() < 0.6 ? -upSide : upSide, e = w * rr(0.92, 1.1), px = x + fxx * q + lx * sd * e, pz = z + fzz * q + lz * sd * e, out = sd * rr(0.3, 0.9) * turn;
        fx.spawn(WK.foam, px, sea + 0.08, pz, lx * out + b.vx * 0.3, 0, lz * out + b.vz * 0.3, rr(0.3, 0.8) * (0.4 + 0.5 * big), rr(1.6, 3.6), 0.75, 0, 0.6);
        if (r() < 0.55) crest(px + lx * sd * 0.25, pz + lz * sd * 0.25, Math.atan2(fxx, fzz) + rr(-0.2, 0.2), lx * out * 1.3 + b.vx * 0.4, lz * out * 1.3 + b.vz * 0.4, rr(0.5, 1.1) * (0.5 + 0.5 * big), rr(1, 1.8), 0.9);
        if (sd !== upSide && r() < 0.3 * turn) sheet(px, pz, rr(0.25, 0.5) * turn * (0.6 + 0.6 * big), 1.3, 0.6, lx * out + b.vx * 0.5, lz * out + b.vz * 0.5, 0.7); }
    }
    for (let j = 0; j < 2; j++) {
      const sd = j ? -1 : 1, at = (u) => { const a = (P.x + (P.tx - P.x) * u) * s * sd, h = (P.y + (P.ty - P.y) * u) * s, q = P.z * s - P.back * u * s, l = a * cr - h * sr; return [x + fxx * q + lx * l, y + sp * q + cp * (a * sr + h * cr), z + fzz * q + lz * l]; };
      const t = at(1), h = t[1] - sea, was = b['tip' + j] ?? h, v = (h - was) / dt; b['tip' + j] = h;
      if (h > 0.05) {
        if (was <= 0.05 && v > 0.4) { crown(Math.round(k * 16), t[0], sea, t[2], 0.5, 1.6 + v * 0.4, 0.5, ds, b.vx * 0.5, b.vz * 0.5); o[j] = 1; }
        hi[j] = Math.max(hi[j], h); o[j] *= Math.exp(-dt / 2.6); let m = k * dt * (12 + 150 * o[j]) * Math.min(1, h); m = Math.floor(m) + (r() < m % 1 ? 1 : 0);
        for (; m > 0; m--) { const q = at(Math.sqrt(rr(0.05, 1))); if (q[1] > sea + 0.1) drop(q[0] - fxx * rr(0, 0.5), q[1] - 0.05, q[2] - fzz * rr(0, 0.5), b.vx * 0.6, rr(-0.8, 0), b.vz * 0.6, ds * 1.1, sea); }   // it streams, then drips, along the hind edge
      } else {
        if (hi[j] > 1) { const e = Math.min(6.5, 3 + 0.8 * -Math.min(0, v)); for (let n = 1; n <= 3; n++) { const q = at(n / 3); splashAt(q[0], sea, q[2], fxx, fzz, 0.3 + 0.1 * n, (P.tx - P.x) * s / 3, e * (0.6 + 0.16 * n), k * 0.7, ds, big); } sheet(t[0], t[2], 0.12 * e * (0.7 + 0.5 * big), 1.6, 0.8, b.vx * 0.5, b.vz * 0.5); mist(2, t[0], sea + 0.2, t[2], 0.6, 1, 0.5, 1.4, 0.2); }   // laid down on the sea: a line of white from shoulder to tip
        hi[j] = 0; o[j] = 1;
      }
    }
  }
  /** Both arms of a V from (x, z) for something going the way h at U m/s. */
  function vee(x, z, h, U, w, size, alpha, last = 1) {
    const a = 0.42, out = Math.min(U, 5) * 0.3 + 0.12;
    for (let sd = -1; sd <= 1; sd += 2) { const ox = Math.cos(h) * sd, oz = -Math.sin(h) * sd, d = h + Math.PI - sd * a; crest(x + ox * w + Math.sin(d) * size * 0.8, z + oz * w + Math.cos(d) * size * 0.8, d, ox * out, oz * out, size, (1.1 + size * 0.9) * last, alpha); }
  }
  /** A length of body coming down on the water at v m/s: sheets thrown out to both sides, foam that stays, haze over a big one. */
  function splashAt(x, sea, z, lx, lz, wide, len, v, k, ds, big) {
    v = Math.min(v, 14); const m = Math.min(110, Math.round(k * (3 + wide * v * v * 2.6)));
    for (let q = 0; q < m; q++) { const sd = r() < 0.5 ? -1 : 1, e = rr(-0.5, 0.5) * len, o = v * rr(0.12, 0.55), fx1 = lz * -1, fz1 = lx; drop(x + lx * sd * wide * rr(0.7, 1.15) + fx1 * e, sea + 0.05, z + lz * sd * wide * rr(0.7, 1.15) + fz1 * e, lx * sd * o + rr(-0.4, 0.4), v * rr(0.25, 0.85), lz * sd * o + rr(-0.4, 0.4), ds * rr(0.8, 1.5), sea); }
    const f = Math.round(1 + wide * v * 0.28); for (let q = 0; q < Math.min(f, 7); q++) foamAt(x, z, wide * 1.6 + 0.1, 0.25 + wide * 0.75, (1.6 + 3.4 * big), 0.85, 0.3 + v * 0.12);
    if (wide * v > 5) {   // a big body: walls of white water stand up along both flanks, lean out, hang and fall back, and a haze drifts off them
      for (let q = 0; q < 9; q++) { const sd = q & 1 ? -1 : 1, e = rr(-0.6, 0.6) * len, o = v * rr(0.1, 0.34); fx.spawn(WK.mist, x + lx * sd * wide * rr(0.7, 1.3) - lz * e, sea + 0.15, z + lz * sd * wide * rr(0.7, 1.3) + lx * e, lx * sd * o, v * rr(0.42, 0.82), lz * sd * o, (0.45 + wide * 0.75) * rr(0.7, 1.3), rr(1.1, 1.8), 0.6, 6.5, 0.5, sea - 0.8); }
      spray(Math.min(26, Math.round(k * (4 + wide * v * 0.9))), x, sea, z, wide * 1.1, v * 0.75, v * 0.3, 0.12 + 0.12 * wide);
      mist(2, x, sea + 0.4, z, wide * 1.4, v * 0.35, 0.8 + wide * 0.9, 2.2, 0.32);
    }
    if (camera.position.y < TIDE.y) bubbles(Math.min(10, 2 + Math.round(wide * v * 2)), x, sea - 0.3 - wide * 0.4, z, wide + 0.1, 0.03 + 0.05 * big);
    return wide * v * v;
  }

  const api = {
    onBig: null,   // (x, z, big 0..1, L): a big body has just come down on the sea (encounters.js: what is near takes fright)
    fx, touch, blow, foamAt: (...a) => { if (!quiet && near(a[0], a[1])) foamAt(...a); }, crown: (...a) => { if (!quiet && near(a[1], a[3])) crown(...a); }, mist: (...a) => { if (!quiet && near(a[1], a[3])) mist(...a); }, bubbles: (...a) => { if (!quiet && near(a[1], a[3])) bubbles(...a); }, vee: (...a) => { if (!quiet && near(a[0], a[1])) vee(...a); },
    /** Something of half breadth w (m) falling flat on the water at v m/s, or slipping in (a seal off a rock). */
    splash(x, z, w, v) { const k = quiet ? 0 : near(x, z); if (k > 0) { const a = r() * TAU, big = Math.min(1.6, Math.sqrt(w)); splashAt(x, surf(x, z), z, Math.cos(a), -Math.sin(a), w, w * 2, v, k, 0.025 + 0.03 * big, big); splashAt(x, surf(x, z), z, -Math.sin(a), -Math.cos(a), w, w * 2, v, k * 0.6, 0.025 + 0.03 * big, big); } },
    impact(...a) { const k = quiet ? 0 : near(a[0], a[1]); if (k > 0) impact(...a, k, 1); },   // (x, z, half breadth, length, speed, vx, vz, clean): a whole body back from the air
    spray: (...a) => { if (!quiet && near(a[1], a[3])) spray(...a); },
    /** A whale's fluke or flipper, half breadth w (m), brought down flat at v m/s. */
    slam(x, z, w, v) { const k = quiet ? 0 : near(x, z); if (k > 0) impact(x, z, w * 0.35, w * 2.2, v, 0.01, 0.01, 0.1, k, 1); },
    /** A small body (a diving bird, a flying fish) going in at (x, z), half breadth w, at V m/s going (vx, vz). */
    plunge(x, z, w, V, vx = 0, vz = 0, clean = 1) { const k = quiet ? 0 : near(x, z); if (k > 0) impact(x, z, w, w * 5, V, vx, vz, clean, k * 0.6); },
    get hills() { return !!ocean.hills; },   // (asked first: `under` then costs nothing on any other sea)
    /** Small fish keep under the hills of a full storm, m below the water: their scripts were written for a flat sea. (Any other sea leaves them alone.) */
    under: (x, z, y, m) => (y > -9 && ocean.hills && (!ground || ground(x, z) < -14) ? Math.min(y, surf(x, z) - m) : y),
    lift: (x, z, y, L) => { const k = liftShare(y, L), T = TIDE.y; return k > 0 ? k * (T + (surf(x, z) - T) * (ground ? clamp((T - ground(x, z)) / 1.5, 0, 1) : 1)) : 0; },   // (no wave on the rocks and the beach; the tide's level everywhere)
    surf, get quiet() { return quiet; }, set quiet(v) { quiet = !!v; },
    update(dt, t) {
      T = t; const W = ocean && ocean.wind; if (W && Number.isFinite(W.dir) && Number.isFinite(W.speed)) { fx.wx = Math.sin(W.dir) * W.speed * 0.3; fx.wz = Math.cos(W.dir) * W.speed * 0.3; }
      if (dt > 0) { stepJets(dt); stepAfter(dt); fx.update(Math.min(dt, 0.1), surf); }
    },
    setTime(t) { T = t; },
    shift(dx, dz) { fx.shift(dx, dz); for (const j of jets) { j.x -= dx; j.z -= dz; } for (const q of after) { q.x -= dx; q.z -= dz; } },
    stats: () => ({ live: fx.live, foam: fx.foam, cap: fx.n }), clear() { fx.clear(); for (const j of jets) j.t = j.T; for (const q of after) q.t = 0; },
    dispose() { fx.dispose(); if (SEA === api) SEA = null; },
  };
  return (SEA = api);
}
