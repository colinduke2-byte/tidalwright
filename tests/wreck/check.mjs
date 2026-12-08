// node tests/wreck/check.mjs [ids] : numeric checks for every wreck section on index-wreck.html.
//  rooms   each room's way out is clear for the diver (min distance to any surface along the path, need >= 0.45)
//  sweep   600 random swims per section through world.reefCollide (the chain the player uses) at 0.26 m a step
//          (top dive speed at 30 fps): tunnels = a step that passed through solid; inside = ended inside a surface
//  camera  the real camera, dived into every room and turned through 8 headings x 3 pitches: closest surface
import { open } from '../zone/harness.mjs';
const only = process.argv[2] || '';
const h = await open('index-wreck.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const ids = await h.ev(() => { __tw.wrecks.buildNow(0, 0, 0); return null; });
const WZ = { x: 3100, z: -3200 };
const CENTRES = { galleon: [WZ.x + 150, WZ.z - 40], schooner: [WZ.x - 60, WZ.z - 250], 'steamer-bow': [WZ.x - 230, WZ.z + 110], 'steamer-stern': [WZ.x - 230, WZ.z + 110], ancient: [WZ.x + 40, WZ.z + 320] };
let bad = 0;
for (const id of ['galleon', 'schooner', 'steamer-bow', 'steamer-stern', 'ancient', 'home', 'plane', 'sub']) {
  if (only && !only.split(',').includes(id)) continue;
  const r = await h.ev(([id, C]) => {
    const W = __tw.wrecks, V = __tw.player.position.constructor;
    let s = W.sections.find((q) => q.id === id);
    if (!s && C) { __twTeleport(C[0] + 25, C[1], 'dive', -8); __tw.advance(3); s = W.sections.find((q) => q.id === id); }
    if (!s) return { id, err: 'no section' };
    if (s.state !== 'live') { __twTeleport(s.cx + 25, s.cz, 'dive', s.cy + 4); __tw.advance(1); W.buildNow(s.cx, s.cz, 5); }
    if (s.state !== 'live') return { id, err: 'not live: ' + s.state };
    const toW = (x, y, z) => new V(x, y, z).applyMatrix4(s.M), sdfL = (x, y, z) => s.sdf(x, y, z);
    // a point in the room that is open (the centre, else the most open of a few samples)
    const openIn = (R, rng) => { let best = null, bd = -1; for (let k = 0; k < 60; k++) { const u = k ? rng() : 0.5, v = k ? rng() : 0.5, w = k ? rng() : 0.5; const x = R.lo[0] + (R.hi[0] - R.lo[0]) * u, y = R.lo[1] + (R.hi[1] - R.lo[1]) * v, z = R.lo[2] + (R.hi[2] - R.lo[2]) * w, d = sdfL(x, y, z); if (d > bd) { bd = d; best = [x, y, z]; } if (k === 0 && d > 0.7) break; } return { p: best, d: bd }; };
    let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const rooms = [];
    for (const R of s.kit.rooms) {
      const o = openIn(R, rng), pts = [o.p, ...R.path]; let mn = 9, at = null;
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); for (let t = 0; t <= L; t += 0.1) { const f = L ? t / L : 0, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f, d = sdfL(x, y, z); if (d < mn) { mn = d; at = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)]; } } }
      rooms.push({ room: R.name, open: +o.d.toFixed(2), minPath: +mn.toFixed(2), at });
    }
    // sweep
    let tunnels = 0, inside = 0, swims = 0, worst = 9, stuck = 0, worst2 = 9; const tunAt = [], inAt = [];
    const p = new V(), q = new V(), m = new V();
    for (let n = 0; n < 600; n++) {
      const R = s.kit.rooms[n % s.kit.rooms.length], o = openIn(R, rng); if (o.d < 0.5) continue;
      const a = rng() * 6.283, e = (rng() - 0.5) * 1.4, dir = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
      const dw = new V(...dir).transformDirection(s.M);
      p.copy(toW(...o.p)); swims++;
      for (let k = 0; k < 50; k++) {
        q.copy(p); p.addScaledVector(dw, 0.26);
        __tw.world.reefCollide(p, 0.45);
        for (let t = 0; t <= 1; t += 0.1) { m.copy(q).lerp(p, t).applyMatrix4(s.Mi); if (s.sdf(m.x, m.y, m.z) < -0.02) { tunnels++; if (tunAt.length < 4) tunAt.push([+m.x.toFixed(2), +m.y.toFixed(2), +m.z.toFixed(2)]); k = 99; break; } }
      }
      const l = p.clone().applyMatrix4(s.Mi), d = s.sdf(l.x, l.y, l.z); worst = Math.min(worst, d);
      if (d < 0.38) { inside++; if (inAt.length < 5) inAt.push([+l.x.toFixed(2), +l.y.toFixed(2), +l.z.toFixed(2), +d.toFixed(2)]); for (let k = 0; k < 4; k++) __tw.world.reefCollide(p, 0.45); const l2 = p.clone().applyMatrix4(s.Mi), d2 = s.sdf(l2.x, l2.y, l2.z); if (d2 < 0.38) stuck++; worst2 = Math.min(worst2, d2); }
    }
    return { id, tris: W.stats.tris[id], rooms, sweep: { swims, tunnels, inside, worstEnd: +worst.toFixed(2), stuckAfter4Frames: stuck, worstAfter: +worst2.toFixed(2), tunAt, inAt } };
  }, [id, CENTRES[id] || null]);
  console.log(JSON.stringify(r));
  if (r.err || r.sweep.tunnels || r.sweep.stuckAfter4Frames || r.rooms.some((q) => q.minPath < 0.45)) bad++;
  // camera
  const c = await h.ev((id) => {
    const W = __tw.wrecks, s = W.sections.find((q) => q.id === id); if (!s || s.state !== 'live') return null;
    const V = __tw.player.position.constructor; let mn = 9, at = null, n = 0, inRoom = 0;
    for (const R of s.kit.rooms) {
      // the most open point of the room
      let best = null, bd = -1; for (let k = 0; k < 80; k++) { const x = R.lo[0] + (R.hi[0] - R.lo[0]) * Math.random(), y = R.lo[1] + (R.hi[1] - R.lo[1]) * Math.random(), z = R.lo[2] + (R.hi[2] - R.lo[2]) * Math.random(), d = s.sdf(x, y, z); if (d > bd) { bd = d; best = [x, y, z]; } }
      if (bd < 0.5) continue;
      const w = new V(...best).applyMatrix4(s.M);
      for (let yi = 0; yi < 8; yi++) for (const pi of [-0.5, 0.1, 0.7]) {
        __twTeleport(w.x, w.z, 'dive', w.y, yi * 0.785, pi); __tw.player.position.set(w.x, w.y, w.z);
        __tw.advance(0.4);
        const d = W.sdfAt(__tw.camera.position); n++;
        if (d < mn) { mn = d; const l = __tw.camera.position.clone().applyMatrix4(s.Mi); at = [R.name, +l.x.toFixed(2), +l.y.toFixed(2), +l.z.toFixed(2)]; }
        const pl = __tw.player.position.clone().applyMatrix4(s.Mi); if (pl.x > R.lo[0] && pl.x < R.hi[0] && pl.z > R.lo[2] && pl.z < R.hi[2]) inRoom++;
      }
    }
    return { views: n, diverStayedInRoom: inRoom, minCamDist: +mn.toFixed(3), at };
  }, id);
  console.log('  camera', JSON.stringify(c));
  if (c && c.minCamDist < 0.1) bad++;
}
console.log(bad ? `FAIL: ${bad} section(s) with problems` : 'all wreck checks passed'); if (bad) process.exitCode = 1;
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
