// Agent N: close-up screenshots of each critter (p4shots/critter/close-*.png).  node tests/critter/shots.mjs
import { open } from './lib.mjs';
const T = await open('play=1&hour=11');
try {
  await T.ev(() => { const tw = window.__tw, reef = tw.world.reef; window.__twTeleport(reef.x, reef.z, 'dive', tw.world.groundAt(reef.x, reef.z) + 2.5); tw.advance(5); });
  const P = await T.ev(() => {
    const c = window.__tw.critters, S = c.systems, on = (a) => a.filter((q) => q.on);
    const G = on(S.hermits.slots)[0], o = on(S.octopus.slots)[0], m = on(S.morays.slots)[0], r = on(S.rays.slots)[0], cl = on(S.cleaners.slots)[0], f = on(S.followers.slots)[0], sh = on(S.seahorses.slots)[0];
    return { G: G && { x: G.x, y: G.y, z: G.z }, o: o && { x: o.x, y: o.y, z: o.z, yaw: o.ryaw }, m: m && { x: m.rx, y: m.ry, z: m.rz, yaw: m.ryaw, rs: m.rs }, r: r && { x: r.x, y: r.y, z: r.z },
      cl: cl && { x: cl.cx, y: cl.cy, z: cl.cz, yaw: cl.yaw }, f: f && { x: f.x, y: f.y, z: f.z, yaw: f.yaw }, sh: sh && { x: sh.x ?? sh.gx, y: sh.y ?? sh.gy, z: sh.z ?? sh.gz, keys: Object.keys(sh).slice(0, 30) } };
  });
  console.log(JSON.stringify(P));
  const look = (p, dx, dy, dz, ty = 0) => [{ x: p.x, y: p.y + ty, z: p.z }, { x: p.x + dx, y: p.y + dy, z: p.z + dz }, { x: p.x + dx * 3, y: p.y + dy + 1, z: p.z + dz * 3 }];
  if (P.G) await T.close_up('close-hermits', ...look(P.G, 0.9, 0.7, 0.9, 0.05));
  if (P.o) await T.close_up('close-octopus', ...look(P.o, Math.sin(P.o.yaw) * 1.6, 0.9, Math.cos(P.o.yaw) * 1.6, 0.2));
  if (P.m) { const d = 2.2; await T.close_up('close-moray', { x: P.m.x + Math.sin(P.m.yaw) * 0.7, y: P.m.y + 0.2, z: P.m.z + Math.cos(P.m.yaw) * 0.7 }, { x: P.m.x + Math.sin(P.m.yaw + 0.5) * d, y: P.m.y + 0.6, z: P.m.z + Math.cos(P.m.yaw + 0.5) * d }, { x: P.m.x + Math.sin(P.m.yaw) * 8, y: P.m.y + 3, z: P.m.z + Math.cos(P.m.yaw) * 8 }); }
  if (P.r) await T.close_up('close-ray-buried', ...look(P.r, 1.4, 1.2, 1.0, 0));
  if (P.cl) await T.close_up('close-cleaner', ...look(P.cl, Math.sin(P.cl.yaw) * 3, 0.8, Math.cos(P.cl.yaw) * 3, 0.2));
  if (P.f) await T.close_up('close-follower', ...look(P.f, Math.sin(P.f.yaw) * 3, 0.3, Math.cos(P.f.yaw) * 3, 0));
  if (P.sh && Number.isFinite(P.sh.x)) await T.close_up('close-seahorse', ...look(P.sh, 0.6, 0.15, 0.6, 0.1));
  const g = await T.ev(() => { const G = window.__tw.critters.systems.generic.near; return G.filter((q) => q.sp.behaviour !== 'drift').slice(0, 30).map((q) => ({ id: q.sp.id, x: q.x, y: q.y, z: q.z, L: q.L })); });
  const seen = new Set();
  for (const q of g) { if (seen.has(q.id) || seen.size >= 3) continue; seen.add(q.id); const d = Math.max(0.5, q.L * 4); await T.close_up('close-gen-' + q.id, ...look(q, d, d * 0.7, d * 0.4, 0)); }
} finally { console.log('errors', T.errors.length, T.errors.slice(0, 3).join('\n')); await T.close(); }
