// Tidewright: squalls and storms as they stand on the sky, from fifteen kilometres off until they are overhead. squalls.js says where each
// one is (it is the weather's own); the shader here works out, for each direction you look, what of it lies there: the towers (stormtex.js)
// standing behind its near edge, its dark level base seen from below as it comes over, the roll of cloud at the front of one that is coming
// for you, and the rain hanging from the base to the sea. All of it is placed in metres, so it grows, rises and passes over as it should.
//   stormUniforms()   its uniforms, joined to the clouds' own (clouds.js cloudUniforms)      STORM_BASE   m: how high the base hangs
//   STORM_GLSL        needs CLOUD_GLSL before it: vec4 twStorms(vec3 dir, float px) -> colour (premultiplied), how much it covers
// No draw call of its own: the cloud pass (horizon.js) asks it first, and where a storm covers the sky nothing behind it is worked out.
import * as THREE from 'three';
import { STORM } from './stormtex.js';

export const STORM_BASE = 330;
const N = 5,   // (CLOUDS.cells)
  vec4s = (x = 0, y = 0, z = 0, w = 0) => ({ value: Array.from({ length: N }, () => new THREE.Vector4(x, y, z, w)) });
export function stormUniforms() {
  return {
    uCloudCell: vec4s(0, 1, 1e4, 0),        // the way it lies (x, z), how far its middle is (m), how much of it shows 0..1; nearest first
    uStormB: vec4s(1000, 1500, 0, 1),       // radius of its cloud (m), height of its tops (m), the lightning in it, its picture 1..3 (below 0: turned about)
    uStormC: vec4s(0, 0, 0, 0),             // how the wind leans it across your view -1..1, how squarely it comes at you -1..1, its rain, the share of it that is snow
    uStormE: vec4s(700, 1, 0, 0),           // radius of its rain (m), how much longer it is across the wind than along it, its number, how much air lies before it
    uStormSea: { value: new THREE.Vector4(0, 0, 1000, 0) }, uStormSea2: { value: new THREE.Vector4(0, 1, 700, 1) },   // the nearest one as the sea under it knows it: its middle (x, z), radius, how much; the way it goes, the radius of its rain, how much longer it is across
    uStormDrift: { value: new THREE.Vector2(0, 1) }, uStormVeil: { value: new THREE.Color('#5d7480') },   // the way they go; the colour of rain far off (horizon.js HAZE.stormCol)
  };
}

