// Every boat through every Tangle Isles canal, headless in node (agent U, Phase 5): node tests/row/canals-node.mjs [tiers] [canals] [--survey]
// Builds the island's forest (as tests/mangrove/build.mjs does) and rows the real boat model (ocean.js physics, rowing.js oars, mangroves.js roots
// and the narrow-canal rule) down each canal with an autopilot that steers for a point ahead on the centre line (W, and A/D). The ground the boat
// feels is exactly the game's: the mangroves' boatGround where roots stand, the island's height elsewhere.
//   canal wide enough for her beam: she must reach the far end, not get stuck, ground at most twice, the hull (an ellipse of her real length and
//        beam) must stay out of the trunks and at most 0.15 m into a root zone, and no oar blade or shaft may be in the roots (0.15 m).
//   canal too narrow: she must be stopped at the mouth (its position short of the mouth), the helm must read a plain sentence naming the canal, the clear water she needs
//        and the canal has, and she must back out with S (no stuck state).
// --survey prints numbers only and expects nothing (it also runs on the Phase 4 code, where no canal is closed to any boat).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED, makeToonMaterial } = await import('../../shared.js');
const shore = await import('../../shore.js');
const { ISLANDS } = await import('../../atlas.js');
const M = await import('../../islands/mangrove.js');
const MG = await import('../../mangroves.js');
const { mulberry } = await import('../../islands/common.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const rowMod = await import('../../rowing.js');
const { applyTune, TIERS } = await import('../../shipyard.js');
const { RIG } = await import('../../ship.js');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), SURVEY = process.argv.includes('--survey');
const tiers = (args[0] || '0,1,2,3').split(',').map(Number), only = args[1] ? args[1].split(',') : null;
let fails = 0;
const check = (ok, text) => { if (SURVEY) { console.log('   ' + text); return; } console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };

const I = ISLANDS.find((i) => i.id === 'mangrove');
if (process.env.HALVES) for (const [k, v] of Object.entries(JSON.parse(process.env.HALVES))) M.CANALS.find((c) => c.id === k).half = v;   // exploring: other canal widths
const it = M.build(I, { groundAt: () => -5, makeToonMaterial, THREE, rng: mulberry(I.seed * 7919 + 13), shore, budget: { ms: 6 } });
let s; do { s = it.next(); } while (!s.done);
const F = [...MG.REG.forests][0], shp = F.shp;
const hasGate = F.canals.some((c) => c.pinch !== undefined);
if (hasGate) { check(MG.BOATS.every((b, i) => Math.abs(b.beam - TIERS[i].beam) < 0.006), `mangroves.js BOATS agree with shipyard TIERS beams (${MG.BOATS.map((b) => b.beam).join(', ')})`); console.log('     canals: ' + F.canals.map((c) => `${c.name} ${c.pinch.toFixed(1)} m`).join(', ') + '; boats need ' + MG.BOATS.map((b) => `${b.name} ${b.room}`).join(', ')); }

