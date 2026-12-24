// What the land hides (skyline.js): whatever it calls hidden must be blocked by the ground from every eye it may be asked for.
// node --import ./tests/zone/on-index.mjs tests/perf2/skyline-node.mjs .
import { createSkyline, LINE } from '../../skyline.js';
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
let seed = 7; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// hills round a combe, with a gap to the sea, ridges and gullies as steep as the game's
const hills = [
  (x, z) => { const d = Math.hypot(x, z), a = Math.atan2(x, z); return Math.max(-20, Math.min(60, (d - 35) * 0.6) * (Math.abs(a) < 0.35 ? -0.3 : 1) * (d > 260 ? Math.max(-0.4, 1 - (d - 260) / 120) : 1) + 4 * Math.sin(x * 0.09) * Math.cos(z * 0.11)); },
  (x, z) => 25 * Math.sin(x / 47) * Math.cos(z / 61) + 6 * Math.sin(x / 11 + z / 17) + 3 * Math.cos(z / 9),
  (x, z) => (Math.abs(x - 60) < 8 ? 40 : 2) + (Math.abs(z + 90) < 6 && x > -50 ? 30 : 0),
  () => 1.5,
];
const cam = (x, y, z) => ({ position: { x, y, z }, projectionMatrix: { elements: [0, 0, 0, 0, 0, 1 / Math.tan(19 * Math.PI / 180)] } });
const isl = [{ x: 0, z: 0, r: 500 }];
const seen = (h, e, p) => { const L = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]), k = Math.ceil(L / 0.5); for (let i = 1; i < k; i++) { const t = i / k; if (h(e[0] + (p[0] - e[0]) * t, e[2] + (p[2] - e[2]) * t) > e[1] + (p[1] - e[1]) * t) return false; } return true; };
hills.forEach((h, q) => {
  const K = createSkyline(); let asked = 0, hid = 0, wrong = 0;
  for (let s = 0; s < 12; s++) {
    const fx = (rnd() - 0.5) * 60, fz = (rnd() - 0.5) * 60, fy = h(fx, fz), C = cam(fx, fy + 3, fz - 6);
    if (h(C.position.x, C.position.z) > C.position.y) C.position.y = h(C.position.x, C.position.z) + 1;
    const o = { camera: C, focus: { x: fx, y: fy, z: fz }, dt: 0, heightAt: h, islands: isl, under: false, atOnce: true }; K.update(o); K.update(o); if (!K.ok) continue;
    for (let i = 0; i < 500; i++) {
      const a = rnd() * 6.283, d = 25 + rnd() * 500, r = rnd() * rnd() * 40 + 0.3, x = fx + Math.sin(a) * d, z = fz + Math.cos(a) * d, top = h(x, z) + rnd() * 12; asked++;
      if (!K.hides(x, z, r, top)) continue; hid++;
      for (let j = 0; j < 6; j++) { const b = rnd() * 6.283, g = Math.sqrt(rnd()) * r, px = x + Math.sin(b) * g, pz = z + Math.cos(b) * g, c = rnd() * 6.283, w = rnd() * 12; const ex = fx + Math.sin(c) * w, ez = fz + Math.cos(c) * w, eg = h(ex, ez), ey = Math.min(C.position.y + 1.9, Math.max(eg + 0.3, C.position.y - 1)); if (eg > ey) continue; if (seen(h, [ex, ey, ez], [px, top, pz])) wrong++; }
    }
  }
  ok(wrong === 0, `ground ${q}: ${hid} of ${asked} called hidden, ${wrong} of them can be seen`); if (q === 0) ok(hid > 300, 'the combe hides things'); if (q === 3) ok(hid === 0, 'flat ground hides nothing');
});
{
  const h = hills[0], K = createSkyline(), C = cam(0, h(0, 0) + 3, 0), o = { camera: C, focus: { x: 0, y: h(0, 0), z: 0 }, dt: 1 / 60, heightAt: h, islands: isl, under: false };
  let k = 0, most = 0, c = 0; const hh = (x, z) => { c++; return h(x, z); }; o.heightAt = hh; for (; k < 200 && !K.ok; k++) { c = 0; K.update(o); most = Math.max(most, c); }
  ok(K.ok && k < 60, `measured over ${k} frames`); ok(most <= 702, `at most ${most} heights a frame`); c = 0; K.update(o); ok(c <= 1, `standing still asks ${c} height a frame`);
  let told = 0; K.watch(() => { told++; }); C.position.y += 40; K.check(C); ok(!K.ok && told === 1 && !K.hides(0, -200, 1, 0), 'a camera taken up high gets everything back before the picture');
  C.position.y -= 40; o.atOnce = true; K.update(o); K.update(o); ok(K.ok, 'and back again'); o.under = true; K.update(o); ok(!K.ok, 'under water nothing is hidden');
  o.under = false; K.update(o); K.update(o); C.position.y = h(0, 0) - 3; K.update(o); ok(!K.ok, 'under the ground nothing is hidden');
}
console.log(n - bad + ' of ' + n + ' hold'); process.exit(bad ? 1 : 0);
