// What a sailor sees or meets each minute on the routes between all twelve islands, by day and by night:
//   node tests/oneworld/life-node.mjs [--all] [--only=a-b,...] [--bare] [--minutes] [--json=file]
//   (default: the 23 routes between neighbours; --all: all 66 pairs; --bare: without opensea.js's places and opened encounters; --minutes: each minute)
// Routes are planned over the real floor (6 m of water, off the shores) and sailed at 4.9 m/s, the cutter's own mean over the crossings of
// crossings-node.mjs. Each is sailed at eight starting hours; a game day is 20 minutes, so a long crossing runs through day and night.
// Every source is asked by its own rule (the modules' own functions, or their own hash where it is private), at the distance at which it
// can really be made out from a deck:
//   coast 900 m; a sea landmark 1500 m (a sunken one 500, by its birds); a ship 1200; birds over bait 400 (a gull is under 3 pixels wide past that) (schools.js, pelagic.js) by day;
//   weed mat 70; log or debris 100; turtle 40; jellies 25, 45 at night when they glow; opensea.js's own places at the distance each gives.
//   Dolphins, whales and the open-sea encounters are rolled with their own odds. Not counted: distant land, the gulls that follow the
//   boat, shearwaters (always about by day), flying fish, sky and weather. "strong" leaves out weed, logs, turtles and jellies.
import { O, L as LAND, field, ALL } from './lib.mjs';
const arg = (k) => { const a = process.argv.find((q) => q === `--${k}` || q.startsWith(`--${k}=`)); return a ? (a.includes('=') ? a.split('=')[1] : true) : null; };
const { writeFileSync } = await import('node:fs');
const V = 4.9, DT = 10, HOURS = [6.5, 9, 11.5, 14, 16.5, 19, 22, 2.5];
const { createFleet } = await import('../../traders.js'), { debrisRecord } = await import('../../activities.js'), { LANDMARKS, landmarkGround } = await import('../../landmarks.js');
const { zoneAt } = await import('../../region.js');
const OS = arg('bare') ? null : await import('../../opensea-rules.js').catch(() => null);
const ground = (x, z) => landmarkGround(x, z, field.groundAt(x, z));
if (OS) OS.setDepth((x, z) => -field.groundAt(x, z));
// ---- harbours and routes ----
const H = { key: { x: 150, z: 330 }, palmring: O.HARBOURS.palmring, ember: { x: -2050, z: 2250 }, tangle: O.HARBOURS.tangle, gullhaven: O.HARBOURS.gullhaven, cays: O.HARBOURS.cays, stillwater: O.HARBOURS.stillwater, whalebone: O.HARBOURS.whalebone,
  ringwater: { x: 6900, z: 700 }, shearwater: { x: 5650, z: 3650 }, ravenhithe: O.HARBOURS.mouth, skerries: O.HARBOURS.skerries };
