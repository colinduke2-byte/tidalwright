// Night shots of the boats, each from her port quarter at 23:00 with every part fitted (lanterns, deck lamps), and what the
// shared lamp slots hold at that moment (SHARED.lampPos / lampCol: slot 0 the stern lantern, 5 the shipyard's lanterns or
// the deck lamps).
//   node --import ./tests/zone/on-index.mjs tests/fleet/shots.mjs <out dir> [tiers, default 1,3,6,7,8] [label] [quarter|near|helm|deck]
// (near: close over her stern; helm: the game's helm camera.)
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = process.argv[2] || 'p4shots/fleet', tiers = (process.argv[3] || '1,3,6,7,8').split(',').map(Number), label = process.argv[4] || 'now', view = process.argv[5] || 'quarter';
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
// TW_LOOKS=1: every deck look as well (rail lamps, cabin glow); TW_NOUP=1: no shipyard parts (no deck lanterns)
// TW_HOUR: another hour than 23
await h.ev(([l, n, hr]) => { window.__looks = l; window.__noUp = n; window.__hour = hr; }, [!!process.env.TW_LOOKS, !!process.env.TW_NOUP, +(process.env.TW_HOUR || 23)]);
for (const tier of tiers) {
  const info = await h.ev(async ([tier, view]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { SHARED } = await import('/shared.js'), { RIG } = await import('/ship.js');
    const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    if (window.__noUp) for (const k in up) delete up[k];
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: '', cloth: 0 });
    if (window.__looks) tw.yard.looks.giveAll({ deck: 1, rail: 3, fittings: 1, hatch: 3, covers: 1, lantern: 3, string: 1, glow: 1 });
    tw.weather.force('calm', { instant: true }); tw.state.g.time = window.__hour * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.heading = 2.2; B.speed = 0; tw.advance(2); tw.state.g.time = window.__hour * 50; tw.advance(0.5);
    const G = RIG[tier], f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, bx = B.position.x, bz = B.position.z, d = 6 + G.L * 0.9;
    // from aft on her quarter, a little above the deck
    const px = f.z, pz = -f.x;
    if (view === 'deck') {   // standing aft on her port side deck, looking forward along the house
      tw.camera.position.set(bx - f.x * 3.2 + px * 2.4, 2.5, bz - f.z * 3.2 + pz * 2.4);
      tw.camera.lookAt(bx + f.x * 1.2 + px * 0.9, 0.9, bz + f.z * 1.2 + pz * 0.9); tw.camera.updateMatrixWorld(); }
    else if (view === 'helm') { tw.cam.reset(B.heading + 0.35); tw.cam.settle(); tw.advance(0.5); }
    else if (view === 'near') {   // close over her stern, as the helm camera sees her
      tw.camera.position.set(bx + f.x * -7.5 - px * 2.5, 3.6, bz + f.z * -7.5 - pz * 2.5);
      tw.camera.lookAt(bx + f.x * 3, 1.0, bz + f.z * 3); tw.camera.updateMatrixWorld(); }
    else { tw.camera.position.set(bx - f.x * d * 0.75 + px * d * 0.65, 4.5 + G.L * 0.2, bz - f.z * d * 0.75 + pz * d * 0.65);
    tw.camera.lookAt(bx + f.x * G.L * 0.15, 1.4, bz + f.z * G.L * 0.15); tw.camera.updateMatrixWorld(); }
    const r = (v) => +v.toFixed(2), slots = SHARED.lampPos.value.map((p, i) => p.w > 0 ? { i, at: [r(p.x - bx), r(p.y), r(p.z - bz)], reach: r(p.w), col: SHARED.lampCol.value[i].toArray().map(r) } : null).filter(Boolean);
    return { tier, name: Y.TIERS[tier].name, slots };
  }, [tier, view]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${out}/t${tier}-${process.env.TW_HOUR ? 'h' + process.env.TW_HOUR : 'night'}-${view}-${label}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
