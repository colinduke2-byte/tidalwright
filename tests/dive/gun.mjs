// Spearguns held and shot like guns: the barrel follows the aim, a click fires at once, the shaft is reeled back
// along the line and the bands go back on; the pole spear still throws.
// node --import ./tests/zone/on-index.mjs tests/dive/gun.mjs        (screenshots in p4shots/gun/)
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = ROOT + 'p4shots/gun/'; mkdirSync(SHOTS, { recursive: true });
const h = await open('index.html', 'play=1&hour=11&mute=1');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceCapture(true); __tw.player.spearKit.rng = () => 0.5; });
await h.page.mouse.move(640, 360);
// a screenshot from a camera put beside the diver (ang: radians round from straight ahead, dist m, up m above the hand)
const shot = async (name, ang = 1.2, dist = 2.6, up = 0.4) => {
  await h.ev(([ang, dist, up]) => { const T = __tw, P = T.player, c = T.camera, hd = P.hand.getWorldPosition(c.position.clone()), a = P.facing + ang;
    c.position.set(hd.x + Math.sin(a) * dist, hd.y + up, hd.z + Math.cos(a) * dist); c.lookAt(hd.x + Math.sin(P.facing) * 0.5, hd.y, hd.z + Math.cos(P.facing) * 0.5); c.updateMatrixWorld(); T.noRender = false; }, [ang, dist, up]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: SHOTS + name + '.png' });
  await h.ev(() => { __tw.noRender = true; });
};
// the state of the gun: its barrel axis against the aim, where the hand is, the shaft, the bands
const G = () => h.ev(() => {
  const T = __tw, P = T.player, kit = P.spearKit, D = P.debug, g = kit.debug.gun, A = D.aim;
  const ax = new T.camera.position.constructor(0, 0, 1).applyQuaternion(g.quaternion);
  const deg = (a, b) => +(Math.acos(Math.max(-1, Math.min(1, a.dot(b) / a.length() / b.length()))) * 180 / Math.PI).toFixed(2);
  const toAim = A.raw.clone().sub(kit.muzzle);
  const hand = P.hand.getWorldPosition(new T.camera.position.constructor()), head = P.model.getObjectByName ? null : null;
  const sh = P.debug.anim ? null : null;
  const spear = T.scene.getObjectByName('spear');
  return { mode: P.mode, gear: kit.gear.id, vis: g.visible, charge: P.charge, state: D.spear.state, bands: kit.bands, load: +kit.loadPhase.toFixed(2), left: kit.loadHandOn,
    axis: [+ax.x.toFixed(2), +ax.y.toFixed(2), +ax.z.toFixed(2)], vsAim: deg(ax, A.dir), vsCross: deg(ax, toAim),
    handY: +(hand.y - P.position.y).toFixed(2), handFwd: +((hand.x - P.position.x) * Math.sin(P.facing) + (hand.z - P.position.z) * Math.cos(P.facing)).toFixed(2),
    spearVsGun: +spear.position.distanceTo(g.position).toFixed(2), spearAxis: deg(new T.camera.position.constructor(0, 0, 1).applyQuaternion(spear.quaternion), ax),
    tether: T.scene.children.some((o) => o.isMesh && o.visible && o.scale.z > 1 && o.material?.color?.getHexString?.() === 'f4fbff'),
    pos: P.position.toArray().map((v) => +v.toFixed(1)) };
});
const camRay = () => h.ev(() => { const r = __tw.player.aimRay; return r ? r.direction.toArray().map((v) => +v.toFixed(3)) : null; });

