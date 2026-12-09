// Character review 3: other people. Co-op players (remote-players.js fed by the avatar tests' fake net), the Gullhaven
// townsfolk at work and at the tavern, the rescued crew and the settlers (their looks in a line-up), and the ship's pet.
//   node --import ./tests/zone/on-index.mjs tests/charreview/social.mjs [only,names]
import { start } from './lib.mjs';
const only = process.argv[2] ? process.argv[2].split(',') : null, want = (n) => !only || only.includes(n);
const R = await start('index.html', 'play=1&hour=10&mute=1');
await R.ev(() => { const T = window.__tw; localStorage.clear(); T.menu.skipTitle && T.menu.skipTitle(); T.state.g.time = 10 / 24 * 1200; T.weather.force('calm', { instant: true }); T.advance(1); window.CR.hud(false); });

if (want('coop')) {
  await R.ev(async () => {
    const T = window.__tw, F = await import('/tests/avatars/fakenet.js'), RP = await import('/remote-players.js'), S = await import('/tests/avatars/scenes.js');
    const d = T.world.dock, cx = d.x + 4, cz = d.zroot + 9;
    __twTeleport(d.x, d.zroot - 4, 'walk'); T.advance(1);
    const fake = F.createFakeNet({ lag: 0.1, jit: 0, loss: 0 });
    const gy = (x, z) => T.world.walkHeight ? T.world.walkHeight(x, z) : T.world.groundAt(x, z);
    fake.add('a', { name: 'Sam', pal: 'coral', path: F.walkPath({ cx, cz, r: 4, speed: 3.3, phase: 0, y: gy }) });
    fake.add('b', { name: 'Ana', pal: 'moss', path: F.walkPath({ cx, cz, r: 6, speed: 6.0, phase: 2, y: gy, tool: 'rod' }) });
    fake.add('c', { name: 'Kai', pal: 'dusk', path: F.walkPath({ cx, cz, r: 2.5, speed: 0.0001, phase: 4, y: gy }) });
    const rp = RP.createRemotePlayers({ scene: T.scene, net: fake, ocean: T.ocean, world: T.world, boat: T.boat, camera: T.camera });
    for (let i = 0; i < 150; i++) { fake.update(1 / 30); rp.update(1 / 30); }
    window.__coop = { fake, rp, cx, cz, y: gy(cx, cz) };
  });
  await R.ev(() => { const c = window.__coop; window.CR.aim({ x: c.cx, y: c.y, z: c.cz }, 11, 0.8, 4, 0.8, 42); window.__coop.rp.update(0.001); });
  await R.shot('coop-group', { info: true });
  await R.ev(() => { const c = window.__coop; window.CR.aim({ x: c.cx, y: c.y, z: c.cz }, 6, 2.0, 1, 0.9, 40); window.__coop.rp.update(0.001); });
  await R.shot('coop-close');
}
if (want('town')) {
  await R.ev(() => { const T = window.__tw, L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk'); for (let i = 0; i < 160 && !T.town.built; i++) T.advance(0.5); T.advance(40); T.player.model.visible = false; });
  const folk = await R.ev(() => window.__tw.town.folk.map((F) => ({ id: F.d.id, x: +F.x.toFixed(1), z: +F.z.toFixed(1), st: F.st, on: F.on, path: F.path.length, vis: F.rig.root.visible })));
  console.log('folk', JSON.stringify(folk));
  // each visible townsperson, close (at work or waiting at a stop), then a wide view of the street
  const vis = folk.filter((f) => f.vis && f.on);
  for (const f of vis.slice(0, 6)) {
    await R.ev((id) => { const F = window.__tw.town.folk.find((q) => q.d.id === id); window.CR.aimRig(F.rig, 3.4, 0.5, 0.4, 1.0, 40); }, f.id);
    await R.shot('town-' + f.id);
  }
  await R.ev(() => { const T = window.__tw, L = T.town.layout, h = L.spots.head; window.CR.aim({ x: h.x, y: T.world.groundAt(h.x, h.z), z: h.z }, 18, 0.9, 7, 1, 50); });
  await R.shot('town-street-wide', { info: true });
  // the evening at the tavern door
  await R.ev(() => { const T = window.__tw; T.state.g.time = 20 / 24 * 1200; T.advance(40); const t = T.town.layout.spots.tavern; window.CR.aim({ x: t.x, y: T.world.groundAt(t.x, t.z), z: t.z }, 8, 0.6, 2.5, 1, 45); });
  await R.shot('town-tavern-evening');
  // talking: a townsperson turned to the player
  await R.ev(() => { const T = window.__tw; T.state.g.time = 11 / 24 * 1200; T.advance(20); const F = T.town.folk.find((q) => q.on && q.rig.root.visible); T.player.model.visible = true;
    __twTeleport(F.x + 1.4, F.z + 0.4, 'walk', null, Math.atan2(-1.4, -0.4)); T.pressed.add('KeyE'); T.advance(0.1); T.advance(1.5);
    const p = T.player.position; window.CR.aim({ x: (p.x + F.x) / 2, y: p.y, z: (p.z + F.z) / 2 }, 3.6, Math.atan2(F.z - p.z, -(F.x - p.x)), 0.3, 1.2, 40); });
  await R.shot('town-talk');
  await R.ev(() => { const T = window.__tw, F = T.town.folk.find((q) => q.talkT > 0) || T.town.folk.find((q) => q.on && q.rig.root.visible); window.CR.aimBone(F.rig, F.rig.head, 0.9, 0.3, 0.0, 30); });
  await R.shot('town-face');
}
if (want('crew')) {
  // rescued crew and settlers: their own looks (rescues.js LOOKS, settlers.js SETTLERS) in a line-up on the dock
  await R.ev(async () => {
    const T = window.__tw, RS = await import('/rescues.js'), ST = await import('/settlers.js'), d = T.world.dock;
    __twTeleport(d.x, d.zroot + 6, 'walk'); T.advance(1); T.player.model.visible = false;
    const crew = Object.values(RS.LOOKS), set = (ST.SETTLERS || []).map((s) => s.look).filter(Boolean);
    window.__lists = { crew, set };
  });
  for (const [k, name] of [['crew', 'line-crew'], ['set', 'line-settlers']]) {
    const n = await R.ev((k) => { const T = window.__tw, d = T.world.dock, L = window.__lists[k]; if (!L.length) return 0; window.CR.lineup(L, d.x, d.zroot - 9, Math.PI / 2, 0.9); return L.length; }, k);
    if (!n) { console.log('no looks for', k); continue; }
    await R.ev((n) => { const T = window.__tw, d = T.world.dock; window.CR.aim({ x: d.x, y: T.world.walkHeight ? T.world.walkHeight(d.x, d.zroot - 9) : 0, z: d.zroot - 9 }, n * 0.9 * 1.1 + 1.5, Math.PI / 2, 0.15, 0.95, 44); }, n);
    await R.shot(name);
  }
}
if (want('pet')) {
  await R.ev(async () => {
    const tw = window.__tw, T = window.CR.T, Y = await import('/shipyard.js'); tw.state.g.yard = Y.cleanYard({ tier: 1, owned: [0, 1], up: {} }, true); tw.yard.preview(null); tw.advance(0.2);
    delete tw.state.g.pet; tw.state.emit('load', tw.state.g); tw.state.g.money = 1000; tw.pet.buy('cat', 'Biscuit', 0);
    tw.boat.speed = 0; tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.setAnchor && tw.boat.setAnchor(true);
    tw.player.setMode('helm'); tw.advance(0.4); tw.crew.standAt(0, 0.3); tw.advance(3); tw.player.model.visible = true;
    const p = tw.pet.debug.rigRoot.getWorldPosition(new T.Vector3()); window.CR.aim(p, 2.6, 0.8, 0.9, 0.2, 36);
  });
  await R.shot('pet-cat');
  await R.ev(async () => { const tw = window.__tw, T = window.CR.T; delete tw.state.g.pet; tw.state.emit('load', tw.state.g); tw.pet.buy('parrot', 'Scout', 0); tw.advance(3);
    const p = tw.pet.debug.rigRoot.getWorldPosition(new T.Vector3()); window.CR.aim(p, 2.6, 0.8, 0.9, 0.2, 36); });
  await R.shot('pet-parrot');
  await R.ev(() => { const tw = window.__tw; window.CR.aimRig(tw.player.model.userData.rig, 4.0, 0.7, 1.0, 0.7, 42); });
  await R.shot('pet-with-player');
}
if (want('rod')) {
  // a co-op angler on the dock, close: the rod drawn for another player (remote-players.js fillRod). Name suffix from argv[3].
  const tag = process.argv[3] || 'now';
  await R.ev(async () => {
    const T = window.__tw, F = await import('/tests/avatars/fakenet.js'), RP = await import('/remote-players.js'), S = await import('/tests/avatars/scenes.js');
    const d = T.world.dock, x = d.x, z = d.zroot - 12, y = 1.15;
    __twTeleport(d.x, d.zroot + 6, 'walk'); T.advance(1); T.player.model.visible = false;
    const fake = F.createFakeNet({ lag: 0.1, jit: 0, loss: 0 });
    S.angler(fake, x, y, z, Math.PI / 2, { sea: () => 0 });
    const rp = RP.createRemotePlayers({ scene: T.scene, net: fake, ocean: T.ocean, world: T.world, boat: T.boat, camera: T.camera });
    for (let i = 0; i < 30 * 10; i++) { fake.update(1 / 30); rp.update(1 / 30); }
    window.CR.aim({ x, y, z }, 3.4, 0.4, 0.5, 1.2, 45); rp.update(0.001);
  });
  await R.shot('coop-rod-' + tag);
}
await R.close();
