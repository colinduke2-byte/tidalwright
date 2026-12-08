// Screenshots of making the boat yours (ownership.js): a furnished cabin on three boats, the helm things, the string lights
// at night, the nameboards and the burgee.
//   node --import ./tests/zone/on-index.mjs tests/own/own-shots.mjs [outDir] [filter]   ->  outDir (default p4shots/own/)
// Prints the triangles and draw calls of each view and any console errors.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = (process.argv[2] || ROOT + 'p4shots/own').replace(/\/?$/, '/'), filter = process.argv[3] || '';
mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 1280, height: 720 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true;
  window.__fit = async (tier, look) => {
    const Y = await import('./shipyard.js'), up = { bunk: 1 };
    tw.state.g.yard = Y.cleanYard({ tier, owned: [0, 1, 2, 3, 6, 7, 8], up }, true);
    tw.yard.preview(null); tw.advance(0.1);
    if ((tw.yard.shown.tier | 0) !== tier) throw new Error('the yard did not take the test boat');
    tw.state.g.stats = tw.state.g.stats || {}; tw.state.g.stats.best = { 'blue-marlin': 182, grouper: 22, snapper: 4.2 };
    if (tw.state.g.own) for (const id of ['loot-bell', 'loot-goblet', 'loot-compass', 'loot-spyglass']) tw.state.g.own.finds[id] = tw.state.g.day;   // (rare finds for the shelf)
    tw.yard.own.giveAll(look); tw.advance(0.2);
  };
  window.__sea = (hour, stow = false) => {
    const { boat, player, state, advance } = tw;
    tw.weather.force('calm', { instant: true }); state.g.time = hour * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0;
    if (boat.setAnchor) boat.setAnchor(true);
    if (stow) boat.restoreRig({ anchor: 1 });
    advance(1); if (stow) { for (let i = 0; i < 8; i++) { boat.debug.st.hoist = 0; advance(0.5); } }
  };
  window.__look = (dx, dy, dz, tx, ty, tz, fov = 40) => {
    const { boat, camera } = tw, hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position;
    const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
    camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
  };
});
const shot = async (name) => {
  if (filter && !name.includes(filter)) return;
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: OUT + name + '.png', timeout: 300000 });
  const st = await h.ev(() => { const R = window.__tw.renderer.info.render; return { tris: R.triangles, calls: R.calls }; });
  console.log('shot', name, JSON.stringify(st));
};
const CABIN = { table: 2, chart: 2, shelves: 1, trophies: 1, charts: 1, quilt: 1 };
const HELM = { tiller: 3, bell: 2, bed: 1 };
const NAME = { board: 1, letters: 2, bows: 1, port: 3, burgee: 2 };

// ── below: a furnished cabin on three boats ──
for (const [tier, look] of [[1, { ...CABIN, chart: 0 }], [3, CABIN], [8, { table: 2, shelves: 2, trophies: 1, charts: 1, quilt: 3 }]]) {
  const T = `t${tier}`;
  await h.ev(async ([tier, look]) => { await window.__fit(tier, look); window.__sea(12); }, [tier, look]);
  await h.ev(async (tier) => { const tw = window.__tw, G = (await import('./ship.js')).RIG[tier], hs = G.houses[G.cabin || 0]; tw.crew.standAt(0, hs.z0 - 0.3); tw.advance(0.4); tw.cabins.goBelow(); tw.advance(3); }, tier);
  const lay = await h.ev(() => { const p = window.__tw.cabins.plan; return { sit: !!p.sit, walk: p.walk, spots: p.spots.map((s) => s.id), cab: window.__tw.yard.own.debug.cabin && Object.keys(window.__tw.yard.own.debug.cabin).join(',') }; });
  console.log(T, 'below', JSON.stringify(lay));
  const look2 = async (name, z, yaw, pitch, hour) => {
    await h.ev(([z, yaw, pitch, hour]) => { const tw = window.__tw; tw.state.g.time = hour * 50; tw.cabins.standAt(0, z); tw.cam.reset(tw.boat.heading + yaw, pitch); tw.advance(0.9); }, [z, yaw, pitch, hour]);
    await shot(name);
  };
  const z0 = lay.walk.z0 + 0.2, z1 = lay.walk.z1;
  await look2(`${T}-cabin-forward`, z0, 0, 0.35, 12);
  await look2(`${T}-cabin-shelf`, (z0 + z1) / 2, 1.25, 0.3, 12);
  await look2(`${T}-cabin-aft`, z1, Math.PI - 0.5, 0.3, 12);
  await look2(`${T}-cabin-forward-night`, z0, 0, 0.35, 22);
  await h.ev(() => { const tw = window.__tw; tw.state.g.time = 12 * 50; tw.cabins.goUp(); tw.advance(2.2); });
}

