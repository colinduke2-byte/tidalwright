// In-page helpers for tests/swim/body.mjs: the swimmer's joints in the world, against the sea and the seabed.
window.BODY = (() => {
  const T = () => window.__tw, H = 1 / 60, r = (x, n = 3) => +(+x).toFixed(n);
  const JOINTS = ['mouth', 'crown', 'chest', 'pelvis', 'handL', 'handR', 'footL', 'footR'];
  let bones = null;
  const find = () => {
    const root = T().player.model, by = {}; let hands = [], feet = [];
    root.traverse((o) => { if (o.name === 'mouth' || o.name === 'hat' || o.name === 'chest' || o.name === 'pelvis') by[o.name] = o; if (o.name === 'hand') hands.push(o); if (o.name === 'foot') feet.push(o); });
    bones = { mouth: by.mouth, crown: by.hat, chest: by.chest, pelvis: by.pelvis, handL: hands[0], handR: hands[1], footL: feet[0], footR: feet[1] };
  };
  const v = () => new (T().camera.position.constructor)();
  let tmp = null;
  // one sample: joint heights above the sea and above the seabed, and joint positions in the swimmer's own frame
  const snap = () => {
    if (!bones) find(); if (!tmp) tmp = v();
    const P = T().player, p = P.position, t = T().clock.t, o = T().ocean, w = T().world, yaw = P.debug.st.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw);
    P.model.updateMatrixWorld(true);
    const sea = {}, gnd = {}, loc = {};
    for (const j of JOINTS) {
      bones[j].getWorldPosition(tmp);
      sea[j] = tmp.y - o.heightAt(tmp.x, tmp.z, t); gnd[j] = tmp.y - w.groundAt(tmp.x, tmp.z);
      const dx = tmp.x - p.x, dz = tmp.z - p.z; loc[j] = [dx * cy - dz * sy, tmp.y - p.y, dx * sy + dz * cy];
    }
    const fx = sy, fz = cy, e = 0.8;
    const slope = (o.heightAt(p.x + fx * e, p.z + fz * e, t) - o.heightAt(p.x - fx * e, p.z - fz * e, t)) / (2 * e);
    const cur = P.debug.cur;
    return { mode: P.mode, transit: P.debug.st.transit ? P.debug.st.transit.kind : null, clip: P.animState.clip, sea, gnd, loc, slope, pitch: cur.pitch, roll: cur.roll, y: p.y, seaY: o.heightAt(p.x, p.z, t), x: p.x, z: p.z,
      hs: Math.hypot(P.velocity.x, P.velocity.z), vis: P.model.visible, camH: T().camera.position.y - o.heightAt(T().camera.position.x, T().camera.position.z, t) };
  };
  const rec = (seconds, each) => { const out = []; const n = Math.round(seconds / H); for (let i = 0; i < n; i++) { if (each) each(i * H, i); T().advance(H, H); out.push(snap()); } return out; };
  const mm = (R, f) => { let lo = 1e9, hi = -1e9, s = 0; for (const x of R) { const y = f(x); lo = Math.min(lo, y); hi = Math.max(hi, y); s += y; } return { min: r(lo), mean: r(s / R.length), max: r(hi) }; };
  const corr = (a, b) => { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; } return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0; };
  // the largest movement of any joint in one step, in the swimmer's frame
  const pop = (R) => { let m = 0, mj = '', at = 0; for (let i = 1; i < R.length; i++) for (const j of JOINTS) { if (j === 'pelvis' || !R[i].vis || !R[i - 1].vis) continue; const a = R[i].loc[j], b = R[i - 1].loc[j], pa = R[i].loc.pelvis, pb = R[i - 1].loc.pelvis, d = Math.hypot(a[0] - pa[0] - b[0] + pb[0], a[1] - pa[1] - b[1] + pb[1], a[2] - pa[2] - b[2] + pb[2]); if (d > m) { m = d; mj = j; at = i; } } return { pop: r(m), popJoint: mj, popAt: r(at * H, 2) }; };
  const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const stats = (R) => {
    // slopeFollow: metres of head-above-hips change per unit of wave slope along the body, by regression (0 = the body ignores the wave face)
    const lean = R.map((s) => Math.atan2(s.loc.chest[1] - s.loc.pelvis[1], s.loc.chest[2] - s.loc.pelvis[2])), sl = R.map((s) => Math.atan(s.slope));
    const ml = lean.reduce((a, b) => a + b, 0) / lean.length, ms = sl.reduce((a, b) => a + b, 0) / sl.length; let num = 0, den = 0; for (let i = 0; i < R.length; i++) { num += (lean[i] - ml) * (sl[i] - ms); den += (sl[i] - ms) ** 2; }
    return { mouth: mm(R, (s) => s.sea.mouth), crown: mm(R, (s) => s.sea.crown), chest: mm(R, (s) => s.sea.chest), pelvis: mm(R, (s) => s.sea.pelvis), feet: mm(R, (s) => Math.min(s.sea.footL, s.sea.footR)),
      handHi: r(Math.max(...R.map((s) => Math.max(s.sea.handL, s.sea.handR)))), handLo: r(Math.min(...R.map((s) => Math.min(s.sea.handL, s.sea.handR)))), feetHi: r(Math.max(...R.map((s) => Math.max(s.sea.footL, s.sea.footR)))),
      mouthUnder: r(R.filter((s) => s.sea.mouth < 0).length / R.length, 3), slopeRange: r(Math.max(...sl) - Math.min(...sl), 2), slopeFollow: r(den > 1e-6 ? num / den : 0, 2), slopeCorr: r(corr(lean, sl), 2),
      hs: r(R.reduce((a, s) => a + s.hs, 0) / R.length, 2), clip: R[R.length - 1].clip, ...pop(R) };
  };
  const trans = (R) => {
    let ps = 0, ys = 0, g = 9, gj = ''; for (let i = 1; i < R.length; i++) { ps = Math.max(ps, Math.abs(wrapPi(R[i].pitch - R[i - 1].pitch))); if (R[i].vis && R[i - 1].vis) ys = Math.max(ys, Math.abs((R[i].y + R[i].loc.pelvis[1]) - (R[i - 1].y + R[i - 1].loc.pelvis[1]))); }
    for (let i = 1; i < R.length; i++) if (!R[i].vis || !R[i - 1].vis) ys = ys; 
    for (const s of R) if (s.mode === 'swim' || s.mode === 'dive') for (const j of JOINTS) if (s.gnd[j] < g) { g = s.gnd[j]; gj = j; }
    const modes = []; let last = null; R.forEach((s, i) => { const k = s.transit ? s.mode + ':' + s.transit : s.mode; if (k !== last) { modes.push(k); last = k; } });
    return { ...pop(R), pitchStep: r(ps), hipStep: r(ys), ground: g > 8 ? null : r(g), groundJoint: gj, mouthMin: r(Math.min(...R.map((s) => s.sea.mouth)), 2), pelvisMax: r(Math.max(...R.filter((s) => s.mode === 'swim' && !s.transit).map((s) => s.sea.pelvis), -9), 2), modes: modes.join('>'), clip: R[R.length - 1].clip };
  };
  // the lens against the waterline: seconds spent within 15 cm of it, how often it crosses, and the lowest it gets above the water while swimming
  const cam = (R) => { let near = 0, cross = 0, lo = 9; for (let i = 0; i < R.length; i++) { const h = R[i].camH; if (Math.abs(h) < 0.15) near++; if (i && (h < 0) !== (R[i - 1].camH < 0)) cross++; if (R[i].mode === 'swim') lo = Math.min(lo, h); } return { atWaterline: r(near * H, 2), crossings: cross, lowestSwim: lo > 8 ? null : r(lo, 2) }; };
  // ---- the body against the ground (seabed, coral heads, rock, wreck decks): clearance of every joint ----
  // A point is (bone, local offset, radius of the flesh or gear around it). Clearance = height above the highest ground within the
  // radius, or, where the reef colliders (world.reefCollide: wreck hulls and decks, rock, arches) hold something, 35 cm minus how far
  // a sphere 35 cm bigger is pushed out (the distance to the rock, good to 35 cm). Negative = inside the ground.
  const BED_REACH = 0.35;
  let bedPts = null;
  const findBed = (root = T().player.model) => {
    const by = {}, hands = [], feet = [], knees = [];
    root.traverse((o) => { if (o.name === 'mouth' || o.name === 'hat' || o.name === 'chest' || o.name === 'pelvis') by[o.name] = o; if (o.name === 'hand') hands.push(o); if (o.name === 'foot') feet.push(o); if (o.name === 'knee') knees.push(o); });
    const P = [['crown', by.hat, [0, 0, 0], 0.1], ['mouth', by.mouth, [0, 0, 0], 0.06], ['chest', by.chest, [0, 0, 0], 0.13], ['pelvis', by.pelvis, [0, 0, 0], 0.13]];
    hands.forEach((b, i) => P.push(['hand' + 'LR'[i], b, [0, -0.05, 0], 0.05]));
    knees.forEach((b, i) => P.push(['knee' + 'LR'[i], b, [0, 0, 0], 0.08]));
    feet.forEach((b, i) => { const n = 'LR'[i]; P.push(['ankle' + n, b, [0, 0, 0], 0.07]);
      // the fin (foot-bone frame: y 0.06 up the shin, z toes-ward): the middle of the blade, the middle and the corners of its end
      P.push(['finMid' + n, b, [0, 0.06, 0.3], 0.03], ['finTipC' + n, b, [0, 0.06, 0.585], 0.02], ['finTipO' + n, b, [0.15, 0.06, 0.66], 0.02], ['finTipI' + n, b, [-0.15, 0.06, 0.66], 0.02]); });
    return P;
  };
  const mkv = () => new (T().camera.position.constructor)();
  let _q = null, _pp = null;
  const groundClear = (x, y, z, rad) => {
    const w = T().world; let g = w.groundAt(x, z);
    for (const [dx, dz] of [[rad, 0], [-rad, 0], [0, rad], [0, -rad]]) g = Math.max(g, w.groundAt(x + dx, z + dz));
    let c = y - rad - g;
    if (w.reefCollide) { if (!_q) _q = mkv(); _q.set(x, y, z); if (w.reefCollide(_q, rad + BED_REACH)) c = Math.min(c, BED_REACH - Math.hypot(_q.x - x, _q.y - y, _q.z - z)); }
    return c;
  };
  // clearances of every point; `heights` (optional object) receives each point's world height too
  // `root`: another rig (a remote diver's, __tw.remote.debug...rig.root) instead of the local player's
  const bed = (heights, root) => {
    let pts; if (root) { pts = root.userData.bedPts ??= findBed(root); } else { pts = bedPts ??= findBed(); }
    if (!_pp) _pp = mkv();
    (root ?? T().player.model).updateMatrixWorld(true);
    const out = {};
    for (const [name, b, off, rad] of pts) { _pp.set(off[0], off[1], off[2]); b.localToWorld(_pp); out[name] = groundClear(_pp.x, _pp.y, _pp.z, rad); if (heights) heights[name] = _pp.y; }
    return out;
  };
  // lowest clearance of any point and which, the lowest of the torso (chest, pelvis: how high the body floats), and every point's clearance
  const bedStats = () => { const c = bed(); let lo = 9, lj = ''; for (const k in c) if (c[k] < lo) { lo = c[k]; lj = k; } return { lowest: r(lo), joint: lj, torso: r(Math.min(c.chest, c.pelvis)), all: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, r(v, 2)])) }; };
  return { JOINTS, snap, rec, stats, trans, mm, cam, bed, bedStats };
})();
