// Boat review shots (docs/BOATS-REVIEW.md): every boat from the same angles, and every cabin.
//   node --import ./tests/zone/on-index.mjs tests/review/boat-shots.mjs [ids, default all] [filter] [outDir]
// Writes <outDir or p8shots/boatreview>/<id>-<view>.png (TW_W x TW_H, default 1280 x 720), deviceScaleFactor 1, the HUD hidden, and prints the
// helm seat measurements. Views: helm (the game's helm camera zoomed in as far as the wheel goes, 0.45, sailing on a reach, as built), bow (3/4 bow),
// side (broadside from leeward), stern, top (from above), dusk (at anchor, every part and deck light fitted), and below:
// cab-fwd, cab-aft (and with TW_SIDES=1 cab-port) at noon and cab-night; seat: the helmsman close up.
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync, existsSync } from 'fs';
const want = (process.argv[2] || '').split(',').filter(Boolean), filter = process.argv[3] || '';
const OUT = (process.argv[4] || ROOT + 'p8shots/boatreview').replace(/\/?$/, '/');
mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: +(process.env.TW_W || 1280), height: +(process.env.TW_H || 720) });
const ids = await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true;
  const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  const Y = await import('./shipyard.js'), S = await import('./ship.js');
  window.__Y = Y; window.__RIG = S.RIG;
  // a place in open sea, far from every island (fewer triangles in view: the boat is what is looked at)
  { let best = null; for (let x = -3000; x <= 3000; x += 250) for (let z = -3000; z <= 3000; z += 250) { let d = 1e9; for (const r of tw.world.islands) d = Math.min(d, Math.hypot(x - r.x, z - r.z) - (r.r || 0)); if (tw.world.groundAt(x, z) < -25 && (!best || d > best.d)) best = { x, z, d }; } window.__at = best || { x: 160, z: -260, d: 0 }; }
  window.__fit = (tier, full) => {
    const up = {}; if (full) { for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length; } else up.bunk = 1;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: full ? 'Sea Otter' : '', cloth: 0 });
    if (full && tw.yard.looks && tw.yard.looks.giveAll) tw.yard.looks.giveAll({ lantern: 3, string: 1, glow: 1 });
  };
  window.__sail = (sec = 12) => { const { boat, player, state, advance } = tw; tw.weather.force('fair', { instant: true }); state.g.time = 11 * 50; player.setMode('helm'); if (boat.setAnchor) boat.setAnchor(false); boat.position.set(window.__at.x, 0, window.__at.z); boat.heading = 2.2; boat.autoTrim = true; advance(sec); };
  window.__anchor = (hour) => { const { boat, player, state, advance } = tw; tw.weather.force('calm', { instant: true }); state.g.time = hour * 50; player.setMode('helm'); boat.position.set(window.__at.x, 0, window.__at.z); boat.heading = 2.2; boat.speed = 0; if (boat.setAnchor) boat.setAnchor(true); advance(2); state.g.time = hour * 50; advance(0.5); };
  window.__look = (dx, dy, dz, tx, ty, tz, fov = 40) => {
    const { boat, camera } = tw, hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position;
    const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
    camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.lookAt(...W(tx, ty, tz)); camera.updateMatrixWorld(); boat.viewFade(camera.position, null, false, 0.016);
  };
  return Y.TIERS.map((t) => t.id);
});
const shot = async (name) => {
  if (filter && !name.includes(filter)) return;
  if (process.env.TW_SKIP && existsSync(OUT + name + '.png')) { console.log('have', name); return; }   // TW_SKIP=1: keep the pictures already there
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: OUT + name + '.png', timeout: 300000 });
  console.log('shot', name);
};
const VIEWS_A = ['helm', 'bow', 'side', 'stern', 'top', 'seat'], VIEWS_B = ['dusk', 'cab-fwd', 'cab-aft', 'cab-night'];
const todo = (id, views) => views.filter((v) => (!filter || `${id}-${v}`.includes(filter)) && !(process.env.TW_SKIP && existsSync(`${OUT}${id}-${v}.png`)));
const list = (want.length ? want : ids).filter((id) => ids.includes(id));   // in the order asked for
// Stage A, every boat as built: under sail from five sides, then at anchor the helmsman close up.
for (const id of list) {
  const tier = ids.indexOf(id); if (!todo(id, VIEWS_A).length) continue;
  const g = await h.ev((tier) => { const G = window.__RIG[tier]; window.__fit(tier, false); window.__sail(); const B = window.__tw.boat; return { L: G.L, bow: G.bow, spd: +(B.speed * 1.944).toFixed(1), houses: (G.houses || []).length }; }, tier);
  console.log(id, 'tier', tier, JSON.stringify(g));
  const L = g.L, mid = g.bow - L / 2, d = 4 + L * 1.55, ty = 1.2 + L * 0.22;
  if (todo(id, ['helm']).length) { await h.ev(() => { const tw = window.__tw; tw.cam.zoom = 0.45; tw.cam.reset(tw.boat.heading); tw.cam.settle(); tw.advance(2); tw.cam.settle(); tw.advance(0.5); }); await shot(`${id}-helm`); }
  await h.ev(([d, mid, ty, L]) => window.__look(d * 0.62, 2.2 + L * 0.12, mid + d * 0.72, 0, ty, mid), [d, mid, ty, L]); await shot(`${id}-bow`);
  await h.ev(([d, mid, ty, L]) => window.__look(d * 1.0, 1.6 + L * 0.06, mid, 0, ty, mid), [d, mid, ty, L]); await shot(`${id}-side`);
  await h.ev(([d, mid, ty, L]) => window.__look(d * 0.28, 2.0 + L * 0.1, mid - d * 0.85, 0, ty * 0.8, mid), [d, mid, ty, L]); await shot(`${id}-stern`);
  await h.ev(([d, mid, L]) => window.__look(L * 0.35, 5 + L * 1.15, mid - L * 0.75, 0, 0.5, mid + L * 0.05, 42), [d, mid, L]); await shot(`${id}-top`);
  // the helmsman and what is under him: rays straight down from his seat and his feet onto the boat (seatGap: how far below the
  // seat plane, 0.30 m above the captain group, the first surface lies; feetGap: how far below his soles, 0.07 m under the group,
  // the sole lies; negative: it stands above them, so he is sunk into it), and a close view from the port side of the cockpit
  const seat = await h.ev(async () => {
    window.__anchor(11);
    const tw = window.__tw, THREE = await import('three'), B = tw.boat; let cap = B.debug?.model?.captain || null;
    if (!cap) B.group.traverse((o) => { if (!cap && o.isGroup && Math.abs(o.position.z + 2.15) < 1e-3 && o.children[0]?.userData?.rig) cap = o; });
    if (!cap) return { err: 'no captain group' };
    B.group.updateMatrixWorld(true); const w = cap.getWorldPosition(new THREE.Vector3()), f = new THREE.Vector3(Math.sin(B.heading), 0, Math.cos(B.heading));
    const under = (o) => { for (let p = o; p; p = p.parent) if (p === cap) return true; return false; }, shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const ray = new THREE.Raycaster(), drop = (from, y) => { ray.set(new THREE.Vector3(from.x, y + 0.25, from.z), new THREE.Vector3(0, -1, 0)); const hit = ray.intersectObject(B.group, true).filter((i) => i.object.isMesh && !under(i.object) && shown(i.object))[0]; return hit ? +(y - hit.point.y).toFixed(2) : null; };
    const r = (v) => +v.toFixed(2);
    return { local: [r(cap.position.x), r(cap.position.y), r(cap.position.z)], helmY: r(B.helmY ?? 0.8), seatGap: drop(w, w.y + 0.30), feetGap: drop(w.clone().addScaledVector(f, 0.42), w.y - 0.07) };
  });
  console.log(id, 'helm seat', JSON.stringify(seat));
  await h.ev(() => window.__look(-2.3, 1.5, -0.2, 0, 0.95, -2.3, 46)); await shot(`${id}-seat`);
}
// Stage B, every boat with every part and the deck lights: at anchor at dusk, then below.
for (const id of list) {
  const tier = ids.indexOf(id); if (!todo(id, VIEWS_B).length) continue;
  const has = await h.ev(async (tier) => (await import('./cabins.js')).hasCabinFor(tier), tier);
  const L = await h.ev((tier) => window.__RIG[tier].L, tier), bow = await h.ev((tier) => window.__RIG[tier].bow, tier), mid = bow - L / 2, d = 4 + L * 1.55;
  if (todo(id, ['dusk']).length) { await h.ev(([tier, d, mid, L]) => { window.__fit(tier, true); window.__anchor(19.6); window.__look(-d * 0.5, 2.4 + L * 0.1, mid - d * 0.6, 0, 1.0 + L * 0.12, mid); }, [tier, d, mid, L]); await shot(`${id}-dusk`); }
  if (!has) { console.log(id, 'open boat: no cabin'); continue; }
  if (!todo(id, VIEWS_B.slice(1)).length) continue;
  const lay = await h.ev((tier) => { const tw = window.__tw, G = window.__RIG[tier], hs = G.houses[G.cabin || 0]; window.__fit(tier, true); window.__anchor(12); tw.crew.standAt(0, hs.z0 - 0.3); tw.advance(0.4); tw.cabins.goBelow(); tw.advance(3); const p = tw.cabins.plan; return { below: tw.cabins.below, sit: !!(p && p.sit), walk: p && p.walk, spots: p ? p.spots.map((s) => s.id) : [] }; }, tier);
  console.log(id, 'below', JSON.stringify(lay));
  if (!lay.below) { console.log(id, 'COULD NOT GO BELOW'); continue; }
  const z0 = lay.walk.z0 + 0.15, z1 = lay.walk.z1, zm = (z0 + z1) / 2;
  const look2 = async (name, z, yaw, pitch, hour) => { await h.ev(([z, yaw, pitch, hour]) => { const tw = window.__tw; tw.state.g.time = hour * 50; tw.cabins.standAt(0, z); tw.cam.reset(tw.boat.heading + yaw, pitch); tw.advance(0.9); }, [z, yaw, pitch, hour]); await shot(name); };
  await look2(`${id}-cab-fwd`, z0, lay.sit ? 0.5 : 0, 0.35, 12);
  await look2(`${id}-cab-aft`, z1, Math.PI + (lay.sit ? -0.6 : 0.3), 0.35, 12);
  if (process.env.TW_SIDES) await look2(`${id}-cab-port`, zm, 1.4, 0.5, 12);
  await look2(`${id}-cab-night`, z0, lay.sit ? 0.5 : 0.2, 0.35, 22);
  await h.ev(() => { const tw = window.__tw; tw.state.g.time = 12 * 50; tw.cabins.goUp(); tw.advance(2.5); });
}
await h.close();
