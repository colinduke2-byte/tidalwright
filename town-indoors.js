// town-indoors.js: who is in a town's rooms (town-rooms.js): the keeper behind each counter, and a guest or two at the inn (land3).
//
// They are people of their own, not the townsfolk of the street (town.js FOLK), so nobody is ever in two places. They have no words and no prompt:
// the counter's own prompt is the shop's. Each is one skinned mesh and is there only while its room is drawn (town-rooms.js SHOW), so a street costs
// nothing. The rigs are made one step a frame through the frame ledger, the first time somebody walks within NEAR of the room.
//   PEOPLE                        room kind -> who, where (in the room's frame), what they do and at what hours
//   hereAt(who, h)                is this one in at hour h? (pure)
//   createIndoors({ parent, rooms, player, camera, FA, buildCharacterSteps, createAnimator, hour })  -> { update(dt, t), people, dispose() }
//   (disposed with the town; the rigs are kept by the module for the next time it is built)
import { frameBudget } from './lod.js';

export const NEAR = 42, SIT = 0.03;   // m from the door at which the rigs are begun; how far a sitter's feet stand over the boards
const pal = (skin, shade, hair, shirt, shorts, accent) => ({ skin, skinShade: shade, hair, shirt, stripe: '#e9e2d0', trim: '#e9e2d0', shorts, shortsTrim: shorts, belt: '#4a3628', accent, hat: '#6a5a4a', hatLight: '#7f6d5a', hatEdge: '#40352a' });
/** at(room) -> [x, z, yaw] in the room's frame (+z: to the door); acts: turn about, a quarter of a minute each; hours: [from, to] (to may pass 24). */
export const PEOPLE = {
  inn: [
    { id: 'innkeeper', hours: [[6.5, 25.5]], at: (R) => [-1.0, R.z0 + 0.9, 0], acts: ['tend', 'lean', 'watch'],
      look: { palette: pal('#dca077', '#b97f58', '#7a3b22', '#d9cfb6', '#3b4450', '#8a4a34'), hair: 'bun', hat: false, top: 'smock', sleeve: 'elbow', legs: 'trousers', feet: 'boot', build: 'sturdy', height: 0.99, apron: '#e4dbc6' } },
    { id: 'guest-hearth', hours: [[10.5, 14.5], [16.5, 23.5]], at: (R) => [R.x1 - 1.12, -1.2, 0], acts: ['sit'], seat: 1, solid: 0.26,
      look: { palette: pal('#b97a50', '#96603c', '#b8b2a6', '#3f5266', '#4a4038', '#a8623a'), hair: 'crop', hat: 'watch', top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', build: 'broad', height: 1.0, face: { beard: 'full' } } },
    { id: 'guest-table', hours: [[11.8, 13.6], [18.2, 22.8]], at: (R) => [R.x0 + 1.52, R.z1 - 1.99, 0], acts: ['sit'], seat: 1, solid: 0.26,
      look: { palette: pal('#efc49c', '#cf9d74', '#3a251a', '#6d8a68', '#5a4636', '#e0a13a'), hair: 'plait', hat: false, top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'boot', build: 'slight', height: 0.96 } },
  ],
  shop: [
    { id: 'shopkeeper', hours: [[6.5, 21.5]], at: (R) => [-0.25, R.z0 + 0.72, 0], acts: ['tend', 'write', 'lean'],
      look: { palette: pal('#c98d62', '#a8704a', '#2a1d16', '#5f7f8c', '#4a4038', '#d9b25f'), hair: 'crop', hat: false, top: 'smock', sleeve: 'elbow', legs: 'trousers', feet: 'boot', build: 'slight', height: 1.01, apron: '#6b7f74', specs: true } },
  ],
};
export const hereAt = (who, h) => who.hours.some(([a, b]) => (h >= a && h < b) || h + 24 < b);

const RIGS = new Map();   // id -> { rig, anim }: made once, used again whenever the town is built
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function createIndoors({ parent, rooms, player, camera, FA, buildCharacterSteps, createAnimator, hour, who = PEOPLE }) {
  const people = [];
  for (const r of rooms.rooms) for (const [i, w] of (who[r.kind] || []).entries()) {
    const [lx, lz, a] = w.at(r.room), x = r.f.x + lx * r.c + lz * r.s, z = r.f.z - lx * r.s + lz * r.c;
    people.push({ w, r, x, z, y: r.f.y + r.room.y0 + (w.seat ? SIT : 0), yaw0: r.f.ry + a, yaw: r.f.ry + a, on: false, shown: false, job: null, rig: null, anim: null, fa: null, S: { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 }, t: 5 + i * 21, greet: -1, away: true, ob: w.solid ? { x, z, r: 0, room: r.key } : null });
  }
  const obstacles = people.map((p) => p.ob).filter(Boolean);
  function make(p, ms) {   // a slice of about ms a call (the first of them took about 60 ms in one go)
    const had = RIGS.get(p.w.id);
    if (!had && !p.job) { p.job = buildCharacterSteps({ ...p.w.look, kit: false }); return; }
    if (!had && !p.job.step(ms)) return;
    const rig = had || p.job.finish(); p.job = null; RIGS.set(p.w.id, rig);
    if (!had) rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    rig.root.name = 'indoors-' + p.w.id; rig.root.visible = false; p.rig = rig; p.anim = createAnimator(rig); parent.add(rig.root);
    p.fa = FA.add(rig, p.anim, { look: p.w.look, kind: 'keeper', id: 'indoors-' + p.w.id, seed: people.indexOf(p) + 3, kit: false, S: p.S });
    rig.root.position.set(p.x, p.y, p.z); rig.root.rotation.y = p.yaw;
  }
  const actOf = (p, d) => {
    const L = p.w.acts; if (p.w.seat) return 'sit';
    if (p.greet >= 0 && p.greet < 1.5) return 'wave';
    if (d < 2.9) return (p.t % 19) < 13 ? 'lean' : null;   // with a customer: hands on the counter
    const q = p.t / 16, u = q % 1; return u > 0.9 ? null : L[Math.floor(q) % L.length];
  };
  return {
    people, obstacles,
    update(dt, t) {
      const P = player && player.position; if (!P) return;
      for (const p of people) {
        if (!p.rig) { if (p.r.near < NEAR && player.mode === 'walk') frameBudget.run('town-indoors', 1, (ms) => make(p, ms), { d: p.r.near }); if (!p.rig) continue; }
        const drawn = p.r.mesh.visible; if (!drawn || !p.shown) p.on = hereAt(p.w, hour());   // nobody comes or goes while you look on
        const vis = drawn && p.on; if (p.ob) p.ob.r = p.on ? p.w.solid : 0;
        if (p.shown !== vis) { p.shown = vis; p.rig.root.visible = vis; if (!vis) { FA.keeper(p.fa, null, 0, dt, t, 0, p.y, false); continue; } } if (!vis) continue;
        const inside = rooms.inside === p.r, dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz), see = inside && d < 6.5;
        if (!p.w.seat) { const want = p.yaw0 + (see && d < 4 ? clamp(wrap(Math.atan2(dx, dz) - p.yaw0), -0.75, 0.75) : 0); p.yaw += wrap(want - p.yaw) * Math.min(1, dt * 3); p.rig.root.rotation.y = p.yaw; }
        p.t += dt; if (p.greet >= 0) p.greet += dt; if (see && p.away) { p.away = false; p.greet = 0; } else if (!inside) { p.away = true; p.greet = -1; }
        let lk = 0; if (see) { lk = wrap(Math.atan2(dx, dz) - p.yaw); lk = Math.abs(lk) > 1.9 || (p.t % (p.w.seat ? 14 : 9)) > (p.w.seat ? 5 : 6.5) ? 0 : clamp(lk, -1, 1); }
        p.anim.update(dt, t, p.S);
        const c = camera && camera.position; FA.keeper(p.fa, actOf(p, inside ? d : 99), lk, dt, t, c ? Math.hypot(c.x - p.x, c.z - p.z) : d, p.y);
      }
    },
    dispose() { for (const p of people) if (p.rig) { FA.keeper(p.fa, null, 0, 0, 0, 0, p.y, false); FA.remove(p.fa); p.rig.root.removeFromParent(); p.rig = null; } },
  };
}
