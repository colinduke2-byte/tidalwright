// Tidewright: nets held in place of the rod (Phase 6). Three kinds, one row each in tackle.js NETS:
//   cast net   thrown over a school in the shallows: mullet, sardines and other bait fish
//   dip net    with an oil lamp over the side after dark: flying fish and squid come to the pool of light
//   hand net   a soft aquarium net for small reef fish taken alive, measured, photographed and let go
// What each net can take is fight.js netCatchable(sp, 'c' | 'd' | 'h'); what may be kept is fight.js ruleOf(sp).
// fishing.js owns the rod, the keys, the panel and the catch card: it calls update() while a net is in hand and
// shows the catch through host.present(). Nothing here adds to the bag except through host.keep() (catch.js).
//
// createNets({ scene, ocean, world, life, camera, host }) -> nets
//   nets.update(dt, t, ctx, net)   ctx as fishing.update gets it, plus ctx.handPos (THREE.Vector3) and ctx.hour
//   nets.state                     'idle' | 'charge' | 'flight' | 'wait'
//   nets.busy                      true while a net is out
//   nets.status(net, out)          out.text, out.sub, out.tone for the panel
//   nets.reset()                   put everything away
//   nets.debug                     test hooks
// host: { isWater, depthAt, zoneAt, surfaceY, say, note, splash, ring, meshFor, placeFish, species() (every species),
//         present(catches, summary), wellRoom() }
import { cutMesh } from './hullcut.js';   // nothing of the sea inside a hull
import { SEA as TIDE } from './sealevel.js';   // the tide
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { weightOf } from './sealife.js';
import { netCatchable, ruleOf } from './fight.js';
import { touch } from './watertouch.js';   // hand lines cutting the sea, a net running off as it is lifted

// Every number of the nets that is not on the tackle.js row.
export const NET_TUNE = {
  chargeTime: 0.9,          // seconds to wind up a full throw of the cast net
  sweet: 0.7,               // power from which the cast net opens fully
  minOpen: 0.4,             // share of the full radius a feeble throw opens to
  flight: [0.45, 0.8],      // seconds in the air: shortest throw, longest
  castDepth: 7,             // deepest water (m) a cast net reaches a school in
  hold: 0.7, holdOut: 1.1, holdMin: 0.6,   // a net held wound up longer than hold seconds begins to tangle: down to holdMin of its width holdOut seconds later
  // nervous water: a small school (or for the hand net one shy fish) that comes by while you stand still with a net in hand, seen as
  // rings on the surface and a shape below. What a throw takes is what is under it when it lands: there is no luck in the throw.
  come: { flats: 6, reef: 9, kelp: 10, open: 20, wreck: 16, deep: 40 },   // seconds between them, on average
  schoolN: [2, 5], schoolR: 0.75, schoolV: 0.4, schoolStay: [12, 20],   // fish in it, how tight it swims (m), how fast (m/s), seconds before it moves off
  shyStay: [9, 15], shyHoop: 0.6, shyDart: 1.0, shyWalk: 1.7,   // the shy fish: how near the hoop must pass (m), how fast it backs away from you once the net moves, the pace of yours that frightens it
  dipHoop: 0.24,            // how near the hoop an animal in the lamplight must be when the net comes up (m)
  scare: 14,                // metres: fish this close to a thrown net stay wary (seconds below)
  lampR: 3.2,               // radius of the lamp's pool of light on the water (m)
  dipSwing: 0.35,           // seconds of the dip
  dipAgain: [3, 8],         // seconds before the next animal comes after one leaves or is taken
  dipScare: 5,              // seconds a clumsy dip adds
  sweep: 0.45,              // seconds of a hand-net sweep
  handR: 1.3, handRun: 0.75,   // metres round the sweep point a small fish is taken from, standing still and on the move
  handSpine: 0.35,          // chance a spiny or venomous fish gets you through the fine mesh
};

// nightfish.js (Phase 7): the lamp you own. r is its pool's radius (m), draw how much faster than the oil lamp it gathers animals.
export const LAMP = { r: null, draw: 1 };
const lampR = () => LAMP.r ?? NET_TUNE.lampR;

const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rand = (a, b) => a + Math.random() * (b - a);
const isNight = (h, [a, b]) => h == null ? false : a > b ? (h >= a || h < b) : (h >= a && h < b);

/** Share of its full width a cast net opens to: a feeble wind-up throws it in a heap, one held too long begins to tangle. */
export function netOpen(power, over = 0) {
  const c = power >= NET_TUNE.sweet ? 1 : lerp(NET_TUNE.minOpen, 1, power / NET_TUNE.sweet);
  return c * (1 - (1 - NET_TUNE.holdMin) * clamp((over - NET_TUNE.hold) / NET_TUNE.holdOut, 0, 1));
}
/** How fast (radians a second) an animal goes round in the lamplight at time t: a squid shoots off and then hangs still, a flying fish glides
 *  and slows at the turn. The net is quick enough only while it is slow. */