// one boat on this island's ground
function world(tier) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  let mang = null;
  const ground = (x, z) => { const mg = mang && mang.boatGround(x, z); if (mg != null) return mg; const h = shp.height(x, z); return h == null ? -30 : h; };
  const boat = createBoat(scene, ocean, { groundAt: ground });
  applyTune(boat, tier, {});
  const G = RIG[tier];
  boat.hullBow = tier ? G.bow - 0.2 : undefined;
  boat.hullShape = tier ? { c: (G.bow - 3.3) / 2, a: (G.bow + 3.3) / 2 + 0.25, b: 1.45 * G.beamK } : undefined;
  boat.deck = tier ? G.deck : null;
  boat.rowGeom = G.small ? G.locks : undefined;   // the small boats' own rowlocks (shipyard.js sets it in the game)
  const msgs = [];
  const player = { mode: 'helm', say: (text) => msgs.push(text), position: boat.position };
  const row = rowMod.createRowing({ scene, boat, player, ocean });
  mang = MG.createMangroves({ boat, player, rowing: row });
  let t = 0;
  const step = (inp, h = 1 / 30) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(h, t, inp); row.update(h, t); mang.update(h, t, boat.position); };
  return { boat, row, mang, msgs, step, ocean, scene, player, get t() { return t; } };
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function runCanal(tier, Cn) {
  const W = world(tier), { boat: B, row: R, msgs } = W, P = Cn.pts, bowL = RIG[tier].bow;
  const beam = TIERS[tier].beam, A = (bowL + 3.3) / 2, Bm = beam / 2, cA = (bowL - 3.3) / 2, nO = (R.tier !== undefined ? rowMod.ROW_TIERS[tier].pairs : 1) * 2;
  const fits = Cn.pinch === undefined || Cn.pinch >= MG.BOATS[tier].room;
  const at = (q) => { q = Math.max(0, Math.min(Cn.len, q)); let i = 0; while (i < P.length - 2 && Cn.cum[i + 1] < q) i++; const u = (q - Cn.cum[i]) / Math.max(1e-6, Cn.cum[i + 1] - Cn.cum[i]); return [P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u]; };
  const along = (x, z) => { let best = 1e9, bs = 0; for (let i = 0; i < P.length - 1; i++) { const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, L2 = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = (ax + dx * u - x) ** 2 + (az + dz * u - z) ** 2; if (d < best) { best = d; bs = Cn.cum[i] + u * Math.sqrt(L2); } } return [bs, Math.sqrt(best)]; };
  // the stands near this canal (the roots and trunks the boat can meet)
  const near = F.stands.filter((st) => { const [, d] = along(st.x, st.z); return d < 30; });
  const clear = (x, z, f) => { let m = 1e9; for (const st of near) { const dx = st.x - x, dz = st.z - z; if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue; const d = Math.hypot(dx, dz) - f(st); if (d < m) m = d; } return m; };
  const rootR = (st) => 0.8 * st.root, trunkR = (st) => st.trunk ?? 0.22 * st.s;
  const ell = []; for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; ell.push([cA + A * Math.cos(a), Bm * Math.sin(a)]); }
  // a canal she cannot enter: start in open water ahead of the mouth (backing off along the canal's line until the bow and stern are clear of land)
  const s0 = fits ? 3 : 0;
  const [dx0, dz0] = [P[1][0] - P[0][0], P[1][1] - P[0][1]], dl0 = Math.hypot(dx0, dz0);
  let [x0, z0] = at(s0); const [x1, z1] = at(s0 + 5), hd = Math.atan2(x1 - x0, z1 - z0);
  const parent = Cn.parent ? F.canals.find((c) => c.name === Cn.parent) : null;   // a spur starts on the middle of another canal: she starts there, bow toward the spur
  if (!fits && !parent) { for (let back = 6; back < 60; back += 2) { const bx = P[0][0] - dx0 / dl0 * (bowL + back), bz = P[0][1] - dz0 / dl0 * (bowL + back); let ok = true; for (const o of [-3.3, 0, bowL * 0.5, bowL]) if (shp.height(bx + Math.sin(hd) * o, bz + Math.cos(hd) * o) > -1.2) ok = false; if (ok) { x0 = bx; z0 = bz; break; } } }
  B.position.set(x0, 0, z0); B.heading = hd; B.speed = 0; B.crewed = true;
  for (let k = 0; k < 30; k++) W.step({ rudder: 0, trim: 0 });
  R.toggle(W.t); for (let k = 0; k < 45; k++) W.step({ rudder: 0, trim: 0 });
  const tip = new THREE.Vector3(), lk = new THREE.Vector3();
  let hits = 0, lastBump = 0, T = 0, hullMin = 1e9, trunkMin = 1e9, oarMin = 1e9, maxOff = 0, done = false, lastS = 0, stuckT = 0, stuck = false, msg = '', maxS = 0, oarFit = 0, oarTuck = 0, n = 0;
  const h = 1 / 30, tMax = fits ? Cn.len / 0.4 + 120 : 120;
  const sample = () => {
    const fx = Math.sin(B.heading), fz = Math.cos(B.heading);
    for (const [a, l] of ell) { const wx = B.position.x + fx * a + fz * l, wz = B.position.z + fz * a - fx * l; hullMin = Math.min(hullMin, clear(wx, wz, rootR)); trunkMin = Math.min(trunkMin, clear(wx, wz, trunkR)); }
    B.group.updateMatrixWorld(true);
    const dbg = R.debug;
    for (let i = 0; i < nO; i++) {
      if (dbg.tuck && dbg.tuck[i] > 0.5) continue;
      for (const f of [0.35, 0.55, 0.75, 1]) { tip.copy(dbg.locks[i]).lerp(dbg.tips[i], f); B.group.localToWorld(tip); oarMin = Math.min(oarMin, clear(tip.x, tip.z, rootR)); }
    }
    if (dbg.fit) for (let i = 0; i < nO; i++) { oarFit = Math.max(oarFit, dbg.fit[i]); oarTuck = Math.max(oarTuck, dbg.tuck[i]); }
  };
  // the point she steers for lies further ahead on a bigger boat: by tier for the first nine, by hull length for the boats added after them
  const keys = (W2, up, left, right) => ({ rudder: left ? 1 : right ? -1 : 0, trim: up ? 1 : 0 });
  while (T < tMax) {
    const [sp, off] = along(B.position.x, B.position.z); maxOff = Math.max(maxOff, off); maxS = Math.max(maxS, sp);
    if (fits && sp >= Cn.len - 2.5) { done = true; break; }
    if (sp > lastS + 0.4) { lastS = sp; stuckT = 0; } else if ((stuckT += h) > 60) { stuck = true; break; }
    const [tx, tz] = at(sp + 7 + (RIG[tier].small ? 0 : tier < 9 ? 2 * tier : 1.5 * (RIG[tier].bow - 3.7))), err = wrap(Math.atan2(tx - B.position.x, tz - B.position.z) - B.heading);
    W.step(keys(W, Math.abs(err) < 0.7, err > 0.06, err < -0.06), h); T += h;
    const bump = B.debug.st.bump; if (bump > lastBump + 0.3) hits++; lastBump = bump;
    for (const m of msgs) if (/too narrow/.test(m)) msg = m; msgs.length = 0;
    if (++n % 3 === 0) sample();
    if (!fits && T > 20 && Math.abs(B.speed) < 0.05) break;
  }
  let back = null;
  if (!fits) {
    const bx = B.position.x, bz = B.position.z; let tb = 0, moved = 0;
    if (!parent) { while (tb < 60 && moved < 4) { W.step({ rudder: 0, trim: -1 }, h); tb += h; moved = Math.hypot(B.position.x - bx, B.position.z - bz); } }
    else {   // on the parent canal's water with the bow in the spur: turn away with A and D and row off along the parent (10 m is clear of the junction)
      const PP = parent.pts; let bi = 0, bd = 1e9; PP.forEach((q, i) => { const d = Math.hypot(q[0] - bx, q[1] - bz); if (d < bd) { bd = d; bi = i; } });
      const fwd = PP[Math.min(PP.length - 1, bi + 6)], bwd = PP[Math.max(0, bi - 6)];   // about 24 m along the parent either way
      const dir = (q) => Math.abs(wrap(Math.atan2(q[0] - bx, q[1] - bz) - B.heading)), tgt = dir(fwd) < dir(bwd) ? fwd : bwd;
      while (tb < 90 && moved < 10) { const er = wrap(Math.atan2(tgt[0] - B.position.x, tgt[1] - B.position.z) - B.heading); W.step(keys(W, Math.abs(er) < 0.7, er > 0.06, er < -0.06), h); tb += h; moved = Math.hypot(B.position.x - bx, B.position.z - bz); }
    }
    back = { moved, t: tb };
  }
  return { fits, done, stuck, T, hits, hullMin, trunkMin, oarMin, maxOff, maxS, speed: Cn.len / T, msg, back, oarFit, oarTuck };
}

