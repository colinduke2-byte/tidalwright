// The fun check. node tests/shark/bot.mjs [area] [minutes] [seeds]
// A scripted diver plays "typical" spear fishing in a shark area for N minutes of game time, twice: attentive and careless.
//   both      dive to the reef, swim about, spear a fish every 20 to 30 s (a real hit: blood in the water, the catch goes in
//             the bag), come up for air when breath is low, go back to the boat every 4 minutes to empty the bag (30 s out of
//             the water).
//   attentive reacts the way a player who watches would: 0.6 s after the warning pulse or the edge glow starts it turns to
//             look at the shark; if the shark is within jab reach, or still displaying after 2.5 s of being watched, it jabs.
//   careless  never looks, never jabs; after a bite it keeps going.
// Reports bumps, bites, black-outs, steals per 10 minutes for each, and the worst health.
import { open } from './lib.mjs';
const AREAS = { cays: [4300, -300, 7], atoll: [1900 + 520, -1300, 8], wrecks: [3250, -3240, 16], trench: [600, 6900, 80], whalebone: [700, 5700 - 900, 30], home: [60, -84, 5] };
const area = process.argv[2] || 'cays', minutes = Number(process.argv[3] || 10), seeds = Number(process.argv[4] || 2);
const h = await open();
if (process.env.TRACE) await h.ev(() => { globalThis.__trace = true; });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
const A = AREAS[area], spot = area === 'home' ? { x: A[0], z: A[1] } : await h.findWater(A[0], A[1], A[2], area === 'trench' ? 0 : 300);
const rows = [];
for (const who of ['attentive', 'careless']) for (let seed = 0; seed < seeds; seed++) {
  const r = await h.ev(([spot, who, minutes, seed, area]) => {
    const T = __tw, P = T.player, S = T.sharks, D = T.danger, st = T.state;
    // fresh start
    st.g.bag = []; D.health = 1; D.grace = 0; S.debug.clear(); S.debug.G.lull = 0; S.debug.G.censusT = 0; S.debug.G.said = {};
    for (const k in S.counts) S.counts[k] = 0; D.counts.hurt = 0; D.counts.blackouts = 0;
    st.g.day = 2 + seed * 3; st.g.time = (10 + seed) / 24 * 1200;
    __twTeleport(spot.x, spot.z, 'dive', -3, 0, 0.15); T.life.reset(P.position); T.boat.position.set(spot.x + 25, 0, spot.z + 25);
    // the mouse aims by the crosshair at the screen centre (as with the mouse captured)
    const el = T.renderer.domElement, R = el.getBoundingClientRect(), mid = { clientX: R.left + R.width / 2, clientY: R.top + R.height / 2, button: 0, bubbles: true };
    T.cam.debug.forceFallback(); window.dispatchEvent(new PointerEvent('pointermove', mid));
    el.dispatchEvent(new PointerEvent('pointerdown', mid)); window.dispatchEvent(new PointerEvent('pointerup', mid)); T.advance(0.3);
    let holdN = 0, pitchNow = 0.12;
    let rng = 12345 + seed * 777; const rnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
    const dt = 1 / 30, N = Math.round(minutes * 60 / dt);
    let nextSpear = 15, heading = 0, turnT = 0, boatT = 240, outT = 0, noticeT = -1, watchT = 0, minHp = 1, wetTime = 0, lookYaw = 0, spears = 0;
    let warnedBeforeBite = 0, bitesSeen = 0, lastDisplay = -99, yawNow = 0;
    const log = [];
    const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    for (let i = 0; i < N; i++) {
      const t = i * dt; T.keys.clear();
      const wet = P.mode === 'swim' || P.mode === 'dive';
      if (D.blackedOut) { T.advance(dt, dt); outT = 20; continue; }
      if (!wet) {   // on the boat (trip, or after a black-out): rest, empty the bag, dive back in
        if (outT <= 0) outT = 30;
        outT -= dt; st.g.bag = st.g.bag.filter((f) => f.loot);
        if (outT <= 0) { __twTeleport(spot.x + (rnd() - 0.5) * 30, spot.z + (rnd() - 0.5) * 30, 'dive', -3, heading, 0.15); T.boat.position.set(spot.x + 25, 0, spot.z + 25); boatT = 240; }
        T.advance(dt, dt); continue;
      }
      wetTime += dt; boatT -= dt;
      if (boatT <= 0) { P.setMode('helm'); outT = 30; T.advance(dt, dt); continue; }
      // typical play: wander, keep 3 to 5 m down, come up when the air is low
      turnT -= dt; if (turnT <= 0) { turnT = 4 + rnd() * 5; heading += (rnd() - 0.5) * 2.2; const dx = spot.x - P.position.x, dz = spot.z - P.position.z; if (Math.hypot(dx, dz) > 35) heading = Math.atan2(dx, dz); }
      const g = T.world.groundAt(P.position.x, P.position.z);
      const air = P.breath < 0.3 || (P.mode === 'swim' && P.breath < 0.95);
      let wantYaw = heading, wantPitch = 0.12;
      // ---- the attentive player ----
      const threat = S.threat, warned = threat > 0.5 || S.edge.a > 0.25;
      let jab = false;
      if (who === 'attentive') {
        if (warned) { if (noticeT < 0) noticeT = 0.6; else noticeT = Math.max(0, noticeT - dt); } else { noticeT = -1; watchT = 0; }
        if (warned && noticeT <= 0) {
          // look at the most threatening shark
          let best = null, bt = -1; for (const s of S.list) { const th = s.state === 'charge' ? 3 : s.state === 'display' ? 2 : s.state === 'steal' ? 1.5 : s.state === 'orbit' ? s.esc : -1; if (th > bt && s.dist < 18) { bt = th; best = s; } }
          if (best) {
            const c = T.camera.position;   // put the crosshair on it
            wantYaw = Math.atan2(best.x - c.x, best.z - c.z); wantPitch = Math.atan2(c.y - best.y, Math.hypot(best.x - c.x, best.z - c.z)); watchT += dt;
            const facing = Math.abs(wrapA(wantYaw - yawNow)) < 0.12;
            if (facing && (best.dist < 3.6 + best.K.L * 0.3 || (best.state === 'display' && watchT > 2.5) || best.state === 'charge') && S.debug.G.jabCool <= 0 && holdN === 0 && P.debug.spear.state === 'hand') jab = true;
          }
        }
      }
      // the view turns like a mouse would: up to 3.5 rad/s
      yawNow += Math.max(-3.5 * dt, Math.min(3.5 * dt, wrapA(wantYaw - yawNow)));
      pitchNow += Math.max(-2 * dt, Math.min(2 * dt, wantPitch - pitchNow));
      T.cam.reset(yawNow, pitchNow);
      if (air) T.keys.add('Space'); else if (P.mode === 'swim') T.keys.add('KeyC'); else if (P.position.y > Math.max(-4, g + 1.5)) T.keys.add('KeyC');
      if (!(who === 'attentive' && warned && noticeT <= 0)) T.keys.add('KeyW');
      // spear a fish now and then (a real catch: the bag fills, blood in the water)
      nextSpear -= dt;
      if (nextSpear <= 0 && P.mode === 'dive' && !(who === 'attentive' && warned)) {
        nextSpear = 20 + rnd() * 10; spears++;
        const sp = P.debug.spear, f = { x: P.position.x + Math.sin(yawNow) * 4, y: P.position.y - 0.3, z: P.position.z + Math.cos(yawNow) * 4 };
        // stage a hit the way player.js does it: the fish on the point, hauled back in
        const species = T.life.populations.find((p) => p.sp.id === 'snapper').sp;
        const fm = (P.debug._fm ||= (() => { let m = null; T.scene.traverse((o) => { if (!m && o.name === 'sealife-snapper' && o.count === 1) m = o; }); return m; })());
        sp.dir.set(Math.sin(yawNow), -0.05, Math.cos(yawNow)).normalize(); sp.pos.set(f.x, f.y, f.z).addScaledVector(sp.dir, -1.2 + 0.25);
        sp.hit = { species, length: 0.6, weight: 2.8, pop: null, index: -1, x: f.x, y: f.y, z: f.z, radius: 0.2 }; sp.fishMesh = fm || { visible: true, setMatrixAt() {}, instanceMatrix: {}, geometry: { getAttribute() { return null; } } }; sp.fishScale = 1;
        sp.state = 'stop'; sp.t = 0; sp.stuck = false;
      }
      const before = S.counts.bites;
      // a jab is a short click: the button is down for 4 frames
      if (jab) { el.dispatchEvent(new PointerEvent('pointerdown', mid)); holdN = 4; }
      else if (holdN > 0 && --holdN === 0) window.dispatchEvent(new PointerEvent('pointerup', mid));
      T.advance(dt, dt);
      for (const s of S.list) if (s.state === 'display') lastDisplay = t;
      if (globalThis.__trace && who === 'attentive') for (const s of S.list) if ((s.state === 'display' || s.state === 'charge') && i % 6 === 0) log.push([+t.toFixed(1), s.state, +s.dist.toFixed(1), s.watched, +s.nerveT.toFixed(1), +s.dispT.toFixed(1), warned, +noticeT.toFixed(1), +wrapA(wantYaw - yawNow).toFixed(2), jab, P.mode, +S.edge.a.toFixed(2)].join(' '));
      if (S.counts.bites > before) { bitesSeen++; if (t - lastDisplay < 6) warnedBeforeBite++; log.push(['bite', +t.toFixed(0), +P.health.toFixed(2)]); }
      minHp = Math.min(minHp, P.health);
    }
    T.keys.clear();
    return { who, seed, area, c: { ...S.counts }, blackouts: D.counts.blackouts, minHp: +minHp.toFixed(2), endHp: +P.health.toFixed(2), wetMin: +(wetTime / 60).toFixed(1), spears, bag: st.g.bag.length, warnedBeforeBite, bitesSeen, log,
      sounds: S.sound.played, msg: P.message };
  }, [spot, who, minutes, seed, area]);
  rows.push(r);
  const k = 10 / minutes;
  console.log(`${r.who.padEnd(9)} seed ${r.seed} ${area}: per 10 min -> curious ${(r.c.curious * k).toFixed(1)} displays ${(r.c.displays * k).toFixed(1)} charges ${(r.c.charges * k).toFixed(1)} bumps ${(r.c.bumps * k).toFixed(1)} bites ${(r.c.bites * k).toFixed(1)} black-outs ${(r.blackouts * k).toFixed(1)} | spear steals ${(r.c.steals * k).toFixed(1)} bag steals ${(r.c.bagSteals * k).toFixed(1)} jabs ${(r.c.jabs * k).toFixed(1)} faced down ${(r.c.facedDown * k).toFixed(1)} | min health ${r.minHp} | ${r.spears} fish speared, ${r.wetMin} min in the water | bites after a display: ${r.warnedBeforeBite}/${r.bitesSeen} ${JSON.stringify(r.log)}`);
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
