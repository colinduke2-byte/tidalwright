// Dock depths and the outer islands' layout (Phase 9, isles), in node on the game's own ground (tests/layout/world-node.mjs).
//   node --import ./tests/zone/on-index.mjs tests/dock/depths-node.mjs [--verbose]
// Every dock head and outpost landing on the six outer islands has the water at the lowest spring tide (LAT, tides.js: 1.15 m
// under the mean level) that its text says it has; the Cay landing is the keeper's jetty, not a second one beside it; Root landing
// keeps away from the hidden pools; nothing on the islands stands in the air over a cut; Lantern Cays' bar has ends, not a bench.
// Exits 1 on a failure.
import * as THREE from 'three';
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const O = await import('../../outposts.js');
const CAYS = await import('../../islands/cays.js');
const MG = await import('../../islands/mangrove.js');
const ATOLL = await import('../../islands/atoll.js');
const verbose = process.argv.includes('--verbose');
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; if (!cond || verbose) console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const G = (x, z) => W.groundAt(x, z), LAT = -1.15, f1 = (v) => v.toFixed(2);
const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
// draughts (docs/LAYOUT-REVIEW.md) and the 0.3 m under the keel the layout review counts as "fits"
const DRAUGHT = { skiff: 0.5, dinghy: 0.8, sloop: 1.65, cutter: 1.65, schooner: 1.8, smack: 1.9, 'three-master': 1.95, yacht: 2.65 };
const room = (boat) => DRAUGHT[boat] + 0.3;

// ---- 1. island docks: water alongside the head at LAT (as tests/layout/checks-node.mjs measures it) ----
function load(id) { const I = ISL[id], rec = W.islands.find((r) => r.id === id); for (let k = 0; k < 8000 && !rec.loaded; k++) W.update(k * 0.016, { x: I.x, y: 0, z: I.z }); return rec; }
function headWater(b) {
  const len = b.len, px = -b.dz, pz = b.dx;
  return Math.max(...[-1, 1].map((s) => -G(b.x0 + b.dx * (len - 1.5) + px * s * (b.w / 2 + 2.2), b.z0 + b.dz * (len - 1.5) + pz * s * (b.w / 2 + 2.2)) + LAT));
}
// what each dock's text says lies there: the atoll.js and cays.js comments, the outpost text, the review's "broken by design"
const CLAIMS = [
  { isle: 'atoll', i: 0, name: 'Palm Ring dock', boats: ['sloop', 'cutter', 'schooner', 'smack', 'three-master'], least: ATOLL.DOCK_LAT },
  { isle: 'cays', i: 0, name: 'Lantern Cays keeper\'s jetty', boats: ['sloop', 'cutter', 'schooner', 'smack', 'three-master'], least: CAYS.JETTY.lat },
  { isle: 'whalebone', i: 0, name: 'Whalebone old jetty (broken, a skiff only)', boats: ['skiff'] },
];
const docks = {};
for (const C of CLAIMS) {
  const rec = load(C.isle), d = (rec.docks || [])[C.i], b = d && d.berth; docks[C.isle] = b;
  if (!b) { ok(`${C.name}: has a berth`, false); continue; }
  const w = headWater(b), need = Math.max(C.least ?? 0, ...C.boats.map(room));
  ok(`${C.name}: ${f1(w)} m alongside the head at LAT, room for ${C.boats.join(', ')} (needs ${f1(need)} m)`, w >= need, `length ${b.len} m`);
}
ok('Palm Ring dock: at least 3 m at LAT (the review asked for 3 m)', docks.atoll && headWater(docks.atoll) >= 3);
ok('Lantern Cays keeper\'s jetty: at least 2 m at LAT', docks.cays && headWater(docks.cays) >= 2);

