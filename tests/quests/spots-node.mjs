// node --import ./tests/zone/on-index.mjs tests/quests/spots-node.mjs
// Every spot of the 26 quests on the game's own ground: a landing stands on dry, walkable ground clear of the buildings and is reached on
// foot from the shore; a boat's spot has water for her keel and no land on the way between the points of a route; a dive is deep enough;
// what a quest leaves standing is on land (or afloat) and outside every building; a boat in trouble lies where rescues.js can draw her.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readFileSync } from 'node:fs';
const { collect } = await import('../layout/collect-node.mjs');
const S = await import('../../shore.js'), THREE = await import('three'); await import('../../flora.js');
const { makeToonMaterial } = await import('../../shared.js'), { mulberry } = await import('../../islands/common.js');
const { MORE, QUEST_SITES } = await import('../../quests-more.js'), { spotXZ, PART } = await import('../../quest-parts.js'), { NESTS } = await import('../../nestclimb.js');
const C = await collect(), W = C.W, G = (x, z) => W.groundAt(x, z), { ISLANDS } = await import('../../atlas.js');
let n = 0, bad = 0; const ok = (name, c, why = '') => { n++; if (!c) { bad++; console.log(`FAIL  ${name}  ${why}`); } };
const lim = +readFileSync(new URL('../../player.js', import.meta.url), 'utf8').match(/SLOPE_MAX = ([0-9.]+)/)[1];
const inside = (b, x, z, pad) => { const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w / 2 + pad && Math.abs(dx * s + dz * c) < b.d / 2 + pad; };
const inB = (x, z, pad) => { const b = C.buildings.find((q) => q.w && inside(q, x, z, pad)); return b ? `${b.town || ''} ${b.id}` : ''; };
const fills = new Map();
function reach(I) {   // a walker's flood fill from the shore, as tests/land/walk-slope-node.mjs
  if (fills.has(I.id)) return fills.get(I.id); const R = I.r * 1.15, cell = 1.5, N = Math.ceil(2 * R / cell) + 1, x0 = I.x - R, z0 = I.z - R, H = new Float32Array(N * N), g = (x, z) => Math.hypot(G(x + 0.6, z) - G(x - 0.6, z), G(x, z + 0.6) - G(x, z - 0.6)) / 1.2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = G(x0 + i * cell, z0 + j * cell);
  const seen = new Uint8Array(N * N), q = []; for (let k = 0; k < N * N; k++) if (H[k] > 0.2 && H[k] < 1.2) { seen[k] = 1; q.push(k); }
  while (q.length) { const k = q.pop(), i = k % N, j = (k / N) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N) continue; const m = b * N + a; if (seen[m] || H[m] < -0.9) continue; const up = H[m] - H[k]; if (up / (cell * Math.hypot(di, dj)) > lim) continue; if (up > 0.08 && g(x0 + a * cell, z0 + b * cell) > lim) continue; seen[m] = 1; q.push(m); } }
  const at = (x, z) => { const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (seen[(j + b) * N + i + a]) return true; return false; }; fills.set(I.id, at); return at;
}
const loadI = async (I) => { const mod = await import(`../../islands/${I.kind}.js`); S.runToEnd(mod.build(I, { makeToonMaterial, THREE, groundAt: I.kind === 'home' ? G : null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } })); };
for (const id of new Set(MORE.flatMap((Q) => [Q.island, ...Q.steps.flatMap((s) => [s, s.a, s.b]).map((s) => s && s.island)]).filter(Boolean))) await loadI(ISLANDS.find((I) => I.id === id));
const show = process.argv.includes('-v');
for (const Q of MORE) {
  Q.steps.forEach((S0, i) => { for (const T of S0.k === 'branch' ? [S0.a, S0.b] : [S0]) {
    if ((!T.at && !T.pts) || T.on === 'any') continue; const on = T.k === 'use' || T.k === 'whale' ? 'land' : T.on || 'any', name = `${Q.id} step ${i} ${T.k}${S0.k === 'branch' ? (T === S0.a ? ' a' : ' b') : ''}`, I = ISLANDS.find((q) => q.id === (T.island || Q.island));
    const sets = T.pts ? (Array.isArray(T.pts) ? [T.pts] : Object.values(T.pts)) : [[T.at]];
    for (const P of sets) P.forEach((p, k) => {
      const w = spotXZ(Q, T, p), h = G(w.x, w.z); if (show) console.log(name, k, on, p.join(), h.toFixed(2));
      if (T.k === 'pot') { ok(name, h < -1.8 && h > -12, `depth ${(-h).toFixed(1)}`); return; }
      if (on === 'land') { ok(name + ' is dry', h > 0.35, h.toFixed(2)); ok(name + ' is reached on foot', reach(I)(w.x, w.z), `${p}`); const b = inB(w.x, w.z, 0.4); ok(name + ' is clear of buildings', !b, b); }
      else if (on === 'boat' || on === 'row' || on === 'water') {
        const need = on === 'boat' ? 2.65 : 0.9; ok(name + ` ${k} floats her`, -h > need, `depth ${(-h).toFixed(2)} at ${p}`);
        if (k) { const a = spotXZ(Q, T, P[k - 1]); let top = -99, where = ''; for (let u = 0; u <= 1; u += 0.02) { const x = a.x + (w.x - a.x) * u, z = a.z + (w.z - a.z) * u, g = G(x, z); if (g > top) { top = g; where = `${(x - I.x).toFixed(0)},${(z - I.z).toFixed(0)}`; } } if (on === 'boat') ok(name + ` ${k}: water all the way`, -top > 1.95, `${(-top).toFixed(2)} at ${where}`); else if (show) console.log('   way top', top.toFixed(2), where); }
      } else if (on === 'under') ok(name + ` ${k} is deep enough`, -h > 3, `depth ${(-h).toFixed(2)}`);
    });
  } });
  for (const p of Q.props || []) { const w = spotXZ(Q, p), h = G(w.x, w.z), wet = ['buoy', 'float', 'cork', 'corknew', 'snag', 'stake'].includes(p.k), b = inB(w.x, w.z, 0.6); if (show) console.log(`${Q.id} prop ${p.k}`, p.at.join(), h.toFixed(2));
    ok(`${Q.id} prop ${p.k} stands right`, wet ? h < -0.8 && (p.k !== 'stake' || h > -3.6) : h > 0.25, h.toFixed(2)); ok(`${Q.id} prop ${p.k} is clear of buildings`, !b, b); }
  if (Q.end && !ISLANDS.some((I) => I.id === Q.end)) ok(Q.id + ' ends somewhere', false);
}
for (const [id, s] of Object.entries(QUEST_SITES)) { const h = G(s.at.x, s.at.z); if (show) console.log(id, h.toFixed(1)); ok(id + ' lies right', s.type === 'wreck' ? h < -0.3 && h > -2.5 : h < -6, h.toFixed(2)); }
// the whales' line off the Whalebone bench (encounters.js makeWhale's own choice): deep water, never the wrong side, and all of it in sight of
// somebody at the bench or its rail: the lip of the cliff once hid the nearer half of it
{ const Q = MORE.find((q) => q.id === 'q34'), w = spotXZ(Q, Q.steps[0]), a = PART.whaleFace, x = w.x + Math.sin(a) * PART.whaleOff, z = w.z + Math.cos(a) * PART.whaleOff, h = a + Math.PI / 2, dx = -Math.sin(h), dz = -Math.cos(h), L = [];
  for (const s of [1, -1]) for (const lat of [42, 60, 80]) { const px = x + dz * s * lat, pz = z - dx * s * lat, m = Math.max(...[-90, -45, 0, 45, 100].map((u) => G(px + dx * u, pz + dz * u))); if (show) console.log('whale', s, lat, m.toFixed(1), Math.hypot(px - w.x, pz - w.z).toFixed(0)); if (m < -14) { L.push([px, pz]); break; } }
  ok('q34: the whales have one line with deep water', L.length === 1, String(L.length));
  for (const [px, pz] of L) for (const [name, f] of [['bench', 0], ['rail', 2.2], ['seat', -0.9]]) { const ex = w.x + Math.sin(0.785) * f, ez = w.z + Math.cos(0.785) * f, ey = G(ex, ez) + 1.6; let hid = '';
    for (let u = -90; u <= 80; u += 5) { const tx = px + dx * u, tz = pz + dz * u; for (let k = 0.005; k < 1; k += 0.005) if (G(ex + (tx - ex) * k, ez + (tz - ez) * k) > ey + (0.8 - ey) * k) { hid += u + ' '; break; } } ok(`q34: from the ${name} the whales are never behind the land`, !hid, hid); } }
