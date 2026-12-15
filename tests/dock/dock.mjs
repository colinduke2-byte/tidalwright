// Docking in the game (browser): every boat tier is brought alongside the Gullhaven quay and the Driftwood Key jetty,
// made fast with E, held for two minutes of game time, and cast off with E.
//   node --import ./tests/zone/on-index.mjs tests/dock/dock.mjs [--tiers=0,3] [--secs=120] [--berths=gull:r,home:l,home:r]
// Checked every step while she is held: her hull against the real dock (the quay's stone and the jetty's deck, from
// town.js and world.js, not from the berth data), docking.js's own clearance, the stretch in each line, how far she
// ranges from her berth, and that she still rides the swell. Then the anchor rules, the speed limit and casting off.
import { open } from '../zone/harness.mjs';
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const TIERS = arg('tiers', '0,1,2,3,4,5,6').split(',').map(Number), SECS = +arg('secs', 120), BERTHS = arg('berths', 'gull:r,home:l,home:r').split(',');
const h = await open(process.env.PAGE || 'index.html', 'play=1', {});
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const setup = await h.ev(async () => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  const L = T.town.layout || T.town.computeLayout(), q = L.quay;
  T.boat.position.set(q.moor.x + 12, 0, q.moor.z + 14); T.player.setMode('helm');
  let secs = 0; for (; secs < 80 && !T.town.built; secs += 0.5) T.advance(0.5);
  T.advance(1);
  return { built: T.town.built, secs, berths: T.docking.berths().map((b) => `${b.id} (${b.name}, ${b.a0.toFixed(1)} to ${b.a1.toFixed(1)} m, ${b.cleats.length} cleats, ${b.fenders.length} fender places)`) };
});
ok('Gullhaven is built and its quay has berths', setup.built && setup.berths.some((s) => s.startsWith('gull:')), `${setup.secs} s`);
console.log('berths: ' + setup.berths.join('; '));

