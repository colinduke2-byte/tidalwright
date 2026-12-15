// Phase 11 task 2.3: the shift subscribers, in the real page (one headless browser, a few seconds of game time):
//   node --import ./tests/zone/on-index.mjs tests/region/shift-scene.mjs
// The page goes to a test region of open sea (region.js setRegion, as the loader does: the home sea's modules step aside),
// puts the boat 11 km out at (6300, -9800) and fills the sea round her: a bait ball and its birds, dolphins and a whale
// (encounters.js), a rogue wave and a waterspout, the float out on a cast line (fishing.js), the pelagic and reef fish that
// live there, and a friend swimming alongside (a stand-in for net.peers() feeds remote-players.js). Then shift-probe.js:
//   (a) every world position the page keeps within 3 km of the boat, reached from the module handles of window.__tw (own
//       properties and getters, arrays, maps, typed arrays), and every object, vertex and instance drawn there, is read;
//       the origin shifts by (8192, -8192) (origin.js shift, what maybeShift asks for there); every value must have moved by
//       exactly (-8192, +8192): 1e-9 m for float64, the float32 rounding of the subtraction for float32;
//   (b) a drawn thing that is rewritten every frame (an instance matrix, a light that follows the camera) may miss (a); one
//       frame later it must stand within 2 m of where it would be had it moved with the shift. JS state gets no second chance.
// A failure names the module (the window.__tw handle or the drawn object), so a position-holding module without a subscriber
// fails here. Also: the subscriber list names every system of PHASE11.md's world-coordinate table, the camera's step in the
// frame of the shift is the step before it (no velocity spike), and the page logs no error.
// Left out, with the reason (each is another task's): the terrain tiles (world._tiles, world/terrain: the loader disposes and
// re-makes them, 2.1) and the zones' streamed cells (zones.js sargassum rafts: a generic module, region-aware in 2.5).
// Prints `ALL PASS` or FAIL lines (exit 1).
import { open } from '../zone/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

const EXEMPT = [
  [/^world\._tiles\b|^world\/terrain\b/, 'terrain tiles: disposed and re-made by the region loader (2.1)'],
  [/^tw-zones\/zones-sargassum\b/, "zones.js streamed cells: region-aware in 2.5"],
];
const REQUIRED = ['ocean', 'ocean waves', 'boat', 'gusts', 'weather', 'rogue', 'waterspouts', 'ripples', 'fishing', 'sky', 'camera', 'player',
  'crew', 'shipsboat', 'tow', 'avoid', 'sharks', 'critters', 'encounters', 'birds', 'schools', 'sealife', 'pelagic', 'remote players', 'activities', 'travel', 'fly'];

