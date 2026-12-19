// Phase 14 (snapper): the spear locks on and lands a red snapper, one at a cleaner station and one in a school.
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/spear/snapper.mjs      (browser, about 2 minutes)
// The player could not aim at red snapper. The ones waiting at a cleaner station (critters.js createCleaners) were not spear
// targets at all; this checks, through the real aim (player.js solveAim) and the real throw, that a station snapper and a
// school snapper (sealife.js) both lock and are caught, logged as a spear catch, and leave the water where they were.
import { open } from '../dive/harness.mjs';
const h = await open('index-spear.html', 'play=1&hour=11&mute=1');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) { fails++; process.exitCode = 1; } };
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceFallback(); __tw.cam.debug.forceCapture(true); __tw.player.spearKit.rng = () => 0.3; __tw.player.spearKit.craft = false; });

// One shot through the real aim: `find()` returns the target's current hit (or null when it is gone). The diver hangs `back` m
// from it, the camera is turned onto it, the spear is drawn and loosed.
async function shoot(kind, back = 3.2) {
  return h.ev(([kind, back]) => {
    const T = __tw, P = T.player, D = P.debug, el = T.renderer.domElement, C = T.critters, W = T.world;
    let find = null, pos = null;
    if (kind === 'station') {
      const sites = C.sites('cleaner').filter((s) => s.depth > 4).sort((a, b) => Math.hypot(a.x - W.reef.x, a.z - W.reef.z) - Math.hypot(b.x - W.reef.x, b.z - W.reef.z));
      for (const s of sites.slice(0, 6)) {
        P.breath = 1; P.setMode('dive', { x: s.x + 7, z: s.z, y: W.groundAt(s.x, s.z) + 3, facing: -Math.PI / 2 }); P.velocity.set(0, 0, 0); T.advance(1.5);
        const S = C.systems.cleaners.slots.find((q) => q.on && q.site === s); if (!S) continue;
        for (let k = 0; k < 40 && !S.clients.some((q) => q.mode === 'wait' || q.mode === 'clean'); k++) T.advance(0.5);
        const i = S.clients.findIndex((q) => q.mode === 'wait' || q.mode === 'clean'); if (i < 0) continue;
        find = () => C.spearNear(S.clients[i].x, S.clients[i].y, S.clients[i].z, 2).find((q) => q.client && q.station === S && q.slot === i && S.clients[i].mode !== 'away') ?? null;
        pos = { x: S.clients[i].x, y: S.clients[i].y, z: S.clients[i].z, mode: S.clients[i].mode };
        break;
      }
    } else {
      const spots = [[W.reef.x, W.reef.z]]; for (let a = 0; a < 6.28; a += 0.8) for (const r of [40, 90, 160, 260]) spots.push([W.reef.x + Math.cos(a) * r, W.reef.z + Math.sin(a) * r]);
      for (const [x, z] of spots) {
        const g = W.groundAt(x, z); if (g > -5) continue;
        P.breath = 1; P.setMode('dive', { x, z, y: g + 3, facing: 0 }); P.velocity.set(0, 0, 0); T.life.reset?.(P.position); T.advance(1.5);
        const f0 = T.life.fishNear(x, g + 3, z, 60).find((f) => f.species.id === 'snapper' && f.y < -1.5);
        if (!f0) continue;
        const pop = f0.pop, idx = f0.index;
        find = () => (pop.gone[idx] > 0 ? null : T.life.fishNear(pop.p[idx * 3], pop.p[idx * 3 + 1], pop.p[idx * 3 + 2], 3).find((q) => q.pop === pop && q.index === idx) ?? null);
        pos = { x: f0.x, y: f0.y, z: f0.z };
        break;
      }
    }
    if (!find || !find()) return { found: false };
    const f = find();
    T.state.g.bag.length = 0; P.breath = 1;   // the diver hangs `back` m off it along -x, facing +x
    P.setMode('dive', { x: f.x - back, z: f.z, y: f.y, facing: Math.PI / 2 }); P.velocity.set(0, 0, 0); T.cam.reset(Math.PI / 2, 0.1); T.cam.settle(); T.advance(0.3);
    const centre = () => { for (let k = 0; k < 8; k++) { const q = find(); if (!q) return; const v = T.camera.position.clone().set(q.x, q.y, q.z).project(T.camera); T.cam.turn(v.x * 640 * 0.0011, -v.y * 360 * 0.0011); T.advance(1 / 30); } };
    centre(); el.dispatchEvent(new PointerEvent('pointerdown', { button: 0 })); T.advance(0.3); centre(); T.advance(0.4); centre();
    const lock = D.aim.lock, locked = !!(D.aim.locked && lock && lock.species.id === 'snapper'), lockedStation = !!(locked && lock.client), inReach = !!D.aim.inReach;
    const e0 = T.log.entries.length; P.message = '';
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
    let hit = null; for (let i = 0; i < 240; i++) { T.advance(1 / 30); if (D.spear.hit && !hit) hit = D.spear.hit.species.id; if (D.spear.state === 'hand' && i > 8) break; }
    const e = T.log.entries[T.log.entries.length - 1];
    return { found: true, at: pos, locked, lockedStation, inReach, hit, caught: T.log.entries.length - e0, entry: e && T.log.entries.length > e0 ? { id: e.speciesId, method: e.method, kg: e.weight, len: e.length } : null,
      msg: P.message, gone: !find(), taken: C.stats.clientsTaken || 0 };
  }, [kind, back]);
}

const st = await shoot('station');
console.log('station', JSON.stringify(st));
ok('a cleaner station with a red snapper waiting was found', st.found);
if (st.found) {
  ok('station snapper: the aim locks on it', st.locked && st.lockedStation, JSON.stringify(st));
  ok('station snapper: speared, logged as a spear catch of red snapper', st.hit === 'snapper' && st.caught === 1 && st.entry && st.entry.id === 'snapper' && st.entry.method === 'spear', JSON.stringify(st));
  ok('station snapper: it has left the station', st.gone && st.taken === 1, JSON.stringify(st));
}
const sc = await shoot('school');
console.log('school', JSON.stringify(sc));
ok('a school of red snapper was found near the reef', sc.found);
if (sc.found) {
  ok('school snapper: the aim locks on it', sc.locked, JSON.stringify(sc));
  ok('school snapper: speared, logged as a spear catch of red snapper', sc.hit === 'snapper' && sc.caught === 1 && sc.entry && sc.entry.id === 'snapper' && sc.entry.method === 'spear', JSON.stringify(sc));
  ok('school snapper: it is out of the water where it swam', sc.gone, JSON.stringify(sc));
}
ok('no page errors', !h.errors.some((e) => e.startsWith('pageerror')), h.errors.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await h.close();
