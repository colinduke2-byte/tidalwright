// Screenshots of flags.js on all twelve boats: the transom carving, the bow scrolls and the gilt cove line, the sail emblem
// and number under sail (from both sides), and the boat dressed overall at anchor. Every part that fits is fitted.
//   node --import ./tests/zone/on-index.mjs tests/flags/flags-shots.mjs [outDir] [tiers] [views]   ->  outDir (default p8shots/flags/)
// views: port,stbd,transom,bow,dressed (default all). Prints what flags.js left off and why, and any console errors.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = (process.argv[2] || ROOT + 'p8shots/flags').replace(/\/?$/, '/'), tiers = (process.argv[3] || '0,1,2,3,4,5,6,7,8,9,10,11').split(',').map(Number);
const views = (process.argv[4] || 'port,stbd,transom,bow,dressed').split(',');
mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const tier of tiers) for (const view of views) {
  const info = await h.ev(async ([tier, view]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js'), G = RIG[tier];
    const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: '', cloth: 0 });
    tw.yard.own.giveAll({ board: 1, letters: 1, bows: 1 });
    tw.yard.flags.giveAll({ carving: 2, scrolls: 1, gilt: 2, emblem: 1 + (tier % 6), number: 1, embcol: tier % 6, signal: 1 });
    const dressed = view === 'dressed';
    tw.weather.force(dressed ? 'calm' : 'breezy', { instant: true }); tw.state.g.time = 11 * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.heading = 2.2; B.speed = dressed ? 0 : 4;
    if (dressed) { B.restoreRig({ anchor: 1 }); for (let i = 0; i < 10; i++) { B.debug.st.hoist = 0; tw.advance(0.5); } }
    else { B.restoreRig({ anchor: 0 }); B.reef = 0; tw.advance(6); }
    tw.state.g.time = 11 * 50; tw.advance(0.3);
    const f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, px = f.z, pz = -f.x, bx = B.position.x, bz = B.position.z, L = G.L || 7, mid = G.cz || 0, k = L / 7;
    const at = (fw, side, y) => [bx + f.x * fw + px * side, y, bz + f.z * fw + pz * side];
    const look = (p, q, fov = 40) => { tw.camera.fov = fov; tw.camera.updateProjectionMatrix(); tw.camera.position.set(...p); tw.camera.lookAt(...q); tw.camera.updateMatrixWorld(); B.viewFade(tw.camera.position, null, false, 0.016); };
    const stern = (G.deck && G.deck.rail ? G.deck.rail[0][0] : -3.3), bow = G.bow ?? 3.7;
    if (view === 'port') look(at(mid, 14 * k, 4 * k), at(mid, 0, 4.4 * k), 50);
    else if (view === 'stbd') look(at(mid, -14 * k, 4 * k), at(mid, 0, 4.4 * k), 50);
    else if (view === 'transom') look(at(stern - 3.4, 0.9, 1.4), at(stern, 0, 0.6), 34);
    else if (view === 'bow') look(at(bow + 1.0, 2.4, 1.2), at(bow - 0.7, 0, 0.8), 36);
    else look(at(mid, 18 * k, 5 * k), at(mid, 0, 4 * k), 55);
    const F = tw.yard.flags;
    return { tier, view, id: Y.TIERS[tier].id, why: F.debug.why.slice(-6), badge: F.debug.badge && Object.values(F.debug.badge).map((v) => +v.toFixed(2)), emblem: F.debug.emblemOn, signal: !!(F.signal && F.signal.visible), burgee: +B.debug.model.burgee.scale.x.toFixed(2) };
  }, [tier, view]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${OUT}t${tier}-${info.id}-${view}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
