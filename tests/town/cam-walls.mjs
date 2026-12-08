// The walking camera stays outside Gullhaven's houses: node --import ./tests/zone/on-index.mjs tests/town/cam-walls.mjs
// For every house, a walker 1 m from each wall looks away from it (camera behind, on the wall side); counts booms that cross the wall.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 640, height: 360 });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const r = await h.ev(async () => {
  const T = window.__tw; localStorage.clear(); T.freeze = true; T.noRender = true;
  const L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk'); for (let i = 0; i < 120 && !T.town.built; i++) T.advance(0.5); T.advance(1);
  const W = T.world, c = L.centre, boxes = W.boxesNear(c.x, c.z, 400).map((b) => ({ ...b })), out = [];
  const inside = (b, x, z) => { const cs = Math.cos(b.rot), sn = Math.sin(b.rot), dx = x - b.x, dz = z - b.z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; return Math.abs(lx) < b.hw && Math.abs(lz) < b.hd; };
  for (const b of boxes) for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + b.rot, nx = Math.sin(a), nz = Math.cos(a);
    // player 1.0 m outside the face in direction k, looking outward (camera behind = towards the wall)
    const cs = Math.cos(b.rot), sn = Math.sin(b.rot); const ext = (k % 2 ? b.hw : b.hd) + 1.0;
    const px = b.x + nx * ext, pz = b.z + nz * ext, yaw = Math.atan2(nx, nz);
    __twTeleport(px, pz, 'walk', null, yaw); for (let i = 0; i < 6; i++) T.advance(0.5);
    const cp = T.camera.position, pp = T.player.position;
    let camInside = false; const top = b.top ?? W.groundAt(b.x, b.z) + 3.4, py = pp.y + 1.5; for (let q = 0.1; q <= 1; q += 0.05) { const qx = pp.x + (cp.x - pp.x) * q, qz = pp.z + (cp.z - pp.z) * q, qy = py + (cp.y - py) * q; if (inside({ ...b, hw: b.hw - 0.05, hd: b.hd - 0.05 }, qx, qz) && qy < top) camInside = true; }
    out.push({ b: [+b.x.toFixed(0), +b.z.toFixed(0), +b.hw.toFixed(1), +b.hd.toFixed(1)], k, camInside, dist: +Math.hypot(cp.x - pp.x, cp.z - pp.z).toFixed(2), cam: [+cp.x.toFixed(1), +cp.y.toFixed(1), +cp.z.toFixed(1)], pl: [+pp.x.toFixed(1), +pp.z.toFixed(1)] });
  }
  return out;
});
const bad = r.filter((x) => x.camInside).length; console.log(bad + ' of ' + r.length + ' camera-in-wall'); if (bad > 4) process.exitCode = 1; console.log(bad <= 4 ? 'cam-walls: ok' : 'FAIL cam-walls'); console.log(JSON.stringify(r.filter((x) => x.camInside).slice(0, 6))); console.log(h.errors); await h.close();
