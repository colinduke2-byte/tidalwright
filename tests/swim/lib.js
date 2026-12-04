// In-page helpers for the swim tests (injected with page.addScriptTag). Everything steps the sim at 1/60 s through __tw.advance.
window.SW = (() => {
  const H = 1 / 60, T = () => window.__tw;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const r = (x, n = 3) => +(+x).toFixed(n);
  const keys = (arr = []) => { T().keys.clear(); for (const k of arr) T().keys.add(k); };
  const press = (k) => T().pressed.add(k);
  const step = (n = 1) => { for (let i = 0; i < n; i++) T().advance(H, H); };
  const sea = () => { const p = T().player.position; return T().ocean.heightAt(p.x, p.z, T().clock.t); };
  const snap = () => {
    const P = T().player, p = P.position, v = P.velocity, st = P.debug.st, cur = P.debug.cur;
    return { t: T().clock.t, mode: P.mode, x: p.x, y: p.y, z: p.z, vx: v.x, vy: st.vy, vz: v.z, hs: Math.hypot(v.x, v.z), yaw: st.yaw, sea: sea(),
      roll: cur.roll, pitch: cur.pitch, pelvisY: cur.pelvisY, clip: P.animState.clip, breath: P.breath, ph: st.ph, transit: st.transit ? st.transit.kind : null, prompt: P.prompt,
      g: T().world.groundAt(p.x, p.z) };
  };
  // record `seconds` of simulation, one snapshot per step
  const rec = (seconds, each) => { const out = []; const n = Math.round(seconds / H); for (let i = 0; i < n; i++) { if (each) each(i * H, i); T().advance(H, H); out.push(snap()); } return out; };
  const place = (mode, x, z, y = null, yaw = 0, pitch = 0.3) => {
    keys(); window.__twTeleport(x, z, mode, y, yaw, pitch); const P = T().player; P.breath = 1; if (P.stamina != null) P.stamina = 1; P.velocity.set(0, 0, 0); P.debug.st.vy = 0;
    T().life.reset?.(P.position);
  };
  const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) * (x - m)))); };
  const max = (a) => a.reduce((s, x) => Math.max(s, x), -1e9), min = (a) => a.reduce((s, x) => Math.min(s, x), 1e9);
  // first time (s) at which pred(sample) holds, or null
  const when = (R, pred) => { const i = R.findIndex(pred); return i < 0 ? null : r((i + 1) * H, 2); };
  const maxStep = (R, f) => { let m = 0; for (let i = 1; i < R.length; i++) m = Math.max(m, Math.abs(f(R[i]) - f(R[i - 1]))); return m; };
  const modes = (R) => { const out = []; let last = null; R.forEach((s, i) => { const k = s.transit ? s.mode + ':' + s.transit : s.mode; if (k !== last) { out.push([r((i + 1) * H, 2), k]); last = k; } }); return out; };
  // a spot of open water at least `depth` m deep, searched outward from the home island to the south
  const deep = (depth) => { const w = T().world; for (let z = -120; z > -900; z -= 20) for (const x of [150, 250, 60, -150]) { let ok = true; for (let dx = -40; dx <= 40 && ok; dx += 20) for (let dz = -40; dz <= 40; dz += 20) if (w.groundAt(x + dx, z + dz) > -depth) { ok = false; break; } if (ok) return { x, z }; } return null; };
  return { H, keys, press, step, sea, snap, rec, place, mean, std, max, min, when, maxStep, modes, wrap, r, deep };
})();
