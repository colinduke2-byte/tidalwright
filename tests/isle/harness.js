// Agent B test hooks for index-isle.html (a copy of index.html with every islands/<kind>.js passed to createWorld).
// __tw.isle.go(kind, dist, ang)   put the boat dist metres from the island centre at bearing ang, then step the sim until
//                                 the island has streamed in; returns streaming stats
// __tw.isle.measure(kind)         build the island once more on its own, timing every chunk (not added to the scene)
// __tw.isle.look(x, y, z, tx, ty, tz), walkAt(x, z, facing), res(kind), I(kind)
import * as THREE from 'three';
import { ISLANDS } from '../../atlas.js';
import * as shore from '../../shore.js';
import { makeToonMaterial } from '../../shared.js';
import { mulberry } from '../../islands/common.js';

export function isleTools(tw, kinds) {
  const world = tw.world;
  const I = (k) => ISLANDS.find((i) => i.id === k || i.kind === k);
  const entry = (k) => world._islands?.list.find((E) => E.I.id === I(k).id);
  const api = {
    I, entry,
    res: (k) => entry(k)?.res,
    look(x, y, z, tx, ty, tz) { tw.camera.position.set(x, y, z); tw.camera.lookAt(tx, ty, tz); tw.camera.updateMatrixWorld(); },
    walkAt(x, z, facing = 0) { tw.player.setMode('walk', { x, z, facing }); return world.walkHeight(x, z); },
    boatAt(k, dist, ang) { const J = I(k), x = J.x + Math.sin(ang) * dist, z = J.z + Math.cos(ang) * dist; tw.boat.position.set(x, 0, z); tw.boat.heading = ang + Math.PI; tw.boat.speed = 0; tw.player.setMode('helm'); return { x, z }; },
    settle(k, maxSec = 20) { // step until the island is loaded and the terrain tiles are idle
      const was = tw.freeze; tw.freeze = true; let s = 0;
      for (; s < maxSec; s += 0.5) { tw.advance(0.5); const E = entry(k); if ((!E || E.state === 'loaded' || E.state === 'failed') && !(world.stats.tiles?.queued > 0)) break; }
      tw.freeze = was; return s;
    },
    go(k, dist, ang) { const p = api.boatAt(k, dist, ang); const sec = api.settle(k); return { ...p, sec, state: entry(k)?.state, islands: { ...world.stats.islands }, tiles: world.stats.tiles }; },
    measure(k) {
      const J = I(k), mod = kinds[J.kind]; if (!mod) return null;
      const out = { slow: [] };
      if (mod.shape) {
        let t0 = performance.now(); const shp = mod.shape(J); out.shapeMs = performance.now() - t0;
        t0 = performance.now(); let acc = 0; for (let i = 0; i < 40000; i++) acc += shp.height(J.x + (i % 200) * 4 - 400, J.z + ((i / 200) | 0) * 4 - 400) ?? 0;
        out.heightUs = (performance.now() - t0) / 40000 * 1000;
      }
      const ctx = { groundAt: world.groundAt, makeToonMaterial, THREE, rng: mulberry(J.seed * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 } };
      const t0 = performance.now(); const it = mod.build(J, ctx); let res, worst = 0, chunks = 0, lab = 'start';
      if (it && typeof it.next === 'function') {
        for (;;) { const c0 = performance.now(), r = it.next(), c = performance.now() - c0; worst = Math.max(worst, c); chunks++; if (c > 8) out.slow.push(lab + '>' + (r.done ? 'end' : r.value) + ':' + c.toFixed(1)); if (!r.done && r.value) lab = r.value; if (r.done) { res = r.value; break; } }
      } else res = it;
      out.buildMs = performance.now() - t0; out.worstChunkMs = worst; out.chunks = chunks;
      out.near = shore.stats(res.group); out.far = res.far ? shore.stats(res.far) : null;
      if (mod.buildFar) { const f0 = performance.now(), F = mod.buildFar(J, ctx); out.buildFarMs = performance.now() - f0; out.buildFar = shore.stats(F.group || F); shore.disposeTree(F.group || F); }
      const brk = {}; res.group.traverse((o) => { if (o.isMesh) { const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); brk[o.name] = Math.round(n) + (o.isInstancedMesh ? '/' + o.count : ''); } });
      out.brk = brk; out.obstacles = res.obstacles.length; out.boxes = res.boxes.length; out.walk = res.walk.length; out.docks = res.docks; out.landmarks = res.landmarks.map((l) => l.name);
      res.dispose(); return out;
    },
  };
  return api;
}