for (const bid of BERTHS) for (const tier of TIERS) {
  const r = await h.ev(async ({ bid, tier, SECS }) => {
    const T = window.__tw, D = T.docking, Y = await import('./shipyard.js'), DK = await import('./docking.js');
    const out = { name: Y.TIERS[tier].name };
    T.yard.preview({ tier, owned: [0, tier] }); T.boat.restoreRig({ reef: 0, anchor: 0 }); T.advance(0.1);
    const B = D.berths().find((b) => b.id === bid); if (!B) return { ...out, err: 'no berth ' + bid };
    const H = DK.hullFor(tier), face = tier % 2 ? -1 : 1, st = T.boat.debug.st;
    // where she can lie: ask the same question the game asks, from a place 1.4 m off the face near its outer end
    const place = (a, gap, skew, speed) => {
      const th = Math.atan2(B.ax * face, B.az * face) + skew, d = H.bmax + gap, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
      T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = speed; st.lee = 0; st.yawRate = 0;
    };
    let a = B.a1 - 1.5; place(a, 1.4, 0.1, 0.7); T.player.setMode('helm'); T.advance(0.2);
    for (let k = 0; k < 40 && !D.candidate; k++) { a -= 0.5; place(a, 1.4, 0.1, 0.7); T.advance(0.2); }
    out.prompt = T.player.prompt; out.cand = !!D.candidate;
    // too fast: the prompt says so and E does nothing
    place(a, 1.4, 0.1, 3.0); T.advance(1 / 30); T.boat.speed = 3.0; T.pressed.add('KeyE'); T.advance(1 / 30);
    out.fastPrompt = T.player.prompt; out.fastMoored = !!D.mooring; out.fastSay = T.player.message;
    // the anchor down: no lines
    place(a, 1.4, 0.1, 0.3); T.boat.setAnchor(true); out.anchorMoor = D.tryMoor(); T.boat.restoreRig({ anchor: 0 });
    // come in slowly and press E
    place(a, 1.4, 0.1, 0.7); T.player.setMode('helm'); T.advance(0.2); out.prompt2 = T.player.prompt;
    T.pressed.add('KeyE'); T.advance(1 / 30);
    out.moored = D.moored; out.mode = T.player.mode; out.say = T.player.message; out.saved = JSON.stringify(T.state.g.dock); out.status = T.boat.status;
    if (!D.moored) return out;
    out.anchorRefused = T.boat.setAnchor(true); out.anchored = T.boat.anchored;
    const M = D.mooring, hull = M.hull, G = T.boat.group, V = G.position.clone();
    // the real dock, as rectangles with a top
    const Q = T.town.layout.quay, rects = bid.startsWith('gull') ? [{ x0: Q.x0, x1: Q.x1, z0: Q.z0, z1: Q.z1, y: Q.y }] : T.world.dockDeck.segments.map((s) => ({ ...s, y: T.world.dockDeck.y }));
    let inside = 0, least = Infinity, own = Infinity, maxStretch = 0, maxAlong = 0, maxOff = 0, maxYaw = 0, maxSpd = 0, yLo = 9, yHi = -9, rideErr = 0, n = 0, slack = 0, taut = 0, sq = 0, sqMax = 0, hoist = 0, rollMax = 0, nan = false;
    const steps = Math.round(SECS * 30), settle = 15 * 30;
    for (let i = 0; i < steps; i++) {
      T.advance(1 / 30);
      const p = T.boat.position; if (![p.x, p.y, p.z, T.boat.heading].every(Number.isFinite)) { nan = true; break; }
      G.updateMatrixWorld(true);
      for (let j = 0; j < hull.n; j++) for (let k = 1; k <= 5; k++) {
        const y = hull.k[j] + (hull.s[j] - hull.k[j]) * 0.2 * k, hb = hull.b[j] * Math.pow(0.2 * k, hull.p[j]);
        for (const sd of [-1, 1]) {
          V.set(sd * hb, y, hull.z[j]).applyMatrix4(G.matrixWorld);
          for (const R of rects) {
            if (V.y < R.y && V.x > R.x0 && V.x < R.x1 && V.z > R.z0 && V.z < R.z1) inside++;
            if (V.y < R.y) { const dx = Math.max(R.x0 - V.x, 0, V.x - R.x1), dz = Math.max(R.z0 - V.z, 0, V.z - R.z1), d = Math.hypot(dx, dz); if (d < least) least = d; }
          }
        }
      }
      own = Math.min(own, D.clearance());
      if (i < settle) continue;
      const I = D.info();
      for (const L of I.lines) { maxStretch = Math.max(maxStretch, L.stretch); if (L.slack > 0) slack++; else taut++; }
      for (const f of I.fenders) { sq += f.squeeze; sqMax = Math.max(sqMax, f.squeeze); }
      maxAlong = Math.max(maxAlong, Math.abs((M.x - M.xN) * B.ax + (M.z - M.zN) * B.az)); maxOff = Math.max(maxOff, Math.abs((M.x - M.xN) * B.nx + (M.z - M.zN) * B.nz));
      maxYaw = Math.max(maxYaw, Math.abs(M.th - M.thN)); maxSpd = Math.max(maxSpd, Math.hypot(M.vx, M.vz));
      yLo = Math.min(yLo, p.y); yHi = Math.max(yHi, p.y); rideErr += Math.abs(p.y - T.ocean.heightAt(M.x, M.z, T.clock.t)); n++;
      hoist = Math.max(hoist, T.boat.hoist); rollMax = Math.max(rollMax, Math.abs(st.roll));
    }
    Object.assign(out, { nan, inside, least, own, maxStretch, maxAlong, maxOff, maxYaw, maxSpd, heave: yHi - yLo, rideErr: rideErr / Math.max(1, n), slack, taut, sq: sq / Math.max(1, n * M.fend.length), sqMax, hoist, rollMax,
      lines: D.info().lines.map((L) => `${L.name} ${L.len.toFixed(1)} m`).join(', '), fenders: M.fend.length, still: D.moored, visible: D.debug.R.mesh.visible && D.debug.fMesh.visible && D.debug.fMesh.count === M.fend.length });
    // back to the helm (E beside the tiller), then E casts off
    T.advance(0.2); out.deckPrompt = T.player.prompt; T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(0.6);
    out.helm = T.player.mode; T.advance(0.2); out.helmPrompt = T.player.prompt;
    // a tap of E stands you up and she stays made fast; a short hold (0.3 s) is still a tap
    T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(0.3); out.tapMode = T.player.mode; out.tapFast = D.moored;
    T.advance(0.2); T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(0.6); out.reHelm = T.player.mode; T.advance(0.2);
    T.pressed.add('KeyE'); T.keys.add('KeyE'); T.advance(0.3); T.keys.delete('KeyE'); T.advance(0.3); out.shortMode = T.player.mode; out.shortFast = D.moored;
    T.advance(0.2); T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(0.6); out.reHelm2 = T.player.mode; T.advance(0.2);
    // holding E casts off only after 0.6 s: at 0.4 s she is still fast, with the fill part full
    const g0 = M.minGap; T.pressed.add('KeyE'); T.keys.add('KeyE'); T.advance(0.4); out.midFast = D.moored; out.midFrac = D.holdFrac; T.advance(0.4); T.keys.delete('KeyE'); T.advance(1 / 30);
    out.castSay = T.player.message; out.phase = D.mooring && D.mooring.phase; out.savedAfter = JSON.stringify(T.state.g.dock);
    let low = Infinity; for (let i = 0; i < Math.round((DK.DOCK.cast.time + 0.5) * 30); i++) { T.advance(1 / 30); low = Math.min(low, D.clearance()); if (D.mooring) out.drift = D.mooring.minGap - g0; }
    out.free = !D.mooring; out.castLow = low; out.linesGone = !D.debug.R.mesh.visible && !D.debug.fMesh.visible;
    T.advance(2.5); out.hoistAfter = T.boat.hoist; out.anchorAfter = T.boat.setAnchor(true).ok; T.boat.restoreRig({ anchor: 0 });
    return out;
  }, { bid, tier, SECS });
  const tag = `${r.name} at ${bid}`, f = (x) => (Number.isFinite(x) ? x.toFixed(3) : String(x));
  if (r.err) { ok(`${tag}: ${r.err}`, false); continue; }
  ok(`${tag}: close and parallel, the prompt offers the lines`, r.cand && r.prompt === 'E throw the lines' && r.prompt2 === 'E throw the lines', `"${r.prompt}"`);
  ok(`${tag}: too fast, no lines`, r.fastPrompt === 'Slow down to moor' && !r.fastMoored && /Too fast/.test(r.fastSay), `"${r.fastSay}"`);
  ok(`${tag}: anchor down, no lines`, !r.anchorMoor.ok && /anchor/i.test(r.anchorMoor.text), `"${r.anchorMoor.text}"`);
  ok(`${tag}: E makes her fast, stands you up, saves it`, r.moored && r.mode === 'crew' && /"id":/.test(r.saved) && r.status === 'Moored', `"${r.say}" ${r.saved}`);
  if (!r.moored) continue;
  ok(`${tag}: no anchoring while made fast`, !r.anchorRefused.ok && !r.anchored, `"${r.anchorRefused.text}"`);
  ok(`${tag}: held ${SECS} s, finite, still fast, lines and fenders drawn`, !r.nan && r.still && r.visible, `${r.lines}; ${r.fenders} fenders`);
  ok(`${tag}: her hull never inside the dock`, r.inside === 0 && r.least > 0.01, `least distance to the real dock ${f(r.least)} m; docking.js clearance ${f(r.own)} m`);
  ok(`${tag}: docking.js clearance never negative`, r.own > 0, f(r.own));
  ok(`${tag}: lines stretch under 10%`, r.maxStretch < 0.10, `${(r.maxStretch * 100).toFixed(1)}%; ${r.slack} slack and ${r.taut} taut line samples`);
  ok(`${tag}: she keeps her berth`, r.maxAlong < 0.6 && r.maxOff < 0.5 && r.maxYaw < 0.15 && r.maxSpd < 1.2, `along ${f(r.maxAlong)} m, off ${f(r.maxOff)} m, yaw ${f(r.maxYaw)} rad, speed ${f(r.maxSpd)} m/s`);
  ok(`${tag}: she rides the swell, sails furled`, r.heave > 0.15 && r.rideErr < 0.35 && r.hoist < 0.01, `heave range ${f(r.heave)} m, mean distance from the sea surface ${f(r.rideErr)} m, most roll ${f(r.rollMax)} rad, fenders squeezed ${(r.sq * 100).toFixed(0)}% on average, ${(r.sqMax * 100).toFixed(0)}% at most`);
  ok(`${tag}: E beside the tiller takes the helm, holding E there casts off`, r.helm === 'helm' && r.helmPrompt === 'E stand up · hold E cast off' && r.midFast && r.midFrac > 0.4 && r.midFrac < 1 && r.phase === 'adrift' && r.savedAfter === 'null', `"${r.deckPrompt}" then "${r.helmPrompt}"; "${r.castSay}"`);
  ok(`${tag}: tapping E at the moored helm stands you up, a 0.3 s hold is a tap, she stays fast`, r.tapMode === 'crew' && r.tapFast && r.reHelm === 'helm' && r.shortMode === 'crew' && r.shortFast && r.reHelm2 === 'helm', `tap -> ${r.tapMode}, short hold -> ${r.shortMode}`);
  ok(`${tag}: she drifts clear and is free`, r.free && r.drift > 0.2 && r.castLow > 0 && r.linesGone && r.hoistAfter > 0.5 && r.anchorAfter, `${f(r.drift)} m off in the drift, clearance ${f(r.castLow)} m, hoist ${f(r.hoistAfter)}`);
}
console.log(`errors: ${h.errors.length}`); for (const e of h.errors.slice(0, 10)) console.log('   ' + e.slice(0, 400));
if (h.errors.length) fails++;
console.log(`${checks - fails} of ${checks} checks passed.`);
await h.close();
process.exit(fails ? 1 : 0);
