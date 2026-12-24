// Sail every crossing of the one sea with the real boat (ocean.js createBoat, shipyard.js tune and sail plan), headless in fast time:
//   node tests/oneworld/crossings-node.mjs [--boats=cutter,sloop,catamaran] [--only=id,...] [--winds=place,fair,foul] [--dt=30] [--out=file.json] [--part=k/n]
// All boats and winds are 102 runs, over 80 minutes on a heavily loaded machine (median 40 s, longest 231 s): --part=1/32 ... --part=32/32
// cuts them into parts of about 2 to 3 minutes each.
// A simple helmsman steers from harbour to harbour over the real ground (oneworld.js, oneworld-land.js), and beats when the mark is
// too close to the wind. The wind is a steady 7 m/s (a fair day; no gusts, flat-sea waves), from:
//   place  the prevailing wind of the place she is at (oneworld.js prevailingAt)    fair  120 degrees off the bow of the leg
//   foul   dead ahead of the leg, so she beats the whole way
// Timed from the first harbour to the last. Also "open": the minutes over 600 m from any shore, which is the crossing itself. Prints a table; with --out a track,
// one point a minute, for tests/oneworld/view-node.mjs (what is in view) and the map.
import { writeFileSync } from 'node:fs';
import { O, field, ALL } from './lib.mjs';
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).split('=')[1];
const H = O.HARBOURS, G = (id, x, z) => ({ x, z });
const { SITES, APPROACHES } = await import('../../regions/coral/layout.js');
const gateOut = G('coral-ringwater', APPROACHES[0].x, APPROACHES[0].z), gate = G('coral-ringwater', SITES.gate.x, SITES.gate.z), lagoon = G('coral-ringwater', SITES.gate.x + 450, SITES.gate.z);
const shLee = G('coral-shearwater', APPROACHES[1].x, APPROACHES[1].z), shNorth = { x: 5750, z: 3600 };
export const LEGS = [
  { id: 'gull-raven', name: 'Gullhaven to Ravenhithe', to: 'far', path: [H.gullhaven, { x: -760, z: -3000 }, { x: -760, z: -3900 }, H.mouth, H.ravenhithe] },
  { id: 'gull-skerries', name: 'Gullhaven to the Skerries', path: [H.gullhaven, { x: -2350, z: -2750 }, { x: -2600, z: -3600 }, H.skerries] },
  { id: 'still-skerries', name: 'Stillwater Rock to the Skerries', path: [{ x: -3700, z: -2600 }, H.skerries] },
  { id: 'skerries-raven', name: 'The Skerries to Ravenhithe', path: [H.skerries, H.mouth, H.ravenhithe] },
  { id: 'cays-ring', name: 'Lantern Cays to Ringwater', path: [H.cays, { x: 5100, z: 700 }, gateOut, gate, lagoon] },
  { id: 'tangle-shear', name: 'Tangle Isles to Shearwater Isle', path: [H.tangle, shLee] },
  { id: 'whale-shear', name: 'Whalebone to Shearwater Isle', path: [H.whalebone, shLee] },
  { id: 'shear-ring', name: 'Shearwater Isle to Ringwater', path: [shNorth, { x: 6500, z: 1000 }, gate, lagoon] },
  { id: 'ring-raven', name: 'Ringwater to Ravenhithe, direct', path: [lagoon, gate, gateOut, { x: 5000, z: -1500 }, { x: 100, z: -6200 }, H.mouth, H.ravenhithe], long: true },
];
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), D = Math.PI / 180;
const THREE = await import('three'), { SHARED } = await import('../../shared.js'), { createOcean, createBoat } = await import('../../ocean.js'), { applyTune, createSailPlan, TIERS } = await import('../../shipyard.js');
const HIGH = { cutter: 47, sloop: 47, catamaran: 56 };   // degrees off the wind she beats at
const landD = (x, z) => { const f = O.partDistance(x, z); let d = Math.min(f.north, f.coral); for (const I of ALL.slice(0, 8)) d = Math.min(d, Math.hypot(x - I.x, z - I.z) - (I.id === 'home' ? 150 : I.r * 0.7)); return d; };
export function sail(leg, tierId, wind, back = false, h = 1 / 30, max = 5400) {
  const tier = TIERS.findIndex((q) => q.id === tierId), path = back ? [...leg.path].reverse() : leg.path, A = path[0], Z = path[path.length - 1], brg = Math.atan2(Z.x - A.x, Z.z - A.z);
  const from = (x, z) => (wind === 'place' ? O.prevailingAt(x, z) : wind === 'foul' ? brg : brg + 120 * D);
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 7, wave: 1, gust: 0 });
  const w = { dir: from(A.x, A.z) + Math.PI, speed: 7 }; ocean.windAt = () => w; ocean.wind.dir = w.dir;
  const boat = createBoat(scene, ocean, { groundAt: field.groundAt, spawn: { x: A.x, z: A.z, heading: 0 } });
  boat.position.set(A.x, 0, A.z); applyTune(boat, tier, {}); const plan = createSailPlan(boat, tier); if (plan) plan.auto = true; boat.autoTrim = true; boat.driveMult = 1;
  boat.heading = Math.atan2(path[1].x - A.x, path[1].z - A.z);
  { const F = w.dir + Math.PI, o = wrap(boat.heading - F); if (Math.abs(o) < HIGH[tierId] * D) boat.heading = F + (Math.sign(o) || 1) * (HIGH[tierId] + 8) * D; boat.speed = 2.5; }   // she starts with way on, never head to wind
  let t = 0, i = 1, tack = Math.sign(wrap(boat.heading - w.dir - Math.PI)) || 1, slow = 0, open = 0, dist = 0, tacks = 0, aground = 0; const track = [], px = { x: A.x, z: A.z }, hi = HIGH[tierId] * D;
  for (let n = 0; t < max; n++) {
    const p = boat.position; let M = path[i], P0 = path[i - 1], d = Math.hypot(M.x - p.x, M.z - p.z);
    const lx = M.x - P0.x, lz = M.z - P0.z, ll = Math.hypot(lx, lz), along = ((p.x - P0.x) * lx + (p.z - P0.z) * lz) / ll;
    if (d < 60 || (along > ll && i < path.length - 1 && d < 220)) { if (++i >= path.length) break; continue; }
    if (n % 15 === 0) { w.dir = from(p.x, p.z) + Math.PI; }
    const F = w.dir + Math.PI, b = Math.atan2(M.x - p.x, M.z - p.z), off = wrap(b - F);   // off: the mark's angle from the wind's eye
    let want = b;
    if (Math.abs(off) < hi) {   // beat: hold a tack until the lane's edge or the mark is fetched on the other one
      const cross = ((p.x - P0.x) * lz - (p.z - P0.z) * lx) / ll, lane = Math.min(350, Math.max(60, d * 0.35));
      const hd = F + tack * hi, side = Math.sin(hd - Math.atan2(lx, lz));   // + : this tack carries her toward +cross
      if ((side > 0 ? cross : -cross) > lane || (Math.abs(wrap(b - (F - tack * hi))) < 3 * D && d > 80)) { if (t - slow > 25) { tack = -tack; tacks++; slow = t; } }
      if (n % 15 === 0 && t - slow > 20) { const sh = (k) => Math.max(...[60, 120, 180].map((m) => field.groundAt(p.x + Math.sin(F + k * hi) * m, p.z + Math.cos(F + k * hi) * m))); if (sh(tack) > -5 && sh(-tack) < sh(tack)) { tack = -tack; tacks++; slow = t; } }   // shoal ahead: go about
      want = F + tack * hi;
    } else {
      tack = Math.sign(off) || 1;
      // Back to the leg's line when she is well off it (a mark passed wide, leeway): steering straight at the next mark from there
      // can cut across a headland the leg goes round (the long leg to Ravenhithe ran onto Longfjord's south shore).
      const cross = ((p.x - P0.x) * lz - (p.z - P0.z) * lx) / ll;
      if (Math.abs(cross) > 60 && along < ll) { const k = Math.min(ll, Math.max(0, along) + 250) / ll, q = Math.atan2(P0.x + lx * k - p.x, P0.z + lz * k - p.z); want = Math.abs(wrap(q - F)) >= hi ? q : F + tack * hi; }   // (no higher than she can point)
    }
    if (t > 30 && boat.speed < 0.8 && Math.abs(wrap(boat.heading - F)) < 75 * D) want = F + tack * 85 * D;   // lost way in stays: bear off and gather speed
    t += h; SHARED.time.value = t; if (n % 30 === 0) ocean.update(t, p); if (plan) plan.dt = h;
    boat.update(h, t, { rudder: Math.max(-1, Math.min(1, 3 * wrap(want - boat.heading) - 1.5 * boat.yawRate)), trim: 0, crewed: true });
    dist += Math.hypot(p.x - px.x, p.z - px.z); px.x = p.x; px.z = p.z;
    if (boat.speed < 0.3 && t > 40) aground += h;
    if (aground > 60) break;
    if (n % 30 === 0) { if (landD(p.x, p.z) > 600) open += 30 * h; }
    if (n % Math.round(60 / h) === 0) track.push([Math.round(p.x), Math.round(p.z), +boat.speed.toFixed(2), +wrap(boat.heading).toFixed(2), Math.round(Math.abs(boat.twa) / D)]);
  }
  return { ok: t < max && aground < 60, min: t / 60, open: open / 60, km: dist / 1000, kn: dist / t, tacks, aground: aground / 60, track, end: [boat.position.x | 0, boat.position.z | 0] };
}
if (process.argv[1].endsWith('crossings-node.mjs')) {
  const boats = arg('boats', 'cutter,sloop,catamaran').split(','), winds = arg('winds', 'place,fair,foul').split(','), only = arg('only', ''), dt = 1 / Number(arg('dt', 30)), out = [];
  const jobs = [];
  for (const L of LEGS) { if (only && !only.split(',').includes(L.id)) continue; // (the long leg: only in the prevailing wind, unless it is asked for by name)
    for (const b of boats) for (const w of (!only && L.long && winds.length > 1 ? winds.filter((q) => q === 'place') : winds)) for (const back of (w === 'place' ? [false, true] : [false])) jobs.push({ L, b, w, back }); }
  // --part=k/n: every n-th run of the same list, so that the n parts together sail all of it once
  const [k, n] = arg('part', '1/1').split('/').map(Number);
  if (!(n >= 1 && k >= 1 && k <= n)) throw new Error('--part=k/n with 1 <= k <= n');
  for (const { L, b, w, back } of jobs.filter((_, i) => i % n === k - 1)) {
    const T0 = Date.now(), r = sail(L, b, w, back, dt); out.push({ leg: L.id, name: L.name, boat: b, wind: w, back, ...r });
    console.log(`${(back ? L.name + ' (back)' : L.name).padEnd(44)} ${b.padEnd(10)} ${w.padEnd(6)} ${r.ok ? r.min.toFixed(1) : 'NOT IN'} min, open ${r.open.toFixed(1)}, ${r.km.toFixed(2)} km, ${r.kn.toFixed(2)} m/s, ${r.tacks} tacks${r.aground > 0.05 ? `, stopped ${r.aground.toFixed(1)} min` : ''}${r.ok ? '' : ' ' + r.end}  [${((Date.now() - T0) / 1000).toFixed(1)} s]`); }
  console.log(`part ${k} of ${n}: ${out.length} of ${jobs.length} runs, ${out.filter((q) => !q.ok).length} not in`);
  if (out.some((q) => !q.ok)) process.exitCode = 1;   // a crossing she does not finish is a failure
  const f = arg('out', ''); if (f) writeFileSync(f, JSON.stringify(out));
}
