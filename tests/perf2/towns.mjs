// What the town views cost, all round: calls and triangles of every pass (scene, shadow, mirror, far shadow) at places of the three towns, turned
// through the compass, in node on a mock card with Ultra saved. Prints each place's dearest turns; --out keeps every mesh of every view.
//   node --expose-gc --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/perf2/towns.mjs [--places=square,quay] [--turns=8] [--hour=11] [--out=f.json] [--top=20] [--check]   (--check: exit 1 over 384 calls or 1.56 million triangles less 5 %)
import { writeFileSync } from 'fs';
import { openPage } from '../hitch/page.mjs';
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d, HOUR = +arg('hour', 11), TURNS = +arg('turns', 8), TOP = +arg('top', 20);
const ultra = { 'tidewright.graphics.v1': JSON.stringify({ preset: 'ultra', scale: 1, shadows: true, shadowSize: 4096, reflections: true, farShadows: true, antialias: true, fps: false }) };
const page = await openPage({ query: `play=1&hour=${HOUR}&prewarm=1&wx=calm`, storage: ultra }), { tw } = page, W = tw.world, B = tw.boat, P = tw.player, R = tw.renderer;
const L = tw.town.layout || tw.town.computeLayout(), T = {};
for (const k of ['square', 'quayRoot', 'quayEnd', 'lane', 'head', 'tavern', 'school', 'market']) if (L.spots[k]) T[k] = L.spots[k];
for (const k of ['tavern', 'chandlery', 'museum', 'school']) if (L.B[k]) T['in-' + k] = L.B[k];
{ const RA = await import('../../regions/coral/islands/ringatoll.js'), V = await import('../../regions/coral/village.js'), { FAR_ISLANDS } = await import('../../oneworld.js'), RW = FAR_ISLANDS.find((I) => I.kind === 'ringatoll'), p = V.villagePlan(RW, RA.shape(RW).height); T.brightwater = p.centre; T['in-meeting'] = p.meeting; T['bw-jetty'] = p.jetty.end; }
{ const N = (await import('../../regions/north/town.js')).ravenhithe(); T.ravenhithe = N.centre; T['in-hall'] = N.hall; }
let acc = null; const key = (cam, o) => { const rt = R.getRenderTarget(); return (cam.isOrthographicCamera ? (rt && rt.width < 3000 ? 'far ' : 'shadow ') : cam !== tw.camera ? 'mirror ' : 'scene ') + ((o.name === 'land-block' ? '' : o.name) || o.parent?.name || o.parent?.parent?.name || o.type) + (o.userData.area ? ':' + o.userData.area : ''); };
{ const f = R.renderBufferDirect.bind(R), I = R.info.render; R.renderBufferDirect = (cam, sc, g, mat, o, gr) => { const i0 = I.triangles, c0 = I.calls; f(cam, sc, g, mat, o, gr); if (acc) { const e = acc[key(cam, o)] ||= [0, 0]; e[0] += I.calls - c0; e[1] += I.triangles - i0; } }; }
const out = {}; let bad = 0;
for (const name of arg('places', Object.keys(T).join()).split(',')) {
  const s = T[name]; if (!s) { console.log('no place', name, Object.keys(T).join()); continue; }
  let yaw = 0; const put = () => { B.position.set(s.x + 70, 0, s.z + 70); B.speed = 0; P.setMode('walk', { x: s.x, z: s.z, facing: yaw }); tw.cam.reset(yaw, 0.12); };
  tw.state.g.time = HOUR * 50; tw.weather.force('calm', { instant: true }); tw.encounters?.stop?.();
  for (let i = 0; i < +arg('frames', 1000); i++) { if (i % 60 === 0) put(); page.frame(33); if (i % 4 === 3) await page.settle(); }
  tw.state.g.time = HOUR * 50; const rows = [];
  for (let t = 0; t < TURNS; t++) { yaw = t * 2 * Math.PI / TURNS; put(); for (let i = 0; i < 12; i++) { page.frame(33); if (i % 4 === 3) await page.settle(); }
    // (the far shadow map is drawn every few frames: take the dearest of eight)
    let best = null; for (let i = 0; i < 8; i++) { acc = {}; page.frame(33); let c = 0, n = 0; for (const e of Object.values(acc)) { c += e[0]; n += e[1]; } if (!best || n > best.n) best = { c, n, t, A: acc }; acc = null; } rows.push(best); out[name + '@' + t] = best.A; }
  rows.sort((a, b) => b.n - a.n); const w = rows[0]; if (w.n > 1.56e6 * 0.95 || Math.max(...rows.map((r) => r.c)) > 365) bad++;
  console.log(`\n${name} built ${!!tw.town.built} mode ${P.mode}: ${rows.map((r) => `${r.t}: ${r.c}/${(r.n / 1000).toFixed(0)}k`).join('  ')}`);
  const pass = {}; for (const [k, e] of Object.entries(w.A)) { const p = pass[k.split(' ')[0]] ||= [0, 0]; p[0] += e[0]; p[1] += e[1]; } console.log(Object.entries(pass).map(([k, e]) => `${k} ${e[0]}/${(e[1] / 1000).toFixed(0)}k`).join('  '));
  for (const [k, e] of Object.entries(w.A).sort((a, b) => b[1][1] - a[1][1]).slice(0, TOP)) console.log(String(e[1]).padStart(9), String(e[0]).padStart(4), k);
}
if (arg('out', '')) writeFileSync(arg('out'), JSON.stringify(out)); process.exit(args.includes('--check') && bad ? 1 : 0);