// ---- 1. band gun under water
await h.ev(() => { const T = __tw; T.state.g.upgrades.spear = 2; T.player.tool = 'spear'; T.player.breath = 1; __twTeleport(-200, -300, 'dive', -4, 0, 0.35); T.life.reset?.(T.player.position); T.advance(0.6); T.player.breath = 1; });
let g = await G();
ok('band gun equipped, carried in the water along the body', g.gear === 'gun' && g.vis && g.bands === 3 && g.axis[1] < 0.5, JSON.stringify(g));
await h.page.mouse.down({ button: 'right' }); await h.adv(0.5);
g = await G();
ok('dive: right mouse raises the gun, barrel along the aim', g.charge === 1 && g.vsAim < 1.5 && g.vsCross < 3, JSON.stringify(g));
ok('dive: the arm is out in front and the shaft lies in the gun', g.handFwd > 0.35 && g.spearVsGun < 0.2 && g.spearAxis < 1, JSON.stringify(g));
await shot('aim-underwater');
// a click fires on the next frame: no draw
await h.page.mouse.down(); await h.page.mouse.up(); await h.ev(() => __tw.advance(1 / 30));
g = await G();
const kick = await h.ev(() => __tw.player.debug.st.recoilT);
ok('a click fires at once, with a kick', g.state === 'fly' && kick > 0.5, JSON.stringify({ state: g.state, kick }));
await h.adv(0.1);
const line = await h.ev(() => { const T = __tw, P = T.player, kit = P.spearKit, S = P.debug.spear; const tail = S.pos.clone().addScaledVector(S.dir, -0.12);
  const teth = T.scene.children.find((o) => o.isMesh && o.visible && o.material?.color?.getHexString?.() === 'f4fbff' && Math.abs(o.scale.z - tail.distanceTo(kit.muzzle)) < 0.05);
  return { state: S.state, from: teth ? +teth.position.distanceTo(kit.muzzle).toFixed(3) : null, len: +tail.distanceTo(kit.muzzle).toFixed(2) }; });
ok('in flight the line runs from the muzzle to the shaft', line.from !== null && line.from < 0.02 && line.len > 1, JSON.stringify(line));
await shot('flight-line-underwater');
await h.page.mouse.up({ button: 'right' });
// the shaft comes back, slides in, and the three bands go back on one at a time
let back = -1, full = -1, sawLoad = false, sawLeft = false, loadShot = false;
for (let i = 0; i < 200; i++) {
  await h.ev(() => __tw.advance(1 / 30)); const s = await h.ev(() => ({ st: __tw.player.debug.spear.state, b: __tw.player.spearKit.bands, l: __tw.player.spearKit.loadPhase, left: __tw.player.spearKit.loadHandOn }));
  if (back < 0 && s.st === 'hand') back = (i + 1) / 30;
  if (s.l >= 0) sawLoad = true; if (s.left) sawLeft = true;
  if (!loadShot && s.b === 1 && s.l > 0.5) { loadShot = true; await shot('reloading-underwater'); }
  if (s.b === 3) { full = (i + 1) / 30; break; }
}
ok('the shaft is reeled back to the gun', back > 0 && back < 3, 'back after ' + back + ' s');
ok('the bands go back on, the free hand pulling each one', full > back + 1.5 && sawLoad && sawLeft, JSON.stringify({ back, full, sawLoad, sawLeft }));
g = await G(); ok('loaded: the shaft is home in the gun', g.spearVsGun < 0.2 && g.spearAxis < 1, JSON.stringify(g));

// ---- 1b. swimming at the surface: the same, aimed down into the water
await h.ev(() => { const T = __tw; T.player.breath = 1; __twTeleport(-200, -300, 'swim', null, 0, 0.5); T.advance(0.6); });
g = await G(); ok('swim: carried along the body, pointing forward', g.mode === 'swim' && g.vis && Math.abs(g.axis[1]) < 0.3, JSON.stringify(g));
await h.page.mouse.down({ button: 'right' }); await h.adv(0.5);
g = await G(); ok('swim: raised, barrel along the aim', g.charge === 1 && g.vsAim < 1.5 && g.vsCross < 3, JSON.stringify(g));
await h.page.mouse.up({ button: 'right' }); await h.adv(0.3);

