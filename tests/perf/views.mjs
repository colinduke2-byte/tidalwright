// Frame budget per typical view (agent P). Repeatable: node tests/perf/views.mjs [label] [--shots] [--detail]
// Loads index.html?play=1 (served from disk through Playwright routing), teleports through window.__tw, advances the
// sim, renders twice and counts the second frame: renderer.info.render (main pass) plus the shadow map pass, which three
// r160 does not include in info (it resets info after the shadow pass), counted by wrapping renderBufferDirect. Also times step() (JS only, no rendering) per view. Writes tests/perf/out/<label>.json and prints a table.
// --detail prints the top objects by triangles per view (main and shadow pass split); --shots saves p3shots/perf/<label>-<view>.png.
import { open, ROOT } from '../zone/harness.mjs';
import { writeFileSync, mkdirSync } from 'fs';
const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--')) || 'now';
const SHOTS = args.includes('--shots'), DETAIL = args.includes('--detail');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const NTOP = Number((args.find((a) => a.startsWith('--n=')) || '--n=14').slice(4));
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  // Per-object accounting: wrap renderBufferDirect and read the triangle counter around each call.
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
  window.__perfAcc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__perfAcc;
    if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles; const r = orig(camera, scene, geometry, material, object, group);
    const names = []; for (let o = object; o && names.length < 3; o = o.parent) if (o.name) names.push(o.name);
    const key = (scene ? 'main ' : 'shadow ') + (names.reverse().join('/') || object.type);
    const e = acc[key] || (acc[key] = [0, 0, 0]); e[0]++; e[1] += info.triangles - t0; if (object.isInstancedMesh) e[2] += object.count;
    return r;
  };
});
const VIEWS = [
  // [name, kind, args]
  ['home-helm', 'helm', { spawn: true }],
  ['home-dock-walk', 'walk', { dock: true }],
  ['home-reef-dive', 'dive', { reef: true, y: -5 }],
  ['mid-sea', 'helm', { x: 3000, z: 1200, lookX: 3000, lookZ: 0 }],
  ['kelp-dive', 'dive', { x: -3924, z: -1640, y: -6, yaw: 0.4 }],
  ['wreck-dive', 'dive', { x: 3224, z: -3244, y: -14, yaw: 1.6 }],
  ['flats-dive', 'dive', { x: 1916, z: 2200, y: -1.2, yaw: 0.5 }],
  ...['atoll', 'volcano', 'mangrove', 'cliffs', 'cays', 'kelprock', 'whalebone'].map((id) => [`${id}-300m`, 'helm', { island: id }]),
].filter((v) => !only || only.split(',').includes(v[0]));
const rows = [];
for (const [name, kind, a0] of VIEWS) {
  const a = { ...a0, detailN: NTOP };
  const r = await h.ev(async ([kind, a]) => {
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player;

    const { ISLANDS } = await import('/atlas.js');
    let x, z, yaw;
    if (a.spawn) { x = W.spawn?.x ?? B.position.x; z = W.spawn?.z ?? B.position.z; yaw = null; }
    else if (a.island) {
      const I = ISLANDS.find((q) => q.id === a.island), dx = -I.x, dz = -I.z, l = Math.hypot(dx, dz) || 1, d = I.r + 300;
      x = I.x + dx / l * d; z = I.z + dz / l * d; yaw = Math.atan2(I.x - x, I.z - z);
    } else if (a.lookX != null) { x = a.x; z = a.z; yaw = Math.atan2(a.lookX - x, a.lookZ - z); }
    else { x = a.x; z = a.z; yaw = a.yaw; }
    if (kind === 'helm') {
      if (x != null) { B.position.set(x, 0, z); if (yaw != null) B.heading = yaw; }
      B.speed = 0; P.setMode('helm');
      tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle();
    } else if (kind === 'walk') {
      const D = W.dock; P.setMode('walk', { x: D.x, z: D.zroot - 8, facing: Math.PI });
      tw.advance(4); tw.cam.reset(Math.PI); tw.cam.settle();
    } else {
      if (a.reef) { x = W.reef.x; z = W.reef.z; yaw = 0.8; }
      B.position.set(x - 4, 0, z); B.speed = 0;
      P.setMode('dive', { x, z, y: a.y ?? undefined, facing: yaw });
      tw.advance(1); tw.cam.reset(yaw); tw.cam.settle();
    }
    tw.advance(kind === 'dive' ? 0.2 : 1);
    // let streaming settle (terrain tiles and islands build inside a per-step time budget) so step() is timed steady.
    // Dive views keep the diver where they are while waiting: freeze the player by re-placing it each second.
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      const px = P.position.x, py = P.position.y, pz = P.position.z, m = P.mode;
      tw.advance(0.5);
      if (kind === 'dive' && m === 'dive') { P.position.set(px, py, pz); }
    }
    tw.advance(0.1);
    const R = tw.renderer, S = tw.scene, C = tw.camera, DETAILN = a.detailN || 14;
    R.render(S, C); window.__perfAcc = {}; R.render(S, C);
    const acc = window.__perfAcc; window.__perfAcc = null;
    const top = Object.entries(acc).sort((p, q) => q[1][1] - p[1][1]).slice(0, DETAILN).map(([k, v]) => `${k}: ${v[0]}c ${Math.round(v[1] / 1000)}k${v[2] ? ` (${v[2]} inst)` : ''}`);
    const pos = [Math.round(P.position.x), Math.round(P.position.y * 10) / 10, Math.round(P.position.z)], mode = P.mode, info = { calls: R.info.render.calls, tris: R.info.render.triangles };
    let shadowCalls = 0, shadowTris = 0;
    for (const [k, v] of Object.entries(acc)) if (k.startsWith('shadow')) { shadowCalls += v[0]; shadowTris += v[1]; }
    // three r160 resets renderer.info AFTER the shadow map pass, so info.render holds the main pass only; add the shadow pass.
    return { calls: info.calls + shadowCalls, tris: info.tris + shadowTris, mainCalls: info.calls, mainTris: info.tris, shadowCalls, shadowTris, mode, pos, top };
  }, [kind, a]);
  // screenshot of exactly the measured state (the frame loop is frozen), then time step(): median of 3 runs of 20 steps
  if (SHOTS) await h.page.screenshot({ path: `${ROOT}p3shots/perf/${label}-${name}.png` });
  r.stepMs = await h.ev(() => {
    const tw = window.__tw, runs = [];
    for (let k = 0; k < 3; k++) { const t0 = performance.now(); tw.advance(20 / 30); runs.push((performance.now() - t0) / 20); }
    return runs.sort((p, q) => p - q)[1];
  });
  rows.push({ name, ...r });
  console.log(`${name.padEnd(16)} ${String(r.tris).padStart(9)} tris ${String(r.calls).padStart(4)} calls (main ${Math.round(r.mainTris / 1000)}k/${r.mainCalls}c, shadow ${Math.round(r.shadowTris / 1000)}k/${r.shadowCalls}c)  step ${r.stepMs.toFixed(2)} ms  ${r.mode} ${r.pos}`);
  if (DETAIL) for (const l of r.top) console.log('     ' + l);
}
mkdirSync(`${ROOT}tests/perf/out`, { recursive: true });
writeFileSync(`${ROOT}tests/perf/out/${label}.json`, JSON.stringify(rows, null, 1));
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
