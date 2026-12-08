// node --import ./tests/zone/on-index.mjs tests/charlook/shots.mjs <out dir>
// Screenshots (1280x720, deviceScaleFactor 1) of several looks: at the helm on deck, on foot on the dock, under water in a bathing
// costume, and the sea chest panel. The camera is placed by hand with the simulation frozen.
import { open } from '../zone/harness.mjs';
const out = (process.argv[2] || 'p3shots/charlook') + '/';
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.charLooks, null, { timeout: 120000 });
await q(() => { const T = window.__tw; T.menu.skipTitle(); T.freeze = true; T.state.g.time = 10 / 24 * 1200; T.advance(2); });
const frames = () => q(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const LOOKS = {
  a: { build: 'average', skin: 2, hair: 'tousle', hairCol: 1, iris: 0, eyes: 'almond', brows: 'soft', nose: 'straight', beard: 'none', freckles: false, lashes: false, hat: 'palmhat', top: 'blueshirt', legs: 'shorts', feet: 'ropesandals', neck: 'redkerchief', dive: 'woolcostume' },
  b: { build: 'sturdy', skin: 6, hair: 'curls', hairCol: 2, iris: 0, eyes: 'round', brows: 'thick', nose: 'broad', beard: 'full', freckles: false, lashes: false, hat: 'rainhat', top: 'oilskin', legs: 'oilskintrousers', feet: 'quayboots', neck: 'none', dive: 'stripecostume' },
  c: { build: 'slight', skin: 0, hair: 'pony', hairCol: 3, iris: 2, eyes: 'almond', brows: 'fine', nose: 'button', beard: 'none', freckles: true, lashes: true, hat: 'watchcap', top: 'stripeshirt', legs: 'decktrousers', feet: 'deckshoes', neck: 'redkerchief', dive: 'woolcostume' },
  d: { build: 'average', skin: 4, hair: 'crop', hairCol: 5, iris: 3, eyes: 'narrow', brows: 'arched', nose: 'straight', beard: 'stubble', freckles: false, lashes: false, hat: 'deckcap', top: 'bluecoat', legs: 'wooltrousers', feet: 'reefshoes', neck: 'none', dive: 'none' },
};
const wear = (L) => q((L) => { const T = window.__tw, c = T.state.g.char; for (const id of [L.hat, L.top, L.legs, L.feet, L.neck, L.dive]) if (id !== 'none' && !c.owned.includes(id)) c.owned.push(id); c.look = L; T.charLooks.apply(); }, L);
// aim the camera at a point on a rig (local offset from its root), from a direction and distance
const aim = (which, dist, yawOff, up, lookY) => q(({ which, dist, yawOff, up, lookY }) => {
  const T = window.__tw, rig = which === 'helm' ? T.player.captain.children[0].userData.rig : T.player.model.userData.rig;
  rig.root.updateWorldMatrix(true, false);
  const p = rig.root.getWorldPosition(new T.camera.position.constructor()), q4 = rig.root.getWorldQuaternion(new T.camera.quaternion.constructor());
  const fwd = new T.camera.position.constructor(0, 0, 1).applyQuaternion(q4); fwd.y = 0; fwd.normalize();
  const a = Math.atan2(fwd.x, fwd.z) + yawOff;
  T.camera.position.set(p.x + Math.sin(a) * dist, p.y + lookY + up, p.z + Math.cos(a) * dist);
  T.camera.lookAt(p.x, p.y + lookY, p.z); T.camera.updateMatrixWorld();
  return { p: [p.x, p.y, p.z], mode: T.player.mode };
}, { which, dist, yawOff, up, lookY });
const shots = [];
async function shot(name) { await frames(); await h.page.screenshot({ path: out + name + '.png' }); shots.push(name); }

// on deck, at the helm (boat anchored, still)
await q(() => { const T = window.__tw; T.boat.speed = 0; T.boat.setAnchor && T.boat.setAnchor(true); T.player.setMode('helm'); T.advance(1); });
for (const k of ['a', 'b', 'c']) { await wear(LOOKS[k]); await q(() => window.__tw.advance(0.2)); const r = await aim('helm', 3.6, 0.35, 0.45, 0.5); console.log('deck', k, JSON.stringify(r)); await shot(`deck-${k}`); }
// on foot on the dock
await q(() => { const T = window.__tw, d = T.world.dock; __twTeleport(d.x, (d.zroot + d.zend) / 2, 'walk'); T.advance(1); });
for (const k of ['b', 'd']) { await wear(LOOKS[k]); await q(() => window.__tw.advance(0.5)); await aim('player', 4.4, 0.5, 0.2, 0.85); await shot(`dock-${k}`); }
// the sea chest panel
await q(() => { const T = window.__tw, c = T.charLooks.chest; __twTeleport(c.position.x + 1.2, c.position.z + 0.8, 'walk'); T.advance(1); });
await wear(LOOKS.c);
await q(() => { const T = window.__tw, c = T.charLooks.chest, p = T.player.position; const mx = (c.position.x + p.x) / 2, mz = (c.position.z + p.z) / 2, dx = p.x - c.position.x, dz = p.z - c.position.z, L = Math.hypot(dx, dz);
  T.camera.position.set(mx - dz / L * 4.5, c.position.y + 1.8, mz + dx / L * 4.5); T.camera.lookAt(mx, c.position.y + 0.6, mz); T.camera.updateMatrixWorld(); });
await shot('chest-prop');
await q(() => window.__tw.charLooks.open('chest'));
await shot('panel-chest');
await q(() => { document.querySelector('.twk [data-act="water"]').click(); });
await shot('panel-chest-water');
await q(() => window.__tw.charLooks.close()); await wear(LOOKS.b); await q(() => window.__tw.charLooks.open('chest')); await shot('panel-chest-b');
await q(() => window.__tw.charLooks.close());
// under water in a costume (or clothes when no costume is chosen)
await q(() => { const T = window.__tw, r = T.world.reef; __twTeleport(r.x, r.z, 'dive', -3); T.advance(1.5); });
for (const k of ['a', 'b', 'd']) { await wear(LOOKS[k]); await q(() => window.__tw.advance(0.6)); const r = await aim('player', 3.4, 1.2, 0.5, 0.2); console.log('dive', k, JSON.stringify(r), await q(() => window.__tw.player.model.userData.rig.suit)); await shot(`dive-${k}`); }
// the Gullhaven stall
const st = await q(() => { const T = window.__tw, L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk'); for (let i = 0; i < 160 && !T.town.built; i++) T.advance(0.5); for (let i = 0; i < 3; i++) T.advance(0.2); const s = T.charLooks.stall; return s ? [s.position.x, s.position.y, s.position.z, s.rotation.y] : null; });
console.log('stall', JSON.stringify(st));
if (st) {
  await q((st) => { const T = window.__tw; __twTeleport(st[0] + Math.sin(st[3]) * 2.2, st[2] + Math.cos(st[3]) * 2.2, 'walk'); T.advance(0.5);
    T.camera.position.set(st[0] + Math.sin(st[3] + 0.6) * 6, st[1] + 2.6, st[2] + Math.cos(st[3] + 0.6) * 6); T.camera.lookAt(st[0], st[1] + 1.1, st[2]); T.camera.updateMatrixWorld(); }, st);
  await shot('stall');
  await q(() => window.__tw.charLooks.open('shop')); await shot('panel-shop'); await q(() => window.__tw.charLooks.close());
}
console.log('shots:', shots.join(' '));
console.log('console errors:', h.errors.length ? h.errors.join('\n') : 'none');
await h.close();
