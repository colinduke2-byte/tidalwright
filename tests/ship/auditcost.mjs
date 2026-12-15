// Draw calls and triangles of the player's boat per tier, near and far: node --import ./tests/zone/on-index.mjs tests/ship/auditcost.mjs
// Counts the visible meshes under the boat's model root (one draw call each in the main pass, again in the shadow pass
// when castShadow) and their triangles, as built (no upgrades) and with every upgrade fitted.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11', { width: 640, height: 360 });
h.page.setDefaultTimeout(600000);
const out = await h.page.evaluate(async () => {
  const tw = window.__tw, { boat, yard, player, advance } = tw; tw.freeze = true; tw.noRender = true;
  const Y = await import('./shipyard.js');
  const res = [];
  for (const T of [0, 1, 2, 3, 4, 5]) for (const full of [false, true]) {
    const up = {}; if (full) for (const u of Y.UP_KEYS) if (Y.partFits(T, u)) up[u] = Y.UPGRADES[u].levels.length;
    yard.preview({ tier: T, owned: [0, 1, 2, 3, 4, 5], up, look: {}, paid: {}, name: full ? 'Sea Otter' : '', cloth: 0 });
    player.setMode('helm'); boat.position.set(160, 0, -260); advance(2);
    const root = boat.debug.model.root;
    for (const far of [false, true]) {
      const st = boat.debug.st, m = boat.debug.model; st.far = far; m.detail.visible = m.burgee.visible = m.ropes.mesh.visible = !far;
      let calls = 0, shadow = 0, tris = 0, names = {};
      root.traverseVisible((o) => { if (!o.isMesh && !o.isLine || !o.layers.mask) return; calls++; if (o.castShadow) shadow++;
        const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count; const dc = g.drawRange && g.drawRange.count !== Infinity ? Math.min(n, g.drawRange.count) : n;
        const t = Math.floor(dc / 3) * (o.isInstancedMesh ? o.count : 1); tris += t; const k = o.name || o.parent?.name || o.type; names[k] = (names[k] || 0) + t; });
      res.push({ T, full, far, calls, shadow, tris, top: Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => k + ':' + v).join(' ') });
    }
  }
  return res;
});
for (const r of out) console.log(`tier ${r.T} ${r.full ? 'full ' : 'plain'} ${r.far ? 'far ' : 'near'}  draws ${r.calls} (+${r.shadow} shadow)  tris ${r.tris}  | ${r.top}`);
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