// ── on deck: the helm things; the nameboards and the burgee; the string lights at night ──
for (const tier of [0, 3, 6]) {
  const T = `t${tier}`;
  await h.ev(async ([tier, look]) => { await window.__fit(tier, look); window.__sea(12); }, [tier, { ...HELM, ...NAME, string: tier === 3 ? 1 : 2, lampcol: tier === 6 ? 1 : 0 }]);
  const L = await h.ev(async (tier) => { const G = (await import('./ship.js')).RIG[tier]; return { L: G.L, why: window.__tw.yard.own.debug.why.slice(-6), bell: window.__tw.yard.own.bell }; }, tier);
  console.log(T, JSON.stringify(L));
  const k = L.L / 7, b = L.bell;
  // the helm: the tiller, the bell on the cabin's after face and the cat's bed
  await h.ev(([k]) => window.__look(2.0 * k, 2.3 * k, -4.6 * k, 0, 0.7, -1.6 * k, 46), [k]); await shot(`${T}-helm`);
  if (b) { await h.ev(([b]) => window.__look(b.x + 1.1, b.y + 0.4, b.z - 1.6, b.x, b.y - 0.05, b.z, 34), [b]); await shot(`${T}-bell`); }
  // her name: the transom from astern, a bow board, the burgee at the masthead
  await h.ev(([L]) => window.__look(0.8, 1.6, -L / 2 - 4.2, 0, 0.7, -L / 2 + 0.3, 32), [L.L]); await shot(`${T}-transom`);
  await h.ev(([L]) => window.__look(3.4, 1.3, L / 2 - 1.2, 0, 0.9, L / 2 - 1.6, 34), [L.L]); await shot(`${T}-bowboard`);
  await h.ev(async (tier) => { const tw = window.__tw, B = tw.boat.debug.model.burgee; B.updateWorldMatrix(true, false); const p = B.getWorldPosition(new (await import('three')).Vector3()); tw.camera.position.set(p.x + 5, p.y - 1.4, p.z + 5); tw.camera.fov = 26; tw.camera.updateProjectionMatrix(); tw.camera.lookAt(p); }, tier);
  await shot(`${T}-burgee`);
  // the string lights at night, at anchor with the sails down
  await h.ev(() => window.__sea(22, true));
  const lit = await h.ev(() => { const O = window.__tw.yard.own; return { strung: !!(O.strung && O.strung[0] && O.strung[0].visible), lines: O.debug.lastLines.length, extra: O.lampExtra.k }; });
  console.log(T, 'night', JSON.stringify(lit));
  await h.ev(([k]) => window.__look(7.5 * k, 4.2 * k, -6.5 * k, 0, 2.2 * k, 0.4 * k, 50), [k]); await shot(`${T}-string-night`);
  await h.ev(([k]) => window.__look(1.6 * k, 1.9, -2.8 * k, 0, 1.6, 1.5 * k, 60), [k]); await shot(`${T}-string-night-deck`);
  await h.ev(() => window.__sea(12));
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
