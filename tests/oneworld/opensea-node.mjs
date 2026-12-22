// The open water between the islands (opensea-rules.js, opensea-places.js), headless: node tests/oneworld/opensea-node.mjs
//   the places stand in deep enough new water, clear of home's own floor, of land and of each other; their banks leave the home sea as it was;
//   everything timed is the same for everyone and fits its hour; each model builds in small steps, has something to find where a diver can reach it, and few draw calls
const el = () => ({ getContext: () => null, style: {}, innerHTML: '', appendChild() {}, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } });
globalThis.document = { createElement: el, head: el(), body: el() }; globalThis.addEventListener ??= () => {};
const { field, homeField, L, ALL } = await import('./lib.mjs'), R = await import('../../opensea-rules.js'), LM = await import('../../landmarks.js'), THREE = await import('three');
let bad = 0; const ok = (n, c, w = '') => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); };
const bare = (x, z) => field.groundAt(x, z), G = (x, z) => LM.landmarkGround(x, z, bare(x, z)), D = (x, z) => -G(x, z);
for (const p of R.PLACES) {
  const near = Math.min(...ALL.map((I) => Math.hypot(p.x - I.x, p.z - I.z) - (I.r || 0))), others = Math.min(...R.PLACES.filter((q) => q !== p).map((q) => Math.hypot(p.x - q.x, p.z - q.z)), ...LM.LANDMARKS.map((q) => Math.hypot(p.x - q.x, p.z - q.z)));
  ok(`${p.kind} stands in open water`, bare(p.x, p.z) < -30 && near > 700 && others > 900, `floor ${bare(p.x, p.z).toFixed(0)} m, bank ${G(p.x, p.z).toFixed(1)}, shore ${near.toFixed(0)} m, next place ${others.toFixed(0)} m`);
}
{ let moved = 0, n = 0; for (const p of R.PLACES) if (p.bank) for (let a = 0; a < 48; a++) for (const k of [0.35, 0.7, 1]) { const x = p.x + Math.sin(a / 7.6394) * p.bank.rx * k, z = p.z + Math.cos(a / 7.6394) * p.bank.rx * k; if (L.homeOut(x, z) > 0) continue; n++; if (Math.abs(G(x, z) - bare(x, z)) > 0.01) moved++; } ok('no bank reaches the home sea\'s own floor', !n && !moved, `${n} points`); }
{ const seen = { h: 0, w: 0, d: 0 }, same = []; for (let g = 1200; g < 1200 * 12; g += 97) { const list = () => { const o = []; R.herringAt(-2500, -6000, 1500, g, D, (x, z, id) => o.push(id, x, z)); R.blowsAt(2000, -5000, 2500, g, D, (x, z, a, n, id) => o.push(id, x, z)); R.driftAt(4500, 1500, 1500, g, D, (x, z, k, r, id) => o.push(id, x, z)); return o; }; const a = list(), b = list(); same.push(JSON.stringify(a) === JSON.stringify(b)); const h = R.hourOf(g); for (const q of a) if (typeof q === 'string') { seen[q[0]]++; if (q[0] !== 'd' && (h < 5.4 || h > 19.1)) bad++; } } ok('herring, blows and wreckage come, by the hour, the same for everyone', same.every(Boolean) && seen.h > 5 && seen.w > 5 && seen.d > 5, JSON.stringify(seen)); }
{ let l = 0, g = 0, n = 200; for (let d = 1; d <= n; d++) { if (R.lampNight(d * 1200 + 23 * 50)) l++; const q = R.ghostNight(d * 1200 + 1.5 * 50 + 1200); if (q) { g++; if (D(q.x, q.z) < 8) bad++; } if (R.lampNight(d * 1200 + 600) || R.ghostNight(d * 1200 + 600)) bad++; } ok('lamps and the pale ship keep to some nights', l > n * 0.25 && l < n * 0.55 && g > n * 0.2 && g < n * 0.5, `${l} and ${g} of ${n} nights`); }
for (const g of R.GROUNDS) ok(`${g.id} fishing ground lies in open water`, D(g.x, g.z) > 12 && Math.min(...ALL.map((I) => Math.hypot(g.x - I.x, g.z - I.z) - I.r)) > 350, `${D(g.x, g.z).toFixed(0)} m deep`);
// the models
const api = LM.createLandmarks({ scene: new THREE.Scene(), world: { groundAt: G, field }, state: { g: { found: {}, day: 1, time: 500 } } }), sea = api.recs.filter((r) => r.L.quiet);
ok('eight quiet places are streamed, none named in the journal or on the map', sea.length === 8 && !api.places.some((p) => p.id.startsWith('os-')), `${api.places.length} named`);
const count = (o) => { let t = 0, c = 0; o.traverse((m) => { if (m.isMesh || m.isPoints) { c++; const g = m.geometry; if (m.isMesh) t += (g.index ? g.index.count : g.attributes.position.count) / 3 * (g.isInstancedBufferGeometry ? g.instanceCount : 1); } }); return [Math.round(t), c]; };
for (const r of sea) {
  let t0 = 0; const clock = { over: () => performance.now() - t0 > 4 }, run = (it) => { let s, most = 0, sum = 0, n = 0; do { t0 = performance.now(); s = it.next(); const m = performance.now() - t0; most = Math.max(most, m); sum += m; n++; } while (!s.done); return { v: s.value, t: `${sum.toFixed(0)} ms over ${n} frames, longest ${most.toFixed(0)}` }; }, fr = run(r.d.farGen({ clock })), nr = run(r.d.build({ clock })), F = count(fr.v), s = { value: nr.v };
  const N = count(s.value.group); if (s.value.tick) s.value.tick(0.016, 1);
  ok(`${r.L.kind}: small to draw`, F[1] <= 3 && F[0] < 13000 && N[1] <= 6 && N[0] < 26000, `far ${F[0]} triangles in ${F[1]} calls (${fr.t}), near ${N[0]} in ${N[1]} (${nr.t})`);
  const P = s.value.pickups; ok(`${r.L.kind}: something to find, not shut in`, P.length > 0 && P.every((p) => !s.value.solid || s.value.solid(p.x, p.y + 0.5, p.z) > 0.15 || p.local) && P.every((p) => p.y > -34 && Math.hypot(p.x - r.x, p.z - r.z) < r.d.R), P.map((p) => `${p.id} at ${p.y.toFixed(1)} m`).join(', '));
  if (r.d.boatGround) ok(`${r.L.kind}: the boat is stopped by it, and only by it`, r.d.boatGround(r.x + 75, r.z + 75) == null && [...Array(1600)].some((_, i) => r.d.boatGround(r.x - 20 + (i % 40), r.z - 20 + ((i / 40) | 0)) != null));
}
console.log(bad ? `FAIL ${bad}` : 'PASS all'); process.exit(bad ? 1 : 0);