// a place where you are asked to work is outside every nesting boundary, and the crabs of q17 cross from dry ground to the wash near its spot
for (const Q of MORE) for (const S0 of Q.steps) for (const T of S0.k === 'branch' ? [S0.a, S0.b] : [S0]) if (T.at && (T.k === 'use' || T.on === 'land')) { const w = spotXZ(Q, T), N = NESTS.sites.find((s) => Math.hypot(s.nest.x - w.x, s.nest.z - w.z) < s.R + 1); ok(`${Q.id} ${T.k} is outside the nesting boundaries`, !N, N && N.name); }
{ const Q = MORE.find((q) => q.id === 'q17'), at = spotXZ(Q, Q.steps[0]); for (const [a, b, c, d] of Q.crabs) { const p = spotXZ(Q, null, [a, b]), q = spotXZ(Q, null, [c, d]), hp = G(p.x, p.z), hq = G(q.x, q.z); let top = 0; for (let u = 0.1; u <= 1; u += 0.1) top = Math.max(top, G(p.x + (q.x - p.x) * u, p.z + (q.z - p.z) * u) - G(p.x + (q.x - p.x) * (u - 0.1), p.z + (q.z - p.z) * (u - 0.1)));
  if (show) console.log('crabs', hp.toFixed(2), hq.toFixed(2)); ok('q17: the crabs come down to the wash', hp > 1 && hp < 4 && hq > -0.4 && hq < 0.6 && top < 0.15, `${hp.toFixed(2)} to ${hq.toFixed(2)}, up ${top.toFixed(2)}`); ok('q17: and close to the path', Math.hypot((p.x + q.x) / 2 - at.x, (p.z + q.z) / 2 - at.z) < 28); } }
console.log(`${n - bad} of ${n} checks`); if (bad) process.exit(1); console.log('ALL PASS'); process.exit(0);
