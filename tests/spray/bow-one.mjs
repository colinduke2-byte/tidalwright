// One bow spray: the player's bow must have one source of drops, at every speed and boat (a catamaran's two bows too). Screenshots
// of the bow from the side at three speeds for several boats, with counts of live drops per source ahead of her middle and within
// 14 m of her (ocean.js tw-spray, the bow's; spray.js tw-spray-fx, which throws only her wake). The wind is held at 7 m/s, under
// the 8.8 m/s where ocean.js starts tearing spume off the bow wave (a different thing, wind-blown, not a second bow spray).
//   node --import ./tests/zone/on-index.mjs tests/spray/bow-one.mjs [label] [--dir=path] [--only=a,b]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const DIR = (args.find((a) => a.startsWith('--dir=')) || '--dir=' + ROOT + 'p7shots/spray-bow').slice(6);
mkdirSync(DIR, { recursive: true });
const BOATS = [['smack', [6, 2.4, 5.5]], ['sloop', [4.2, 1.6, 3.6]], ['cutter', [5, 2, 4.5]], ['classic', [7, 2.8, 7]], ['catamaran', [7, 2.6, 6]]].filter((b) => !only || only.split(',').includes(b[0]));
const SPEEDS = [3, 5.5, 8];   // (the dinghy is left out: with ?yard=dinghy the camera does not find her, as tests/spray/shots.mjs says)
let fails = 0, h = null;
const ok = (c, m) => { if (!c) { fails++; console.log('  FAIL', m); } };
for (const [id, cam] of BOATS) {
  if (h) await h.close();
  h = await open('index.html', `play=1&hour=11&yard=${id}`, { width: 960, height: 540 });
  await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
  for (const v of SPEEDS) {
    const info = await h.ev(async ([v, cam]) => {
      const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world, x = 900, z = 900, hd = 0.05;
      tw.weather.force('breezy', { instant: true }); tw.state.g.time = 11 / 24 * 1200; tw.clock.t = 100;
      P.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0; tw.advance(0.2);
      for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0; }
      const old = B.debug.spray.mesh, fx = tw.ocean.sprayFx.drops, fxs = tw.ocean.sprayFx;
      // live drops of each source within `r` of the stem (boat frame: +z ahead)
      const fz = Math.cos(hd), fxx = Math.sin(hd);
      const stemNear = (m) => { const g = m.geometry, A = g.attributes.aA.array, K = g.attributes.aC ? g.attributes.aC.array : null; let n = 0; const bp = B.position;   // (mist, kind 1, is not drops)
        for (let i = 0; i < g.instanceCount; i++) { if (K && K[i * 2 + 1] > 0.5) continue; const dx = A[i * 4] - bp.x, dz = A[i * 4 + 2] - bp.z, along = dx * fxx + dz * fz; if (along > 0.2 && dx * dx + dz * dz < 196) n++; } return n; };
      let old_ = 0, fx_ = 0;
      for (let k = 0; k < 24; k++) { tw.ocean.setWeather({ windSpeed: 7 }); B.speed = v; B.heading = hd; tw.advance(0.25); old_ += stemNear(old); fx_ += stemNear(fx); }
      const C = tw.camera, bp = B.position, sx = Math.cos(hd), sz = -Math.sin(hd), [side, up, ahead] = cam;
      C.position.set(bp.x + sx * side + fxx * ahead * 0.6, up, bp.z + sz * side + fz * ahead * 0.6); C.lookAt(bp.x + fxx * ahead, 0.3, bp.z + fz * ahead); C.updateMatrixWorld();
      return { speed: +B.speed.toFixed(1), oldBowDrops: old_, fxBowDrops: fx_ };
    }, [v, cam]);
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const f = `${DIR}/${id}-${v}-${label}.png`; await h.page.screenshot({ path: f });
    const both = info.oldBowDrops > 0 && info.fxBowDrops > 0;
    console.log(id, v, JSON.stringify(info), both ? 'TWO SOURCES' : 'one source', f);
    ok(!both, `${id} at ${v} m/s: one bow source (old ${info.oldBowDrops}, spray.js ${info.fxBowDrops})`);
    ok(v < 5 || info.oldBowDrops + info.fxBowDrops > 0, `${id} at ${v} m/s: the bow throws spray`);
  }
}
if (h) { ok(h.errors.length === 0, 'no console errors: ' + h.errors.join(' | ')); await h.close(); }
console.log(fails ? fails + ' FAILED' : 'bow spray: one source at every speed and boat');
process.exitCode = fails ? 1 : 0;