const ids = Object.keys(H), NEIGHBOURS = 'key-palmring key-ember key-tangle key-gullhaven key-cays key-whalebone palmring-cays palmring-gullhaven palmring-tangle ember-stillwater ember-whalebone ember-gullhaven stillwater-gullhaven tangle-cays tangle-whalebone cays-ringwater tangle-shearwater whalebone-shearwater shearwater-ringwater gullhaven-ravenhithe gullhaven-skerries stillwater-skerries skerries-ravenhithe'.split(' ');
const pairs = arg('only') ? arg('only').split(',') : arg('all') ? ids.flatMap((a, i) => ids.slice(i + 1).map((b) => `${a}-${b}`)) : NEIGHBOURS;
const Q = 100, X0 = -7000, Z0 = -12500, NX = 180, NZ = 200, okc = new Int8Array(NX * NZ), cell = (i, j) => { const k = j * NX + i; if (!okc[k]) { const x = X0 + i * Q, z = Z0 + j * Q, near = ALL.some((I) => Math.hypot(x - I.x, z - I.z) < I.r * 1.05 && I.kind !== 'fjord' && I.kind !== 'skerries'); okc[k] = !near && field.groundAt(x, z) < -6 && !(Math.hypot(x, z) < 330) ? 1 : -1; } return okc[k] > 0; };
const clear = (a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 50); for (let i = 1; i < n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n; if (!cell(Math.round((x - X0) / Q), Math.round((z - Z0) / Q))) return false; } return true; };
export function route(A, B) {
  const s = [Math.round((A.x - X0) / Q), Math.round((A.z - Z0) / Q)], e = [Math.round((B.x - X0) / Q), Math.round((B.z - Z0) / Q)], g = new Map(), from = new Map(), open = [[0, s[0], s[1]]], K = (i, j) => j * NX + i; g.set(K(...s), 0);
  if (clear(A, B)) return [A, B];
  const push = (q) => { let i = open.length; open.push(q); while (i) { const p = (i - 1) >> 1; if (open[p][0] <= open[i][0]) break; [open[p], open[i]] = [open[i], open[p]]; i = p; } }, pop = () => { const r = open[0], l = open.pop(); if (open.length) { open[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++; if (open[i][0] <= open[c][0]) break; [open[c], open[i]] = [open[i], open[c]]; i = c; } } return r; };
  while (open.length) { const [, i, j] = pop(); if (i === e[0] && j === e[1]) break; const gc = g.get(K(i, j)); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const x = i + a, z = j + b; if (x < 0 || z < 0 || x >= NX || z >= NZ || (!cell(x, z) && Math.hypot(x - e[0], z - e[1]) > 4 && Math.hypot(x - s[0], z - s[1]) > 4)) continue; const c = gc + Math.hypot(a, b), k = K(x, z); if (c < (g.get(k) ?? 1e9)) { g.set(k, c); from.set(k, K(i, j)); push([c + Math.hypot(x - e[0], z - e[1]), x, z]); } } }
  let k = K(...e); const P = []; while (k !== undefined) { P.unshift({ x: X0 + (k % NX) * Q, z: Z0 + Math.floor(k / NX) * Q }); k = from.get(k); } P[0] = A; P[P.length - 1] = B;
  const out = [A]; let i = 0; while (i < P.length - 1) { let j = P.length - 1; while (j > i + 1 && !clear(P[i], P[j])) j--; out.push(P[j]); i = j; } return out;
}
const points = (P) => { const o = []; let left = 0; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], d = Math.hypot(b.x - a.x, b.z - a.z); let s = left; while (s < d) { o.push([a.x + (b.x - a.x) * s / d, a.z + (b.z - a.z) * s / d]); s += V * DT; } left = s - d; } return o; };
// ---- the sources ----
const shore = {}; for (const I of ALL) { const S = [], R = I.r * 1.15, st = Math.max(24, I.r / 40); if (I.id === 'home') for (let a = 0; a < 24; a++) S.push([140 * Math.sin(a), 140 * Math.cos(a)]); else for (let x = I.x - R; x < I.x + R; x += st) for (let z = I.z - R; z < I.z + R; z += st) { const h = field.meshHeight(x, z); if (h > 0 && h < 14) S.push([x, z]); } shore[I.id] = S; }
const coast = new Map(), coastD = (x, z) => { const k = Math.round(x / 100) * 100000 + Math.round(z / 100); let d = coast.get(k); if (d == null) { d = 1e9; for (const I of ALL) { if (Math.hypot(x - I.x, z - I.z) > I.r * 1.2 + 1200) continue; for (const [a, b] of shore[I.id]) { const q = (a - x) ** 2 + (b - z) ** 2; if (q < d) d = q; } } d = Math.sqrt(d); coast.set(k, d); } return d; };
const hp = (ix, iz, k) => { let h = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(k, 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };   // pelagic.js hash
const hs = (a, b, c) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return (h >>> 0) / 4294967296; };   // schools.js hash
const mul = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BALL = { open: 0.42, deep: 0.32, reef: 0.1, kelp: 0.06, wreck: 0.08, flats: 0 };
function balls(x, z, G) { const s0 = Math.floor(G / 300), cx = Math.floor(x / 650), cz = Math.floor(z / 650); let best = 1e9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let k = -1; k <= 0; k++) { const s = s0 + k, i = cx + a, j = cz + b, bx = (i + 0.15 + 0.7 * hs(i, j, s * 3 + 1)) * 650, bz = (j + 0.15 + 0.7 * hs(i, j, s * 3 + 2)) * 650, d = Math.hypot(bx - x, bz - z); if (d > 400 || d > best) continue;
    const h = ((s * 300) % 1200) / 50, p = (BALL[zoneAt(bx, bz).kind] ?? 0) * (0.12 + 0.88 * (h < 12 ? ss(4.5, 7, h) : 1 - ss(18, 20.5, h)) + 0.5 * Math.max(0, 1 - Math.abs(h - 6.3) / 1.6, 1 - Math.abs(h - 18.8) / 1.6)); if (hs(i, j, s * 3 + 3) >= p || field.groundAt(bx, bz) > -18) continue;
    const r = mul((i * 73856093 ^ j * 19349663 ^ s * 83492791) ^ 0x5bd1e995), st = s * 300 + r() * 40, life = 170 + r() * 80; if (G > st + 25 && G < st + life) best = d; } return best; }
