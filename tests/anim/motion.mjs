// Natural animal movement of the big swimmers (whales, dolphins, sharks, mantas and rays, turtles): the drawn motion.
//   node --import ./tests/zone/on-index.mjs tests/anim/motion.mjs [--node] [--only=whale,dolphin,shark,manta,turtle] [--seed=N]
// Node part (always): the spine (swimbend.js spineAt, the JS mirror of the shader) and the pose filter (swimpose.js):
//   - the bend's curvature is continuous along the spine (no hinge where the wave starts);
//   - with a turn bend the body curves toward the turn (head and tail toward the inside), with an arch nose and tail rise;
//   - the drawn heading, pitch and roll never move faster than the species cap, whatever the script does;
//   - the drawn beat frequency rises with speed.
// Browser part (skipped with --node): the real game. Each group's animals are forced (encounters, sharks.debug), the drawn
// instance matrices and swim attributes are read every 1/30 s step, and the same rules are checked on what is drawn.
// Prints PASS or FAIL per check, exits 1 on any failure.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const ROOT = new URL('../../', import.meta.url).pathname;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(join(ROOT, 'vendor/three.module.js')).href)}, shortCircuit: true }; return n(s, c); }`));
const { speciesById } = await import('../../sealife.js');
const { spineAt, bendParams } = await import('../../swimbend.js');
const { PoseFilter, POSE, poseGroup, poseOfMatrix } = await import('../../swimpose.js');
const args = process.argv.slice(2), NODE_ONLY = args.includes('--node');
// --seed=N: the page's Math.random is replaced by a seeded generator once the game has loaded (the encounters draw their
// own seed from it when they start), so a run can be repeated exactly; different seeds give different whale and dolphin
// scripts. Default 1. (Modules that kept their own reference to Math.random at load, such as the birds, stay unseeded.)
const SEED = +((args.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 1;
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU);
const GROUPS = {
  whale: ['humpback', 'spermwhale', 'graywhale', 'whaleshark'],
  dolphin: ['dolphin', 'spinner', 'orca'],
  shark: ['blacktip', 'caribreef', 'tigershark', 'hammerhead', 'greatwhite'],
  manta: ['manta', 'eagleray', 'stingray'],
  turtle: ['turtle'],
  carpet: ['wobbegong', 'zebrashark'],   // (node checks only: carpet sharks swim like eels, a long wave down the whole body)
};
const want = (g) => !ONLY.length || ONLY.includes(g);

// ---- 0. reef fish burst and glide (the shader gate, swimbend.js): a reef fish's tail beat comes in kicks and coasts ----
if (want('school')) for (const id of ['muttonsnapper', 'bluetang', 'sergeantmajor', 'frenchangel', 'snapper']) {
  const sp = speciesById(id); if (!sp) continue;
  const amps = []; for (let ph = 0; ph < 300; ph += 0.4) amps.push(Math.abs(spineAt(sp, 1, ph, 1, 0, 0)[0]) / sp.length);
  const hi = Math.max(...amps), lo = amps.map((a, i) => Math.max(...amps.slice(i, i + 16))).reduce((m, v) => Math.min(m, v), 9);
  ok(`school: ${id} (${sp.plan}) bursts and glides`, bendParams(sp)[0] > 0.3 && lo < 0.35 * hi, `burst depth ${bendParams(sp)[0]}, coasting tail swing ${(lo / hi * 100).toFixed(0)}% of a kick`);
}

// ---- 1. spine: continuous curvature, curving into a turn, arch ----
for (const [g, ids] of Object.entries(GROUPS)) {
  if (!want(g)) continue;
  for (const id of ids) {
    const sp = speciesById(id); if (!sp) { ok(`${g}: species ${id} exists`, false); continue; }
    const mode = sp.swim.mode, L = sp.length;
    if (mode === 'lateral' || mode === 'vertical') {
      // curvature along the spine at 8 phases, sampled at two resolutions. A hinge is a jump in curvature (or worse, in
      // slope): its step between neighbouring samples does not shrink when the sampling gets finer. A continuous
      // curvature's step shrinks with the sample spacing (4x finer: about 4x smaller).
      const steps = (N) => { const ds = 1 / N; let worst = 0, peak = 0;
        for (let k = 0; k < 8; k++) {
          const ph = k * 0.785 + 0.3, ax = mode === 'vertical' ? 1 : 0, y = [];
          for (let i = 0; i <= N; i++) y.push(spineAt(sp, i * ds, ph, 1, 0, 0)[ax]);
          const c = []; for (let i = 1; i < N; i++) c.push((y[i + 1] - 2 * y[i] + y[i - 1]) / (ds * ds * L * L));
          for (let i = 1; i < c.length; i++) { worst = Math.max(worst, Math.abs(c[i] - c[i - 1])); peak = Math.max(peak, Math.abs(c[i])); }
        }
        return worst / peak; };
      const s1 = steps(200), s4 = steps(800);
      ok(`${g}: ${id} spine curvature is continuous (no hinge)`, s4 < 0.4 * s1 || s4 < 0.02, `largest curvature step ${(s1 * 100).toFixed(1)}% of peak at 1/200 spacing, ${(s4 * 100).toFixed(1)}% at 1/800`);
      if (g === 'carpet') {   // an eel-like wave: the middle of the body swings too, and at least one whole wave is on the body
        const sw = (u) => Math.max(...Array.from({ length: 32 }, (_, k) => Math.abs(spineAt(sp, u, k / 32 * TAU, 1, 0, 0)[0])));
        const mid = sw(0.5), tip = sw(1);
        ok(`${g}: ${id} swims with a long wave down the whole body`, mid > 0.3 * tip && sp.swim.waves >= 1, `mid-body swing ${(mid / tip * 100).toFixed(0)}% of the tail's, ${sp.swim.waves} waves on the body`);
      }
      const b = bendParams(sp);
      if (b[1] > 0) {
        const head = spineAt(sp, 0, 0, 0, 1, 0), mid = spineAt(sp, b[2], 0, 0, 1, 0), tail = spineAt(sp, 1, 0, 0, 1, 0);
        ok(`${g}: ${id} curves toward a left turn (head and tail to the inside)`, head[0] > mid[0] + 0.004 * L && tail[0] > mid[0] + 0.01 * L, `head ${(head[0] / L * 100).toFixed(1)}%, tail ${(tail[0] / L * 100).toFixed(1)}% of length`);
        const r = spineAt(sp, 0, 0, 0, -1, 0); ok(`${g}: ${id} curves the other way in a right turn`, r[0] < -0.004 * L);
        const amp = Math.max(...Array.from({ length: 21 }, (_, i) => Math.abs(spineAt(sp, i / 20, 0, 0, 1, 1)[0]) + Math.abs(spineAt(sp, i / 20, 0, 0, 1, 1)[1])));
        ok(`${g}: ${id} turn bend plus arch stays modest`, amp < 0.12 * L, `${(amp / L * 100).toFixed(1)}% of length`);
      }
      if (b[3] > 0) { const n = spineAt(sp, 0, 0, 0, 0, 1)[1], t = spineAt(sp, 1, 0, 0, 0, 1)[1], m = spineAt(sp, b[2], 0, 0, 0, 1)[1];
        ok(`${g}: ${id} arches in a pull-up (nose and tail rise)`, n > m && t > m, `nose ${(n / L * 100).toFixed(1)}%, tail ${(t / L * 100).toFixed(1)}%`); }
    }
    // ---- 2. pose filter: rate caps against a hostile script, beat follows speed ----
    const grp = poseGroup(sp), C = POSE[grp];
    ok(`${g}: ${id} has a pose group`, !!C, grp ?? 'none');
    if (!C) continue;
    const P = new PoseFilter(1, sp), dt = 1 / 30; let wy = 0, wp = 0, wr = 0, py = 0, pp = 0, pr = 0, x = 0, z = 0;
    for (let f = 0; f < 600; f++) {
      const t = f * dt, yaw = t < 5 ? 0 : t < 10 ? 2.5 : -1.2, pitch = t < 7 ? 0 : t < 12 ? 1.1 : -0.8, roll = t > 14 ? (t - 14) * 9 : t > 3 ? 0.9 : 0;   // jumps and a spin
      x += Math.sin(yaw) * 2 * dt; z += Math.cos(yaw) * 2 * dt;
      P.step(0, dt, x, 0, z, yaw, pitch, roll);
      if (f) { wy = Math.max(wy, Math.abs(wrap(P.yaw[0] - py)) / dt); wp = Math.max(wp, Math.abs(P.pitch[0] - pp) / dt); wr = Math.max(wr, Math.abs(wrap(P.roll[0] - pr)) / dt); }
      py = P.yaw[0]; pp = P.pitch[0]; pr = P.roll[0];
    }
    ok(`${g}: ${id} drawn turn, pitch and roll rates stay under the caps`, wy <= C.yaw * 1.001 && wp <= C.pitch * 1.001 && wr <= C.roll * 1.001,
      `yaw ${wy.toFixed(2)}/${C.yaw}, pitch ${wp.toFixed(2)}/${C.pitch}, roll ${wr.toFixed(2)}/${C.roll} rad/s`);
    ok(`${g}: ${id} drawn pose reaches the script's (no lasting lag)`, Math.abs(wrap(P.yaw[0] + 1.2)) < 0.02 && Math.abs(P.pitch[0] + 0.8) < 0.02);
    const rateAt = (v) => { const Q = new PoseFilter(1, sp); let xx = 0; for (let f = 0; f < 300; f++) { xx += v * dt; Q.step(0, dt, xx, 0, 0, Math.PI / 2, 0, 0); Q.beat(0, dt, 1); } const p0 = Q.ph[0]; for (let f = 0; f < 90; f++) { xx += v * dt; Q.step(0, dt, xx, 0, 0, Math.PI / 2, 0, 0); Q.beat(0, dt, 1); } return { hz: (Q.ph[0] - p0) / TAU / 3, amp: Q.amp[0] }; };
    const vr = (sp.speed[0] + sp.speed[1]) / 2, a = rateAt(vr * 0.4), m = rateAt(vr), q = rateAt(vr * 1.6);
    ok(`${g}: ${id} beat frequency rises with speed`, a.hz < m.hz && m.hz < q.hz && a.amp <= m.amp, `${a.hz.toFixed(2)} < ${m.hz.toFixed(2)} < ${q.hz.toFixed(2)} Hz at ${(vr * 0.4).toFixed(1)}, ${vr.toFixed(1)}, ${(vr * 1.6).toFixed(1)} m/s`);
  }
}

// ---- 3. the real game ----
if (!NODE_ONLY && want('breathe')) {   // breathing: with the tail beat off (amp 0), big sharks' and the manta's throat and gills still pump
  const { openStrip } = await import('./shots.mjs');
  const pg = await openStrip('ids=whaleshark&frames=1&w=480&h=240&view=side');
  const PH = Array.from({ length: 8 }, (_, i) => i * 1.6);
  for (const [id, want2] of [['whaleshark', true], ['greatwhite', true], ['manta', true], ['dolphin', false]]) {
    const r = await pg.page.evaluate(([id, PH]) => window.__anim.measure(id, PH, { amp: 0 }), [id, PH]);
    const px = r.map((x) => x.px), v = (Math.max(...px) - Math.min(...px)) / Math.max(...px);
    ok(`breathe: ${id} ${want2 ? 'pumps its throat and gills' : 'keeps its head still (no gill pump)'} with the tail still`, want2 ? v > 0.002 : v < 0.0005, `silhouette varies ${(v * 100).toFixed(2)}%`);
  }
  await pg.browser.close();
}
if (!NODE_ONLY) {
  const { open } = await import('../dive/harness.mjs');
  const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 320, height: 200 });
  await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.sharks.debug.G.censusT = 1e9; });
  await h.ev((seed) => { let a = seed >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, SEED);
  const deepSpot = (x, z, lo, hi) => h.ev(([x, z, lo, hi]) => { for (let d = 0; d <= 600; d += 20) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = __tw.world.groundAt(px, pz); if (g < lo && g > hi) return { x: px, z: pz }; } return null; }, [x, z, lo, hi]);
  // every step: per instance of the meshes matching re, the matrix, aSwim (phase, amp), aBend and aArch
  const SAMPLE = `(re) => { const out = []; __tw.scene.traverse((o) => { if (!o.isInstancedMesh || !re.test(o.name) || !o.visible) return; const a = o.geometry.attributes, sw = a.aSwim?.array, po = a.aPose?.array;
    for (let i = 0; i < o.count; i++) { const e = Array.from(o.instanceMatrix.array.slice(i * 16, i * 16 + 16)); if (e[13] < -9000 || Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) < 1e-5) continue;
      out.push({ name: o.name, i, e, ph: sw ? sw[i * 2] : po ? po[i * 4] : 0, bend: a.aBend ? a.aBend.array[i] : 0, arch: a.aArch ? a.aArch.array[i] : 0 }); } }); return out; }`;
  async function record(re, secs) {
    return h.ev(([src, re, secs]) => { const f = eval(src), R = new RegExp(re), frames = []; for (let k = 0; k < secs * 30; k++) { __tw.player.breath = 1; __tw.advance(1 / 30); frames.push(f(R)); } return frames; }, [SAMPLE, re, secs]);
  }
  function judge(label, frames, sp, { beatCheck = true } = {}) {
    const C = POSE[poseGroup(sp)], dt = 1 / 30, tracks = new Map();
    for (const fr of frames) for (const s of fr) { const k = s.name + '#' + s.i; if (!tracks.has(k)) tracks.set(k, []); tracks.get(k).push(s); }
    let worstAng = 0, worstYaw = 0, worstPitch = 0, nPairs = 0, agree = 0, turning = 0; const sv = [];
    const capAng = Math.hypot(C.yaw, C.pitch, C.roll);
    for (const tr of tracks.values()) {
      if (tr.length < 10) continue;
      for (let k = 1; k < tr.length; k++) {
        const A = tr[k - 1], B = tr[k];
        const ea = A.e, eb = B.e, pa = [ea[12], ea[13], ea[14]], pb = [eb[12], eb[13], eb[14]];
        if (Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) > 3) continue;   // a respawn, not motion
        // rotation between the two frames from the normalised axes
        const n = (e, c) => { const l = Math.hypot(e[c], e[c + 1], e[c + 2]) || 1; return [e[c] / l, e[c + 1] / l, e[c + 2] / l]; };
        const xa = n(ea, 0), ya = n(ea, 4), za = n(ea, 8), xb = n(eb, 0), yb = n(eb, 4), zb = n(eb, 8);
        const tr3 = xa[0] * xb[0] + xa[1] * xb[1] + xa[2] * xb[2] + ya[0] * yb[0] + ya[1] * yb[1] + ya[2] * yb[2] + za[0] * zb[0] + za[1] * zb[1] + za[2] * zb[2];
        const ang = Math.acos(Math.max(-1, Math.min(1, (tr3 - 1) / 2))) / dt; worstAng = Math.max(worstAng, ang); nPairs++;
        const qa = poseOfMatrix(ea), qb = poseOfMatrix(eb);
        if (Math.abs(qa.pitch) < 1.1 && Math.abs(qb.pitch) < 1.1) { worstYaw = Math.max(worstYaw, Math.abs(wrap(qb.yaw - qa.yaw)) / dt); worstPitch = Math.max(worstPitch, Math.abs(qb.pitch - qa.pitch) / dt); }
        const yr = wrap(qb.yaw - qa.yaw) / dt;
        if (Math.abs(yr) > 0.08 && Math.abs(qb.pitch) < 0.8 && Math.abs(B.bend) > 0.05) { turning++; if (Math.sign(yr) === Math.sign(B.bend)) agree++; }
        if (beatCheck && k > 15 && pb[1] < -0.5) { const sp2 = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]) / dt, dph = B.ph - A.ph; if (dph > 0 && dph < 1) sv.push([sp2, dph / dt]); }
      }
    }
    ok(`${label}: drawn animals found and tracked`, nPairs > 50, `${tracks.size} animals, ${nPairs} frame pairs`);
    ok(`${label}: no frame-to-frame turn above the cap`, worstAng <= capAng * 1.08 && worstYaw <= C.yaw * 1.08 && worstPitch <= C.pitch * 1.08,
      `angular ${worstAng.toFixed(2)}/${capAng.toFixed(2)}, heading ${worstYaw.toFixed(2)}/${C.yaw}, pitch ${worstPitch.toFixed(2)}/${C.pitch} rad/s`);
    if (turning > 10) ok(`${label}: in a turn the body curves toward the turn`, agree / turning > 0.9, `${agree} of ${turning} turning frames`);
    if (beatCheck && sv.length > 40) {
      sv.sort((a, b) => a[0] - b[0]); const q = Math.floor(sv.length / 3), mean = (a) => a.reduce((x, y) => x + y[1], 0) / a.length, ms = (a) => a.reduce((x, y) => x + y[0], 0) / a.length;
      const lo = sv.slice(0, q), hi = sv.slice(-q);
      ok(`${label}: beat frequency rises with speed`, ms(hi) - ms(lo) < 0.2 || mean(hi) > mean(lo) * 1.03, `${(mean(lo) / TAU).toFixed(2)} Hz at ${ms(lo).toFixed(2)} m/s, ${(mean(hi) / TAU).toFixed(2)} Hz at ${ms(hi).toFixed(2)} m/s`);
    }
  }
  const helm = async () => { const w = await deepSpot(400, -900, -40, -400); await h.ev(([x, z]) => { __twTeleport(x, z, 'helm', null, 0); __tw.boat.position.set(x, 0, z); __tw.boat.heading = 0; __tw.advance(1); }, [w.x, w.z]); };
  const dive = async (lo, hi) => { const w = await deepSpot(-200, -300, lo, hi); await h.ev(([x, z]) => { __tw.sharks.debug.clear(); __twTeleport(x, z, 'dive', -4, 0, 0.1); __tw.life.reset(__tw.player.position); __tw.advance(2); }, [w.x, w.z]); };
  if (want('whale')) {
    await helm(); await h.ev(() => __tw.encounters.force('whale'));
    judge('whale (humpback and calf, whole script)', await record('^encounter-humpback$', 75), speciesById('humpback'));
    await dive(-16, -40); await h.ev(() => __tw.encounters.force('whaleshark'));
    judge('whale shark', await record('^encounter-whaleshark$', 25), speciesById('whaleshark'));
  }
  if (want('dolphin')) { await helm(); await h.ev(() => { __tw.boat.speed = 4; __tw.encounters.force('dolphins'); }); judge('dolphins (bow riding, leaps)', await record('^encounter-dolphin$', 30), speciesById('dolphin'), { beatCheck: false }); }
  if (want('manta')) { await dive(-10, -30); await h.ev(() => __tw.encounters.force('mantas')); judge('mantas (feeding loops)', await record('^encounter-manta$', 25), speciesById('manta')); }
  if (want('turtle')) { await dive(-6, -20); await h.ev(() => __tw.encounters.force('barnacle')); judge('turtle (Old Barnacle)', await record('^encounter-oldbarnacle$', 25), speciesById('turtle'), { beatCheck: false }); }
  if (want('school')) {   // a bait ball: a ripple band (bend, harder beat) runs round it
    await dive(-14, -40);
    await h.ev(() => { const P = __tw.player.position; __tw.schools.force({ x: P.x + 8, z: P.z, age: 60, preds: { tuna: 0, dolphin: 0, sailfish: 0 } }); __tw.advance(2); });
    const fr = await h.ev(([src]) => { const f = eval(src), out = []; for (let k = 0; k < 60; k++) { __tw.advance(1 / 30); const b = __tw.schools.live.find((q) => q.id === 'bb-test');
      out.push({ b: b ? [b.x, b.y, b.z] : null, f: f(new RegExp('^' + __tw.schools.pools.bait.near.name + '(-far)?$')).map((q) => [q.e[12], q.e[13], q.e[14], q.bend]) }); } return out; }, [SAMPLE]);
    const withBall = fr.filter((q) => q.b && q.f.length > 50);
    ok('school: a bait ball is drawn', withBall.length > 50, `${withBall.length} frames, ${withBall[0]?.f.length ?? 0} fish`);
    if (withBall.length > 50) {
      const share = withBall.map((q) => q.f.filter((v) => Math.abs(v[3]) > 0.15).length / q.f.length), mean = share.reduce((a, b) => a + b, 0) / share.length;
      ok('school: a band of the fish is in the ripple at a time (not all, not none)', mean > 0.02 && mean < 0.4, `${(mean * 100).toFixed(1)}% of fish bent by the ripple`);
      const ang = withBall.map((q) => { let sx = 0, sz = 0; for (const v of q.f) if (Math.abs(v[3]) > 0.15) { const a = Math.atan2(v[0] - q.b[0], v[2] - q.b[2]); sx += Math.sin(a); sz += Math.cos(a); } return Math.atan2(sx, sz); });
      let moved = 0; for (let k = 1; k < ang.length; k++) moved += wrap(ang[k] - ang[k - 1]);
      ok('school: the ripple travels round the ball', Math.abs(moved) > 0.8, `band moved ${moved.toFixed(2)} rad in 2 s`);
    }
    await h.ev(() => __tw.schools.force(null));
  }
  if (want('seal')) {   // the sea lion colony at Stillwater Rock: playing round a diver (dashes, loops)
    const I = { x: -4300, z: -1900, r: 200 };   // Stillwater Rock (atlas.js kelprock)
    if (I) { const w = await deepSpot(I.x, I.z + I.r + 30, -6, -25); if (w) await h.ev(([x, z]) => { __tw.sharks.debug.clear(); __twTeleport(x, z, 'dive', -4, 0, 0.1); __tw.life.reset(__tw.player.position); __tw.advance(2); }, [w.x, w.z]); }
    await h.ev(() => __tw.encounters.force('sealions'));
    judge('sea lions (colony)', await record('^encounter-sealion$', 30), speciesById('sealion'), { beatCheck: false });
  }
  if (want('guide')) {   // the guide animals (guides.js): a turtle and a dolphin leading the player
    for (const [id, spid, mode] of [['turtle', 'turtle', 'dive'], ['dolphin', 'dolphin', 'swim']]) {
      await dive(-6, -20); if (mode === 'swim') await h.ev(() => { const P = __tw.player.position; __twTeleport(P.x, P.z, 'swim', 0, 0, 0.1); __tw.advance(1); });
      const okF = await h.ev((id) => __tw.guides.force(id), id);
      if (!okF) { ok(`guide ${id} starts`, false); continue; }
      judge(`guide ${id}`, await record('^critter-' + id + '$', 25), speciesById(spid), { beatCheck: false });
    }
  }
  if (want('shark')) {
    await dive(-7, -12);
    await h.ev(() => { const S = __tw.sharks; for (const [k, d, a] of [['greyreef', 9, 0], ['tiger', 12, 2]]) { const s = S.debug.spawn(k, d, a); S.debug.force(s, 'orbit', { esc: 0.3, rad: 8, interest: 1 }); } });
    judge('sharks (orbiting a diver)', await record('^shark-', 25), speciesById('caribreef'));
  }
  const errs = h.errors.filter((x) => !/favicon/.test(x)); ok('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await h.browser.close();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
