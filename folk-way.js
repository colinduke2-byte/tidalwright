// Tidewright: villagers go round you and round each other. Their walks are lines through the town, so two people on the same path, or somebody
// and the player, went straight through one another. Here each person looks a little way ahead and passes at arm's length: to their right when
// somebody comes straight at them, to the free side otherwise, back to their line after. They only step where they could stand (no drop, no
// wall), and nobody ever moves the player: if there is no room to pass they wait a moment, or go by close.
//
//   passing(me, x, z, yaw, list, P, step)  -> metres to the right (minus: left) that would clear whoever is ahead; 0 when the way is free
//   stepRound(V, w, list, P, dt, room)     people whose place comes from the clock (the coral village, Ravenhithe): moves V.x, V.z by an offset of its own
//   goRound(W, yaw, walking, list, P, dt, room)   who walks by their own steps: the villagers and settlers of the Key
//   makeRoom(F, P, dt, room)         somebody standing: half a step aside when you walk into them, and back to their place after
//   roomAt(world)                          -> room(x, z, x0, z0): can one stand at x, z, coming from x0, z0?
// People: { x, z, yaw, moving, on (or visible), inside }. P: the player's place when he is on foot, or null.
export const WAY = { ahead: 2.6, gap: 0.62, you: 0.78, most: 0.95, speed: 0.95, drop: 0.3, aside: 0.62 };
const here = (V) => (V.on !== undefined ? V.on : V.visible) && !V.inside;

export function passing(me, x, z, yaw, list, P) {
  const T = WAY, fx = Math.sin(yaw), fz = Math.cos(yaw); let best = T.ahead + 1, out = 0;   // the nearest one ahead decides
  for (let i = P ? -1 : 0; i < list.length; i++) {
    const q = i < 0 ? P : list[i]; if (q === me || (i >= 0 && !here(q))) continue;
    const dx = q.x - x, dz = q.z - z; if (dx > 3 || dx < -3 || dz > 3 || dz < -3) continue;
    const far = dx * fx + dz * fz, right = -dx * fz + dz * fx, C = i < 0 ? T.you : T.gap;
    if (far > T.ahead || far < -0.8 || far > best || Math.abs(right) >= C) continue;
    if (i >= 0 && q.moving && Math.cos(q.yaw - yaw) > 0.5 && (me.waySide ? far < -0.75 : q.waySide || far < 0)) continue;   // going the same way: whoever is behind goes round, until well past
    const side = me.waySide || (right <= 0.12 ? 1 : -1); best = far; me.wayNext = side; out = right + side * C; me.wayOther = right - side * C;   // (and the way by on the other side)
    if (out * side < 0) out = 0;
  }
  if (best > T.ahead) me.waySide = 0; else me.waySide = me.wayNext;
  return out > T.most ? T.most : out < -T.most ? -T.most : out;
}
export function stepRound(V, w, list, P, dt, room) {
  if (V.wx === undefined) { V.wx = V.wz = 0; V.wayT = 0; V.wayTo = 0; }
  if (V.talkT > 0) { V.wx = V.wz = 0; return; }   // (their place while they talk has it in already: folk-life.js hold)
  let tx = 0, tz = 0;
  if (V.visible && !V.inside) {
    if (V.moving) {
      const nx = -Math.cos(w.yaw), nz = Math.sin(w.yaw), t = passing(V, V.x, V.z, w.yaw, list, P);
      if (t) { V.wayT -= dt; if (V.wayT <= 0 || Math.abs(t - V.wayTo) > 0.2) { V.wayT = 0.2; V.wayTo = t; const o = V.wayOther; V.wayK = room(V.x + nx * t, V.z + nz * t, V.x, V.z) ? t : Math.abs(o) <= WAY.most && room(V.x + nx * o, V.z + nz * o, V.x, V.z) ? o : 0; } tx = nx * V.wayK; tz = nz * V.wayK; }
    } else if (P && !(V.sit > 0.1)) { const dx = V.x - P.x, dz = V.z - P.z, d = Math.hypot(dx, dz); if (d < WAY.aside && d > 1e-3) { const k = (WAY.aside - d) / d; if (room(V.x + dx * k, V.z + dz * k, V.x, V.z)) { tx = dx * k; tz = dz * k; } } }
  }
  const dx = tx - V.wx, dz = tz - V.wz, d = Math.hypot(dx, dz), m = Math.min(d, WAY.speed * dt, d * Math.min(1, dt * 6)); if (d > 1e-4) { V.wx += dx / d * m; V.wz += dz / d * m; }
  V.x += V.wx; V.z += V.wz;
}
/** For who walks by their own steps (the villagers and settlers of the Key): after the step along yaw, the piece to the side; standing, half a step aside. */
export function goRound(W, yaw, walking, list, P, dt, room) {
  W.moving = walking; W.yaw0 = yaw; if (!walking) return makeRoom(W, P, dt, room);
  W.place0 = null; let t = passing(W, W.x, W.z, yaw, list, P); if (!t) return;
  const nx = -Math.cos(yaw), nz = Math.sin(yaw), can = (k) => room(W.x + nx * k * 0.5, W.z + nz * k * 0.5, W.x, W.z); if (!can(Math.sign(t))) { if (!can(-Math.sign(t))) return; t = W.wayOther; W.waySide = -W.waySide; }
  const v = Math.max(-0.9, Math.min(0.9, t * 3)) * dt; W.x += nx * v; W.z += nz * v;
}
export function makeRoom(F, P, dt, room) {
  const f = F.place0 && Math.hypot(F.x - F.place0.x, F.z - F.place0.z) < 0.9 ? F.place0 : (F.place0 = { x: F.x, z: F.z }); let tx = f.x, tz = f.z;
  if (P) { const dx = f.x - P.x, dz = f.z - P.z, d = Math.hypot(dx, dz); if (d < WAY.aside && d > 1e-3) { const k = WAY.aside / d, x = P.x + dx * k, z = P.z + dz * k; if (room(x, z, f.x, f.z)) { tx = x; tz = z; } } }
  const dx = tx - F.x, dz = tz - F.z, d = Math.hypot(dx, dz), m = Math.min(d, WAY.speed * dt); if (d > 1e-4) { F.x += dx / d * m; F.z += dz / d * m; }
}
export function roomAt(world) {
  const H = (x, z) => (!world ? 0 : world.walkHeight ? world.walkHeight(x, z) : world.groundAt ? world.groundAt(x, z) : 0);
  return (x, z, x0, z0) => {
    const y = H(x0, z0); if (Math.abs(H(x, z) - y) > WAY.drop || Math.abs(H(x + (x - x0) * 0.35, z + (z - z0) * 0.35) - y) > WAY.drop + 0.1) return false;
    if (world && world.obstaclesNear) for (const o of world.obstaclesNear(x, z, 0.3)) if (!o.bush && (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + 0.2) ** 2 && (o.x - x0) ** 2 + (o.z - z0) ** 2 >= (o.r + 0.2) ** 2) return false;
    if (world && world.boxesNear) for (const b of world.boxesNear(x, z, 0.3)) { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * s) < b.hw + 0.2 && Math.abs(dx * s + dz * c) < b.hd + 0.2 && !(b.top < y + 0.3)) return false; }
    return true;
  };
}
