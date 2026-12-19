// Frame-by-frame tracks of a move (tests/move): the root, what the eye follows (the pelvis and head as drawn, the camera),
// the mode and the scripted move, and the worst jumps in them.
export function makeTracker(R) {
  const { THREE, player: P, camera } = R, rig = P.debug.anim.rig, v = () => new THREE.Vector3();
  const _q = new THREE.Quaternion(), _p = v(), _h = v(), _fl = v(), _fr = v(), _hl = v(), _hr = v();
  const r = (x, n = 3) => +(+x).toFixed(n);
  function snap() {
    const p = P.position, st = P.debug.st, TT = st.transit;
    P.model.updateMatrixWorld(true);
    rig.pelvis.getWorldPosition(_p); rig.head.getWorldPosition(_h); rig.LL.foot.getWorldPosition(_fl); rig.RL.foot.getWorldPosition(_fr);
    rig.L.hand.getWorldPosition(_hl); rig.R.hand.getWorldPosition(_hr);
    const s = { t: R.t, mode: P.mode, kind: TT ? TT.kind : null, u: TT ? P.animState.u : null, x: p.x, y: p.y, z: p.z, hs: Math.hypot(P.velocity.x, P.velocity.z), vy: st.vy,
      yaw: st.yaw, clip: P.animState.clip, prompt: P.prompt, g: R.world.groundAt(p.x, p.z), sea: R.ocean.heightAt(p.x, p.z, R.t),
      pel: [_p.x, _p.y, _p.z], head: [_h.x, _h.y, _h.z], cam: [camera.position.x, camera.position.y, camera.position.z],
      fl: [_fl.x, _fl.y, _fl.z], fr: [_fr.x, _fr.y, _fr.z], hl: [_hl.x, _hl.y, _hl.z], hr: [_hr.x, _hr.y, _hr.z] };
    // in boat space too (her heave and pitch move a ladder by metres: compare with her rungs in her own frame, this frame)
    const B = R.boat.group; _q.copy(B.quaternion).invert();
    const loc = (a) => { const o = v().set(a[0], a[1], a[2]).sub(B.position).applyQuaternion(_q); return [o.x, o.y, o.z]; };
    s.b = { root: loc([p.x, p.y, p.z]), fl: loc(s.fl), fr: loc(s.fr), hl: loc(s.hl), hr: loc(s.hr), pel: loc(s.pel) };
    if (TT && TT.hands) { const w = (q) => { const o = v().copy(q).applyQuaternion(B.quaternion).add(B.position); return [o.x, o.y, o.z]; }; s.tl = w(TT.hands.l); s.tr = w(TT.hands.r); s.b.tl = [TT.hands.l.x, TT.hands.l.y, TT.hands.l.z]; s.b.tr = [TT.hands.r.x, TT.hands.r.y, TT.hands.r.z]; }
    if (TT) s.rungPh = TT.rungPh ?? null;
    return s;
  }
  function rec(seconds, each) { const out = []; const n = Math.round(seconds / R.H); for (let i = 0; i < n; i++) { if (each) each(i * R.H, i, out); R.step(); out.push(snap()); } return out; }
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // (drawn: only frames where the body is drawn; at the helm the boat's own helmsman stands in for it)
  function jumps(T, f, drawn = false) {
    let step = 0, jerk = 0, at = -1, atJ = -1;
    const skip = (i) => drawn && (T[i].mode === 'helm' || T[i - 1].mode === 'helm' || (i > 1 && T[i - 2].mode === 'helm'));
    for (let i = 1; i < T.length; i++) { if (skip(i)) continue; const d = d3(f(T[i]), f(T[i - 1])); if (d > step) { step = d; at = i; } }
    for (let i = 2; i < T.length; i++) {
      if (skip(i)) continue;
      const a = f(T[i]), b = f(T[i - 1]), c = f(T[i - 2]);
      const j = Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1], a[2] - 2 * b[2] + c[2]);
      if (j > jerk) { jerk = j; atJ = i; }
    }
    const lab = (i) => (i < 0 ? '' : T[i].kind ? T[i].mode + ':' + T[i].kind : T[i].mode);
    return { step: r(step, 3), jerk: r(jerk, 4), at: r(at * R.H, 2), atJ: r(atJ * R.H, 2), where: lab(atJ) };
  }
  function stuck(T) { let best = 0, run = 0; for (let i = 1; i < T.length; i++) { const d = Math.hypot(T[i].x - T[i - 1].x, T[i].z - T[i - 1].z) / R.H; run = d < 0.05 && !T[i].kind ? run + R.H : 0; best = Math.max(best, run); } return r(best, 2); }
  function modes(T) { const out = []; let last = null; T.forEach((s, i) => { const k = s.kind ? s.mode + ':' + s.kind : s.mode; if (k !== last) { out.push(r((i + 1) * R.H, 2) + ' ' + k); last = k; } }); return out.join(' > '); }
  const sum = (T) => ({ modes: modes(T), pel: jumps(T, (s) => s.pel, true), head: jumps(T, (s) => s.head, true), cam: jumps(T, (s) => s.cam), root: jumps(T, (s) => [s.x, s.y, s.z]), stuck: stuck(T),
    end: { mode: T[T.length - 1].mode, x: r(T[T.length - 1].x, 1), y: r(T[T.length - 1].y, 2), z: r(T[T.length - 1].z, 1) } });
  return { snap, rec, jumps, stuck, modes, sum, d3, r };
}