const h = await open('index.html', 'play=1&hour=12', { width: 640, height: 360 });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const r = await h.ev(async ({ EXEMPT, REQUIRED }) => {
  const tw = window.__tw, B = tw.boat, P = tw.player, out = { notes: [] };
  const THREE = await import('three');
  const { createProbe } = await import('/tests/region/shift-probe.js');
  const O = await import('/origin.js'), Rg = await import('/region.js'), HOME = Rg.current();
  Rg.setRegion({ id: 'shift-test', name: 'A test sea', version: 1, at: { x: 98304, z: -40960 }, half: 8000,
    atlas: { islands: [], zones: [], climate: HOME.atlas.climate, wrecks: [] }, kinds: {}, seabed: null, look: null, life: null, people: null,
    story: null, discs: null, recipes: null, approaches: [], systems: async () => ({ install: () => ({ update() {}, hide() {}, dispose() {} }) }), warm: () => [] });
  tw.weather.force('calm', { instant: true });
  P.setMode('helm'); B.position.set(6300, 0, -9800); B.heading = 2.6; B.speed = 3;
  tw.cam.reset(2.6); tw.cam.settle();
  // a friend swimming a circle 14 m off the boat (remote-players.js reads net.peers() each frame)
  let T = 0;
  const friend = { peer: 'shift-friend', isMe: false, role: 'guest', name: 'Sam', pal: 'coral', p: null, recvAt: 0 };
  const pres = () => { const a = T * 0.2, x = B.position.x + Math.cos(a) * 14, z = B.position.z + Math.sin(a) * 14;
    return { v: 1, role: 'guest', name: 'Sam', pal: 'coral', sent: (T + 1000) * 1000, pl: { m: 'swim', x: +x.toFixed(2), y: -0.3, z: +z.toFixed(2), f: +(a + Math.PI / 2).toFixed(2), vx: 0, vz: 0, tool: 'spear', seat: null, a: {} } }; };
  const realPeers = tw.net.peers;
  tw.net.peers = () => { friend.p = pres(); friend.recvAt = T * 1000; return [friend]; };
  const step = (s) => { for (let i = 0; i < Math.round(s * 30); i++) { T += 1 / 30; tw.advance(1 / 30); } };
  step(2);
  // fill the sea
  const bx = B.position.x, bz = B.position.z;
  try { tw.schools.force({ x: bx + 70, z: bz - 50 }); } catch (e) { out.notes.push('schools.force: ' + e.message); }
  for (const k of ['dolphins', 'whale']) if (!tw.encounters.force(k)) out.notes.push('encounter did not start: ' + k);
  try { tw.weather.spouts.spawn({ x: bx + 350, z: bz + 120 }); } catch (e) { out.notes.push('spout: ' + e.message); }
  step(1.5);
  try { tw.weather.rogues.spawn(tw.clock.t, { force: true }); } catch (e) { out.notes.push('rogue: ' + e.message); }
  P.tool = 'rod'; step(1);
  try { tw.fishing.debug.force('wait', undefined, { range: 14 }); } catch (e) { out.notes.push('fishing.force: ' + e.message); }
  step(5);
  out.have = { encounters: tw.encounters.active, fishing: tw.fishing.state, remote: tw.remote.entries.length, balls: tw.schools.baitBalls(bx, bz, 400).length,
    spout: !!tw.weather.spouts.list?.length || null, rogue: !!tw.weather.rogueActive };

  // (a) read everything, shift, read again
  const pr = createProbe(THREE);
  const roots = {};
  for (const k of Object.keys(tw)) { if (['scene', 'camera', 'renderer', 'state', 'advance', 'keys', 'pressed', 'post', 'fx'].includes(k)) continue; try { roots[k] = tw[k]; } catch {} }
  roots.camera = { position: tw.camera.position };
  const exempt = (p) => EXEMPT.some((re) => new RegExp(re).test(p));
  // the camera's step in the frame before the shift
  const c0 = tw.camera.position.clone(); T += 1 / 60; tw.advance(1 / 60); const c1 = tw.camera.position.clone();
  const F = { x: B.position.x, z: B.position.z }, t0 = performance.now();
  const { recs: recs2, nodes } = pr.collect(roots, F, 3000), srecs2 = pr.collectScene(tw.scene, F, 3000);
  out.counts = { nodes, js: recs2.length, scene: srecs2.length, ms: Math.round(performance.now() - t0) };
  const { dx, dz } = O.shiftFor(B.position.x, B.position.z);
  out.shift = [dx, dz];
  O.shift(dx, dz);
  out.subs = O.shiftSubscribers();
  const all = pr.check(recs2.concat(srecs2), dx, dz, roots, tw.scene), bad = all.filter((b) => !exempt(b.path));
  out.exempt = all.length - bad.length; out.missed = bad.length;
  { const by = {}; for (const b of all) { const k = b.path.split(/ (vertex|instance) /)[0].replace(/\[\d+\]/g, '[]'); by[k] = (by[k] || 0) + 1; } out.allBy = by; }
  // (b) one frame on: drawn things rewritten each frame must stand where they belong
  const want = new Map(srecs2.map((s) => [s, [s.x - dx, s.z - dz]]));
  T += 1 / 60; tw.advance(1 / 60); const c2 = tw.camera.position.clone();
  const js = [], late = [];
  for (const b of bad) {
    if (!b.kind || b.kind === 'xz' || b.kind === 'typed' || b.kind === 'array') { js.push(b); continue; }
    const s = srecs2.find((q) => q.path === b.path);
    let now = null;
    if (s) { if (s.kind === 'object') { s.o.updateMatrixWorld(true); now = [s.o.matrixWorld.elements[12], s.o.matrixWorld.elements[14]]; }
      else if (s.kind === 'instance') { const m = new THREE.Matrix4(); s.im.getMatrixAt(s.i, m); m.premultiply(s.im.matrixWorld); now = [m.elements[12], m.elements[14]]; }
      else if (s.kind === 'vertex') { const v = new THREE.Vector3().fromBufferAttribute(s.attr, s.i).applyMatrix4(s.mw.matrixWorld); now = [v.x, v.z]; } }
    const w = s && want.get(s);
    if (!now || !w || Math.hypot(now[0] - w[0], now[1] - w[1]) > 2) late.push({ path: b.path, moved: b.moved, after: now && w ? [now[0] - w[0], now[1] - w[1]] : null });
  }
  const group = (L) => { const by = {}; for (const b of L) { const k = b.path.split(/ (vertex|instance) /)[0].replace(/\[\d+\]/g, '[]'); (by[k] ??= { n: 0, ex: b }).n++; } return by; };
  out.jsBad = group(js); out.drawnBad = group(late); out.drawnLate = bad.length - js.length - late.length;
  // camera: the step in the frame of the shift (with the shift taken out) against the step before it
  out.cam = { before: Math.hypot(c1.x - c0.x, c1.z - c0.z), after: Math.hypot(c2.x - (c1.x - dx), c2.z - (c1.z - dz)) };
  out.missing = REQUIRED.filter((n) => !out.subs.includes(n));
  tw.net.peers = realPeers;
  return out;
}, { EXEMPT: EXEMPT.map(([re]) => re.source), REQUIRED });

