// Debug: what draws the thin bright line along the cabin side at night? Same pose three times: as is, the boat's own
// model hidden (only the cabin left), and everything but the cabin and the boat hidden.
//   node --import ./tests/zone/on-index.mjs tests/cabin/seam.mjs [tier]   -> p4shots/cabins/seam-t<tier>-<case>.png
import { open, ROOT } from '../zone/harness.mjs';
const tier = +(process.argv[2] || 1);
const h = await open('index.html', 'play=1', { width: 960, height: 540 });
await h.ev(async (tier) => {
  const tw = window.__tw; tw.freeze = true;
  const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  const Y = await import('./shipyard.js'); const up = {}; for (const k of Y.UP_KEYS) up[k] = Y.UPGRADES[k].levels.length;
  tw.yard.preview({ tier, owned: [0, 1, 2, 3], up, look: {}, paid: {}, name: '', cloth: 0 });
  tw.weather.force('calm', { instant: true }); tw.state.g.time = 22 * 50; tw.player.setMode('helm');
  tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; tw.boat.setAnchor(true); tw.advance(1);
  tw.crew.standAt(0, (tw.yard.shown.tier | 0) === 3 ? 2.0 : -0.75); /* aft of her cabin house (the deckhouse on the three-master) */ tw.advance(0.2); tw.cabins.goBelow(); tw.advance(3);
  tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 0.3); tw.cam.reset(tw.boat.heading + 0.25, 0.4); tw.advance(2);
}, tier);
const close = async (name, hideBoat) => {
  await h.ev(([hideBoat]) => { const tw = window.__tw, C = tw.camera, B = tw.boat; tw.cam.room = () => ({ dist: 0, fov: 50, near: 0.01 });
    for (const o of B.group.children) if (o !== tw.cabins.group) o.visible = !hideBoat;
    const P = tw.cabins.plan, yd = P.yc - 0.66; B.group.updateMatrixWorld();
    const V = C.position.constructor, a = new V(0.35, 0.45, 1.0).applyMatrix4(B.group.matrixWorld), b = new V(0.85, 0.6, 1.1).applyMatrix4(B.group.matrixWorld);
    window.__fix = () => { C.up.set(0, 1, 0); C.position.copy(a); C.lookAt(b); C.fov = 50; C.near = 0.01; C.updateProjectionMatrix(); };
    tw.cam.room = (dt, y, p, cam) => { window.__fix(); return { dist: 0, fov: 50, near: 0.01 }; };
    tw.advance(0.02); }, [hideBoat]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: `${ROOT}p4shots/cabins/seam-t${tier}-${name}.png`, timeout: 240000 }); console.log('shot', name);
};
if (process.argv[3] === 'close') { await close('close-asis', false); await close('close-noboat', true); console.log(h.errors.slice(0, 10).join('\n') || 'no console errors'); await h.close(); process.exit(0); }
const cases = {
  asis: () => {},
  noboat: () => { const tw = window.__tw, m = tw.boat.debug.model; window.__keep = []; for (const o of tw.boat.group.children) if (o !== tw.cabins.group && o.visible) { o.visible = false; window.__keep.push(o); } },
  onlycab: () => { const tw = window.__tw; window.__keep2 = []; for (const o of tw.scene.children) if (o !== tw.boat.group && o.visible && !o.isLight) { o.visible = false; window.__keep2.push(o); } },
};
for (const [name, fn] of Object.entries(cases)) {
  await h.ev(`(${fn.toString()})()`);
  await h.ev(() => { window.__tw.freeze = true; window.__tw.advance(0.02); });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: `${ROOT}p4shots/cabins/seam-t${tier}-${name}.png`, timeout: 240000 }); console.log('shot', name);
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
