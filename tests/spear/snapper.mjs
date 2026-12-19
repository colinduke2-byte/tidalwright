// Phase 14 (snapper): the spear locks on and lands a red snapper, one at a cleaner station and one in a school.
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/spear/snapper.mjs      (browser, about 3 minutes)
// The throws are side on and from a quarter (90, 120 then 60 degrees off the fish's nose), not head on: a side shot goes in
// behind the gills and holds (spear.js placement and rollShot; tests/spear/feel-node.mjs checks the numbers in node).
// The player could not aim at red snapper. The ones waiting at a cleaner station (critters.js createCleaners) were not spear
// targets at all; this checks, through the real aim (player.js solveAim) and the real throw, that a station snapper and a
// school snapper (sealife.js) both lock and are caught, logged as a spear catch, and leave the water where they were.
import { open } from '../dive/harness.mjs';
const h = await open('index-spear.html', 'play=1&hour=11&mute=1');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) { fails++; process.exitCode = 1; } };
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceFallback(); __tw.cam.debug.forceCapture(true); __tw.player.spearKit.rng = () => 0.3; __tw.player.spearKit.craft = false; });

// One shot through the real aim: `find()` returns the target's current hit (or null when it is gone). The diver hangs `back` m
// from it, the camera is turned onto it, the spear is drawn and loosed.
async function shoot(kind, ang = 90, back = 3.2) {
  return h.ev(([kind, ang, back]) => {
    const T = __tw, P = T.player, D = P.debug, el = T.renderer.domElement, C = T.critters, W = T.world;
    let find = null, pos = null, how = null, yawOf = null, whereOf = null;   // find: its spear hit or null; whereOf: where the fish is (to turn the camera on it)
    const spots = [[W.reef.x, W.reef.z]]; for (let a = 0; a < 6.28; a += 0.8) for (const r of [40, 90, 160, 260]) spots.push([W.reef.x + Math.cos(a) * r, W.reef.z + Math.sin(a) * r]);
    if (kind === 'station') {
      // a station the world put on the reef, else one added at a reef spot the way kelpforest.js adds sites (the same system)
      const at = (x, z) => { P.breath = 1; P.setMode('dive', { x, z, y: W.groundAt(x, z) + 3, facing: 0 }); P.velocity.set(0, 0, 0); T.advance(2); return C.systems.cleaners.slots.find((q) => q.on) ?? null; };
      let S = null;
      for (const [x, z] of spots) { if (W.groundAt(x, z) > -4) continue; S = at(x, z); if (S) { how = 'world'; break; } }
      if (!S) for (const [x, z] of spots) { const g = W.groundAt(x, z); if (g > -5 || g < -16) continue; C.spawner.add('cleaner', [{ x, z }], 'snapper-test'); S = at(x + 6, z); if (S) { how = 'added'; break; } }
      if (S) {
        P.setMode('dive', { x: S.cx + 7, z: S.cz, y: S.cy + 1, facing: -Math.PI / 2 }); P.velocity.set(0, 0, 0);   // 7 m off: outside the 4 m a diver needs to queue
        for (let k = 0; k < 240 && !S.clients.some((q) => q.mode === 'wait' || q.mode === 'clean'); k++) { P.breath = 1; T.advance(0.5); }
        const i = S.clients.findIndex((q) => q.mode === 'wait' || q.mode === 'clean');
        if (i >= 0) {
          find = () => (S.clients[i].mode === 'away' ? null : C.spearNear(S.clients[i].x, S.clients[i].y, S.clients[i].z, 2).find((q) => q.client && q.station === S && q.slot === i) ?? null);
          yawOf = () => S.clients[i].yaw; whereOf = () => (S.clients[i].mode === 'away' ? null : S.clients[i]);
          pos = { x: S.clients[i].x, y: S.clients[i].y, z: S.clients[i].z, mode: S.clients[i].mode, how };
        }
      }
    } else {
      for (const [x, z] of spots) {
        const g = W.groundAt(x, z); if (g > -5) continue;
        P.breath = 1; P.setMode('dive', { x, z, y: g + 3, facing: 0 }); P.velocity.set(0, 0, 0); T.life.reset?.(P.position); T.advance(1.5);
        const f0 = T.life.fishNear(x, g + 3, z, 60).find((f) => f.species.id === 'snapper' && f.y < -1.5);
        if (!f0) continue;
        const pop = f0.pop, idx = f0.index;
        find = () => (pop.gone[idx] > 0 ? null : T.life.fishNear(pop.p[idx * 3], pop.p[idx * 3 + 1], pop.p[idx * 3 + 2], 3).find((q) => q.pop === pop && q.index === idx) ?? null);
        yawOf = () => pop.yaw[idx]; whereOf = find;
        pos = { x: f0.x, y: f0.y, z: f0.z };
        break;
      }
    }
    if (!whereOf || !whereOf()) return { found: false, how, cleanerSites: C.sites('cleaner').length };
    const f = whereOf(), wasTarget = !!find();
    // `back` m from it, `ang` degrees off its nose (90: side on). Its first runs, from the side or behind, took tail shots that
    // tore free: spear.js scored where the tip was when it came within reach (short of the body), and a name clash made every
    // gill and body shot on a snapper over 1.5 kg tear. Both are fixed; this throws from the side again.
    const fy = yawOf(), fx = Math.sin(fy), fz = Math.cos(fy), sx = Math.cos(fy), sz = -Math.sin(fy), ca = Math.cos(ang * Math.PI / 180), sa = Math.sin(ang * Math.PI / 180);
    const dx = f.x + (fx * ca + sx * sa) * back, dz = f.z + (fz * ca + sz * sa) * back, face = Math.atan2(f.x - dx, f.z - dz);
    T.state.g.bag.length = 0; P.breath = 1;
    P.setMode('dive', { x: dx, z: dz, y: f.y, facing: face }); P.velocity.set(0, 0, 0); T.cam.reset(face, 0.1); T.cam.settle(); T.advance(0.3);
    const centre = () => { for (let k = 0; k < 8; k++) { const q = whereOf(); if (!q) return; const v = T.camera.position.clone().set(q.x, q.y, q.z).project(T.camera); T.cam.turn(v.x * 640 * 0.0011, -v.y * 360 * 0.0011); T.advance(1 / 30); } };
    centre(); el.dispatchEvent(new PointerEvent('pointerdown', { button: 0 })); T.advance(0.3); centre(); T.advance(0.4); centre();
    const place = D.aim.locked && D.aim.lock ? P.spearKit.preview(D.aim.lock, D.aim.dir) : null, lock = D.aim.lock, locked = !!(D.aim.locked && lock && lock.species.id === 'snapper'), lockedStation = !!(locked && lock.client), inReach = !!D.aim.inReach;
    const e0 = T.log.entries.length; P.message = '';
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
    let hit = null; for (let i = 0; i < 900; i++) { T.advance(1 / 30); if (D.spear.hit && !hit) hit = D.spear.hit.species.id; if (D.spear.state === 'hand' && i > 8) break; }
    const e = T.log.entries[T.log.entries.length - 1];
    return { found: true, at: pos, wasTarget, place, locked, lockedStation, inReach, hit, caught: T.log.entries.length - e0, entry: e && T.log.entries.length > e0 ? { id: e.speciesId, method: e.method, kg: e.weight, len: e.length } : null,
      shot: P.spearKit.K.shot ? (({ place, hold, stoned, fight, big, ratio }) => ({ place, hold, stoned, fight, big, ratio }))(P.spearKit.K.shot) : null, gear: P.spearKit.K.gear.id, tip: P.spearKit.K.tip, msg: P.message, gone: !find(), taken: C.stats.clientsTaken || 0 };
  }, [kind, ang, back]);
}