// ---- 2. standing in shallow water and on land
const spot = await h.ev(() => {
  const W = __tw.world, d = W.dock; const x0 = d ? d.x : 0, z0 = d ? d.zroot : 0;
  for (let r = 4; r < 200; r += 1.5) for (let a = 0; a < 6.28; a += 0.2) { const x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, gy = W.groundAt(x, z); if (gy < -0.45 && gy > -0.85 && W.groundAt(x + Math.sin(a) * 6, z + Math.cos(a) * 6) < gy - 0.3) return { x, z, a, gy }; }
  return null; });
await h.ev((p) => { const T = __tw; __twTeleport(p.x, p.z, 'walk', null, p.a, 0.25); T.advance(1.2); }, spot);
g = await G();
ok('standing: held in one hand, forward and a little down, never upright', g.mode === 'walk' && g.vis && g.axis[1] < -0.1 && g.axis[1] > -0.6 && g.handY > 0.5 && g.handY < 1.2, JSON.stringify({ spot, g }));
await shot('standing-holding', -1.3, 2.4, 0.3);
await h.page.mouse.down({ button: 'right' }); await h.adv(0.5);
g = await G();
ok('land: raised to the eye, barrel along the aim', g.charge === 1 && g.vsAim < 1.5 && g.vsCross < 3 && g.handY > 1.3, JSON.stringify(g));
await shot('aim-land');
await h.page.mouse.down(); await h.page.mouse.up(); await h.ev(() => __tw.advance(1 / 30));
g = await G(); ok('land: a click fires at once', g.state === 'fly', g.state);
await h.adv(0.15); await shot('flight-line-land');
await h.page.mouse.up({ button: 'right' }); await h.adv(2.5);
await shot('reloading-land');
g = await G(); ok('land: the shaft came back', g.state === 'hand', JSON.stringify(g));
// a click without aiming fires too (along the crosshair), once a band is on
await h.adv(3);
await h.page.mouse.down(); await h.page.mouse.up(); await h.ev(() => __tw.advance(1 / 30));
g = await G(); ok('a click without raising it fires straight away', g.state === 'fly', g.state);
await h.adv(3);

// ---- 3. the pneumatic: one push loads it
await h.ev(() => { const T = __tw; T.state.g.upgrades.spear = 3; T.player.breath = 1; __twTeleport(-200, -300, 'dive', -4, 0, 0.35); T.advance(0.6); });
await h.page.mouse.down(); await h.page.mouse.up(); await h.ev(() => __tw.advance(1 / 30));
g = await G(); ok('pneumatic: a click fires', g.gear === 'pneu' && g.state === 'fly', JSON.stringify(g));
let pushed = false;
for (let i = 0; i < 150; i++) { await h.ev(() => __tw.advance(1 / 30)); const s = await G(); if (s.left && s.spearVsGun > 0.2) pushed = true; if (s.bands === 1) break; }
g = await G(); ok('pneumatic: the shaft is pushed home and the gun is loaded', pushed && g.bands === 1 && g.spearVsGun < 0.2, JSON.stringify({ pushed, g }));
await shot('pneumatic');

// ---- 4. the pole spear still throws: hold to draw, release to throw
await h.ev(() => { const T = __tw; T.state.g.upgrades.spear = 0; T.player.breath = 1; __twTeleport(-200, -300, 'dive', -4, 0, 0.35); T.advance(0.6); });
await h.page.mouse.down(); await h.adv(0.4);
const pole = await h.ev(() => ({ c: __tw.player.charge, s: __tw.player.debug.spear.state, gun: __tw.player.spearKit.debug.gun.visible }));
await h.page.mouse.up(); await h.ev(() => __tw.advance(1 / 30));
const pole2 = await h.ev(() => __tw.player.debug.spear.state);
ok('pole spear: a draw, then a throw on release, no gun', pole.c > 0.5 && pole.s === 'hand' && !pole.gun && pole2 === 'fly', JSON.stringify({ pole, pole2 }));
await h.adv(3);
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
