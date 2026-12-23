// Which meshes the triangles of a view are, pass by pass (scene, shadow, mirror, far shadow), in node on a mock card: to compare two trees.
//   node --expose-gc --import ./tests/zone/on-index.mjs tests/perf2/meshes.mjs <view>[,<view>] [--out=file.json] [--frames=900]
import { writeFileSync } from 'fs';
import { openPage } from '../hitch/page.mjs';
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const V = {
  'mid-sea': ['helm', { x: 3000, z: 1200, lookX: 3000, lookZ: 0 }],
  'emberpeak-summit': ['walk', { island: 'volcano', summit: true }],
  'gullhaven-quay': ['walk', { town: 'quayRoot' }],
  'gullhaven-harbour': ['helm', { town: 'quayEnd', off: 70 }],
  'cliffs-300m': ['helm', { island: 'cliffs' }], 'whalebone-300m': ['helm', { island: 'whalebone' }],
  'home-beach': ['walk', { home: 'beach' }], 'home-dock': ['walk', { home: 'dock' }],
  'pale-basin': ['helm', { x: 2101, z: -1152, lookX: 2085, lookZ: -1170 }],
  'black-seam': ['dive', { x: -2916.8, z: 1406.2, y: -0.8, yaw: 3.1 }],
};
Object.assign(V, JSON.parse(arg('views', '{}')));
const page = await openPage({ query: `play=1&hour=11&prewarm=1&wx=calm`, width: 1280, height: 720 }), { tw } = page, W = tw.world, B = tw.boat, P = tw.player;
const { ISLANDS } = await import('../../atlas.js');
const R = tw.renderer; let acc = null, pass = 'scene';
{ const f = R.renderBufferDirect.bind(R); R.renderBufferDirect = (cam, sc, g, mat, o, gr) => { const i0 = R.info.render.triangles, c0 = R.info.render.calls; f(cam, sc, g, mat, o, gr);
  if (acc && args.includes('--tiles') && o.name === 'tile' && cam === tw.camera) { const b = g.boundingBox || (g.computeBoundingBox(), g.boundingBox), e = cam.matrixWorld.elements; (globalThis.TL ||= []).push([Math.round(b.max.x - b.min.x), Math.round(Math.hypot((b.min.x + b.max.x) / 2 + o.position.x - e[12], (b.min.z + b.max.z) / 2 + o.position.z - e[14])), Math.round(b.min.y), Math.round(b.max.y), R.info.render.triangles - i0]); }
  if (acc) { const rt = R.getRenderTarget(), p = cam.isOrthographicCamera ? (rt && rt.width < 3000 ? 'far ' : 'shadow ') : cam !== tw.camera ? 'mirror ' : '', k = p + ((o.name === 'land-block' ? '' : o.name) || o.parent?.name || o.parent?.parent?.name || o.type), e = acc[k] ||= [0, 0]; e[0] += R.info.render.calls - c0; e[1] += R.info.render.triangles - i0; } }; }
const out = {};
for (const v of args[0].split(',')) {
  const [kind, a] = V[v]; let x, z, yaw;
  tw.state.g.time = 11 / 24 * 1200; tw.weather.force('calm', { instant: true }); tw.encounters?.stop?.();
  if (a.town) { const L = tw.town.layout || tw.town.computeLayout(), q = L.spots[a.town], r = L.spots.quayRoot, dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz) || 1, o = a.off || 0; x = q.x + dx / l * o; z = q.z + dz / l * o; yaw = o ? Math.atan2(-dx, -dz) : Math.atan2(L.ax, L.az) + 2.4; }
  else if (a.summit) { const I = ISLANDS.find((q) => q.id === a.island); let b = -1; for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) { const h = W.groundAt(I.x + i * I.r / 40, I.z + j * I.r / 40); if (h > b) { b = h; x = I.x + i * I.r / 40; z = I.z + j * I.r / 40; } } yaw = Math.atan2(-x, -z); }
  else if (a.island) { const I = ISLANDS.find((q) => q.id === a.island), l = Math.hypot(I.x, I.z) || 1, d = I.r + 300; x = I.x - I.x / l * d; z = I.z - I.z / l * d; yaw = Math.atan2(I.x - x, I.z - z); }
  else if (a.home) { const D = W.dock; x = D.x; z = D.zroot - 8; yaw = Math.PI; if (a.home === 'beach') { x += 60; z -= 6; yaw = 2.2; } }
  else { x = a.x; z = a.z; yaw = a.yaw ?? Math.atan2(a.lookX - x, a.lookZ - z); }
  const place = () => { if (kind === 'helm') { B.position.set(x, 0, z); B.heading = yaw; B.speed = 0; if (P.mode !== 'helm') P.setMode('helm'); } else if (kind === 'walk') { B.position.set(x + 40, 0, z + 40); P.setMode('walk', { x, z, facing: yaw }); } else { B.position.set(x - 4, 0, z); P.setMode('dive', { x, z, y: a.y, facing: yaw }); } tw.cam.reset(yaw); };
  place(); for (let i = 0, n = +arg('frames', 900); i < n; i++) { if (i % 60 === 0) place(); page.frame(33); if (i % 4 === 3) await page.settle(); }
  place(); page.frame(33); acc = {}; page.frame(33); const A = acc; acc = null;
  out[v] = A; let t = 0, c = 0; for (const e of Object.values(A)) { c += e[0]; t += e[1]; } const m = R.info.memory, g = new Set(); let by = 0; tw.scene.traverse((o) => { if (o.geometry && !g.has(o.geometry)) { g.add(o.geometry); for (const q of [...Object.values(o.geometry.attributes), o.geometry.index]) if (q?.array && !g.has(q.array.buffer)) { g.add(q.array.buffer); const z = q.array.buffer.byteLength, k = 'MEM ' + (o.name || o.parent?.name || o.parent?.parent?.name || o.type); by += z; if (args.includes('--mem')) { const e = A[k] ||= [0, 0]; e[0]++; e[1] += z >> 10; } } } });
  console.log(v, 'calls', c, 'tris', t, 'geometries', m.geometries, 'MB', (by / 1048576).toFixed(0));
}
if (globalThis.TL) console.log(TL.sort((a, b) => a[1] - b[1]).map((q) => q.join('/')).join('  '));
if (arg('out', '')) writeFileSync(arg('out'), JSON.stringify(out)); process.exit(0);