console.log('left out:', EXEMPT.map(([, why]) => why).join('; '));
console.log('missed (a), checked in (b):', Object.keys(r.allBy).filter((k) => !EXEMPT.some(([re]) => re.test(k))).join(', ') || 'none');
console.log('populated:', JSON.stringify(r.have), r.notes.length ? 'notes: ' + r.notes.join('; ') : '');
console.log('read:', JSON.stringify(r.counts), 'shift', JSON.stringify(r.shift), `missed the shift: ${r.missed} (left out: ${r.exempt})`);
ok('the sea was filled (2 encounters, a friend, a bait ball, the float out)', r.have.encounters.length >= 2 && r.have.remote >= 1 && r.have.balls >= 1 && r.have.fishing !== 'idle',
  JSON.stringify(r.have));
ok('enough was read to mean something', r.counts.js > 300 && r.counts.scene > 1000, JSON.stringify(r.counts));
ok('the rule asks for a shift there', r.shift[0] === 8192 && r.shift[1] === -8192, JSON.stringify(r.shift));
const jsBad = Object.entries(r.jsBad), drawnBad = Object.entries(r.drawnBad);
ok('every stored position (JS state) moved by exactly the shift', !jsBad.length,
  jsBad.map(([k, v]) => `\n     ${k}: ${v.n} values, e.g. ${v.ex.path} moved ${v.ex.moved.map((m) => m.toFixed(3))}`).join(''));
ok('every drawn position moved by exactly the shift, or is in place one frame later', !drawnBad.length,
  drawnBad.length ? drawnBad.map(([k, v]) => `\n     ${k}: ${v.n}, e.g. ${v.ex.path} off by ${JSON.stringify(v.ex.after)}`).join('') : `${r.drawnLate} re-placed the next frame`);
ok('every system of the world-coordinate table has a subscriber', !r.missing.length, r.missing.length ? 'missing: ' + r.missing.join(', ') : `${r.subs.length} subscribers`);
ok('no camera velocity spike in the frame of the shift', r.cam.after < r.cam.before + 0.25, `step before ${r.cam.before.toFixed(3)} m, with the shift ${r.cam.after.toFixed(3)} m`);
ok('no page errors', !h.errors.length, h.errors.slice(0, 3).join(' | '));
await h.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