// Up to three throws at each, side on, then from a rear and a front quarter (a fish that turns as the point arrives can still
// take it in the tail and tear free, as the spear means it to): every throw must lock, one must land, and every hit anywhere
// but the tail must land (the dice are at 0.3: rollShot holds a gill, body or head shot on a snapper, and lands a big one).
const ANGLES = [90, 120, 60];
async function series(kind) {
  const runs = [];
  for (let n = 0; n < 3; n++) { const r = await shoot(kind, ANGLES[n]); r.ang = ANGLES[n]; runs.push(r); console.log(kind, n + 1, JSON.stringify(r)); if (!r.found || r.caught) break; }
  return runs;
}
const heldWhereHit = (runs) => runs.every((r) => !r.hit || !r.shot || r.shot.place === 'tail' || r.caught === 1);
const ST = await series('station'), st = ST[ST.length - 1];
ok('a cleaner station with a red snapper waiting was found', ST[0].found, JSON.stringify(ST[0]));
if (ST[0].found) {
  ok('station snapper: it is a spear target (critters.spearNear), every throw', ST.every((r) => r.wasTarget), JSON.stringify(ST.map((r) => r.wasTarget)));
  ok('station snapper: the aim locks on it, every throw', ST.every((r) => r.locked && r.lockedStation), JSON.stringify(ST.map((r) => r.locked)));
  ok('station snapper: speared, logged as a spear catch of red snapper', st.hit === 'snapper' && st.caught === 1 && st.entry && st.entry.id === 'snapper' && st.entry.method === 'spear', JSON.stringify(st));
  ok('station snapper: each one hit has left the station', st.gone && st.taken === ST.filter((r) => r.hit).length, JSON.stringify(st));
  ok('station snapper: every hit that was not in the tail was landed', heldWhereHit(ST), JSON.stringify(ST.map((r) => [r.ang, r.shot && r.shot.place, r.caught])));
}
const SC = await series('school'), sc = SC[SC.length - 1];
ok('a school of red snapper was found near the reef', SC[0].found, JSON.stringify(SC[0]));
if (SC[0].found) {
  ok('school snapper: the aim locks on it, every throw', SC.every((r) => r.locked), JSON.stringify(SC.map((r) => r.locked)));
  ok('school snapper: speared, logged as a spear catch of red snapper', sc.hit === 'snapper' && sc.caught === 1 && sc.entry && sc.entry.id === 'snapper' && sc.entry.method === 'spear', JSON.stringify(sc));
  ok('school snapper: it is out of the water where it swam', sc.gone, JSON.stringify(sc));
  ok('school snapper: every hit that was not in the tail was landed', heldWhereHit(SC), JSON.stringify(SC.map((r) => [r.ang, r.shot && r.shot.place, r.caught])));
}
ok('no page errors', !h.errors.some((e) => e.startsWith('pageerror')), h.errors.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await h.close();
