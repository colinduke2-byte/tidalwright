// Sea caves and lagoons (Phase 8, caves): what else stands near a place, in the running game. Prints numbers only.
//   node --import ./tests/zone/on-index.mjs tests/caves/features.mjs x,z[,r] [x,z[,r] ...]
// Lists every known feature within r m (default 160): E points (state.interactables), cliff-dive marks, outposts, carvings,
// the Gullhaven arches, cave and lookout, nest sites. Used to keep the caves and lagoons clear of what was already there.
import { open } from '../zone/harness.mjs';
const pts = process.argv.slice(2).map((s) => s.split(',').map(Number));
const T = await open('index.html', 'play=1');
await T.page.waitForTimeout(1500);
const res = await T.ev(async (pts) => {
  const tw = __tw, F = [];
  const add = (kind, name, x, z) => { if (Number.isFinite(x) && Number.isFinite(z)) F.push({ kind, name, x, z }); };
  for (const it of tw.state.interactables || []) add('E', it.id || it.label, it.x, it.z);
  for (const s of tw.cliffdive?.spots || []) add('dive', s.id || s.s?.id, s.x ?? s.s?.x, s.z ?? s.s?.z);
  for (const s of tw.outposts?.sites || []) add('outpost', s.id, s.x, s.z);
  try { for (const s of tw.carvings.sites()) add('carving', s.id, s.x, s.z); } catch (e) {}
  const G = tw.isle?.gull?.plan; if (G) { for (const A of G.arches) add('arch', A.id, A.x, A.z); add('tidegate', 'cave', G.cave.x, G.cave.z); if (G.look) add('lookout', 'look', G.look.x, G.look.z); }
  try { const N = await import('./nestclimb.js'); for (const S of N.NESTS.sites) add('nest', S.id, S.nest.x, S.nest.z); } catch (e) {}
  for (const p of tw.isle?.places || []) add('place', p.id, p.x, p.z);
  for (const p of tw.discoveries?.places || []) add('discovery', p.id, p.x, p.z);
  const out = [];
  for (const [x, z, r = 160] of pts) {
    const near = F.map((f) => ({ ...f, d: Math.round(Math.hypot(f.x - x, f.z - z)) })).filter((f) => f.d < r).sort((a, b) => a.d - b.d);
    out.push({ x, z, ground: +tw.world.groundAt(x, z).toFixed(2), near });
  }
  return out;
}, pts);
for (const r of res) { console.log(`(${r.x}, ${r.z}) ground ${r.ground}`); for (const f of r.near) console.log(`   ${f.d} m  ${f.kind} ${f.name} (${f.x.toFixed(0)}, ${f.z.toFixed(0)})`); }
console.log('console errors:', T.errors.length, T.errors.slice(0, 3).join(' | '));
await T.close();
