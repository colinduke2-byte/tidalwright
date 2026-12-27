// The northern lights' shapes in GLSL (no uniforms): the folds of their curtains, read by the sky (events.js) and by the sea that
// mirrors them (ocean.js), so the light on the water always hangs under its own curtain.
export const AURORA_GLSL = /* glsl */`
  float twH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float twN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(twH(i), twH(i + vec2(1.0, 0.0)), f.x), mix(twH(i + vec2(0.0, 1.0)), twH(i + vec2(1.0, 1.0)), f.x), f.y); }
  float twWav(float x, float t) { return 1.4 * sin(x * 0.33 + t * 0.021) + 0.9 * twN(vec2(x * 0.22 + t * 0.012, 3.7)) + 0.5 * sin(x * 0.9 - t * 0.05); }   // home's
  float twFold(float x, float t) { return 1.5 * sin(x * 0.21 + t * 0.006) + 0.8 * sin(x * 0.53 - t * 0.016 + 1.3) + 0.3 * sin(x * 1.6 + t * 0.04)
    + 0.6 * twN(vec2(x * 0.35 + t * 0.004, 7.1)); }   // the north's
  float twFoldD(float x, float t) { return 0.315 * cos(x * 0.21 + t * 0.006) + 0.424 * cos(x * 0.53 - t * 0.016 + 1.3) + 0.48 * cos(x * 1.6 + t * 0.04); }
  float twEnd(float px, float Z) { return 1.0 - smoothstep(1.2 * (1.0 + Z), 3.3 * (1.0 + Z), abs(px)); }   // these fade toward their two ends (px: how far along)
  // Where the view ray q crosses one of the north's curtains, by height h in lo .. hi, lowest first; up to four folds, 0 = none.
  // (One guess at a single crossing curled the far ends into a smeared knot.) Most of the sky leaves at the first line.
  vec4 twCross(vec2 q, float Z, float seed, float lo, float hi, float t) {
    vec4 r = vec4(0.0); vec2 yr = q.y * vec2(lo, hi) + Z;
    if (max(yr.x, yr.y) < -3.2 || min(yr.x, yr.y) > 2.6 || abs(q.x) * lo > 3.3 * (1.0 + Z)) return r;
    float a = 0.6 * q.x, dh = (hi - lo) / 7.0, ha = lo, fa = yr.x + twFold(a * ha + seed, t), f0 = fa; int n = 0;
    for (int k = 0; k < 7; k++) {
      float hb = ha + dh, fb = q.y * hb + Z + twFold(a * hb + seed, t); vec4 s = vec4(ha, fa, hb, fb), s2 = vec4(0.0);
      if (k > 0 && fa * fb > 0.0 && fa * f0 > 0.0 && abs(fa) <= min(abs(f0), abs(fb))) {   // it comes near and turns back between two looks: a fold's edge
        float hv = ha + 0.5 * dh * (f0 - fb) / (f0 - 2.0 * fa + fb), fv = q.y * hv + Z + twFold(a * hv + seed, t);
        s = vec4(ha - dh, f0, hv, fv); s2 = vec4(hv, fv, hb, fb);
      }
      for (int m = 0; m < 2; m++) {
        if (s.y * s.w < 0.0 && n < 4) {
          float h = mix(s.x, s.z, s.y / (s.y - s.w));
          for (int e = 0; e < 2; e++) { float v = q.y * h + Z + twFold(a * h + seed, t); if (v * s.y > 0.0) { s.xy = vec2(h, v); s.w *= 0.6; } else { s.zw = vec2(h, v); s.y *= 0.6; } h = mix(s.x, s.z, s.y / (s.y - s.w)); }
          r[n++] = h;
        }
        s = s2;
      }
      f0 = fa; ha = hb; fa = fb;
    }
    return r;
  }
  float twGraze(vec2 q, float x, float t) { vec2 g = normalize(vec2(1.0, -0.6 * twFoldD(x, t))); return abs(q.x * g.y - q.y * g.x) / max(length(q), 0.05); }   // 0 edge-on .. 1 face-on
`;
// In the sea: the same curtains as a ruffled mirror gives them back, without the sharp hem and the fine rays (a facet of water takes in a
// good piece of sky). s: how soft, 0.1 (a calm) .. 0.6 (a rough sea, or far water). d: the mirrored ray, d.y > 0. A: x strength,
// y 1 = the north's curtains, z seed, w time (s).
export const AURORA_SEA_GLSL = /* glsl */`${AURORA_GLSL}
  vec3 twCurtainSea(vec2 q, float Z, float seed, float top, float t, float s) {
    vec4 r = twCross(q, Z, seed, max(0.05, 1.0 - s * (top - 1.0)), 1.0 + 1.1 * (top - 1.0), t); vec3 sum = vec3(0.0);
    float lq = length(q), side = 1.0 - smoothstep(0.72, 0.97, abs(q.x) / max(lq, 0.05)) * smoothstep(0.9, 2.2, lq);   // (low in the east and west, where a fold ends it at once in the sky, the water lets it go softly: it stood there as a ruled edge)
    for (int k = 0; k < 4 && r[k] > 0.0; k++) {
      float h = r[k], x = 0.6 * q.x * h + seed, up = (h - 1.0) / (top - 1.0), graze = twGraze(q, x, t), rn = twN(vec2(x * 5.0, t * 0.05 + 3.0));
      float lum = smoothstep(-s, s, up) * exp(-max(0.0, up) * 2.0) * (1.0 - smoothstep(0.55, 1.1, up)) * twEnd(q.x * h, Z) * smoothstep(0.0, 0.3, graze) * side;
      vec3 c = mix(vec3(0.5, 0.36, 0.95), vec3(0.16, 1.0, 0.5), smoothstep(-s, 0.05 + s * 0.6, up));
      sum += mix(c, vec3(0.42, 0.4, 0.9), 0.5 * smoothstep(0.4, 1.0, up)) * lum * mix(0.3 + 1.4 * rn * rn, 0.75, min(1.0, s * 1.6)) / (0.45 + graze);
    }
    return sum;
  }
  vec3 twAuroraSea(vec3 d, vec4 A, float s) {
    vec2 q = d.xz / d.y; float pq = min(length(fwidth(q)), 4.0), t = A.w,   // pq: how much sky one pixel takes in (it is averaged, so far water never glitters)
      low = smoothstep(0.02, 0.2, d.y); vec3 col = vec3(0.0);
    if (A.y > 0.5) {
      s += 0.12 * pq;
      col = twCurtainSea(q, 1.2, A.z + 3.72, 3.2, t, s) + 0.5 * twCurtainSea(q, 4.5, A.z + 13.95, 2.6, t, s);
      col *= 0.45 * (0.75 + 0.25 * sin(t * 0.045 + twN(vec2(d.x * 2.0, t * 0.01)) * 4.0));
      return col * low / (1.0 + 0.6 * col.g);
    }
    float soft = 1.0 / (1.0 + s + 1.5 * pq * pq), ray = min(1.0, s + pq), even = sqrt(soft * (1.0 + s));
    for (int i = 0; i < 4; i++) {
      float h = 1.1 + float(i) * 0.42, x = q.x * h + A.z, wav = twWav(x, t), z1 = q.y * h + 5.2 + wav, z2 = q.y * h + 8.0 + 0.7 * wav + 0.8 * sin(x * 0.18 + 1.7 + t * 0.017);
      float rn = twN(vec2(x * 3.0 + wav * 2.2, t * 0.12 + float(i) * 0.15)), top = 1.0 - (h - 1.0) / 1.75;
      col += mix(vec3(0.12, 1.0, 0.42), vec3(0.62, 0.22, 0.95), smoothstep(1.25, 2.3, h)) * (exp(-z1 * z1 * 1.3 * soft) + 0.55 * exp(-z2 * z2 * soft)) * mix(0.15 + 1.2 * rn * rn, 0.55, ray) * top * top;
    }
    return col * low * even * 0.36 * (0.7 + 0.3 * sin(t * 0.07 + twN(vec2(d.x * 3.0, t * 0.02)) * 3.0));
  }
`;
