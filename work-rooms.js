// work-rooms.js: the places of work at Gullhaven you can walk into: the open fish market, the shipwright's shed, the harbour office and the museum.
// Where their counters, walls and floors are for the walker, the camera and the drawing (town-kit.js marketHall, town-fronts.js), and where the people
// who work there stand and how they get there (town.js updateFolk). Plain numbers in the building's own frame (+z: to the street); no three.js.
//   MARKET                 the hall's counters: x, z the middle, ry which way the customer stands, len along it, n trays, d deep
//   hallSteps(f)           -> [[z0, z1, y]] the steps up to the hall
//   createHall(f)          -> { solids (world boxes), walkAt(x, z), inside(x, y, z), solidAt(P, x, y, z), at }
//   STANDS                 building -> who works in it, where { at, yaw, way: from inside the door, or from the steps }
//   standsOf(B, rooms)     -> building -> { who, path (world), at, yaw, door, room, holds(x, z) }
export const MARKET = {
  top: 0.9, d: 0.84,
  counters: [{ x: -0.65, z: -0.95, ry: 0, len: 3.7, n: 4 }, { x: -2.07, z: 0.75, ry: Math.PI / 2, len: 2.5, n: 3 }, { x: 2.07, z: 1.16, ry: -Math.PI / 2, len: 1.68, n: 2 }],
  at: [0.65, -0.1],                         // in front of the scale: where a customer stands
  goods: [[0.12, -2.02, 2.43, 0.22, 0.7]],   // x, z, half width, half depth, top: what stands along the back wall
};
export function hallSteps(f) {
  const drop = Math.max(0, f.y - (f.front ? f.front.y : f.y)), n = Math.max(0, Math.min(8, Math.round(drop / 0.21) - 1)), r = drop / (n + 1), z = f.d / 2 + 0.3, out = [];
  for (let k = 0; k < n; k++) out.push([z + k * 0.25, z + (k + 1) * 0.25, -(k + 1) * r]); return out;
}
/** The market hall for the walker and the camera: piers, half walls, counters and goods; its floor and steps; the roof over whoever is under it. */
export function createHall(f) {
  const w = f.w, d = f.d, c = Math.cos(f.ry), s = Math.sin(f.ry), W = (x, z) => ({ x: f.x + x * c + z * s, z: f.z - x * s + z * c }), solids = [], steps = hallSteps(f), sw = w * 0.3, X = w / 2 + 0.3, Z = d / 2 + 0.3;
  const box = (x, z, hw, hd, top) => solids.push({ ...W(x, z), hw, hd, rot: f.ry, top: f.y + top, room: 'market' }), px = w / 2 - 0.3, pz = d / 2 - 0.3;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if (j !== 1 || i === 0 || i === 3) box(-px + 2 * px * i / 3, -pz + pz * j, 0.24, 0.24, 3);
  box(0, -pz, px, 0.16, 1.2); for (const e of [-1, 1]) box(e * px, -pz / 2, 0.16, pz / 2, 1.2);
  for (const q of MARKET.counters) { const a = Math.abs(Math.sin(q.ry)) > 0.5; box(q.x, q.z, a ? MARKET.d / 2 : q.len / 2, a ? q.len / 2 : MARKET.d / 2, MARKET.top + 0.12); }
  for (const g of MARKET.goods) box(...g);
  // the edge of the floor stands over the street: up the steps, or not at all
  for (const e of [-1, 1]) { box(e * (X - 0.06), 0, 0.06, Z, 0); box(e * (X + sw) / 2, Z - 0.06, (X - sw) / 2, 0.06, 0); } box(0, -Z + 0.06, X, 0.06, 0);
  const local = (x, z) => { const dx = x - f.x, dz = z - f.z; return [dx * c - dz * s, dx * s + dz * c]; }, near = (x, z) => Math.abs(x - f.x) + Math.abs(z - f.z) < 14;
  const inside = (x, y, z) => { if (!near(x, z)) return false; const [a, b] = local(x, z); return Math.abs(a) < w / 2 && Math.abs(b) < d / 2 + 0.05 && y > f.y - 0.5 && y < f.y + 2.6; };
  return { f, solids, inside, at: W(...MARKET.at),
    walkAt(x, z) { if (!near(x, z)) return null; const [a, b] = local(x, z); if (Math.abs(a) <= X && Math.abs(b) <= Z) return f.y + 0.022; if (Math.abs(a) <= sw) for (const q of steps) if (b > q[0] && b <= q[1]) return f.y + q[2]; return null; },
    /** Under the hall's roof the camera stays under it too: in the hall below its beams, and out between the piers below the eaves. */
    solidAt(P, x, y, z) { if (!inside(P.x, P.y, P.z)) return false; const [a, b] = local(x, z); return y > f.y + 2.75 && Math.abs(a) < w / 2 + 0.95 && Math.abs(b) < d / 2 + 0.95; } };
}
export const STANDS = {
  market: { who: 'tegan', at: [-0.85, -1.64], yaw: 0, way: [[0, 5.6], [0, 3.0], [0.85, 0.35], [1.68, -0.3], [1.6, -1.5]] },
  museum: { who: 'quayle', at: [0.25, -1.68], yaw: 0, way: [[0, 1.7], [1.2, 0.5], [1.2, -1.5]] },
  office: { who: 'morwenna', at: [0, -1.36], yaw: 0, way: [[0, 1.7], [-1.35, 0.9], [-1.35, -1.36]] },
  slipShed: { who: 'piran', at: [-2.62, 0.3], yaw: 1.6, way: [[0, 2.0], [-1.1, 1.62], [-2.3, 1.4]] },
};
export function standsOf(B, rooms) {
  const out = {};
  for (const key in STANDS) {
    const f = B[key], T = STANDS[key]; if (!f) continue; const r = rooms.find((q) => q.key === key) || null; if (key !== 'market' && !r) continue;
    const c = Math.cos(f.ry), s = Math.sin(f.ry), W = ([x, z]) => ({ x: f.x + x * c + z * s, z: f.z - x * s + z * c }), D = r ? f.door : null, S = { key, who: T.who, yaw: f.ry + T.yaw, door: D, room: r, at: W(T.at) };
    const hx = f.w / 2 + 0.3, hz = f.d / 2 + (r ? 0.1 : 0.3); S.holds = (x, z) => { const dx = x - f.x, dz = z - f.z; return Math.abs(dx * c - dz * s) < hx && Math.abs(dx * s + dz * c) < hz; };
    S.path = [...(D ? [{ x: D.fx, z: D.fz }, { x: D.x, z: D.z }] : []), ...T.way.map(W), S.at].map((p) => ({ x: p.x, z: p.z, tight: true, stand: S })); out[key] = S;
  }
  return out;
}