const kindOf = (h, night) => (h < 0.1 || (night && h > 0.4 && h < 0.48) ? 'jellies' : h < 0.19 ? 'turtle' : h < 0.225 ? null : h < 0.33 ? 'weed mat' : h < 0.37 ? 'birds on bait' : null);
function sights(x, z, G, ships, out) {
  const h = (G % 1200) / 50, day = h > 6 && h < 19, cold = O.climateAt(x, z).north > 0.5;
  if (coastD(x, z) < 900) out.push('coast');
  for (const L of LANDMARKS) { const d = Math.hypot(x - L.x, z - L.z); if (L.surface ? d < (L.id === 'raft' ? 700 : 1500) && (day || L.id === 'lighthouse') : d < 500 && day && L.life && (L.life.birds || L.life.resting || L.life.bait)) out.push(L.id); }
  for (const s of ships) if (Math.hypot(s.x - x, s.z - z) < 1200) { out.push('ship'); break; }
  const c = Math.floor(x / 200), e = Math.floor(z / 200);
  for (let i = c - 4; i <= c + 4; i++) for (let j = e - 4; j <= e + 4; j++) { const k = kindOf(hp(i, j, 3), !day); if (!k || (cold && k !== 'jellies') || (k === 'birds on bait' && !day)) continue; const a = (i + 0.2 + 0.6 * hp(i, j, 1)) * 200, b = (j + 0.2 + 0.6 * hp(i, j, 2)) * 200, d = Math.hypot(a - x, b - z), R = k === 'jellies' ? (day ? 25 : 45) : k === 'turtle' ? 40 : k === 'weed mat' ? 70 : 400; if (d < R && (day || k === 'jellies' || d < 30) && field.groundAt(a, b) < -9) out.push(k); }
  if (!cold) { const C = 420, i = Math.floor(x / C), j = Math.floor(z / C); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const d = debrisRecord(field.groundAt, a, b, G); if (d && Math.hypot(d.x - x, d.z - z) < (day ? 100 : 25)) out.push('log'); } if (day && balls(x, z, G) < 400) out.push('birds on bait'); }
  if (OS) for (const s of OS.seenFrom(x, z, G, { day, cold })) out.push(s);
}
const SMALL = new Set(['weed mat', 'log', 'turtle', 'jellies', 'wreckage']);
const SEA = OS ? OS.OPEN_WATER_ODDS : null;
const rows = []; const T = { n: 0, day: 0, night: 0, dS: 0, nS: 0 };
for (const id of pairs) {
  const [a, b] = id.split('-'), P = points(route(H[a], H[b])), n = P.length; const L = []; let dayN = 0, nightN = 0, dayS = 0, nightS = 0, dayStr = 0, nightStr = 0, any = 0; const dead = [], deadStr = []; let gaps = 0; const kinds = {}; const mins = [];
  HOURS.forEach((h0, q) => {
    const F = createFleet({ depthAt: field.groundAt }); F.place(q * 1777 + 400); const R = mul(id.length * 977 + q * 131 + a.charCodeAt(0) * 7 + b.charCodeAt(1)); let last = -1e9, until = -1, what = ''; const lastOf = {}; let run = 0, mx = 0, runS = 0, mxS = 0, was = false, starts = 0;
    for (let i = 0; i < n; i++) {
      const [x, z] = P[i], G = (q + 3) * 1200 + h0 * 50 + i * DT, h = (G % 1200) / 50, day = h > 6 && h < 19, out = [];
      for (let k = 0; k < DT; k++) F.step(1, { windDir: 0.8, windSpeed: 7, px: x, pz: z, hail: -1 });
      sights(x, z, G, F.ships, out);
      const dep = -field.groundAt(x, z), zk = zoneAt(x, z).kind, cd = coastD(x, z);
      for (let k = 0; k < DT / 4; k++) { const t = i * DT + k * 4; if (t - last < 150) continue;   // encounters.js: a check every 4 s, 150 s between two
        const tryIt = (kind, p, cool, long, cond) => { if (!cond || t - last < 150 || t - (lastOf[kind] ?? -1e9) < cool || R() >= p) return; last = t; lastOf[kind] = t; until = t + long; what = kind; };
        const cold = O.climateAt(x, z).north > 0.5;
        tryIt('whale', 0.012, 1500, 90, (zk === 'open' || zk === 'deep') && dep > 25 && h > 6.5 && h < 18.5); tryIt('dolphins', 0.03, 900, 75, zk !== 'flats' && zk !== 'kelp' && dep > 6 && h > 6 && h < 19.5 && !cold);
        if (SEA) for (const s of SEA) tryIt(s.id, s.chance, s.cooldown, 70, s.ok({ h, dep, land: cd, cold, out: LAND.homeOut(x, z) > 0 }));
      }
      if (i * DT < until) out.push(what);
      const strong = out.some((k) => !SMALL.has(k)), got = out.length > 0; for (const k of new Set(out)) kinds[k] = (kinds[k] || 0) + 1;
      if (day) { dayN++; dayS += got; dayStr += strong; } else { nightN++; nightS += got; nightStr += strong; }
      if (got && !was) starts++; was = got;
      if (got) run = 0; else { run += DT / 60; mx = Math.max(mx, run); } if (strong) runS = 0; else { runS += DT / 60; mxS = Math.max(mxS, runS); }
      if (q === 1 || q === 5) if (i % 6 === 0) mins.push(`    ${q === 1 ? 'day  ' : 'night'} ${String(i / 6).padStart(3)} min ${h.toFixed(1).padStart(5)} h (${x | 0}, ${z | 0}) ${[...new Set(out)].join(', ') || '-'}`);
    }
    dead.push(mx); deadStr.push(mxS); gaps += starts;
  });
  const med = (A) => [...A].sort((p, r) => p - r)[A.length >> 1], tot = n * DT / 60, pc = (p, r) => (r ? Math.round(100 * p / r) : 0);
  T.day += dayN; T.night += nightN; T.dS += dayS; T.nS += nightS; T.dStr = (T.dStr || 0) + dayStr; T.nStr = (T.nStr || 0) + nightStr;
  const row = { id, min: +tot.toFixed(1), day: pc(dayS, dayN), night: pc(nightS, nightN), dayStrong: pc(dayStr, dayN), nightStrong: pc(nightStr, nightN), dead: +med(dead).toFixed(1), deadMax: +Math.max(...dead).toFixed(1), strong: +med(deadStr).toFixed(1), strongMax: +Math.max(...deadStr).toFixed(1), kinds }; rows.push(row);
  console.log(`${id.padEnd(24)} ${String(row.min).padStart(5)} min | in sight: day ${String(row.day).padStart(3)}% night ${String(row.night).padStart(3)}% | strong: day ${String(row.dayStrong).padStart(3)}% night ${String(row.nightStrong).padStart(3)}% | longest empty ${String(row.dead).padStart(4)} (worst ${row.deadMax}) | longest without a strong sight ${String(row.strong).padStart(4)} (worst ${row.strongMax})`);
  if (arg('minutes')) console.log(mins.join('\n'));
}
console.log(`all: minutes with something in sight, day ${Math.round(100 * T.dS / T.day)}% night ${Math.round(100 * T.nS / T.night)}%; strong, day ${Math.round(100 * T.dStr / T.day)}% night ${Math.round(100 * T.nStr / T.night)}%`);
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(rows));
