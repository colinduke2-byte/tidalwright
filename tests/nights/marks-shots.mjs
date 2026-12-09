// Every dive mark from the water, by day, with its island loaded: a screenshot each to look at, and in the browser's own world the
// deck on the rock or its posts on the shore, the landing pool deep enough. Zero console errors.
//   node --import ./tests/zone/on-index.mjs tests/nights/marks-shots.mjs [shots dir] [--only=a,b]
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const SHOTS = (args.find((a) => !a.startsWith('--')) || new URL('../../p7shots/nights/', import.meta.url).pathname).replace(/\/?$/, '/');
mkdirSync(SHOTS, { recursive: true });
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { const tw = window.__tw, st = document.createElement('style'); st.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(st); tw.freeze = true; tw.noRender = true; tw.advance(1); });
const ids = await h.ev(() => window.__tw.cliffdive.marks.map((M) => M.s.id));
for (const id of ids.filter((i) => !only || only.split(',').includes(i))) {
  const r = await h.ev(async (id) => {
    const tw = window.__tw, CD = tw.cliffdive, W = tw.world, G = W.groundAt, B = tw.boat, P = tw.player, mod = await import('/cliffdive.js');
    const M = CD.marks.find((q) => q.s.id === id), s = M.s, k = M.dk, L = M.land;
    // the boat off the landing, out of the way; wait for the island to be built round here
    B.position.set(L.x + k.dx * 14, 0, L.z + k.dz * 14); B.speed = 0; P.setMode('helm'); tw.state.g.time = 11 / 24 * 1200;
    for (let n = 0, calm = 0; n < 120 && calm < 4; n++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); B.position.set(L.x + k.dx * 14, 0, L.z + k.dz * 14); B.speed = 0; }
    M.grp.visible = true;
    let under = 0; for (let u = 0; u <= 1.4; u += 0.2) under = Math.max(under, s.h - G(k.bx + k.dx * u, k.bz + k.dz * u));   // the back of the deck: on the rock, or posts from the shore
    const back = G(k.bx, k.bz), c = CD.conditions ? CD.conditions(M) : null;
    let depth = -G(L.x, L.z); for (let q = 0; q < 6; q++) { const b = q / 6 * Math.PI * 2; depth = Math.min(depth, -G(L.x + Math.sin(b) * 1.2, L.z + Math.cos(b) * 1.2)); }
    // the camera on the water, off to one side of the landing, looking at the deck
    B.position.set(L.x + k.dx * 30 - k.dz * 45, 0, L.z + k.dz * 30 + k.dx * 45);   // (her out of the frame)
    tw.noRender = false; tw.advance(0.05); tw.noRender = true;
    window.__markCam = (above) => { const C = tw.camera, side = above ? 10 + s.h * 0.4 : Math.max(16, s.h * 1.6);
      if (above) C.position.set(L.x + k.dx * side + k.dz * 4, s.h + 14, L.z + k.dz * side - k.dx * 4); else C.position.set(L.x + k.dx * side * 0.8 + k.dz * side * 0.6, 1.8 + s.h * 0.25, L.z + k.dz * side * 0.8 - k.dx * side * 0.6);
      C.lookAt(above ? (k.fx + L.x) / 2 : k.fx, above ? 0 : s.h * 0.5, above ? (k.fz + L.z) / 2 : k.fz); C.updateMatrixWorld(); tw.renderer.render(tw.scene, C); };
    window.__markCam(false);
    return { id, kind: s.kind, h: s.h, under: +under.toFixed(1), back: +back.toFixed(1), depth: +depth.toFixed(1), need: mod.needDepth(s.h), foot: +G(s.foot.x, s.foot.z).toFixed(1) };
  }, id);
  await h.page.screenshot({ path: SHOTS + 'mark-' + id + '.png', timeout: 120000 }); console.log('shot', SHOTS + 'mark-' + id + '.png');
  await h.ev(() => window.__markCam(true)); await h.page.screenshot({ path: SHOTS + 'mark-' + id + '-above.png', timeout: 120000 }); console.log('shot', SHOTS + 'mark-' + id + '-above.png');
  ok(`${id}: ${r.kind === 'cliff' ? 'the deck sits on the rock (at most 2.5 m over it)' : 'its posts stand on the shore'}, the pool below deep enough, a dry foot`,
    (r.kind === 'cliff' ? r.under <= 2.5 : r.back > -0.5) && r.depth >= r.need && r.foot > 0.2, JSON.stringify(r));
}
ok('no console errors', h.errors.length === 0, h.errors.join(' | '));
await h.close();
console.log(fails ? fails + ' FAILED' : 'marks: all checks passed');
process.exitCode = fails ? 1 : 0;
