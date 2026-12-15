// Lists every visible mesh under the player's boat (and the ladder) for one tier at the default helm camera:
//   node --import ./tests/zone/on-index.mjs tests/ship/rigdraws.mjs <tier> [full]
// One line per mesh: name/parent, triangles, castShadow, whether the water mirror draws it. Then the totals.
import { open } from '../zone/harness.mjs';
const tier = +(process.argv[2] || 3), full = process.argv.includes('full');
const h = await open('index.html', 'play=1&hour=11', { width: 640, height: 360 });
h.page.setDefaultTimeout(600000);
const out = await h.page.evaluate(async ([T, full]) => {
  const tw = window.__tw, { boat, yard, player, advance, camera } = tw; tw.freeze = true;
  const Y = await import('./shipyard.js'), { LAYER } = await import('./shared.js').catch(() => ({}));
  const up = {}; if (full) for (const u of Y.UP_KEYS) if (Y.partFits(T, u)) up[u] = Y.UPGRADES[u].levels.length;
  yard.preview({ tier: T, owned: [0, 1, 2, 3, 4, 5], up, look: {}, paid: {}, name: full ? 'Sea Otter' : '', cloth: 0 });
  player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0; advance(4);
  tw.cam.reset(boat.heading); tw.cam.settle(); advance(2);
  const d = camera.position.distanceTo(boat.position);
  const rows = []; let calls = 0, shadow = 0, tris = 0;
  boat.group.traverseVisible((o) => { if (!o.isMesh || !o.layers.mask) return; const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count;
    const dc = g.drawRange && g.drawRange.count !== Infinity ? Math.min(n, g.drawRange.count) : n, t = Math.floor(dc / 3) * (o.isInstancedMesh ? o.count : 1);
    calls++; if (o.castShadow) shadow++; tris += t;
    rows.push(`${(o.name || '-') + ' < ' + (o.parent?.name || o.parent?.type)}  ${t}  ${o.castShadow ? 'shadow' : ''}`); });
  return { d: d.toFixed(0), far: boat.debug.st.far, calls, shadow, tris, rows };
}, [tier, full]);
console.log(`tier ${tier}${full ? ' full' : ''}: camera ${out.d} m, far ${out.far}, ${out.calls} meshes (${out.shadow} cast shadows), ${out.tris} tris`);
for (const r of out.rows) console.log('  ' + r);
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