// ---- 2. outpost landings: the jetty end at LAT against the text ----
const sites = {};
for (const S of O.SITES) sites[S.id] = O.findSite(G, ISL[S.island], S);
// the outposts' text: the Cay landing reaches "deep water" (as the keeper's jetty); the others are short jetties for the boat you
// arrive in, so at the least a dinghy floats at them at the lowest spring tide
const OUTPOST_CLAIM = { 'cay-landing': ['sloop', 'cutter', 'schooner', 'smack', 'three-master'] };
for (const S of O.SITES) {
  const P = sites[S.id]; if (!P) { ok(`${S.name}: a site is found`, false); continue; }
  const boats = OUTPOST_CLAIM[S.id] || ['dinghy'], w = P.depth + LAT, need = Math.max(...boats.map(room));
  ok(`${S.name}: ${f1(w)} m at the jetty end at LAT, room for ${boats.join(', ')} (needs ${f1(need)} m)`, w >= need);
}

// ---- 3. the Cay landing is the keeper's jetty ----
{
  const P = sites['cay-landing'], J = CAYS.keeperJetty(ISL.cays), D = docks.cays;
  ok('Cay landing: its jetty is the keeper\'s (same root, line and length)', !!P && Math.abs(P.x - J.x) < 0.01 && Math.abs(P.z - J.rz) < 0.01 && P.len === J.len && Math.abs(P.a) < 1e-9);
  ok('Cay landing: the island\'s dock record is that jetty too', !!D && Math.abs(D.x0 - J.x) < 0.01 && Math.abs(D.z0 + 2 - J.rz) < 0.01 && Math.abs(D.len - (J.len + 2)) < 0.01, D ? `(${f1(D.x0)}, ${f1(D.z0)}) ${D.len} m` : '');
  const T = J.tower, cot = { x: T.x + 8.5, z: T.z + 2 }, path = [[J.x, J.rz - 2.5], [J.x + 2, J.rz - 9], [T.x - 9, T.z + 9], [T.x - 1, T.z + 7]];
  const segD = (px, pz, p, q) => { const ux = q[0] - p[0], uz = q[1] - p[1], f = Math.max(0, Math.min(1, ((px - p[0]) * ux + (pz - p[1]) * uz) / (ux * ux + uz * uz))); return Math.hypot(px - p[0] - ux * f, pz - p[1] - uz * f); };
  for (const k of ['hut', 'stall', 'store', 'smoke']) {
    const q = P && P[k]; if (!q) { ok(`Cay landing: the ${k} is placed`, false); continue; }
    const dp = Math.min(...path.slice(0, -1).map((p, i) => segD(q.x, q.z, p, path[i + 1]))), dt = Math.hypot(q.x - T.x, q.z - T.z), dc = Math.hypot(q.x - cot.x, q.z - cot.z);
    ok(`Cay landing: the ${k} is on dry ground, off the keeper's path, tower and cottage`, G(q.x, q.z) > 0.45 && dp > 3 && dt > 10 && dc > 8, `ground ${f1(G(q.x, q.z))}, path ${f1(dp)} m, tower ${f1(dt)} m, cottage ${f1(dc)} m`);
  }
  const st = O.stepsFor('cay-landing').find((s) => s.id === 'jetty');
  ok('Cay landing: its first step repairs the keeper\'s jetty, at the jetty\'s price', /keeper's jetty/i.test(st.name) && st.coins === O.STEP.jetty.coins && JSON.stringify(st.mats) === JSON.stringify(O.STEP.jetty.mats), st.name);
  ok('Cay landing: the other sites keep the plain jetty step', O.stepsFor('lee-berth').find((s) => s.id === 'jetty').name === 'Jetty');
  const q = O.quoteStep(O.cleanOutposts({}), 'cay-landing', 'hut', { money: 1e6, near: true, solo: true });
  ok('Cay landing: the hut waits for the repair, in those words', !q.ok && /Repair the keeper's jetty first/.test(q.reason), q.reason);
}

// ---- 4. Root landing keeps away from the hidden pools (and is out of sight of the Still Pool) ----
{
  const P = sites['root-landing'], I = ISL.mangrove;
  for (const pool of MG.POOLS) {
    const px = I.x + pool.x, pz = I.z + pool.z, pts = P ? [[P.x, P.z], [P.end.x, P.end.z], [P.hut.x, P.hut.z], [P.beacon.x, P.beacon.z]] : [];
    const d = Math.min(...pts.map(([x, z]) => Math.hypot(x - px, z - pz)));
    ok(`Root landing: at least 80 m from ${pool.name}`, !!P && d - pool.r >= 80, `${f1(d)} m from its middle`);
  }
}

// ---- 5. nothing stands in the air on the outer islands (Stillwater Rock had rocks over the Lee Shelf pool) ----
{
  const PROP = /^isle-(rock|pebbles|slab|tussock|heath|grass|fern|shrub|flowers|dunegrass|saltbush|gorse|reeds|coconut|deadtree|windtree)/;
  let root = null;   // the scene: the first three.js object the world holds (directly or one level down), up to its top
  for (const v of Object.values(W)) { const o = v && v.isObject3D ? v : v && typeof v === 'object' ? Object.values(v).find((u) => u && u.isObject3D) : null; if (o) { root = o; while (root.parent) root = root.parent; break; } }
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (const id of ['atoll', 'cays', 'volcano', 'mangrove', 'kelprock', 'whalebone']) {
    const I = ISL[id]; load(id); let n = 0, worst = 0, at = '';
    root.traverse((o) => {
      if (!o.isInstancedMesh || !PROP.test(o.name)) return;
      o.updateMatrixWorld(true);
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld); m4.decompose(p, q, s);
        if (Math.hypot(p.x - I.x, p.z - I.z) > I.r * 1.6) continue;
        n++; const up = p.y - G(p.x, p.z); if (up > worst) { worst = up; at = `${o.name} at (${f1(p.x)}, ${f1(p.z)})`; }
      }
    });
    ok(`${I.name}: no rock or plant stands more than 2.5 m above the ground`, n > 50 && worst <= 2.5, `${n} props, highest ${f1(worst)} m ${at}`);
    for (let k = 0; k < 40; k++) W.update(k * 0.016, { x: 7000, y: 0, z: 7000 });
  }
}