const f = (x) => x.toFixed(4);
export const STORM_GLSL = /* glsl */`
  uniform highp sampler2DArray uStormTex; uniform vec4 uStormB[${N}], uStormC[${N}], uStormE[${N}]; uniform vec2 uStormDrift; uniform vec3 uStormVeil;
  vec4 twStorms(vec3 d, float px) {
    vec3 acc = vec3(0.0); float T = 1.0, el = d.y / max(length(d.xz), 1e-3), sd = max(dot(d, uSkySun), 0.0); vec2 h = normalize(d.xz + 1e-5);
    vec3 body = mix(uCloudShade, uHzCol, 0.35), ink = body * vec3(0.105, 0.175, 0.205), mid = body * vec3(0.46, 0.56, 0.65);
    const float Hb = ${f(STORM_BASE)};
    for (int i = 0; i < ${N}; i++) {
      vec4 A = uCloudCell[i]; if (A.w < 0.01 || T < 0.02) continue;
      vec4 B = uStormB[i], C = uStormC[i], E = uStormE[i];
      float dist = A.z, R = B.x, H = B.y, wide = R * E.y, k = min(1.0, A.w * 1.6), c = dot(h, A.xy); vec2 rt = vec2(-A.y, A.x); float s = dot(h, rt), perp = dist * s;
      if (dist > R * 1.15 && (c < 0.02 || abs(perp) > c * 2.3 * wide * dist / (dist - R))) continue;
      vec3 l = vec3(dot(uSkySun.xz, rt), uSkySun.y, -dot(uSkySun.xz, A.xy));      // the sun as the storm's face has it: from its right, from above, from in front
      float cw = max(c, 0.03), D = max(dist - 0.45 * R, 40.0), m = D * s / cw, Y = D * el / cw;
      vec2 nz = textureLod(uCloudTex, vec3(m / 9600.0 + E.z * 0.37, Y / 4800.0 + E.z * 0.21, 2.0), 0.0).rg;
      float fl = B.z;

      // the roll of cloud along the front of one that comes toward you, lower than the base and bowed
      float lead = max(C.y, 0.0) * smoothstep(0.35, 0.8, A.w) * smoothstep(1.02, 1.25, dist / R);
      if (lead > 0.02) {
        float D1 = max(dist - 1.02 * R, 60.0), m1 = D1 * s / cw, Y1 = D1 * el / cw, e = m1 / wide, yc = Hb * (0.86 - 0.42 * e * e) + (nz.g - 0.5) * 90.0, th = 74.0 + 90.0 * (nz.r - 0.3), dy = (Y1 - yc) / th;
        if (abs(dy) < 1.7 && abs(e) < 1.2) {
          vec4 q = textureLod(uStormTex, vec3(m1 / 1900.0 + E.z * 0.3, Y1 / 620.0 - m1 / 5200.0, 3.0), max(log2(px * D1 * 0.8), 0.0));
          float a = smoothstep(1.25, 0.35, abs(dy + 0.15) + (max(q.r, 0.42) - 0.55) * 0.55) * (1.0 - smoothstep(0.40, 1.0, abs(e) + (nz.r - 0.5) * 0.5)) * lead * k;
          float lam = 0.5 + 0.5 * sin(dy * 7.0 + nz.g * 9.0 + q.r * 2.0), t = smoothstep(-0.5, 0.9, dy + (q.a - 0.5) * 1.8) * (0.65 + 0.35 * lam);
          vec3 cc = mix(ink * 0.86, mid * 0.92, t * 0.80); cc += vec3(0.17, 0.29, 0.66) * fl * 0.35; cc = mix(cc, uHzCol, E.w * 0.7);
          acc += T * a * cc; T *= 1.0 - a;
        }
      }
      // the rain: how much of it the line of sight goes through before it meets the base or comes out behind
      float Rr = E.x, tb = Hb / max(el, 1e-4), pr = perp / E.y, hf = sqrt(max(0.0, Rr * Rr - pr * pr)), t0 = max(dist * c - hf, 0.0), t1 = min(dist * c + hf, tb), rain = C.z * k;
      if (t1 > t0 && hf > 0.0 && rain > 0.01) {
        float ym = el * dist, up1 = clamp(ym / Hb, 0.0, 1.0), lean = (C.x * 0.62 + (C.x < 0.0 ? -0.55 : 0.55)) * (1.0 - 0.3 * C.w), across = perp - lean * ym * (1.45 - 0.45 * up1);   // (never quite upright, and trailing more the lower it gets)
        vec2 rn = textureLod(uCloudTex, vec3(across / 5200.0 + E.z * 0.13 + uCloudOff.w * 2.0, ym / 9000.0 + uCloudOff.w * 9.0, 2.0), 0.5).rg;
        vec2 rw = textureLod(uCloudTex, vec3(across / 21000.0 + E.z * 0.41 + uCloudOff.w, ym / 60000.0, 2.0), 0.0).rg;
        // (veils, not columns: some rain falls everywhere under the base, thicker towards the cloud. With next to none between the shafts the sky showed there as bright straight bars)
        float shaft = (0.62 + 0.85 * smoothstep(0.22, 0.78, rw.r) + 0.85 * (rn.r - 0.45) * (1.0 - 0.7 * C.w)) * (0.72 + 0.75 * up1 * up1);
        float tau = max(0.0, (t1 - t0) / Rr * shaft * rain * 1.5) * smoothstep(0.05, 0.95, hf / Rr + (rw.g - 0.5) * 0.7), a = 1.0 - exp(-tau); a = min(a, 0.94);
        vec3 cc = mix(uStormVeil * (0.80 + 0.40 * rn.g), ink * 1.1, 0.45 * smoothstep(0.35, 1.0, ym / Hb)); cc = mix(cc, mix(uHzCol, uCloudLit, 0.3), 0.42 * C.w);
        cc += uGlowCol * (pow(sd, 5.0) * uGlowK * 0.45 * exp(-tau));                                    // the sun behind it shows through where it is thin
        float foot = exp(-max(el * max(t0, 60.0) + 60.0 * (rn.g - 0.5), 0.0) / 70.0) * smoothstep(0.10, 0.9, tau) * smoothstep(200.0, 1400.0, t0);
        cc = mix(cc, mix(uStormVeil * 1.15, uHzCol, 0.7), foot * 0.75);                                   // it goes into the sea in haze (a paler foot with a top of its own drew a level strip along the horizon)
        cc += vec3(0.18, 0.31, 0.70) * (fl * 0.55 * exp(-pow((s - B.w * 0.03) * dist / R, 2.0)));
        cc = mix(cc, uHzCol, E.w * 0.62);
        acc += T * a * cc; T *= 1.0 - a;
      }
      // the bolt, between the base and the sea
      if (fl > 0.12 && el * dist < Hb * 1.1) {
        float y = el * dist / Hb, jag = textureLod(uCloudTex, vec3(E.z * 0.7 + fract(B.z * 7.0) * 0.0, y * 0.16 + E.z, 2.0), 1.0).r - 0.5, bx = perp - (jag * 520.0 + (fract(E.z * 5.7) - 0.5) * R);
        float w = max(3.5, px * dist * 1.7), a = (1.0 - smoothstep(0.4 * w, w, abs(bx))) + 0.30 * exp(-abs(bx) / (w * 9.0)); a *= smoothstep(0.12, 0.4, fl) * step(0.0, y);
        acc += T * vec3(0.92, 0.95, 1.0) * min(a, 1.0) * 1.2; T *= 1.0 - 0.8 * min(a, 1.0);
      }
      // the base, seen from under it: the ray goes up to it and meets it inside its edge
      if (el > 0.0 && T > 0.02) {
        vec2 q = h * tb - A.xy * dist; q = vec2(dot(q, uStormDrift), dot(q, vec2(uStormDrift.y, -uStormDrift.x)) / E.y);
        float rr = length(q) / R;
        if (rr < 1.35) {
          vec4 z = textureLod(uStormTex, vec3(q / vec2(2300.0, 1150.0) + E.z * 0.31, 3.0), clamp(log2(px * tb * tb / Hb * 0.45), 0.0, 6.0));
          float a = (1.0 - smoothstep(0.72, 1.06, rr + (max(z.r, 0.36) - 0.55) * 0.40 + (nz.g - 0.5) * 0.3)) * k, g = smoothstep(0.34, 0.86, z.r * 0.86 + z.a * 0.14 + (nz.r - 0.5) * 0.3);
          vec3 cc = ink * mix(0.75, 2.1, g * (0.35 + 0.65 * smoothstep(0.35, 1.0, rr))) + body * vec3(0.0, 0.012, 0.012);
          cc += vec3(0.17, 0.29, 0.66) * (fl * 0.6 * (0.4 + z.r) * exp(-1.6 * rr * rr)); cc = mix(cc, uHzCol, clamp(E.w * 0.8 + 0.16 * smoothstep(1500.0, 9000.0, tb), 0.0, 0.8));
          acc += T * a * cc; T *= 1.0 - a;
        }
      }
      // the towers
      float wall = smoothstep(0.62, 0.95, dist / R) * step(0.0, c);
      if (wall > 0.0 && T > 0.02 && Y < H * 1.12 && abs(m) < 2.3 * wide) {
        float mir = sign(B.w), layer = abs(B.w) - 1.0, v = (Y - Hb) / (H - Hb), vc = clamp(v, 0.0, 1.0), lo = max(log2(px * D / cw * 0.68), 0.0);
        vec4 bl = textureLod(uStormTex, vec3(m / 1500.0 + E.z * 0.3, Y / 750.0 + m / 5700.0, 3.0), lo) - 0.5; bl.r = max(bl.r, -0.22);   // (small heaps on the great ones)
        vec2 uv = vec2(0.5 + 0.5 * mir * (m / (wide * 1.5) - C.x * 0.13 * vc * vc) + (nz.r - 0.5) * 0.035, ${f(STORM.base)} + (v * ${f(0.97 - STORM.base)}) + (nz.g - 0.5) * 0.035);
        vec4 q = textureLod(uStormTex, vec3(uv, layer), max(log2(px * D / cw * ${f(STORM.w)} / (3.0 * wide)), 0.0)); if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) q.r = 0.0;
        if (mir < 0.0) q.gb = q.bg;
        float en = smoothstep(0.66, 1.10, abs(m) / wide + (nz.r - 0.5) * 0.7) * (1.0 - smoothstep(0.35, 0.7, vc)), nr = (1.0 - smoothstep(1.3, 2.4, dist / R)) * (1.0 - smoothstep(0.15, 0.5, vc));   // (its ends fray out; near by, its foot is mist, not a cut edge)
        float F = q.r + (bl.r * 0.42 * (1.0 - 0.6 * max(en, nr)) + (nz.r - 0.5) * 0.30) * smoothstep(0.02, 0.25, q.r) - 0.24 * en, w = 0.10 + 0.16 * smoothstep(0.55, 1.0, vc) + 0.10 * (1.0 - smoothstep(0.0, 0.12, vc)) + 0.15 * max(en, nr);
        float a = smoothstep(0.27 - w, 0.27 + w, F) * wall * k;
        // light: the three it was made with, mixed by where the sun stands; seen against the sun its face is all in shade
        vec4 lw = vec4(max(l.x, 0.0), max(-l.x, 0.0), 0.30 + 0.75 * l.y, 0.9 * max(l.z, 0.0)); float back = max(-l.z, 0.0);
        float L = dot(lw, vec4(q.g, q.b, q.a, 0.18 + 0.82 * max(q.a, max(q.g, q.b)))) / (dot(lw, vec4(1.0)) + 0.55 * back) + (bl.a * lw.z + (l.x > 0.0 ? bl.g : bl.b) * abs(l.x)) / (lw.z + abs(l.x)) * 0.30;
        L = mix(0.30, L, max(smoothstep(0.03, 0.34, q.r), smoothstep(0.25, 0.6, vc)));   // (low down, a shred at its edge is dark: nothing lights it)
        float t = 0.30 * L + 0.36 * smoothstep(0.30, 0.46, L) + 0.34 * smoothstep(0.54, 0.70, L), up = smoothstep(-0.02, 0.62, vc + (nz.g - 0.5) * 0.22 + (L - 0.5) * 0.16);
        vec3 cc = mix(ink * (1.0 + 0.8 * bl.a), mid, clamp(up * 0.72 + 0.28 * t * (0.35 + 0.65 * up), 0.0, 1.0)); cc = mix(cc, uCloudLit, t * smoothstep(0.10, 0.75, up) * 0.96);
        cc += uGlowCol * ((pow(sd, 7.0) * 1.1 + pow(sd, 40.0)) * (1.0 - smoothstep(0.18, 0.80, F)) * uGlowK * up);   // the lining, where the sun is behind a thin edge
        if (fl > 0.003) { vec2 g = vec2(m / R - (fract(E.z * 5.7) - 0.5), v - 0.30); cc += vec3(0.38, 0.52, 0.95) * fl * (0.25 + 1.3 * q.a) * exp(-2.6 * dot(g, g)); }
        cc = mix(cc, uHzCol, clamp(E.w * (0.72 + 0.5 * exp(-el * 14.0)), 0.0, 0.92));
        acc += T * a * cc; T *= 1.0 - a;
        // and the thinner cloud it draws about it, so it does not stand alone on a clean sky
        float sk = (1.0 - smoothstep(0.7, 2.2, abs(m) / wide + (nz.r - 0.5) * 1.2)) * smoothstep(0.40, 0.62, nz.g + bl.a * 0.4) * smoothstep(0.0, 0.2, v + 0.12) * (1.0 - smoothstep(0.3, 1.0, v)) * 0.62 * wall * k;
        acc += T * sk * mix(mix(mid, uCloudLit, 0.30 * vc), uHzCol, clamp(E.w + 0.25, 0.0, 0.9)); T *= 1.0 - sk;
      }
    }
    // shafts of light past its edges, slanting from the sun, where the sky is still open that way
    float az = max(dot(h, normalize(uSkySun.xz + 1e-4)), 0.0), ray = uCloudCell[0].w * uGlowK * smoothstep(0.35, 0.95, az) * (1.0 - smoothstep(0.62, 1.02, uCloudCov)) * (1.0 - smoothstep(0.10, 0.42, d.y));
    if (ray > 0.01 && T > 0.02) {
      float sx = dot(d, normalize(vec3(-uSkySun.z, 0.0, uSkySun.x))), u = sx / max(uSkySun.y + 0.12 - d.y, 0.05);
      float n = textureLod(uCloudTex, vec3(u * 0.11 + uCloudOff.w * 0.5, 0.37, 2.0), 0.0).r * 0.6 + textureLod(uCloudTex, vec3(u * 0.034 + 0.4, 0.71 + uCloudOff.w * 0.3, 2.0), 0.0).g * 0.4;
      float a = smoothstep(0.47, 0.66, n) * ray * 0.34; acc += T * a * mix(uGlowCol, uCloudLit, 0.4); T *= 1.0 - a;
    }
    return vec4(acc, 1.0 - T);
  }
`;
