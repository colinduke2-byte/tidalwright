// Sea caves (Phase 8, caves): search the real coast for where a cave's buttress fits, headless in node. Prints numbers only.
//   node tests/caves/site.mjs <cave id> <deg0> <deg1>
// For each coast point between the two bearings (degrees from the island's centre) it lays the cave's passage along the shore,
// at a few distances out from it and both ways round, and scores: the whole passage and chamber over water 1 to 12 m deep (the
// ground before any mod), the approach open, the rock's back wall on land, its sea wall in water. Through passages (Shell
// passage) run straight in from the sea across the rim instead. The best few go into CAVES (seacaves.js) and are then checked
// in the game (tests/caves/play.mjs).
import { loadField } from '../geo/field.mjs';
const { ISLANDS } = await import('../../atlas.js');
const SC = await import('../../seacaves.js');
const { field } = await loadField();
const [id, d0 = 0, d1 = 360] = process.argv.slice(2);
// A search tool, not a pass or fail test: run with no cave named (as a sweep of every file does) it says how to run it.
if (!SC.CAVE_BY[id]) { console.log(`usage: node tests/caves/site.mjs <cave id> <deg0> <deg1>   (caves: ${Object.keys(SC.CAVE_BY).join(' ')})`); process.exit(id ? 1 : 0); }
const C0 = SC.CAVE_BY[id], I = ISLANDS.find((i) => i.id === C0.isle), H = (x, z) => field.baseHeight(x, z);
const sEnd = C0.through ? C0.len : (C0.chamber ? C0.chamber.at + C0.chamber.rz : C0.len);
const out = [];
for (let deg = +d0; deg <= +d1; deg += 1) {
  const th = deg * Math.PI / 180, sx = Math.sin(th), sz = Math.cos(th);
  let R = null; for (let r = I.r * 1.5; r > 10; r -= 0.5) if (H(I.x + sx * r, I.z + sz * r) > 0) { R = r; break; }
  if (R == null) continue;
  const px = I.x + sx * R, pz = I.z + sz * R;
  // the shore's own normal (downhill) from the ground
  const e = 3, gx = H(px + e, pz) - H(px - e, pz), gz = H(px, pz + e) - H(px, pz - e), gl = Math.hypot(gx, gz) || 1, ox = -gx / gl, oz = -gz / gl;   // out to sea
  const cands = [];
  if (C0.through) cands.push({ a: Math.atan2(-ox, -oz), land: 0, x: px + ox * 4, z: pz + oz * 4 });
  else for (const dir of [1, -1]) for (let off = C0.W + 1.5; off <= C0.W + 12; off += 1.5) {
    const tx = -oz * dir, tz = ox * dir;   // along the shore
    const a = Math.atan2(tx, tz), C = { ...C0, a, land: 0 };
    // which side is the land? u = (cos a, -sin a)
    const ux = Math.cos(a), uz = -Math.sin(a), land = (ux * -ox + uz * -oz) > 0 ? 1 : -1;
    // the mouth: back along the shore by half the length so the cave straddles the coast point
    cands.push({ a, land, x: px + ox * off - tx * sEnd * 0.5, z: pz + oz * off - tz * sEnd * 0.5, off });
  }
  for (const c of cands) {
    const C = { ...C0, ...c };
    const P = (s, u) => { const w = SC.worldOf(C, s, u, { x: 0, z: 0 }); return H(w.x, w.z); };
    let ok = 0, n = 0, minD = 0, maxD = -99, land = 0, ln = 0, sea = 0, sn = 0, appr = 0, an = 0;
    for (let s = -4; s <= sEnd; s += 2) for (let u = -C.W - 1; u <= C.W + 1; u += 1) {
      const h = P(s, u); n++; if (C.through ? true : (h < -1 && h > -12)) ok++; minD = Math.min(minD, h); maxD = Math.max(maxD, h);
    }
    for (let s = -28; s <= -6; s += 2) for (let u = -C.W; u <= C.W; u += 1.5) { an++; if (P(s, u) < (C.through ? -0.4 : -1.2)) appr++; }
    if (!C.through) {
      for (let s = 0; s <= sEnd; s += 3) { ln++; if (P(s, C.land * (C.W + C.back * 0.7)) > 0.5) land++; sn++; if (P(s, -C.land * (C.W + C.sea + 4)) < -1) sea++; }
    } else {
      for (let s = 4; s <= C.len - 4; s += 2) for (const u of [-C.W - 3, 0, C.W + 3]) { ln++; if (P(s, u) > 0.4) land++; }
      sn = 1; sea = 1;
    }
    const score = ok / n * 4 + appr / an * 3 + land / ln * 3 + sea / sn * 2;
    out.push({ deg, score: +score.toFixed(2), x: +C.x.toFixed(1), z: +C.z.toFixed(1), a: +C.a.toFixed(3), land: C.land, off: c.off, water: `${ok}/${n}`, appr: `${appr}/${an}`, back: `${land}/${ln}`, sea: `${sea}/${sn}`, depth: [+maxD.toFixed(1), +minD.toFixed(1)] });
  }
}
out.sort((a, b) => b.score - a.score);
const seen = []; for (const o of out) { if (seen.some((q) => Math.abs(q.deg - o.deg) < 3)) continue; seen.push(o); console.log(JSON.stringify(o)); if (seen.length >= +(process.env.N || 8)) break; }
