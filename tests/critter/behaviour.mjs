// Agent N: numeric checks for critters.js and guides.js memory (index-critter.html, headless).
//   node tests/critter/behaviour.mjs
import { open } from './lib.mjs';
const T = await open('play=1&hour=11');
const results = [];
const check = (name, ok, info) => { results.push({ name, ok: !!ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + '  ' + JSON.stringify(info)); };
try {
  await T.ev(() => { localStorage.clear(); const tw = window.__tw; tw.state.g.friends = {}; const adv = tw.advance; tw.advance = (s) => { tw.player.breath = 1; adv(s); }; });

  // ---------- 1. hermit crab shell vacancy chain
  const swap = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, reef = tw.world.reef;
    window.__twTeleport(reef.x, reef.z, 'dive', tw.world.groundAt(reef.x, reef.z) + 2.5); tw.advance(3);
    // the nearest active hermit group; park the diver 4 m off it, still
    const G = c.systems.hermits.slots.filter((g) => g.on).sort((a, b) => Math.hypot(a.x - reef.x, a.z - reef.z) - Math.hypot(b.x - reef.x, b.z - reef.z))[0];
    if (!G) return { none: true };
    window.__twTeleport(G.x + 4, G.z, 'dive', G.y + 2.5, -Math.PI / 2, -0.4); tw.advance(1);
    const sizesBefore = G.crabs.slice(0, G.nc).map((k) => (k.shell >= 0 ? G.shells[k.shell].size : 0));
    const s0 = c.stats.swaps; c.triggerSwap();
    const phases = [];
    for (let i = 0; i < 120 && G.phase !== 'disperse'; i++) { tw.advance(1); if (phases[phases.length - 1] !== G.phase) phases.push(G.phase); }
    const sizesAfter = G.crabs.slice(0, G.nc).map((k) => (k.shell >= 0 ? G.shells[k.shell].size : 0));
    return { nc: G.nc, swaps: c.stats.swaps - s0, log: G.log, phases, sizesBefore: sizesBefore.map((v) => +v.toFixed(3)), sizesAfter: sizesAfter.map((v) => +v.toFixed(3)), x: G.x, z: G.z, y: G.y };
  });
  const grew = swap.sizesAfter && swap.sizesAfter.every((v, k) => k >= swap.log.length || v > swap.sizesBefore[k]);
  check('hermit chain: a new shell sets off a swap down the line', !swap.none && swap.swaps >= 3 && swap.log.every((e, i) => e[0] === i && e[2] > e[1]) && grew, swap);
  await T.ev((s) => window.__twTeleport(s.x + 1.2, s.z + 0.6, 'dive', s.y + 0.9, -2.0, -0.7), swap); await T.ev(() => window.__tw.advance(0.2));
  await T.shot('hermit-chain');

  // ---------- 2. octopus camouflage reacts
  const octo = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, home = tw.guides.homes.inka;
    window.__twTeleport(home.x + 6, home.z, 'dive', tw.world.groundAt(home.x + 6, home.z) + 2); tw.advance(2);
    const o = c.systems.octopus.slots.find((q) => q.on && q.friend === 'inka') || c.systems.octopus.slots.find((q) => q.on);
    if (!o) return { none: true };
    window.__twTeleport(o.x + 6, o.z, 'dive', o.y + 2, -Math.PI / 2); tw.advance(1);
    o.mode = 'den'; o.timer = 60; tw.advance(8);
    const still = o.camoErr;
    // move it onto pale sand: its skin follows the new bottom
    const oldHab = o.hab; o.hab = oldHab.clone().setRGB(0.86, 0.8, 0.62);
    const jump = o.camoErr; tw.advance(0.1); const jumpNow = o.camoErr; tw.advance(10); const resettled = o.camoErr;
    o.hab = oldHab; tw.advance(10);
    // startle: rush it from 4 m
    const inks0 = c.stats.inks, st0 = c.stats.startles;
    let flashSeen = 0, maxErr = 0;
    const p = tw.player.position;
    for (let i = 0; i < 90; i++) {
      const dx = o.x - p.x, dz = o.z - p.z, l = Math.hypot(dx, dz) || 1;
      if (l > 0.6) { p.x += dx / l * 3 / 30; p.z += dz / l * 3 / 30; tw.player.velocity.set(dx / l * 3, 0, dz / l * 3); }
      tw.advance(1 / 30); if (o.flashT > 0) flashSeen++; maxErr = Math.max(maxErr, o.camoErr);
    }
    const r = { still: +still.toFixed(3), afterMove: +jumpNow.toFixed(3), resettled: +resettled.toFixed(3), inks: c.stats.inks - inks0, startles: c.stats.startles - st0, flashFrames: flashSeen, maxErrAfterStartle: +maxErr.toFixed(3), mode: o.mode, friend: o.friend };
    return r;
  });
  check('octopus camouflage: matches the bottom, re-matches a new bottom, flashes and inks when rushed',
    !octo.none && octo.still < 0.08 && octo.afterMove > 0.2 && octo.resettled < 0.08 && octo.startles >= 1 && octo.inks >= 1 && octo.flashFrames > 0 && octo.maxErrAfterStartle > 0.15, octo);

  // ---------- 3. curious follower follows, then gives up
  const fol = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, h = tw.guides.homes.bruno;
    const o = c.systems.followers.byFriend('bruno');
    if (!o) return { none: true };
    const gy = tw.world.groundAt(h.x, h.z);
    window.__twTeleport(o.x + 5, o.z + 2, 'dive', Math.max(gy + 2, o.y), 0); tw.advance(0.5);
    const p = tw.player.position, f0 = c.stats.follows, g0 = c.stats.giveups;
    let followed = false, t = 0; const modes = [];
    for (; t < 30 && !followed; t += 0.5) { tw.advance(0.5); if (modes[modes.length - 1] !== o.mode) modes.push(o.mode); if (o.mode === 'follow') followed = true; }
    // swim slowly away along +x for 20 s: it keeps up
    let maxGap = 0;
    for (let i = 0; i < 600; i++) { p.x += 0.6 / 30; tw.player.velocity.set(0.6, 0, 0); tw.advance(1 / 30); if (o.mode === 'follow') maxGap = Math.max(maxGap, Math.hypot(o.x - p.x, o.z - p.z)); }
    const stillFollowing = o.mode === 'follow', dist = Math.hypot(o.x - p.x, o.z - p.z);
    // now sprint off at 4 m/s: it gives up
    let gaveUp = null;
    for (let i = 0; i < 30 * 15 && !gaveUp; i++) { p.x += 4 / 30; tw.player.velocity.set(4, 0, 0); tw.advance(1 / 30); if (o.mode === 'return') gaveUp = { after: +(i / 30).toFixed(1), why: o.why }; }
    tw.player.velocity.set(0, 0, 0);
    return { modes, followed, stillFollowing, distAfterSlowSwim: +dist.toFixed(2), maxGap: +maxGap.toFixed(2), gaveUp, follows: c.stats.follows - f0, giveups: c.stats.giveups - g0, trust: +tw.guides.memory.trust('bruno').toFixed(3) };
  });
  check('follower: Bruno comes to follow, keeps up with a slow swimmer, gives up on a fast one', !fol.none && fol.followed && fol.stillFollowing && fol.maxGap < 8 && fol.gaveUp && fol.giveups >= 1, fol);

  // ---------- 4. memory: saved, trust rises across days
  const mem = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, h = tw.guides.homes.bruno, out = [];
    for (let d = 0; d < 4; d++) {
      tw.state.g.day += 1;
      const o = c.systems.followers.byFriend('bruno');
      window.__twTeleport(o.x + 3, o.z, 'dive', o.y, 0); tw.advance(4);
      out.push({ day: tw.state.g.day, visits: tw.guides.memory.visits('bruno'), trust: +tw.guides.memory.trust('bruno').toFixed(3) });
    }
    tw.state.save();
    const saved = JSON.parse(localStorage.getItem('tidewright.save.v1')).friends;
    // load it back into a fresh state object
    const before = JSON.stringify(tw.state.g.friends); tw.state.g.friends = {}; tw.state.load();
    return { days: out, saved, reloaded: JSON.stringify(tw.state.g.friends) === before, bytes: JSON.stringify(saved).length };
  });
  const rising = mem.days.every((d, i) => i === 0 || d.trust > mem.days[i - 1].trust);
  check('memory: one visit a day, trust rises day after day, saved and loaded', rising && mem.days[3].visits === mem.days[0].visits + 3 && mem.reloaded && mem.saved && mem.saved.bruno, mem);

  // ---------- 5. a trusting friend comes further and follows longer
  const tr = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, o = c.systems.octopus.slots.find((q) => q.on && q.friend === 'inka');
    for (let d = 0; d < 4; d++) { tw.state.g.day += 1; window.__twTeleport(o.dx + 3, o.dz, 'dive', o.ry + 1.5, -Math.PI / 2); tw.advance(3); }
    const trust = tw.guides.memory.trust('inka'), r0 = c.stats.reaches;
    // hover still 1 m off the den
    window.__twTeleport(o.dx + 1.0, o.dz, 'dive', o.ry + 0.8, -Math.PI / 2, -0.5); tw.player.velocity.set(0, 0, 0);
    let maxReach = 0, inks0 = c.stats.inks; for (let i = 0; i < 20; i++) { tw.advance(0.5); maxReach = Math.max(maxReach, o.reach); }
    return { trust: +trust.toFixed(3), reaches: c.stats.reaches - r0, maxReach: +maxReach.toFixed(2), inkedAtOneMetre: c.stats.inks - inks0, mode: o.mode, dx: o.dx, dz: o.dz, y: o.ry };
  });
  check('trust: Inka, a friend now, stays out at 1 m and reaches an arm out', tr.trust > 0.55 && tr.inkedAtOneMetre === 0 && tr.maxReach > 0.3, tr);
  await T.shot('inka-reach');

  // ---------- 6. the others react: moray lunge, ray burst, cleaner station turn, seahorse spotting
  const others = await T.ev(() => {
    const tw = window.__tw, c = tw.critters, S = c.stats, out = {};
    const near = (sys) => c.systems[sys].slots.filter((q) => q.on);
    // a place to hover within 2 m of a point where no rock pushes the diver and the water is deep enough not to float up
    const freeSpot = (x, y, z, yaw) => {
      for (const r of [1.5, 1.9, 1.2]) for (let k = 0; k < 12; k++) for (const dy of [0.3, 0.8, -0.1]) {
        const a = yaw + k * Math.PI / 6, p = { x: x + Math.sin(a) * r, y: y + dy, z: z + Math.cos(a) * r };
        if (p.y > -2.5 || p.y < tw.world.groundAt(p.x, p.z) + 0.6) continue;
        const q = { ...p }; if (tw.world.reefCollide(q, 0.6) || (tw.player.collide && tw.player.collide(q, 0.6))) continue;
        return { ...p, a };
      }
      return { x: x + Math.sin(yaw) * 1.6, y: y + 0.3, z: z + Math.cos(yaw) * 1.6, a: yaw, fallback: true };
    };
    // moray: put your face in front of its hole
    const m = near('morays')[0];
    if (m) { const l0 = S.lunges, d = 0.74 * m.rs + 1.0; const fx = m.rx + Math.sin(m.ryaw) * d, fz = m.rz + Math.cos(m.ryaw) * d; window.__twTeleport(fx, fz, 'dive', m.ry - 0.15 + 0.34 * m.rs, m.ryaw + Math.PI); for (let i = 0; i < 20 && S.lunges === l0; i++) tw.advance(0.25); out.moray = { lunges: S.lunges - l0 }; }
    // ray: swim over it
    const r = near('rays')[0];
    if (r) { const b0 = S.bursts; window.__twTeleport(r.x + 4, r.z, 'dive', r.y + 1.5, -Math.PI / 2); const p = tw.player.position; for (let i = 0; i < 120 && S.bursts === b0; i++) { p.x -= 1.5 / 30; tw.player.velocity.set(-1.5, 0, 0); tw.advance(1 / 30); } out.ray = { bursts: S.bursts - b0, mode: r.mode }; }
    // cleaner station: hover beside it
    const cl = near('cleaners')[0];
    if (cl) { const c0 = S.cleanedDiver; const spot = freeSpot(cl.cx, cl.cy, cl.cz, cl.yaw); window.__twTeleport(spot.x, spot.z, 'dive', spot.y, spot.a + Math.PI); out.cleanerSpot = spot; tw.player.velocity.set(0, 0, 0); const evs = []; let queuedSeen = false; for (let i = 0; i < 160 && S.cleanedDiver === c0; i++) { tw.player.breath = 1; tw.advance(0.5); tw.player.velocity.set(0, 0, 0); queuedSeen = queuedSeen || cl.diverQ; } out.cleaner = { cleanedDiver: S.cleanedDiver - c0, cleanedFish: S.cleanedFish, queued: queuedSeen }; }
    out.cleanerAt = cl ? { x: cl.cx, y: cl.cy, z: cl.cz, yaw: cl.yaw } : null; out.morayAt = m ? { x: m.rx, y: m.ry, z: m.rz, yaw: m.ryaw, rs: m.rs } : null;
    out.active = S.active; out.cpuAvg = +S.cpuAvg.toFixed(3);
    return out;
  });
  check('reactions: moray lunges at a face in its hole, buried ray bursts, cleaner station cleans a hovering diver',
    (!others.moray || others.moray.lunges >= 1) && (!others.ray || others.ray.bursts >= 1) && (!others.cleaner || others.cleaner.cleanedDiver >= 1) && others.moray && others.ray && others.cleaner, others);
  if (others.cleanerSpot) { await T.ev((c) => { const s = c.cleanerSpot, a = s.a + Math.PI; window.__twTeleport(s.x + Math.sin(s.a) * 1.5, s.z + Math.cos(s.a) * 1.5, 'dive', s.y + 0.4, a, -0.25); window.__tw.player.velocity.set(0, 0, 0); window.__tw.advance(1); }, others); await T.shot('cleaner-station'); }
  if (others.morayAt) { await T.ev((m) => { const d = 0.74 * m.rs + 2.2; window.__twTeleport(m.x + Math.sin(m.yaw) * d, m.z + Math.cos(m.yaw) * d, 'dive', m.y + 0.4, m.yaw + Math.PI, -0.15); window.__tw.advance(6); }, others.morayAt); await T.shot('moray'); }
} catch (e) { console.log('test threw', e.stack || e); results.push({ name: 'threw', ok: false }); }
finally {
  console.log('console errors:', T.errors.length, T.errors.slice(0, 5).join('\n'));
  console.log(`${results.filter((r) => r.ok).length} of ${results.length} checks passed`);
  await T.close();
  process.exit(results.every((r) => r.ok) && T.errors.length === 0 ? 0 : 1);
}
