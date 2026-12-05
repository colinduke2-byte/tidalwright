// Debug views of a cabin: fixed cameras in boat space, HUD hidden. node --import ./tests/zone/on-index.mjs tests/cabin/debug.mjs [tier] [hour]
import { open, ROOT } from '../zone/harness.mjs';
const tier = +(process.argv[2] || 1), hour = +(process.argv[3] || 12);
const h = await open('index.html', 'play=1', { width: 960, height: 540 });
const info = await h.ev(async ([tier, hour]) => {
  const tw = window.__tw; tw.freeze = true;
  const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  const Y = await import('./shipyard.js'); const up = {}; for (const k of Y.UP_KEYS) up[k] = Y.UPGRADES[k].levels.length;
  tw.yard.preview({ tier, owned: [0, 1, 2, 3], up, look: {}, paid: {}, name: '', cloth: 0 });
  tw.weather.force('calm', { instant: true }); tw.state.g.time = hour * 50; tw.player.setMode('helm');
  tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; tw.boat.setAnchor(true); tw.advance(1);
  tw.crew.standAt(0, (tw.yard.shown.tier | 0) === 3 ? 2.0 : -0.75); /* aft of her cabin house (the deckhouse on the three-master) */ tw.advance(0.2); tw.cabins.goBelow(); tw.advance(3);
  const c = tw.cabins, P = c.plan, ud = tw.player.model.userData;
  return { below: c.below, ud: Object.keys(ud), rigHat: !!(ud.rig && ud.rig.hat), plan: { sole: P.sole, za: P.za, zf: P.zf, zr: P.zr, yc: P.yc, top: P.top, walk: P.walk, camBox: P.camBox }, kids: c.group.children.map((o) => o.name + ':' + (o.geometry ? o.geometry.attributes.position.count : '-')), day: c.debug.U.uDayCol.value.toArray(), lampOn: c.debug.U.uLampOn.value };
}, [tier, hour]);
console.log(JSON.stringify(info, null, 1));
const views = { aftHigh: [0, 1.1, -0.3, 0, 0.0, 1.9], fwdHigh: [0.3, 1.1, 1.9, 0, -0.1, -0.3], port: [-0.4, 0.9, 0.9, 1.0, 0.0, 0.9], stbd: [0.4, 0.9, 0.9, -1.0, 0.0, 0.9], up: [0, 0.3, 0.2, 0, 1.3, -0.4] };
for (const [name, v] of Object.entries(views)) {
  await h.ev((v) => { const tw = window.__tw; const C = tw.camera, B = tw.boat; tw.cam.room = null;
    B.group.updateMatrixWorld(); const a = new (C.position.constructor)(v[0], v[1], v[2]).applyMatrix4(B.group.matrixWorld), b = new (C.position.constructor)(v[3], v[4], v[5]).applyMatrix4(B.group.matrixWorld);
    C.up.set(0, 1, 0); C.position.copy(a); C.fov = 75; C.near = 0.03; C.updateProjectionMatrix(); C.lookAt(b); }, v);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: `${ROOT}p4shots/cabins/debug-t${tier}-${name}.png`, timeout: 240000 }); console.log('shot', name);
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