export function lampPace(kind, t) {
  if (kind === 'squid') { const u = (t % 1.7) / 1.7; return u < 0.34 ? 3.4 * Math.sin(u / 0.34 * Math.PI) + 0.3 : 0.3; }
  return 1.35 - 1.05 * Math.cos(t * 2.6);
}
/** How many of a school (offsets [x, z] from its middle at sx, sz) are under a net of radius R that comes down at x, z. */
export function underNet(off, sx, sz, x, z, R) { let n = 0; for (const [a, b] of off) if (Math.hypot(sx + a - x, sz + b - z) <= R) n++; return n; }

export function createNets({ scene, ocean, world, life, camera, host }) {
  // ---- meshes: the cast net is one set of line segments (rings and spokes on a unit disc), the hand and dip nets a hoop on a pole
  const RINGS = 5, SPOKES = 16, segs = [];
  for (let r = 1; r <= RINGS; r++) for (let i = 0; i < SPOKES; i++) {
    const a0 = i / SPOKES * 6.2832, a1 = (i + 1) / SPOKES * 6.2832, k = r / RINGS;
    segs.push(Math.sin(a0) * k, 0, Math.cos(a0) * k, Math.sin(a1) * k, 0, Math.cos(a1) * k);
  }
  for (let i = 0; i < SPOKES; i++) { const a = i / SPOKES * 6.2832; segs.push(0, 0, 0, Math.sin(a), 0, Math.cos(a)); }
  const flat = new Float32Array(segs), netPos = new Float32Array(segs.length), netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.BufferAttribute(netPos, 3));
  const castNet = new THREE.LineSegments(netGeo, new THREE.LineBasicMaterial({ color: 0xe6dfc6, transparent: true, opacity: 0.9 }));
  castNet.frustumCulled = false; castNet.visible = false; scene.add(castNet);
  /** Shape the cast net: radius R, bag: how far the middle hangs above (flying, +) or the rim sinks below (hauling) the rim. */
  function shapeNet(R, bag) {
    for (let i = 0; i < flat.length; i += 3) {
      const x = flat[i], z = flat[i + 2], k = Math.hypot(x, z);
      netPos[i] = x * R; netPos[i + 2] = z * R; netPos[i + 1] = bag * (1 - k * k);
    }
    netGeo.attributes.position.needsUpdate = true;
  }
  const hoopGeo = new THREE.TorusGeometry(0.24, 0.012, 5, 18).rotateX(Math.PI / 2);
  const bagGeo = new THREE.ConeGeometry(0.24, 0.34, 10, 2, true).rotateX(Math.PI).translate(0, -0.17, 0);
  const poleGeo = new THREE.CylinderGeometry(0.013, 0.015, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.74);
  const wood = makeToonMaterial({ color: '#7a5a3a', key: 'net-wood' }), mesh = makeToonMaterial({ color: '#d8d2b8', side: THREE.DoubleSide, transparent: true, opacity: 0.75, key: 'net-mesh' });
  const pole = new THREE.Group(); pole.visible = false;
  const poleShaft = new THREE.Mesh(poleGeo, wood), hoop = new THREE.Mesh(hoopGeo, wood), bag = new THREE.Mesh(bagGeo, mesh);
  pole.add(poleShaft, hoop, bag); scene.add(pole);
  // the lamp: a small lantern at the rail and its pool of light on the water (no real light: the pool is drawn)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
  cutMesh(pool.material); lamp.visible = pool.visible = false; scene.add(lamp, pool);

  // ---- state
  let state = 'idle', st = 0, power = 0, kind = '';
  const tgt = new THREE.Vector3(), from = new THREE.Vector3(), _v = new THREE.Vector3();
  const throwS = { R: 1, dur: 0.6, done: false };
  const dip = { next: 0, sp: null, len: 0.2, t: 0, stay: 0, ang: 0, swing: -1, got: false, mesh: null, ph: 0, pace: 0, hx: 0, hz: 0, done: false };
  const sweep = { hit: null, sp: null, len: 0.1, got: false };
  const V = { on: false, k: '', sp: null, len: 0.2, x: 0, z: 0, a: 0, t: 0, stay: 0, next: 3, off: [], mesh: null, flee: 0, ring: 0 };   // what has come by (NET_TUNE.come)
  let over = 0, walk = 0, lastX = NaN, lastZ = NaN, mark = 0;
  function sendOff() { if (V.mesh) V.mesh.mesh.visible = false; V.mesh = null; V.on = false; V.sp = null; }
  /** The school or the shy fish near the angler: comes, mills about, goes; frightened by quick steps and by a net that missed it. */
  function visit(dt, t, ctx, k, net) {
    const o = ctx.origin;
    if (V.on && V.k !== k) sendOff();
    if (!V.on) {
      if (state !== 'idle' || walk > NET_TUNE.shyWalk) return;
      V.next -= dt; if (V.next > 0) return;
      const far = k === 'c' ? net.range[1] : net.reach, a = (ctx.facing ?? 0) + rand(-0.7, 0.7), d = k === 'c' ? rand(net.range[0] + 0.6, far) : rand(1.1, far), x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d;
      const dep = host.isWater(x, z) ? host.depthAt(x, z) : -1; V.next = 0.6;   // (no good place that way: look again shortly)
      if (dep < 0.35 || dep > (k === 'c' ? NET_TUNE.castDepth : net.water)) return;
      const zone = host.zoneAt(x, z), C = k === 'h' && !['reef', 'flats', 'kelp'].includes(zone) ? [] : candidates(k, zone);
      V.next = (NET_TUNE.come[zone] ?? 20) * rand(0.6, 1.4) * (k === 'h' ? 0.8 : 1); if (!C.length) return;
      V.on = true; V.k = k; V.sp = C[Math.floor(Math.random() * C.length)]; V.len = sizeOf(V.sp); V.x = x; V.z = z; V.a = Math.random() * 6.283; V.t = 0; V.flee = 0; V.ring = 0;
      V.stay = k === 'c' ? rand(...NET_TUNE.schoolStay) : rand(...NET_TUNE.shyStay); V.mesh = host.meshFor(V.sp); V.off = [[0, 0]];
      if (k === 'c') { const n = Math.round(rand(...NET_TUNE.schoolN)); while (V.off.length < n) { const r = NET_TUNE.schoolR * Math.sqrt(-2 * Math.log(Math.random() + 1e-6)) * 0.7, q = Math.random() * 6.283; V.off.push([Math.sin(q) * r, Math.cos(q) * r]); } }
      host.note('sign:' + V.sp.id); return;
    }
    V.t += dt; if (walk > NET_TUNE.shyWalk && V.k === 'h' && Math.hypot(V.x - o.x, V.z - o.z) < 3) V.flee = Math.max(V.flee, 0.01);
    let v = V.k === 'c' ? NET_TUNE.schoolV : 0.12;
    if (V.t > V.stay && !V.flee) V.flee = 0.01;
    if (V.flee) { V.flee += dt; V.a = Math.atan2(V.x - o.x, V.z - o.z); v = 3.2; if (V.flee > 1.1) { sendOff(); V.next = (NET_TUNE.come.reef) * rand(0.5, 1); return; } }
    else if (state === 'flight' && V.k === 'h') { V.a = Math.atan2(V.x - o.x, V.z - o.z); v = NET_TUNE.shyDart; }   // it backs off from you as the net comes: sweep behind it
    else V.a += Math.sin(V.t * 0.7 + V.stay) * 0.9 * dt;
    const nx = V.x + Math.sin(V.a) * v * dt, nz = V.z + Math.cos(V.a) * v * dt;
    if (host.isWater(nx, nz) && host.depthAt(nx, nz) > 0.3) { V.x = nx; V.z = nz; } else V.a += 2.2;
    const sy = host.surfaceY(V.x, V.z, t), y = Math.max(sy - (V.k === 'c' ? 0.28 : 0.4), TIDE.y - host.depthAt(V.x, V.z) + 0.12);
    if (V.mesh) host.placeFish(V.mesh, V.sp, V.len, V.x, y, V.z, V.a, 0, 0, 1, dt, V.flee ? 3 : 1.2);
    V.ring -= dt; if (V.ring <= 0) { const m = V.off[Math.floor(Math.random() * V.off.length)]; V.ring = V.k === 'c' ? rand(0.1, 0.2) : rand(0.9, 1.8); host.ring(V.x + m[0], V.z + m[1], V.k === 'c' ? rand(0.45, 0.8) : 0.5, V.k === 'c' ? 1.1 : 0.9); if (V.k === 'c' && Math.random() < 0.3) host.splash(V.x + m[0], sy, V.z + m[1], 3, 1.3); }
  }
  const lists = { n: -1, c: [], d: [], h: [] };
  const dbg = { force: null, events: [] };
  function candidates(k, zone) {
    const all = host.species();
    if (lists.n !== all.length || lists.src !== all) { lists.n = all.length; lists.src = all; for (const q of ['c', 'd', 'h']) lists[q] = all.filter((sp) => netCatchable(sp, q)); }
    if (dbg.force) { const f = all.find((sp) => sp.id === dbg.force); if (f) return [f]; }
    const L = lists[k]; if (!zone) return L;
    const z = L.filter((sp) => !sp.zones || sp.zones.includes(zone));
    return z.length ? z : k === 'd' ? L : z;
  }
  const sizeOf = (sp) => sp.length * rand(0.75, 1.15);
  const set = (s) => { state = s; st = 0; };
  function reset() {
    set('idle'); power = 0; castNet.visible = false; pole.visible = false; lamp.visible = false; pool.visible = false;
    sendOff(); over = 0;
    if (dip.mesh) { dip.mesh.mesh.visible = false; dip.mesh = null; } dip.sp = null; dip.swing = -1;
  }
  /** Where a net aimed with the crosshair (or straight ahead) comes down, at most `reach` metres out. */
  function aimPoint(ctx, reach, d0, out) {
    const o = ctx.origin, r = ctx.aimRay; let a = ctx.facing ?? 0, d = d0;
    if (r && r.direction.y < -1e-4) {
      const k = -r.origin.y / r.direction.y, x = r.origin.x + r.direction.x * k, z = r.origin.z + r.direction.z * k;
      if (k > 0) { a = Math.atan2(x - o.x, z - o.z); if (d0 == null) d = Math.hypot(x - o.x, z - o.z); }
    }
    d = clamp(d ?? reach, 0.8, reach);
    return out.set(o.x + Math.sin(a) * d, 0, o.z + Math.cos(a) * d);
  }
  function placePole(ctx, x, y, z, len) {
    const h = ctx.handPos;
    pole.visible = true; pole.position.set(x, y, z);
    _v.set(h.x - x, h.y - y, h.z - z); const L = _v.length() || 1;
    pole.rotation.set(0, Math.atan2(-_v.x, -_v.z), 0); poleShaft.scale.set(1, 1, Math.max(0.3, (len ?? L) / 1.24));
    poleShaft.rotation.x = Math.asin(clamp(_v.y / L, -1, 1));
  }

  // The water and a net: its hand line cuts the sea as it comes home, it breaks the top in a heap of white, and it runs off all the way up.
  const netW = { cut: {}, out: false, wet: 0, run: 0 };
  function netWater(p, h, sy, u, dt) {
    if (p.y < sy - 0.05) { netW.out = false; netW.wet = 1; const k = clamp((h.y - sy) / Math.max(0.1, h.y - p.y), 0, 1); touch.line(netW.cut, lerp(h.x, p.x, k), lerp(h.z, p.z, k), h.x, h.y, h.z, 0.8, dt); if (p.y > sy - 0.8 && Math.random() < dt * 9) touch.foam(1, p.x, p.z, 0.35, 0.16, 1.5, 0.5); return; }
    netW.cut.on = false; if (!netW.out) { netW.out = true; touch.foam(4, p.x, p.z, 0.35, 0.25, 2.4, 0.65); touch.drops(14, p.x, sy, p.z, 0.3, 1.3, 0.5, 0.013); touch.ring(p.x, p.z, 1.3, 1.6, 0.9); }
    netW.wet = Math.max(0, netW.wet - dt / 2.5); touch.stream(netW, p.x, p.y - 0.25, p.z, 1, 0, 0.5, netW.wet, dt);
  }

  /** A hooped net on its pole, up out of the sea: the bag lets its water go. */
  function poleWater(p, sy, dt) { if (p.y > sy + 0.05) touch.stream(netW, p.x, p.y - 0.2, p.z, 1, 0, 0.35, Math.max(netW.wet, 0.4), dt); else netW.wet = 1; }

  // ---- the cast net
  function castUpdate(dt, t, ctx, net) {
    if (state === 'idle') {
      castNet.visible = false;
      if (ctx.press && !ctx.cancel) { power = 0; over = 0; mark = 0; set('charge'); }
      return;
    }
    if (state === 'charge') {
      if (power >= 1) over += dt;
      power = Math.min(1, power + dt / NET_TUNE.chargeTime);
      const far = lerp(net.range[0], net.range[1], Math.min(1, power / NET_TUNE.sweet));
      if (ctx.aimRay) { aimPoint(ctx, far, null, tgt); if (Math.hypot(tgt.x - ctx.origin.x, tgt.z - ctx.origin.z) < net.range[0]) aimPoint(ctx, net.range[0], net.range[0], tgt); }   // it goes where you look, as far as the swing carries it
      else aimPoint(ctx, lerp(net.range[0], net.range[1], power), lerp(net.range[0], net.range[1], power), tgt);
      mark -= dt; if (mark <= 0 && host.isWater(tgt.x, tgt.z)) { mark = 0.22; host.ring(tgt.x, tgt.z, net.open * netOpen(power, over), 0.3); }   // a faint ring as wide as the net would open now
      if (ctx.release || !ctx.held) {
        if (!host.isWater(tgt.x, tgt.z)) { reset(); host.say('No water there to throw into', 2.6, 'warn', 'Face the shallows and throw again.'); return; }
        const clean = netOpen(power, over);
        throwS.R = net.open * clean; throwS.dur = lerp(NET_TUNE.flight[0], NET_TUNE.flight[1], power); throwS.done = false;
        from.copy(ctx.handPos); set('flight'); host.sfx('netThrow', power); host.note('net-throw:' + throwS.R.toFixed(2));
      }
      return;
    }
    if (state === 'flight') {
      const u = Math.min(1, st / throwS.dur), sy = host.surfaceY(tgt.x, tgt.z, t);
      castNet.visible = true;
      castNet.position.set(lerp(from.x, tgt.x, u), lerp(from.y, sy + 0.05, u) + 2.6 * u * (1 - u), lerp(from.z, tgt.z, u));
      castNet.rotation.y = st * 5; shapeNet(lerp(0.2, throwS.R, u * u), 0.5 * (1 - u));
      if (u >= 1) {
        host.ring(tgt.x, tgt.z, throwS.R * 1.1, 1.1); if (host.hoop) host.hoop(tgt.x, tgt.z, throwS.R); host.splash(tgt.x, sy, tgt.z, host.hoop ? 4 : 26, 1.6, throwS.R * 0.9);
        host.sfx('plop', 0.8); castTake(net); set('wait');
      }
      return;
    }
    if (state === 'wait') {
      // it sinks over the fish, then the lead line is drawn shut and it is hauled back hand over hand
      const sy = host.surfaceY(tgt.x, tgt.z, t), dep = Math.min(2.2, host.depthAt(tgt.x, tgt.z) - 0.1);
      if (st < net.sink) { const u = st / net.sink; castNet.position.set(tgt.x, sy - dep * u, tgt.z); shapeNet(throwS.R, 0.5 * u); netW.out = false; if (Math.random() < dt * 7 * (1 - u)) { const a = Math.random() * 6.283, q = throwS.R * Math.sqrt(Math.random()); touch.bubbles(2, tgt.x + Math.sin(a) * q, sy - dep * u, tgt.z + Math.cos(a) * q, 0.1); } }
      else {
        const u = Math.min(1, (st - net.sink) / net.haul), h = ctx.handPos;
        castNet.position.set(lerp(tgt.x, h.x, u), lerp(sy - dep, h.y - 0.3, u), lerp(tgt.z, h.z, u)); netWater(castNet.position, h, sy, u, dt); shapeNet(lerp(throwS.R, 0.25, Math.min(1, u * 2.5)), -0.6);
        if (u >= 1) { castNet.visible = false; const c = caught; set('idle'); host.present(c, 'castnet'); }
      }
    }
  }
  let caught = [];
  function castTake(net) {
    caught = [];
    const dep = host.depthAt(tgt.x, tgt.z), zone = host.zoneAt(tgt.x, tgt.z);
    if (dep <= NET_TUNE.castDepth) {
      const hits = life.fishNear(tgt.x, -Math.min(1.5, dep * 0.5), tgt.z, throwS.R + 0.3);
      for (const h of hits) {
        if (caught.length >= net.max) break;
        if (Math.hypot(h.x - tgt.x, h.z - tgt.z) > throwS.R || !netCatchable(h.species, 'c')) continue;
        life.take(h, 90); caught.push({ sp: h.species, len: h.length, wt: h.weight });
      }
      if (V.on && V.k === 'c' && !dbg.force) {   // the school that was showing: those the net came down over
        const n = Math.min(net.max - caught.length, underNet(V.off, V.x, V.z, tgt.x, tgt.z, throwS.R));
        for (let i = 0; i < n; i++) { const len = i ? sizeOf(V.sp) : V.len; caught.push({ sp: V.sp, len, wt: weightOf(V.sp, len) }); }
        if (n >= V.off.length) { sendOff(); V.next = 5; } else V.flee = 0.01;   // the rest scatter
      }
      if (!caught.length && dbg.force) {   // (test hook)
        const C = candidates('c', zone);
        if (C.length) {
          const sp = C[Math.floor(Math.random() * C.length)], n = 3;
          for (let i = 0; i < n; i++) { const len = sizeOf(sp); caught.push({ sp, len, wt: weightOf(sp, len) }); }
        }
      }
    }
    try { life.scare?.(tgt.x, -1, tgt.z, NET_TUNE.scare); } catch (e) { /* older sea life has no scare */ }
    host.note('net-catch:' + caught.length);
  }

  // ---- the dip net and the lamp
  function dipUpdate(dt, t, ctx, net) {
    const o = ctx.origin, a = ctx.facing ?? 0;
    if (state === 'idle') {
      pole.visible = false; lamp.visible = pool.visible = false;
      if (!(ctx.press && !ctx.cancel)) return;
      aimPoint(ctx, net.reach * 0.7, net.reach * 0.7, tgt);
      if (!isNight(ctx.hour, net.night) && !dbg.night) { host.say('The lamp draws nothing by day', 3, 'warn', 'Flying fish and squid come to a light after dark.'); host.note('dip-day'); return; }
      if (!host.isWater(tgt.x, tgt.z)) { host.say('Hang the lamp over water', 2.8, 'warn', 'Stand at the rail of the boat or at the edge of a dock.'); return; }
      set('wait'); dip.next = dbg.fast ? 0.3 : rand(net.gather[0], net.gather[1]) / (LAMP.draw || 1); dip.sp = null; dip.swing = -1;
      host.say('Lamp lit', 2.2, 'gold', 'Keep still. Wait for something to swim into the light.'); host.note('lamp');
      return;
    }
    if (state !== 'wait') return;
    const sy = host.surfaceY(tgt.x, tgt.z, t);
    lamp.visible = pool.visible = true; lamp.position.set(lerp(o.x, tgt.x, 0.45), sy + 1.5, lerp(o.z, tgt.z, 0.45));
    pool.position.set(tgt.x, sy + 0.04, tgt.z); pool.scale.setScalar(lampR() * (1 + 0.04 * Math.sin(t * 9))); pool.material.opacity = 0.2 + 0.03 * Math.sin(t * 13);
    if (Math.hypot(o.x - tgt.x, o.z - tgt.z) > net.reach + 1.5 || !host.isWater(tgt.x, tgt.z)) { reset(); host.say('You moved away from the lamp', 2.2); return; }
    // an animal comes into the light, circles in reach for a few seconds and slips away again
    if (!dip.sp) {
      dip.next -= dt;
      if (dip.next <= 0) {
        const C = candidates('d', null);
        if (C.length) { dip.sp = C[Math.floor(Math.random() * C.length)]; dip.len = sizeOf(dip.sp); dip.t = 0; dip.stay = dbg.fast ? 30 : rand(net.pass[0], net.pass[1]) + 3.6; dip.ang = Math.random() * 6.283; dip.ph = Math.random() * 6; dip.mesh = host.meshFor(dip.sp); host.note('dip-come:' + dip.sp.id); }
        else dip.next = 5;
      }
    } else if (dip.swing < 0) {
      dip.t += dt;
      const inn = clamp(dip.t / 1.2, 0, 1), out = clamp((dip.t - dip.stay + 1.2) / 1.2, 0, 1), r = lerp(lampR() + 3, 0.9, inn) + out * (lampR() + 3);
      dip.pace = lampPace(/squid|cuttle/.test(dip.sp.id) || dip.sp.family === 'squid' ? 'squid' : 'fish', dip.t + dip.ph); dip.ang += dip.pace * dt;
      const an = dip.ang, x = tgt.x + Math.sin(an) * r, z = tgt.z + Math.cos(an) * r;
      host.placeFish(dip.mesh, dip.sp, dip.len, x, sy - 0.25, z, an + Math.PI / 2, 0, 0, 1, dt, 1.4);
      dip.x = x; dip.z = z; dip.near = r < net.reach * 0.6 && dip.pace < 0.75;   // in reach, and slow enough for the net
      if (Math.random() < dt * 1.5) host.ring(x, z, 0.5, 0.6);
      if (dip.t > dip.stay) { dip.mesh.mesh.visible = false; dip.mesh = null; dip.sp = null; dip.next = rand(NET_TUNE.dipAgain[0], NET_TUNE.dipAgain[1]); host.note('dip-gone'); }
    }
    // the net: held ready over the pool; a click dips it
    if (dip.swing < 0) {
      placePole(ctx, lerp(o.x, tgt.x, 0.7) + Math.sin(a) * 0.1, sy + 0.9, lerp(o.z, tgt.z, 0.7));
      if (ctx.press) { dip.swing = 0; dip.got = false; dip.hx = dip.sp ? dip.x : tgt.x; dip.hz = dip.sp ? dip.z : tgt.z; if (Math.hypot(dip.hx - tgt.x, dip.hz - tgt.z) > net.reach) { dip.hx = tgt.x; dip.hz = tgt.z; } dip.done = false; }
    } else {
      dip.swing += dt; const u = Math.min(1, dip.swing / NET_TUNE.dipSwing);
      if (dip.sp && !dip.got && !dip.done) {   // it swims on until the net comes up: was it still there?
        dip.t += dt; dip.pace = lampPace(/squid|cuttle/.test(dip.sp.id) || dip.sp.family === 'squid' ? 'squid' : 'fish', dip.t + dip.ph); dip.ang += dip.pace * dt;
        const r = Math.hypot(dip.x - tgt.x, dip.z - tgt.z); dip.x = tgt.x + Math.sin(dip.ang) * r; dip.z = tgt.z + Math.cos(dip.ang) * r;
        host.placeFish(dip.mesh, dip.sp, dip.len, dip.x, sy - 0.25, dip.z, dip.ang + Math.PI / 2, 0, 0, 1, dt, 1.4);
        if (u >= 0.5) { dip.done = true; dip.got = Math.hypot(dip.x - dip.hx, dip.z - dip.hz) < NET_TUNE.dipHoop; host.note(dip.got ? 'dip-hit' : 'dip-miss'); }
      } else if (!dip.sp && !dip.done) { dip.done = true; host.note('dip-miss'); }
      const px = dip.got ? dip.x : dip.hx, pz = dip.got ? dip.z : dip.hz;
      placePole(ctx, px, sy + lerp(0.9, -0.3, Math.sin(u * Math.PI)), pz); if (u > 0.5) poleWater(pole.position, sy, dt);
      if (u >= 0.5 && dip.swing - dt < NET_TUNE.dipSwing * 0.5) { host.splash(px, sy, pz, 10, 1.4); host.ring(px, pz, 1, 0.7); host.sfx('netScoop'); }
      if (u >= 1) {
        dip.swing = -1;
        if (dip.got) {
          const sp = dip.sp, len = dip.len; if (dip.mesh) dip.mesh.mesh.visible = false; dip.mesh = null; dip.sp = null;
          dip.next = rand(NET_TUNE.dipAgain[0], NET_TUNE.dipAgain[1]);
          pole.visible = false; host.present([{ sp, len, wt: weightOf(sp, len) }], 'dipnet');
        } else {
          host.say(dip.sp ? 'Too soon. It shied away' : 'Nothing in reach yet', 2.2, 'warn', dip.sp ? 'Let it come right under the lamp before you dip.' : 'Wait for a shape in the light.');
          if (dip.sp) dip.t = Math.max(dip.t, dip.stay - 1.2); else dip.next += NET_TUNE.dipScare;
        }
      }
    }
  }

  // ---- the aquarium hand net
  function handUpdate(dt, t, ctx, net) {
    if (state === 'idle') {
      pole.visible = false;
      if (!(ctx.press && !ctx.cancel)) return;
      aimPoint(ctx, net.reach, null, tgt);
      if (!host.isWater(tgt.x, tgt.z)) { host.say('Sweep it through the water', 2.4, 'warn', 'Aim at a small fish in the shallows.'); return; }
      const dep = host.depthAt(tgt.x, tgt.z);
      if (dep > net.water) { host.say('Too deep for the hand net', 2.8, 'warn', 'It works in water you can wade, or reach from a dock or a rock.'); host.note('hand-deep'); return; }
      sweep.hit = null; sweep.sp = null; sweep.got = false;
      // the nearest small fish to the hoop: a slow hand gets close, one that comes splashing up does not
      const R = lerp(NET_TUNE.handR, NET_TUNE.handRun, clamp(walk / NET_TUNE.shyWalk, 0, 1)), hits = life.fishNear(tgt.x, -Math.min(1, dep * 0.5), tgt.z, R); let near = 1e9;
      for (const h of hits) if (netCatchable(h.species, 'h')) { const q = Math.hypot(h.x - tgt.x, h.z - tgt.z); if (q < near && q <= R) { near = q; sweep.hit = h; sweep.sp = h.species; sweep.len = h.length; } }
      if (!sweep.sp && dbg.force) {   // (test hook)
        const zone = host.zoneAt(tgt.x, tgt.z), C = zone === 'reef' || zone === 'flats' || zone === 'kelp' || dbg.force ? candidates('h', dbg.force ? null : zone) : [];
        if (C.length) { sweep.sp = C[Math.floor(Math.random() * C.length)]; sweep.len = sizeOf(sweep.sp); }
      }
      set('flight'); host.note('sweep');
      return;
    }
    const sy = host.surfaceY(tgt.x, tgt.z, t);
    if (state === 'flight') {
      const u = Math.min(1, st / NET_TUNE.sweep);
      placePole(ctx, tgt.x + Math.sin(u * 3.1) * 0.4 - 0.2, sy - 0.35 * Math.sin(u * Math.PI), tgt.z); touch.cut(netW.cut, pole.position.x, pole.position.z, dt, 0.12); netW.wet = 1;
      if (u >= 0.5 && st - dt < NET_TUNE.sweep * 0.5) {
        if (!sweep.sp && V.on && V.k === 'h') { if (Math.hypot(V.x - tgt.x, V.z - tgt.z) < NET_TUNE.shyHoop) { sweep.sp = V.sp; sweep.len = V.len; sendOff(); V.next = NET_TUNE.come.reef; } else V.flee = 0.01; }   // the shy fish, if the hoop came up under it
        host.splash(tgt.x, sy, tgt.z, 8, 1.2); host.ring(tgt.x, tgt.z, 0.9, 0.7); host.sfx('netScoop'); }
      if (u >= 1) {
        if (!sweep.sp) { reset(); host.say('Nothing in the net', 2, '', 'Get close to a small fish and sweep under it.'); host.note('sweep-empty'); return; }
        if (sweep.hit) life.take(sweep.hit, 120);
        set('wait');
      }
      return;
    }
    if (state === 'wait') {   // it flutters in the mesh for a moment, then lies still
      placePole(ctx, tgt.x + Math.sin(t * 30) * 0.03 * Math.max(0, 1 - st / net.settle), sy + 0.25, tgt.z); netW.wet = Math.max(0, netW.wet - dt / 1.6); poleWater(pole.position, sy, dt);
      if (st >= net.settle) {
        const sp = sweep.sp, len = sweep.len; pole.visible = false; set('idle');
        host.present([{ sp, len, wt: weightOf(sp, len) }], 'handnet');
      }
    }
  }

  const api = {
    /** The origin moved (origin.js, called by fishing.js): the throw, the lamp and the nets move by (-dx, -dz). */
    shift(dx, dz) {
      dip.hx -= dx; dip.hz -= dz; lastX -= dx; lastZ -= dz;
      for (const v of [tgt, from, dip, V, pole.position, lamp.position, pool.position, castNet.position]) { v.x -= dx; v.z -= dz; }
    },
    get state() { return state; },
    get busy() { return state !== 'idle'; },
    get power() { return power; },
    reset,
    update(dt, t, ctx, net) {
      if (net.mode !== kind) { reset(); kind = net.mode; }
      st += dt;
      if (ctx.cancel && state !== 'idle') { reset(); host.say('Net put away', 1.4); return; }
      { const o = ctx.origin, d = dt > 1e-5 ? Math.hypot(o.x - lastX, o.z - lastZ) / dt : 0; if (Number.isFinite(d)) walk += (Math.min(6, d) - walk) * Math.min(1, dt * 5); lastX = o.x; lastZ = o.z; }
      if (kind === 'castnet') visit(dt, t, ctx, 'c', net); else if (kind === 'handnet') visit(dt, t, ctx, 'h', net); else if (V.on) sendOff();
      if (kind === 'castnet') castUpdate(dt, t, ctx, net); else if (kind === 'dipnet') dipUpdate(dt, t, ctx, net); else handUpdate(dt, t, ctx, net);
    },
    /** Panel text for the net in hand. */
    status(net, ctx, out) {
      out.text = ''; out.sub = ''; out.tone = '';
      if (net.mode === 'castnet') {
        if (state === 'idle') { out.text = 'Cast net in hand'; out.sub = 'Hold to wind up, let go to throw it over a school.'; }
        else if (state === 'charge') { out.text = power >= NET_TUNE.sweet ? 'Let go: it will open wide' : 'Winding up'; out.sub = `${Math.round(lerp(net.range[0], net.range[1], power))} m. A feeble throw lands in a heap.`; out.tone = power >= NET_TUNE.sweet ? 'good' : ''; }
        else if (state === 'flight') { out.text = 'The net opens'; }
        else { out.text = st < net.sink ? 'The net is sinking' : 'Hauling it in'; out.sub = caught.length ? 'There is weight in it.' : 'It feels light.'; }
      } else if (net.mode === 'dipnet') {
        if (state === 'idle') { out.text = 'Dip net and lamp'; out.sub = isNight(ctx.hour, net.night) || dbg.night ? 'Click to light the lamp over the water.' : 'It works after dark. By day the lamp draws nothing.'; }
        else if (dip.sp && dip.near) { out.text = 'Now! Click to dip it out'; out.tone = 'gold'; out.sub = 'It is right under the lamp.'; }
        else if (dip.sp) { out.text = 'Something is coming to the light'; out.tone = 'gold'; out.sub = 'Wait until it is under the lamp.'; }
        else { out.text = 'Watching the light'; out.sub = 'Keep still. Esc puts the lamp out.'; }
      } else {
        if (state === 'idle') { out.text = 'Hand net ready'; out.sub = 'Aim at a small fish in shallow water and click to sweep.'; }
        else if (state === 'flight') out.text = 'Sweeping';
        else { out.text = 'It is in the net'; out.tone = 'good'; out.sub = 'Keep it in the water until it settles.'; }
      }
      return out;
    },
    hint(net, K) {
      if (net.mode === 'castnet') return `${K('Left mouse')} hold to wind up, let go to throw the net · ${K('T')} change, hold for the tackle box`;
      if (net.mode === 'dipnet') return state === 'wait' ? `${K('Left mouse')} dip the net when something is under the lamp · ${K('Esc')} put the lamp out` : `${K('Left mouse')} light the lamp (after dark) · ${K('T')} change, hold for the tackle box`;
      return `${K('Left mouse')} sweep the hand net under a small fish · ${K('T')} change, hold for the tackle box`;
    },
    debug: {
      get state() { return state; }, get dip() { return dip; }, get sign() { return V; }, get caught() { return caught; }, get target() { return tgt; }, get radius() { return throwS.R; },
      set force(v) { dbg.force = v || null; }, set night(v) { dbg.night = !!v; }, set fast(v) { dbg.fast = !!v; },
      candidates: (k, zone) => candidates(k, zone).map((sp) => sp.id), rule: (id) => ruleOf(id),
    },
  };
  return api;
}