const pinchOf = (C) => { const P = C.pts; let minW = 1e9; for (let q = 4; q < C.len - 4; q += 1) { let i = 0; while (i < P.length - 2 && C.cum[i + 1] < q) i++; const u = (q - C.cum[i]) / (C.cum[i + 1] - C.cum[i]), x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u; let tx = P[i + 1][0] - P[i][0], tz = P[i + 1][1] - P[i][1]; const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl; let gl = 1e9, gr = 1e9; for (const st of F.stands) { const dx = st.x - x, dz = st.z - z; if (Math.abs(dx) > 20 || Math.abs(dz) > 20) continue; const a = dx * tx + dz * tz, l = dx * tz - dz * tx; if (Math.abs(a) > 5) continue; const g = Math.hypot(a, l) - 0.8 * st.root; if (l >= 0) gl = Math.min(gl, g); else gr = Math.min(gr, g); } minW = Math.min(minW, gl + gr); } return minW; };
for (const tier of tiers) for (const C of F.canals) {
  if (only && !only.includes(C.id)) continue;
  const r = runCanal(tier, C), parent = !!C.parent;
  if (process.env.EXPLORE) { console.log(`EXPLORE tier ${tier} ${C.id} half ${C.half} pinch ${pinchOf(C).toFixed(2)}: ${r.done ? 'done' : r.stuck ? 'STUCK@' + r.maxS.toFixed(0) : 'timeout'} ${r.speed.toFixed(2)}m/s hits ${r.hits} hullIn ${(-r.hullMin).toFixed(2)} trunkClear ${r.trunkMin.toFixed(2)} oarIn ${(-r.oarMin).toFixed(2)} fit ${r.oarFit.toFixed(2)} tuck ${r.oarTuck.toFixed(2)}`); continue; }
  const head = `tier ${tier} (${TIERS[tier].name}, beam ${TIERS[tier].beam} m) ${C.name} (${C.pinch === undefined ? 'open to all' : 'tightest ' + C.pinch.toFixed(1) + ' m, she needs ' + MG.BOATS[tier].room})`;
  if (r.fits) {
    check(r.done && !r.stuck, `${head}: rowed the ${C.len.toFixed(0)} m in ${r.T.toFixed(0)} s (${r.speed.toFixed(2)} m/s), widest ${r.maxOff.toFixed(1)} m off the centre line${r.done ? '' : r.stuck ? ' (STUCK at ' + r.maxS.toFixed(0) + ' m)' : ' (did not finish: reached ' + r.maxS.toFixed(0) + ' m)'}`);
    check(r.hits <= 2, `${head}: ${r.hits} groundings`);
    check(r.trunkMin > 0 && r.hullMin > -0.15, `${head}: hull ${r.trunkMin.toFixed(2)} m clear of trunks, ${r.hullMin >= 0 ? r.hullMin.toFixed(2) + ' m clear of' : (-r.hullMin).toFixed(2) + ' m into'} the root zones (limit 0.15 m in)`);
    check(r.oarMin > -0.15, `${head}: oars ${r.oarMin >= 0 ? r.oarMin.toFixed(2) + ' m clear of' : (-r.oarMin).toFixed(2) + ' m into'} the roots (limit 0.15 m in; swung fore and aft up to ${r.oarFit.toFixed(2)}, lifted up to ${r.oarTuck.toFixed(2)})`);
  } else {
    check(r.maxS <= (C.mouth ?? 3.5) && !r.done, `${head}: her position stops ${r.maxS <= 0 ? 'short of' : 'at'} the mouth (${r.maxS.toFixed(1)} m along the canal; the bow is ${(RIG[tier].bow).toFixed(1)} m ahead of that)`);
    const named = F.canals.find((c) => r.msg.includes(c.name + ' is too narrow'));   // (a canal that joins this one may be the one she meets first)
    check(!!named && named.pinch < MG.BOATS[tier].room && r.msg.includes(MG.BOATS[tier].name) && r.msg.includes(MG.BOATS[tier].room.toFixed(1) + ' m') && r.msg.includes(named.pinch.toFixed(1) + ' m') && r.msg.includes(`her ${rowMod.ROW_TIERS[tier].name} out`), `${head}: the helm reads "${r.msg}" (her ${rowMod.ROW_TIERS[tier].name})`);
    const par = parent ? F.canals.find((c) => c.name === C.parent) : null;   // a spur off a canal that is itself shut to her can never be reached, so getting clear of it is not a real case
    if (par && par.pinch !== undefined && par.pinch < MG.BOATS[tier].room) console.log(`skip ${head}: gets clear again (the parent ${par.name} is shut to her, ${par.pinch.toFixed(1)} m against ${MG.BOATS[tier].room} m, so she can never reach this mouth)`);
    else check(r.back && r.back.moved >= (parent ? 10 : 4), `${head}: gets clear again (${parent ? 'turns away and rows off' : 'backs out'}) ${r.back ? r.back.moved.toFixed(1) : '?'} m in ${r.back ? r.back.t.toFixed(0) : '?'} s`);
  }
}
if (!SURVEY) console.log(fails ? `${fails} check(s) failed` : 'all canal checks pass');
process.exitCode = fails && !SURVEY ? 1 : 0;
