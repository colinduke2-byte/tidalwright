// Pictures of the junk-rigged trader: at the helm, abeam, astern, reefed and at night (plus her bow and her deck).
//   node --import ./tests/zone/on-index.mjs tests/fleet/junk-shots.mjs <out dir> [views, default all] [--up] [--twa=110]
// views: helm, abeam, astern, reefed, night, bow, deck, down (sails lowered), far
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), out = args.find((a) => !a.startsWith('--') && !/^[a-z,0-9]+$/.test(a)) || args[0] || 'p4shots/junk';
const views0 = (args.find((a, i) => i > 0 && /^[a-z,0-9]+$/.test(a)) || 'abeam,helm,astern,reefed,night,bow,deck,down,far').split(','), views = views0[0] === 'helm' ? ['warm', ...views0] : views0;
const UP = args.includes('--up'), TWA = +((args.find((a) => a.startsWith('--twa=')) || '').slice(6) || 105);
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const view of views) {
  const info = await h.ev(async ([view, UP, TWA]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js'), tier = Y.tierOf('junk'), G = RIG[tier];
    const up = {}; if (UP || view === 'night') for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: 'Jade Wind', cloth: 0 });
    tw.weather.force('calm', { instant: true }); tw.state.g.time = (view === 'night' ? 23 : 10.5) * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260);
    const wd = tw.ocean.windAt(0).dir; B.heading = wd + Math.PI - TWA * Math.PI / 180; B.speed = 2.5;
    B.reef = view === 'reefed' ? 2 : 0;
    if (view === 'down') tw.player.setMode('swim');
    tw.advance(view === 'down' ? 9 : 6); tw.state.g.time = (view === 'night' ? 23 : 10.5) * 50; tw.advance(0.3);
    const f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, bx = B.position.x, bz = B.position.z, px = f.z, pz = -f.x, L = G.L, mid = L / 2 - 3.3;
    const at = (a, s, y) => tw.camera.position.set(bx + f.x * a + px * s, y, bz + f.z * a + pz * s), look = (a, s, y) => { tw.camera.lookAt(bx + f.x * a + px * s, y, bz + f.z * a + pz * s); tw.camera.updateMatrixWorld(); };
    const lee = B.debug.st.awa >= 0 ? -1 : 1;   // the side her sails are on
    if (view === 'helm') { at(-12.5, lee * 2.2, 6.2); look(mid, 0, 3.4); }   // close over her stern, as the helm camera sees her
    else if (view === 'abeam' || view === 'reefed' || view === 'down') { at(mid, -lee * 24, 5); look(mid, 0, 4.6); }
    else if (view === 'astern') { at(-17, lee * 7, 6.5); look(mid, 0, 4.2); }
    else if (view === 'night') { at(-13, -lee * 13, 7.5); look(mid, 0, 3.6); }
    else if (view === 'bow') { at(L + 5.5, -lee * 10, 4.2); look(mid + 2, 0, 3.4); }
    else if (view === 'deck') { at(mid - 1, lee * 9, 9.5); look(mid, 0, 1.2); }
    else if (view === 'stern') { at(-7.2, lee * 3.4, 3.4); look(-2.2, 0, 1.3); }
    else if (view === 'far') { at(mid + 30, -lee * 85, 9); look(mid, 0, 5); }
    return { view, tier, reef: B.reef, speed: +B.speed.toFixed(2), awa: +B.debug.st.awa.toFixed(2), hoist: +B.debug.st.hoist.toFixed(2), calls: tw.renderer ? tw.renderer.info.render.calls : null };
  }, [view, UP, TWA]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  if (view === 'warm') continue;
  await h.page.screenshot({ path: `${out}/junk-${view}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