// ---- 6. Lantern Cays: the bar has ends (the old shape was a strip with no ends: a rectangular bench to the edge of the map) ----
{
  const I = ISL.cays, shp = CAYS.shape(I);
  const at = (u, v) => { const [x, z] = shp.toWorld(u, v); return shp.height(x, z); };
  const west = at(-CAYS.BAR.half - 160, 0), east = at(CAYS.BAR.half + 200, 60);
  ok('Lantern Cays: off the west end of the bar the sea is deep (no shallow strip running on)', west < -12, `${f1(west)} m`);
  ok('Lantern Cays: off the east end, beside the sand tail, the sea is deep', east < -12, `${f1(east)} m`);
  // the drop-off is not the same distance out all along the bar: the 10 m line wanders and the weather side is steeper
  const out = (u, s) => { for (let v = 0; v < 300; v += 2) if (at(u, s * v) < -10) return v; return 300; };
  const lee = [-200, -100, 0, 100, 200].map((u) => out(u, -1)), wea = [-200, -100, 0, 100, 200].map((u) => out(u, 1));
  ok('Lantern Cays: the weather side drops off sooner than the lee', wea.reduce((a, b) => a + b) < lee.reduce((a, b) => a + b), `weather ${wea.join(' ')} / lee ${lee.join(' ')}`);
  ok('Lantern Cays: the 10 m line wanders along the bar (not a straight bench edge)', Math.max(...lee) - Math.min(...lee) >= 6, `lee ${lee.join(' ')}`);
}

console.log(`${checks - fails}/${checks} passed${fails ? `, ${fails} FAILED` : ''}`);
process.exit(fails ? 1 : 0);
