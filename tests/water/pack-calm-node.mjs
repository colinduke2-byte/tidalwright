// The pack ice stills the sea it lies in, drawn and felt alike (ice.js calmAt, wavefield.js setQuiet), and is solid for a swimmer. Node only:
//   node --import ./tests/zone/on-index.mjs tests/water/pack-calm-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createWaveField } = await import('../../wavefield.js');
const { createField } = await import('../../terrain.js');
const { installIce } = await import('../../ice.js');
const { default: P } = await import('../../regions/north/region.js');
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); };
const land = createField({ kinds: { fjordland: await P.kinds.fjordland(), skerries: await P.kinds.skerries() }, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false });
const waves = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ dx: Math.cos(0.8), dz: Math.sin(0.8), k: 0.1 * (i + 1) }));
const F = createWaveField({ waves, islands: () => [] }); F.attach({ groundAt: land.groundAt });
const player = { position: new THREE.Vector3(), say() {} }, state = { g: { day: 3, time: 500 }, paused: false };
const ice = installIce({ pkg: P, state, player, clock: { t: 0 }, ocean: { field: F, heightAt: () => 0 } }), PK = ice.pack && ice.pack.plan; ok('the pack is there', !!PK && !!F.quiet);
const at = (s, u) => { const q = PK.F.at(s, u); return [q.x, q.z]; };
{ const s0 = PK.edgeS(0), look = (s, u = 0) => { const [x, z] = at(s, u); F.update({ x, z }, true); return Array.from(F.at(x, z)); };
  const out = look(s0 - 300), inn = look(s0 + 500), lead = look(s0 + 500, PK.leadU(s0 + 500)), edge = look(s0 + 90);
  ok('open water below it is untouched', out[3] === 1 && out[7] === 1 && out[8] === 1);
  ok('inside, the short waves are gone and the swell is low, in the lead too', inn[8] < 0.12 && inn[7] < 0.25 && inn[3] < 0.45 && inn[3] > 0.2 && lead[8] < 0.12, inn.slice(3, 9).map((v) => v.toFixed(2)).join(' '));
  ok('it comes on by degrees at the edge', edge[3] > inn[3] + 0.1 && edge[3] < 0.98, edge[3].toFixed(2)); }
{ const pl = await (async () => { const g = PK.gen(); let r; do r = g.next(); while (!r.done); return r.value; })(), t = (state.g.day - 1) * 1200 + state.g.time; ok('floes are thrown', pl.floes.length > 50);
  const [x, z] = at(PK.edgeS(0) + 300, 60); player.position.set(x, -0.1, z); ok('a swimmer has the hook', typeof player.collideIce === 'function'); }
{ for (let i = 0; i < 5; i++) ice.update(0.05); const all = ice.obstacles(null, 1e9), o = all.find((q) => q.id.startsWith('berg')); ok('there is a berg to swim into', !!o, `${all.length} circles`);
  if (o) { const p = new THREE.Vector3(o.x + o.r * 0.4, -0.1, o.z); let n = 0, step = 0; for (; n < 2000; n++) { const x = p.x, z = p.z; if (!player.collideIce(p, 0.4)) break; step = Math.max(step, Math.hypot(p.x - x, p.z - z)); }
    ok('a swimmer in the ice is eased out of it, never thrown', n > 0 && n < 2000 && step < 0.7 && ice.obstacles(null, 1e9).every((q) => Math.hypot(q.x - p.x, q.z - p.z) > q.r + 0.39), `${n} steps, longest ${step.toFixed(2)} m`);
    p.set(o.x, -8, o.z); ok('a diver deep under it is left alone', !player.collideIce(p, 0.4)); } }
ice.dispose(); ok('and leaves nothing behind', F.quiet === null && player.collideIce === null);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
