// Pictures for the boat polish (cockpits, keels, dark paint in shade, hull and sail wear), in the game itself.
//   node --import ./tests/zone/on-index.mjs tests/review/boatpolish-shots.mjs <out dir> [ids] [views] [label]
// ids: shipyard ids (default cutter,schooner,classic,smack,ketch,junk); views: helm,shade,keel,deck,sail (default all).
// HULL=0..1 and SAIL=0..1 set her hull and sail wear; PAINT=#rrggbb paints her topsides (default: as built).
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = process.argv[2] || 'p8shots/boatpolish', ids = (process.argv[3] || 'cutter,schooner,classic,smack,ketch,junk').split(','),
  views = (process.argv[4] || 'helm,shade,keel,deck,sail').split(','), label = process.argv[5] || 'now';
const HULL = +(process.env.HULL || 0), SAIL = +(process.env.SAIL || 0), PAINT = process.env.PAINT || null;
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const id of ids) for (const view of views) {
  const info = await h.ev(async ([id, view, HULL, SAIL, PAINT]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js'), { SHARED } = await import('/shared.js');
    const tier = Y.tierOf(id), G = RIG[tier];
    if (tw.cabins.below) { tw.cabins.goUp(); tw.advance(2.5); }
    tw.yard.preview({ tier, owned: [tier], up: {}, look: PAINT ? { hull: PAINT } : {}, paid: {}, name: '', cloth: 0 });
    const sail = view === 'sail';
    tw.weather.force(sail ? 'breezy' : 'calm', { instant: true });
    tw.state.g.time = 11 * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.heading = 2.2; B.speed = sail ? 4 : 0; tw.advance(sail ? 6 : 2); tw.state.g.time = 11 * 50; tw.advance(0.5);
    const wear = () => tw.boat.group.traverse((o) => { const m = o.material, u = m && m.userData; if (!u) return; if (u.patina) u.patina.value.x = HULL;
      if (u.twDmgU) u.twDmgU.value.set(Math.max(0, Math.min(1, (SAIL * 100 - 4) / 60)), SAIL >= 0.3 ? Math.max(0.15, Math.min(1, (SAIL * 100 - 24) / 46)) : 0, SAIL, 0); });
    tw.damage.debug.rebuild(); tw.advance(1); wear();
    const f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, px = f.z, pz = -f.x, bx = B.position.x, bz = B.position.z, mid = G.cz || 0;
    const at = (fw, side, y) => [bx + f.x * fw + px * side, y, bz + f.z * fw + pz * side];
    const look = (p, q) => { tw.camera.position.set(...p); tw.camera.lookAt(...q); tw.camera.updateMatrixWorld(); };
    const sd = SHARED.sunDir.value, away = -Math.sign(sd.x * px + sd.z * pz) || 1;   // the side of her away from the sun
    if (view === 'helm') { tw.cam.zoom = 0.45; tw.cam.reset(B.heading + 0.35); tw.cam.settle(); tw.advance(0.5); }
    else if (view === 'shade' || view === 'lit') look(at(mid - 2, (view === 'lit' ? -away : away) * 15, 2.4), at(mid - 1, 0, 0.8));
    else if (view === 'keel') look(at(-8, 8.5, 1.3), at(-1.5, 0, 0.6));
    else if (view === 'deck') look(at(-6.2, 0.6, 5.4), at(-1.2, 0, 0.7));
    else if (view === 'sail') look(at(-mid * 1.2 - 4, 15, 6.5), at(mid * 0.6, 0, 3));
    return { id, view, tier, away };
  }, [id, view, HULL, SAIL, PAINT]);
  await h.page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 4 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  if (view === 'helm') await h.page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 150 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  await h.ev(([HULL, SAIL]) => window.__tw.boat.group.traverse((o) => { const u = o.material && o.material.userData; if (u && u.patina) u.patina.value.x = HULL;
    if (u && u.twDmgU) u.twDmgU.value.set(Math.max(0, Math.min(1, (SAIL * 100 - 4) / 60)), SAIL >= 0.3 ? Math.max(0.15, Math.min(1, (SAIL * 100 - 24) / 46)) : 0, SAIL, 0); }), [HULL, SAIL]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: `${out}/${id}-${view}-${label}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.browser.close();
