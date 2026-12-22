// Tidewright spear kit (agent Y, Phase 4): everything about spear fishing that is not the throw itself.
// player.js owns the spear's state machine (aim, flight, hit, haul) and calls into this module:
//
//   const kit = createSpearKit({ scene, state, life, world, ocean, camera, player, log, bubbles, spear });
//   kit.gear                      the gun in use: GEAR[state.upgradeLevel('spear')]
//   kit.power(charge)             0..1: how hard this shot is (draw for a pole spear or sling, loaded bands for a gun)
//   kit.ready(t, press)           false while there is nothing to shoot (no band loaded, or the spear lies on the seabed)
//   kit.pad(h, aimed)             extra hit radius for this fish (the paralyser tip is wide)
//   kit.onThrow / onHit / onMiss / onTear / onLand / onLost / onRecover / onReturned   events from the state machine
//   kit.fight(dt, t, S, hand, velocity) -> 'fight' | 'land' | 'tear' | 'lost'            a big fish on the line
//   kit.update(dt, t, input)      once a frame: fish wariness and the stillness bonus, the stringer, sounds, the HUD
//   kit.connect({ market })       adds the "Spear gear" tab to the market (index.html)
//
// What is in here:
//   Gear. Four guns with their own feel (the 'spear' upgrade in state.js), three tips and a float line, saved in
//   state.g.spearKit (state.js keeps unknown fields, so it needs no edit for this).
//   Shot placement. Where and how the point goes in decides whether the fish holds: see rollShot().
//   Big fish. A fish heavier than the gear's limit runs with the line. Without a float line it drags you and may tear
//   free or rip the spear from your hand; the spear then lies on the seabed until you swim to it.
//   Hunting craft. Fish keep their distance from a swimming diver (further when the place has been hunted a lot, less
//   from behind and below), and come close to one who lies still on the bottom. G scratches the rock to draw them.
//   Cover. A wary fish that is being stalked near a coral head slips behind it, away from you, and peeks out now and then;
//   a shot through the head cannot reach it (see 'cover' below). The near miss: a spear that passes close to an octopus
//   makes it jet away in ink (critters.js spearNearMiss).
//   Feedback. Sounds, a sand puff, a short line under the breath bar, a personal-best toast, the stringer at the hip.
import * as THREE from 'three';
import { audio } from './audio.js';
import { makeToonMaterial } from './shared.js';
import { buildSpeciesMesh, speciesById } from './sealife.js';
import { spearEase } from './fight.js';   // easier fights helper (assist.js)
import { held } from './controls-settings.js';   // the player's chosen keys
import { shiftXZ, shiftArray, shiftObjects, shiftInstances } from './origin.js';   // Phase 11: the moving origin (player.shift calls kit.shift)

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const sstep = (x) => x * x * (3 - 2 * x);
const TIP = 1.2;   // player.js: the point leads the grip by this much
/**
 * Gun geometry, in gun space (origin at the grip in the palm, +z out of the muzzle, +y up), for the two guns:
 * muzzle: z of the muzzle;  track: y of the shaft's axis while it is home;  seat: z of the shaft's grip point (its origin,
 * the point player.js flies) while home;  notch: z of the band notches on a seated shaft;  notchY: y of the wishbones.
 * A gun's shaft is shorter than a pole spear's: its tail is SHAFT_TAIL behind the grip point, its point where the pole's is.
 */
export const GUN_GEO = {
  gun: { muzzle: 1.02, track: 0.115, seat: 0, notch: [0.12, 0.22, 0.32], notchY: 0.132 },
  pneu: { muzzle: 0.98, track: 0.076, seat: 0, notch: [], notchY: 0.076 },
};
export const SHAFT_TAIL = 0.12;

/** The guns, by level of the 'spear' upgrade. Range and shaft speed come from state.stat('spearRange' / 'spearSpeed'). */
export const GEAR = [
  { id: 'pole', name: 'Pole spear', mode: 'throw', charge: 0.55, reload: 0.28, haul: 1, big: 5, line: 10, minPower: 0,
    text: 'Short and quick. Thrown by hand and hauled back hand over hand. Fish over 5 kg fight it.' },
  { id: 'sling', name: 'Hawaiian sling', mode: 'throw', charge: 0.8, reload: 0.45, haul: 1, big: 8, line: 13, minPower: 0.35,
    text: 'A rubber loop throws the shaft: a longer draw, more reach, and even a half draw hits hard. Holds fish to 8 kg.' },
  { id: 'gun', name: 'Band speargun', mode: 'gun', charge: 0.3, reload: 0.3, haul: 0.75, big: 14, line: 17, bands: 3, bandTime: 0.6,
    text: 'Three rubber bands, loaded one at a time after each shot. Shoot with one band for a quick short shot or wait for all three. The line reels back to the gun. Holds fish to 14 kg.' },
  { id: 'pneu', name: 'Pneumatic gun', mode: 'gun', charge: 0.22, reload: 0.3, haul: 0.85, big: 20, line: 20, bands: 1, bandTime: 1.0,
    text: 'Compressed air: one push loads it and every shot is at full power. The fastest shaft. Holds fish to 20 kg.' },
];
/** Spear points. */
export const TIPS = {
  flopper: { name: 'Single flopper', price: 0, text: 'The all-round point: one barb that opens behind the fish.' },
  paralyser: { name: 'Paralyser', price: 60, text: 'Three short prongs. A wider point that never loses a small reef fish, but it tears out of anything over 4 kg.' },
  slip: { name: 'Slip tip', price: 240, text: 'The point comes off the shaft and toggles inside the fish. Big fish almost never tear free. A little slower in flight.' },
};
export const FLOAT_PRICE = 180;
const PLACE_TEXT = { head: 'Head shot', spine: 'Spine shot from above', gill: 'Clean shot behind the gill plate', body: 'Body shot', tail: 'Tail shot' };
const GRIP = { head: 1, spine: 1, gill: 0.97, body: 0.8, tail: 0.5 };   // how well the point sits there, in the middle of the body at full power
const WEAR_ALL = 0.88;   // what a whole fight on a tight line wears off it; swimming with the fish, or a float, wears about a third of that
const CELL = 80;   // m: hunting pressure is kept per 80 m square

export function createSpearKit({ scene, state, life, world, ocean, camera, player, bubbles, spear }) {
  const muted = (() => { try { return new URLSearchParams(location.search).get('mute') === '1'; } catch (e) { return true; } })();
  let rng = Math.random;
  const stat = (n, f) => (state ? state.stat(n) : f);
  const level = () => clamp(state ? state.upgradeLevel('spear') : 0, 0, GEAR.length - 1);
  /** Saved kit: { tip, tips: {id: 1}, float: 0|1, pressure: { 'cx,cz': [amount, day] } }. Made on first use. */
  function data() {
    const g = state ? state.g : (data.g ??= {});
    let d = g.spearKit;
    if (!d || typeof d !== 'object') d = g.spearKit = {};
    if (!d.tips || typeof d.tips !== 'object') d.tips = {};
    d.tips.flopper = 1; if (!TIPS[d.tip] || !d.tips[d.tip]) d.tip = 'flopper';
    if (!d.pressure || typeof d.pressure !== 'object') d.pressure = {};
    d.float = d.float ? 1 : 0;
    return d;
  }
  const K = {
    lvl: -1, gear: GEAR[0], tip: 'flopper', bands: 1, bandT: 0, hide: 0, speed: 0, lureT: 0, noise: 0, huntT: 0, scratchCool: 0, scanT: 0, press: 0, pressT: 0,
    lx: 0, ly: 0, lz: 0, has: false, loading: false, fastT: 0, shot: null, hudT: 0, hudText: '', saidStill: false, saidWary: 0, lost: false, lostDist: 0, wasCharge: 0,
    fight: { on: false, t: 0, stam: 1, T: 6, taut: 0, tautT: 0, kg: 0, name: '', float: false, pay: 0, zipT: 0, said: 0, fx: 0, fz: 1, wob: 0 },
    hiders: [], hideT: 0, saidHide: false, relSwim: [],
    counts: { throws: 0, hits: 0, landed: 0, tears: 0, fights: 0, lost: 0, dodges: 0, scratches: 0, hides: 0, peeks: 0, inks: 0 },
  };

  // ---------------- sound: a small synth of its own (dive.js keeps its audio private) ----------------
  const snd = (() => {
    let ctx = null, out = null, lp = null, noise = null;
    function ensure() {
      if (muted || audio.muted) return false;
      if (ctx) return ctx.state === 'running';
      try {
        ctx = audio.ctx; if (!ctx) return false;   // the shared context (audio.js); null before the first click or key
        out = ctx.createGain(); lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000;
        out.connect(lp); lp.connect(audio.out);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ctx = null; return false; }
      return ctx.state === 'running';
    }
    function mix() {   // under water everything is duller
      out.gain.value = 0.65; lp.frequency.value = player.underwater ? 1700 : 9000;   // (the player's volume and mute are on the master bus)
    }
    function tone(f0, f1, dur, gain, type = 'sine', at = 0) {
      if (!ensure()) return; mix();
      const t0 = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      g.gain.value = 0; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.02);
    }
    function hiss(freq, q, dur, gain, at = 0, type = 'bandpass') {
      if (!ensure()) return; mix();
      const t0 = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
      g.gain.value = 0; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(f); f.connect(g); g.connect(out); s.start(t0, Math.random() * 0.8); s.stop(t0 + dur + 0.02);
    }
    return {
      played: 0,
      creak(c) { this.played++; tone(140 + 260 * c, 170 + 300 * c, 0.07, 0.07, 'triangle'); hiss(900 + 1400 * c, 4, 0.05, 0.035); },   // the rubber or the arm tightening
      release(gear, p) { this.played++; if (gear.id === 'pneu') { hiss(700, 0.8, 0.22, 0.3); tone(220, 60, 0.12, 0.2); } else if (gear.mode === 'gun' || gear.id === 'sling') { tone(420 * (0.7 + 0.3 * p), 110, 0.16, 0.22, 'triangle'); hiss(2400, 1, 0.09, 0.12); } else hiss(1500, 0.7, 0.14, 0.1 + 0.08 * p); },
      /** The point going in: kind 1 through bone (a hard knock on top), 0 held (a dull blow), -1 a poor hold (a slap, no body in it). */
      thunk(kg, kind = 0) {
        this.played++; const f = clamp(150 - kg * 4, 60, 150);
        tone(f, f * 0.45, 0.18, kind < 0 ? 0.24 : 0.5); hiss(kind < 0 ? 900 : 420, 1.2, kind < 0 ? 0.12 : 0.06, 0.3);
        if (kind > 0) { hiss(1900, 5, 0.03, 0.34); tone(520, 190, 0.05, 0.22, 'triangle'); }
      },
      sand() { this.played++; hiss(520, 0.6, 0.2, 0.14, 0, 'lowpass'); },
      band(i) { this.played++; tone(300 + 90 * i, 520 + 90 * i, 0.09, 0.09, 'triangle'); hiss(2300, 1.6, 0.04, 0.08, 0.08); },
      pump() { this.played++; hiss(500, 1, 0.5, 0.1); tone(90, 150, 0.5, 0.08); },
      scratch() { this.played++; for (let i = 0; i < 4; i++) hiss(1900 + i * 230, 1.8, 0.06, 0.14, i * 0.09 + Math.random() * 0.02); },
      zip(k) { this.played++; hiss(1500 + 1300 * k, 3.5, 0.16, 0.09 + 0.12 * k); },
      tear() { this.played++; hiss(1200, 0.5, 0.25, 0.2); tone(260, 90, 0.2, 0.14, 'triangle'); },
      best() { this.played++; tone(660, 660, 0.14, 0.12, 'triangle'); tone(990, 990, 0.3, 0.12, 'triangle', 0.13); },
      click() { this.played++; tone(520, 380, 0.05, 0.1, 'triangle'); },
    };
  })();

  (globalThis.__twAudio ??= {}).spear = snd;   // (the offline audio test)

  // ---------------- looks: the gun in the hand, the tips, the float, sand ----------------
  const M = (c) => makeToonMaterial({ color: c, key: 'player' });
  // The two guns. Gun space: the origin is the grip in the palm, +z is the barrel's axis (out of the muzzle), +y is up.
  // The shaft lies in the gun (on the band gun's track, inside the pneumatic's tube) with its tail in the trigger
  // mechanism; kit.placeGun puts it there while it is home (see GUN_GEO for the numbers player.js reads).
  const gun = new THREE.Group(); gun.name = 'spear-gun'; gun.visible = false; scene.add(gun);
  const matCache = new Map(), MC = (c) => { let m = matCache.get(c); if (!m) { m = M(c); matCache.set(c, m); } return m; };
  const box = (w, h, d, x, y, z, c, parent, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), MC(c)); m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m; };
  const cylZ = (r, x, y, z0, z1, c, parent, seg = 10) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), MC(c)); m.position.set(x, y, 0); parent.add(m); return m; };
  const BG = GUN_GEO.gun, PG = GUN_GEO.pneu;
  // band gun: a teak stock with a dark trigger mechanism, a pistol grip and trigger under the rear, an open muzzle with
  // the bands, a reel under the barrel and the shooting line running from the reel to the muzzle
  const bandGun = new THREE.Group(); bandGun.name = 'band-gun'; gun.add(bandGun);
  {
    const wood = '#7a4a2a', dark = '#1f2428', steel = '#c9d3da';
    box(0.042, 0.048, BG.muzzle + 0.24, 0, 0.076, (BG.muzzle - 0.24) / 2, wood, bandGun);           // the barrel: butt to muzzle
    box(0.012, 0.006, BG.muzzle - 0.12, 0, 0.102, (BG.muzzle + 0.12) / 2, '#4d2e1a', bandGun);     // the track the shaft lies in
    box(0.05, 0.075, 0.14, 0, 0.068, -0.18, wood, bandGun);                                        // the butt
    box(0.05, 0.058, 0.2, 0, 0.074, 0.02, dark, bandGun);                                          // the trigger mechanism
    box(0.034, 0.135, 0.046, 0, -0.008, -0.03, dark, bandGun, 0.3);                                // the pistol grip, raked back
    box(0.008, 0.038, 0.012, 0, 0.022, 0.05, steel, bandGun, -0.2);                                // the trigger
    box(0.01, 0.007, 0.08, 0, -0.004, 0.055, dark, bandGun);                                       // the trigger guard
    box(0.01, 0.05, 0.008, 0, 0.02, 0.094, dark, bandGun);
    box(0.06, 0.04, 0.05, 0, 0.094, BG.muzzle - 0.01, dark, bandGun);                              // the open muzzle the bands go through
    const reel = cylZ(0.045, 0, 0, -0.02, 0.02, dark, bandGun, 14); reel.geometry.rotateY(Math.PI / 2); reel.position.set(0, 0.008, 0.2);   // the reel
    const spool = cylZ(0.048, 0, 0, -0.011, 0.011, '#f4fbff', bandGun, 14); spool.geometry.rotateY(Math.PI / 2); spool.position.set(0, 0.008, 0.2);
    box(0.006, 0.006, BG.muzzle - 0.24, 0, 0.044, (BG.muzzle + 0.24) / 2, '#f4fbff', bandGun);    // the shooting line, reel to muzzle
  }
  // pneumatic: a thick metal tube with the shaft inside, an end cap, a muzzle ring, and the line wrapped on two hooks under it
  const pneuGun = new THREE.Group(); pneuGun.name = 'pneu-gun'; gun.add(pneuGun);
  {
    const tube = '#2a3137', dark = '#15191c', steel = '#c9d3da';
    cylZ(0.036, 0, PG.track, -0.2, PG.muzzle, tube, pneuGun, 14);
    cylZ(0.042, 0, PG.track, -0.24, -0.18, dark, pneuGun, 14);                         // the end cap (the air valve)
    cylZ(0.04, 0, PG.track, PG.muzzle - 0.03, PG.muzzle + 0.02, steel, pneuGun, 14);    // the muzzle
    cylZ(0.039, 0, PG.track, 0.42, 0.47, '#ff7a2f', pneuGun, 14);                      // a coloured grip band
    box(0.034, 0.13, 0.046, 0, -0.008, -0.03, dark, pneuGun, 0.3);
    box(0.008, 0.038, 0.012, 0, 0.022, 0.05, steel, pneuGun, -0.2);
    box(0.01, 0.007, 0.08, 0, -0.004, 0.055, dark, pneuGun);
    box(0.01, 0.05, 0.008, 0, 0.02, 0.094, dark, pneuGun);
    box(0.008, 0.03, 0.008, 0, PG.track - 0.045, 0.28, steel, pneuGun);                              // the line hooks
    box(0.008, 0.03, 0.008, 0, PG.track - 0.045, PG.muzzle - 0.12, steel, pneuGun);
    for (let i = 0; i < 3; i++) box(0.005 + i * 0.002, 0.004, PG.muzzle - 0.4, 0, PG.track - 0.056 - i * 0.005, (PG.muzzle + 0.16) / 2, '#f4fbff', pneuGun);   // line wraps
  }
  // the bands: two rubber strands from the muzzle to a wishbone that sits in a notch on the shaft (loaded) or hangs
  // under the muzzle (fired). Strands are unit cylinders along +z, stretched each frame.
  const strandGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const bandMat = MC('#c23a28'), bands = [];
  for (let i = 0; i < 3; i++) {
    const a = new THREE.Mesh(strandGeo, bandMat), b = new THREE.Mesh(strandGeo, bandMat), w = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.016), MC('#d9e2e8'));
    bandGun.add(a, b, w); bands.push({ a, b, w, at: new THREE.Vector3() });
  }
  for (const o of [bandGun, pneuGun]) o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  // tips on the shaft (spear.children: shaft, flopper point, tail band; see buildSpear in player.js)
  const shaftMesh = spear?.children[0] ?? null, flopperMesh = spear?.children[1] ?? null, tailBand = spear?.children[2] ?? null;
  const tipZ = flopperMesh ? flopperMesh.position.z : 1.27;
  const prongs = new THREE.Group(); const slipTip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.34, 6).rotateX(Math.PI / 2), M('#aeb9c2'));
  for (let i = 0; i < 3; i++) { const a = i * 2.094, p = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.24, 5).rotateX(Math.PI / 2), M('#d9e2e8')); p.position.set(Math.cos(a) * 0.035, Math.sin(a) * 0.035, 0); p.rotation.set(-Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0); prongs.add(p); }
  prongs.position.z = tipZ; slipTip.position.z = tipZ + 0.04;
  if (spear) spear.add(prongs, slipTip);
  const woodCol = new THREE.Color('#c99a62'), steelCol = new THREE.Color('#b9c4cc');
  let shaftZ0 = null;   // the pole spear's shaft position (buildSpear in player.js), kept to switch back
  const SHAFT_LEN = shaftMesh ? (shaftMesh.geometry.parameters?.height ?? 1.9) : 1.9;
  // the float of the float line, and its line down to the fish
  const floatBuoy = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 7).scale(1, 0.8, 1.7), M('#ff7a2f')); floatBuoy.visible = false; floatBuoy.name = 'spear-float'; scene.add(floatBuoy);
  const floatLine = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 4).translate(0, 0.5, 0).rotateX(Math.PI / 2), M('#ffd27a')); floatLine.visible = false; floatLine.frustumCulled = false; scene.add(floatLine);
  // a glint over a spear lying on the seabed
  const beacon = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 5, 20), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  beacon.visible = false; beacon.renderOrder = 30; beacon.frustumCulled = false; scene.add(beacon);
  // sand kicked up by a miss or a scratch: one small pool of points
  const SAND = 40, sand = { p: new Float32Array(SAND * 3), v: new Float32Array(SAND * 3), life: new Float32Array(SAND), i: 0, n: 0 };
  const sandGeo = new THREE.BufferGeometry(); sandGeo.setAttribute('position', new THREE.BufferAttribute(sand.p, 3).setUsage(THREE.DynamicDrawUsage));
  const sandPts = new THREE.Points(sandGeo, new THREE.PointsMaterial({ color: '#e9d9b0', size: 0.16, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true }));
  sandPts.frustumCulled = false; sandPts.visible = false; sandPts.renderOrder = 5; scene.add(sandPts);
  for (let i = 0; i < SAND; i++) sand.p[i * 3 + 1] = -9999;
  function sandPuff(x, y, z, n = 10, spread = 0.3) {
    for (let j = 0; j < n; j++) {
      const i = sand.i, k = i * 3; sand.i = (i + 1) % SAND;
      sand.p[k] = x + (rng() - 0.5) * spread; sand.p[k + 1] = y + rng() * 0.1; sand.p[k + 2] = z + (rng() - 0.5) * spread;
      sand.v[k] = (rng() - 0.5) * 1.2; sand.v[k + 1] = 0.3 + rng() * 0.7; sand.v[k + 2] = (rng() - 0.5) * 1.2; sand.life[i] = 1.1 + rng() * 0.9;
    }
    sand.n = SAND; sandPts.visible = true;
  }
  function updateSand(dt) {
    if (!sand.n) return;
    let alive = 0;
    for (let i = 0; i < SAND; i++) {
      if (sand.life[i] <= 0) continue;
      const k = i * 3; sand.life[i] -= dt;
      if (sand.life[i] <= 0) { sand.p[k + 1] = -9999; continue; }
      alive++; const dr = Math.exp(-dt * 2.2);
      sand.v[k] *= dr; sand.v[k + 2] *= dr; sand.v[k + 1] = sand.v[k + 1] * dr - 0.12 * dt;
      sand.p[k] += sand.v[k] * dt; sand.p[k + 1] += sand.v[k + 1] * dt; sand.p[k + 2] += sand.v[k + 2] * dt;
    }
    sandGeo.attributes.position.needsUpdate = true;
    if (!alive) { sand.n = 0; sandPts.visible = false; }
  }

  function refreshGear() {
    const d = data(), lv = level();
    K.tip = d.tip;
    if (lv !== K.lvl) { K.lvl = lv; K.gear = GEAR[lv]; K.bands = K.gear.bands ?? 1; K.bandT = 0; }
    const g = K.gear, isGun = g.mode === 'gun';
    if (shaftMesh) {   // a gun's shaft: thin steel, from SHAFT_TAIL behind the grip point to the point (a pole spear's: wood, 1.9 m)
      if (shaftZ0 === null) shaftZ0 = shaftMesh.position.z;
      const L0 = SHAFT_LEN, zt = shaftZ0 + L0 / 2, L = isGun ? zt + SHAFT_TAIL : L0;
      shaftMesh.material.color.copy(isGun ? steelCol : woodCol); shaftMesh.scale.set(isGun ? 0.7 : 1, isGun ? 0.7 : 1, L / L0);
      shaftMesh.position.z = zt - L / 2;
    }
    if (tailBand) { tailBand.visible = !isGun; tailBand.scale.set(g.id === 'sling' ? 1.7 : 1, g.id === 'sling' ? 1.7 : 1, g.id === 'sling' ? 1.6 : 1); }
    if (flopperMesh) flopperMesh.visible = K.tip === 'flopper';
    prongs.visible = K.tip === 'paralyser'; slipTip.visible = K.tip === 'slip';
    bandGun.visible = g.id !== 'pneu'; pneuGun.visible = g.id === 'pneu';
  }
  if (state) { state.on('upgrade', refreshGear); state.on('load', () => { K.lvl = -1; K.lost = false; refreshGear(); }); }
  refreshGear();

  // ---------------- fish knowledge ----------------
  const waryBy = new Map();
  /** How far (m) a species keeps from a diver swimming straight at it at an easy pace, before pressure. */
  function wariness(sp) {
    let w = waryBy.get(sp.id);
    if (w === undefined) {
      const r = sp.rarity === 'legendary' ? 3 : sp.rarity === 'rare' ? 2 : sp.rarity === 'uncommon' ? 1 : 0;
      w = 3.6 + 0.9 * r + clamp((sp.length - 0.3) * 2.2, 0, 2.6) + (sp.beh?.kind === 'school' ? -0.4 : 0);
      w = clamp(sp.wary ?? w, 2.6, 9); waryBy.set(sp.id, w);
    }
    return w;
  }
  const cellKey = (x, z) => Math.round(x / CELL) + ',' + Math.round(z / CELL);
  /** Hunting pressure at a place, 0 (untouched) upward. Halves every in-game day. */
  function pressureAt(x, z) {
    const e = data().pressure[cellKey(x, z)]; if (!e) return 0;
    return e[0] * Math.pow(0.5, Math.max(0, (state ? state.g.day : 1) - e[1]));
  }
  function addPressure(x, z, amount) {
    const P = data().pressure, k = cellKey(x, z), day = state ? state.g.day : 1, v = pressureAt(x, z) + amount;
    P[k] = [Math.round(Math.min(8, v) * 100) / 100, day];
    const keys = Object.keys(P);
    if (keys.length > 40) { let old = keys[0]; for (const q of keys) if (P[q][1] < P[old][1]) old = q; delete P[old]; }
    K.pressT = 0;
  }
  /** Push one fish (a fishNear hit) along (ux, uy, uz) at m m/s, the way sealife.scare does: it steers with it and calms down. */
  function push(h, ux, uy, uz, m) {
    const fl = h.pop.fl, k = h.index * 3, cap = (h.pop.sp.speed ? h.pop.sp.speed[1] : 0.5) * 2 + 3;
    const old = Math.hypot(fl[k], fl[k + 1], fl[k + 2]);
    let fx = fl[k] + ux * m, fy = fl[k + 1] + uy * m * 0.3, fz = fl[k + 2] + uz * m;
    const nm = Math.hypot(fx, fy, fz), lim = Math.min(cap, Math.max(old, Math.abs(m)));
    if (nm > lim && nm > 0) { const f = lim / nm; fx *= f; fy *= f; fz *= f; }
    fl[k] = fx; fl[k + 1] = fy; fl[k + 2] = fz;
  }

  // ---------------- shots ----------------
  /**
   * Where the point goes in: 'head' | 'spine' | 'gill' | 'body' | 'tail'. dir: the shaft's direction (unit); (px, py, pz): any
   * point on the shaft's line (the tip will do). It scores where the shaft is drawn going in: the point on the fish's long axis
   * nearest the shaft's line, moved back along the body by the distance the shaft travels from the near flank (or the back) to
   * that axis. So a shot from straight behind goes in at the tail and one from straight ahead at the head, and a side or
   * quarter shot goes in where it crosses the fish, not where the tip happened to be when it came within reach (the tip is
   * then up to the fish's radius plus pad() short of the body: reading it there made side and rear quarter shots tail shots).
   */
  function placement(h, dir, px, py, pz) {
    const yaw = h.pop.yaw ? h.pop.yaw[h.index] : Math.atan2(h.vx, h.vz), hx = Math.sin(yaw), hz = Math.cos(yaw);
    const sp = h.pop.sp ?? h.species, drawn = Math.max(0.1, h.length * (sp.show ?? 1)), half = drawn * 0.5;
    const B = sp.body, wMax = B && B.width ? Math.max(...B.width) : 0.12, dMax = B && B.depth ? Math.max(...B.depth) : 0.25;
    const hw = Math.max(0.02, wMax * 0.5 * drawn), hh = Math.max(0.03, dMax * 0.5 * drawn);   // the body's half width and half depth
    // the axis point nearest the shaft's line (two lines: the axis through the fish along (hx, 0, hz), the shaft through p along dir)
    const along = dir.x * hx + dir.z * hz, wx = px - h.x, wy = py - h.y, wz = pz - h.z;
    const den = 1 - along * along, wa = wx * hx + wz * hz, wd = wx * dir.x + wy * dir.y + wz * dir.z;
    const sc = den > 1e-4 ? (wa - along * wd) / den : 0;   // metres along the axis from the centre (end on: the centre)
    // from the skin to the axis: the shaft crosses the body's oval cross-section (half width hw, half depth hh)
    const lat = dir.x * hz - dir.z * hx, cross = Math.hypot(lat / hw, dir.y / hh);
    const enter = cross > 1e-6 ? Math.min(4 * half, 1 / cross) : 4 * half;
    const s = clamp((sc - along * enter) / half, -1.5, 1.5);   // where the point goes in: -1 tail .. 1 head
    if (dir.y < -0.62) return s < -0.42 ? 'tail' : 'spine';   // from above, into the back (unless it is the tail it crosses)
    return s > 0.55 ? 'head' : s > -0.02 ? 'gill' : s > -0.42 ? 'body' : 'tail';
  }
  /** How thick the drawn body is at s (-1 tail .. 1 head), as a share of its thickest: its own outline, and a narrow tail behind it. */
  function outline(sp, s) {
    const B = sp.body; if (!B || !B.at || !B.depth) return 1;
    const T = sp.tail ? sp.tail.len ?? 0 : 0, b = (0.5 - 0.5 * s) / Math.max(0.3, 1 - T); if (b >= 1) return 0.3;
    const at = B.at, d = B.depth; let i = 0; while (i < at.length - 2 && b > at[i + 1]) i++;
    const u = clamp((b - at[i]) / Math.max(1e-6, at[i + 1] - at[i]), 0, 1); return Math.max(0.25, lerp(d[i], d[i + 1], u) / Math.max(...d));
  }
  const _t = { off: 0 };
  /** Does the shaft's path from v to w touch the fish as it is drawn: a long body with its own outline, head to tail, not a ball round its middle.
   *  extra: metres of grace round it. off: 0 through the middle of the body .. 1 at its skin. */
  function touches(h, v, w, extra = 0) {
    const sp = h.pop.sp ?? h.species, B = sp.body, abx = w.x - v.x, aby = w.y - v.y, abz = w.z - v.z, l2 = abx * abx + aby * aby + abz * abz || 1e-9;
    if (!B || !B.width || !B.depth) { const u = clamp(((h.x - v.x) * abx + (h.y - v.y) * aby + (h.z - v.z) * abz) / l2, 0, 1); const d = Math.hypot(h.x - v.x - abx * u, h.y - v.y - aby * u, h.z - v.z - abz * u); const U = Math.max(0, ((h.x - v.x) * abx + (h.y - v.y) * aby + (h.z - v.z) * abz) / l2); _t.off = Math.min(1, Math.hypot(h.x - v.x - abx * U, h.y - v.y - aby * U, h.z - v.z - abz * U) / Math.max(0.05, h.radius)); return d <= h.radius + extra; }
    const yaw = h.pop.yaw ? h.pop.yaw[h.index] : Math.atan2(h.vx, h.vz), hx = Math.sin(yaw), hz = Math.cos(yaw), drawn = Math.max(0.1, h.length * (sp.show ?? 1)), half = drawn * 0.5;
    const hw = Math.max(0.02, Math.max(...B.width) * 0.5 * drawn), hh = Math.max(0.03, Math.max(...B.depth) * 0.5 * drawn);
    // where the two lines come nearest, and ten more places along the body for a path that stops short or runs along it
    const L = Math.sqrt(l2), ax = abx / L, ay = aby / L, az = abz / L, b = ax * hx + az * hz, den = 1 - b * b, wx = v.x - h.x, wy = v.y - h.y, wz = v.z - h.z;
    const near = den > 1e-4 ? clamp((wx * hx + wz * hz - b * (wx * ax + wy * ay + wz * az)) / den / half, -1, 1) : 0;
    let best = 1e9, off = 9;
    for (let i = 0; i <= 11; i++) {
      const s = i === 11 ? near : i / 5 - 1, qx = h.x + hx * s * half, qz = h.z + hz * s * half, raw = ((qx - v.x) * abx + (h.y - v.y) * aby + (qz - v.z) * abz) / l2, u = clamp(raw, 0, 1);
      const dx = v.x + abx * u - qx, dy = v.y + aby * u - h.y, dz = v.z + abz * u - qz, d = Math.hypot(dx, dy, dz), al = dx * hx + dz * hz, lat = Math.hypot(dx * hz - dz * hx, al), k = outline(sp, s);
      const r = d > 1e-6 ? k / Math.hypot(lat / d / hw, dy / d / hh) : k * hw;
      if (d - r < best) best = d - r;
      // how near the middle it goes: along the shaft's whole line, not just this frame's piece of it, which often ends at the skin
      let o = d / r;
      if (raw > 1) { const ex = v.x + abx * raw - qx, ey = v.y + aby * raw - h.y, ez = v.z + abz * raw - qz, e = Math.hypot(ex, ey, ez); o = e > 1e-6 ? e / (k / Math.hypot(Math.hypot(ex * hz - ez * hx, ex * hx + ez * hz) / e / hw, ey / e / hh)) : 0; }
      if (o < off) off = o;
    }
    _t.off = Math.min(1, off); return best <= extra;
  }
  /**
   * What a hit does. No dice: it follows from where the point went in, how near the middle of the body, how much way the shaft still had,
   * the size of the fish and the point on the shaft.
   *   place: placement(); power 0..1: the shot as it left; opts: { off 0 (dead centre) .. 1 (the skin), way 0..1 (speed left at the fish), gear, tip, float }
   * grip is how well it holds, need what this fish asks for. The fight wears the grip: last is how much of that it can stand (spear fight()).
   * Returns { place, hold, stoned, fight, tearAt (fight left when it tears if the line is tight all the way, -1 never), big, ratio, grip, last, text ... }.
   */
  function rollShot(h, place, power, opts = {}) {
    const g = opts.gear ?? K.gear, tip = opts.tip ?? K.tip, float = opts.float ?? !!data().float, kg = h.weight, off = opts.off ?? 0.3, pen = power * (opts.way ?? 1);
    const small = kg < 1.5, big = kg >= g.big, ratio = kg / g.big;
    const stoned = (place === 'head' || place === 'spine') && off < (big ? 0.42 : 0.8) && pen >= (big ? 0.6 : 0.3);   // through the head or the spine, square on: it does not fight at all
    let grip = GRIP[place] * (1 - 0.45 * off * off) * clamp(0.5 + 0.75 * pen, 0, 1), need = small ? 0.2 : big ? (ratio < 1.4 ? 0.3 + 0.42 * (ratio - 1) : 0.42 + 0.12 * clamp(ratio - 1, 0, 3)) : 0.36;   // (just over the gear's weight a sound hit still outlasts the fight)
    if (tip === 'paralyser') { if (small) need = 0.05; else if (kg > 4) need += 0.24; }   // three prongs: they hold any small fish, and rip out of a heavy one
    else if (tip === 'slip' && kg >= 4) { grip = 0.35 + 0.65 * grip; need -= 0.1; }      // it toggles behind the skin wherever it went in
    const hold = stoned || grip >= need, last = stoned ? 9 : 0.32 + 1.5 * (grip - need);
    return { place, hold, stoned, fight: big && hold && !stoned, tearAt: big && hold && !stoned && last < WEAR_ALL ? clamp(1 - last / WEAR_ALL, 0.04, 0.9) : -1, big, ratio, float, grip, need, last, off,
      monster: ratio >= 2.5 && !float, text: stoned ? PLACE_TEXT[place] + '. Stone dead.' : PLACE_TEXT[place] + (hold ? '.' : ': it will not hold.') };
  }

  const kit = {
    GEAR, TIPS, K, snd, craft: true,   // craft: false switches the wariness and stillness behaviour off (tests compare with it)
    get gear() { return K.gear; }, get tip() { return K.tip; }, get bands() { return K.bands; },
    get hide() { return K.hide; }, get lost() { return K.lost; }, get fighting() { return K.fight.on; }, counts: K.counts,
    set rng(f) { rng = f ?? Math.random; }, wariness, pressureAt, addPressure, placement, rollShot, touches, outline, get offCentre() { return _t.off; }, data, sandPuff,
    /** 0..1 strength of a shot released now. */
    power(charge) {
      const g = K.gear;
      if (g.mode === 'gun') return clamp(K.bands / g.bands, 0, 1);
      return g.minPower + (1 - g.minPower) * charge;
    },
    /** How long the draw (or, for a gun, steadying the aim) takes, s. */
    get chargeTime() { return K.gear.charge; },
    get shaftSpeed() { return K.tip === 'slip' ? 0.93 : 1; },
    ready(t, press) {
      if (K.lost) { if (press) player.say(`Your spear lies on the seabed ${Math.round(K.lostDist)} m away. Swim to it, or take a spare from the boat.`, t); return false; }
      if (K.gear.mode === 'gun' && K.bands < 1) { if (press) player.say(K.gear.id === 'pneu' ? 'Still loading the gun.' : 'No band loaded yet.', t); return false; }
      return true;
    },
    rockEntry,
    pad(h, aimed) { if (K.hiders.length && covered(h)) return -h.radius - 1; return (aimed ? 0.3 : 0.12) + (K.tip === 'paralyser' && h.length < 0.45 ? 0.14 : 0); },
    /** Metres of grace round the drawn body: a little for the fish that is aimed at, next to none for one that swims into the way. */
    grace(h, aimed) { if (K.hiders.length && covered(h)) return -99; return (aimed ? 0.1 : 0.03) + (K.tip === 'paralyser' ? 0.12 : 0); },
    /** What a shot at this fish along dir would be (for the aim ring). at: the point it is aimed at (the middle of the fish without it). */
    preview(h, dir, at = h) { return placement(h, dir, at.x, at.y, at.z); },
    /** Hauling speed factor on the way back (a gun reels, a heavy fish is slow). */
    haul(S) { return K.gear.haul / (1 + (S.hit ? S.hit.weight / 14 : 0)); },

    onThrow(S, lock, lockDist, t) {
      K.counts.throws++; K.hide = Math.min(K.hide, 0.35); K.huntT = 1;
      const p = S.power = kit.power(S.charge ?? 1); snd.release(K.gear, p);
      if (K.gear.mode === 'gun') { K.bands = 0; K.bandT = 0; }
      if (S.inWater) bubbles(K.gear.id === 'pneu' ? 8 : 3, S.pos.x + S.dir.x * 0.6, S.pos.y + S.dir.y * 0.6, S.pos.z + S.dir.z * 0.6, 0.15);
      // An alert fish far away sees the shaft coming and jinks. Close, calm fish do not have the time.
      if (lock && lock.pop.gone[lock.index] <= 0) {
        const sp = lock.species, far = clamp((lockDist - 0.45 * S.range) / (0.55 * S.range + 0.01), 0, 1);
        const alert = clamp(0.2 + 0.12 * (wariness(sp) - 3.6) + 0.45 * clamp(K.fastT, 0, 1) + 0.12 * K.press - 0.5 * K.hide, 0, 1);
        const m = 4.2 * alert * far * (0.75 + 0.5 * ((lock.index * 0.618) % 1));   // (each fish its own nerve, the same every time)
        if (m > 0.5) {
          const k = lock.index * 3, V = lock.pop.v, side = (V[k] * -S.dir.z + V[k + 2] * S.dir.x) >= 0 ? 1 : -1;
          push(lock, -S.dir.z * side, 0.3 * ((lock.index * 0.381) % 1) - 0.15, S.dir.x * side, m); K.counts.dodges++;
        }
      }
    },
    /** A fish is hit. Returns the shot (see rollShot); player.js keeps it on the spear state. */
    onHit(S, h, t) {
      _a.copy(S.pos).addScaledVector(S.dir, TIP); nearMiss(S, _a.x, _a.y, _a.z); K.hiders.length = 0;
      const place = placement(h, S.dir, _a.x, _a.y, _a.z), shot = rollShot(h, place, S.power ?? 1, { off: S.off, way: S.way });
      K.shot = shot; K.counts.hits++;
      snd.thunk(h.weight, shot.stoned ? 1 : shot.hold ? 0 : -1); addPressure(h.x, h.z, 1);
      if (shot.fight) {
        const F = K.fight; F.on = true; F.t = 0; F.stam = 1; F.T = clamp(4 + 1.6 * Math.sqrt(h.weight), 5, 20); F.taut = 0; F.tautT = 0; F.kg = h.weight;
        F.name = String(h.species.name).toLowerCase(); F.float = shot.float; F.pay = 0; F.said = 0; F.wear = 0; F.wob = (h.index * 1.7) % 6;
        const dx = h.x - player.position.x, dz = h.z - player.position.z, d = Math.hypot(dx, dz) || 1; F.fx = dx / d; F.fz = dz / d;
        K.counts.fights++;
        player.say(shot.float ? `${shot.text.replace(/\.$/, '')}: a big ${F.name}. It runs with the float. Let it tire.` : `${shot.text.replace(/\.$/, '')}: a big ${F.name}. Hold on.`, t);
      } else if (h.weight >= 1.5 || !shot.hold) player.say(shot.text, t);
      return shot;
    },
    onMiss(S, stuck, x, y, z, t) {
      nearMiss(S, x, y, z); K.hiders.length = 0;
      if (stuck) { snd.sand(); if (y < -0.3) sandPuff(x, y, z, 12, 0.35); }
      addPressure(x, z, 0.35);
    },
    /** The fish came off (a bad hold, or it tore free in the fight). */
    onTear(S, h, t, inFight) {
      K.counts.tears++; K.fight.on = false; snd.tear();
      const name = String(h.species.name).toLowerCase(), pl = K.shot ? K.shot.place : 'body';
      player.say(inFight ? `The ${name} tore free.${K.shot && !K.shot.float && h.weight > 8 ? ' A float line would have let it run.' : ''}`
        : pl === 'tail' ? `Tail shot: the ${name} tore free. Shoot from the side, behind the gills.` : `The ${name} tore off the point.`, t);
    },
    onLand(h, where, t, wasBest) {
      K.fight.on = false;
      if (!where) return;
      K.counts.landed++;
      if (wasBest != null && h.weight > wasBest + 1e-6) { snd.best(); showBest(h, wasBest); }
    },
    onLost(S, t) {
      K.counts.lost++; K.lost = true; K.fight.on = false; snd.tear();
      player.say('The fish ripped the spear out of your hand. It will drop it on the seabed: follow the glint.', t);
    },
    onRecover(t, spare) { K.lost = false; beacon.visible = false; snd.click(); player.say(spare ? 'You take a spare spear from the boat.' : 'Spear recovered.', t); },
    onReturned() { if (K.gear.mode === 'gun') { K.bands = 0; K.bandT = 0; } K.fight.on = false; },

    /**
     * A big fish on the line: moves S.pos (the grip of the shaft in the fish), pulls the diver when the line is taut,
     * runs the float. Returns 'fight', 'land' (tired: haul it in), 'tear' or 'lost' (the spear went with it).
     */
    fight(dt, t, S, hand, velocity) {
      const F = K.fight, shot = K.shot, g = K.gear, E = spearEase();   // E: the easier-fights helper (all 1 with it off)
      if (!F.on || !shot) return 'land';
      F.t += dt;
      const vr = clamp(1.4 + 0.95 * Math.cbrt(F.kg), 2.2, 6.5) * (0.35 + 0.65 * Math.sqrt(Math.max(0, F.stam)));
      // it runs away from you, weaving, and heads for the bottom
      const dx = S.pos.x - hand.x, dz = S.pos.z - hand.z, dh = Math.hypot(dx, dz) || 1;
      const wob = Math.sin(t * 1.7 + F.wob) * 0.9, ax = dx / dh, az = dz / dh;
      let rx = ax + -az * wob, rz = az + ax * wob; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      F.fx += (rx - F.fx) * Math.min(1, dt * 3); F.fz += (rz - F.fz) * Math.min(1, dt * 3);
      const gy = world.groundAt(S.pos.x, S.pos.z) + 0.6, ty = Math.max(gy, Math.min(-1.2, S.pos.y - 2));
      S.pos.x += F.fx * vr * dt; S.pos.z += F.fz * vr * dt; S.pos.y += clamp(ty - S.pos.y, -1, 1) * vr * 0.4 * dt;
      S.pos.y = clamp(S.pos.y, Math.min(gy, -0.8), -0.8);
      // the line
      _a.copy(S.pos).sub(hand); const d = _a.length() || 1, L = g.line; let taut = 0;
      if (F.float) {
        F.pay = Math.max(F.pay, d);
        if (d > L + 24) { S.pos.copy(hand).addScaledVector(_a, (L + 24) / d); taut = 1; }   // the float is all the drag it gets
        else taut = clamp((d - L) / 24, 0, 1) * 0.5;
      } else if (d > L) {
        taut = 1; S.pos.copy(hand).addScaledVector(_a, L / d);
        const pull = Math.min(3.8, vr * 0.85) * (F.kg > 30 ? 1.2 : 1) * E.tow, k = Math.min(1, dt * 3.5);   // it tows you
        velocity.x += (_a.x / d * pull - velocity.x) * k; velocity.z += (_a.z / d * pull - velocity.z) * k;
      }
      F.taut += (taut - F.taut) * Math.min(1, dt * 6);
      if (taut >= 1) F.tautT += dt;
      F.zipT -= dt; if (taut > 0.3 && F.zipT <= 0) { F.zipT = 0.22 + 0.2 * rng(); snd.zip(taut); }
      F.stam -= dt / F.T * (F.float ? 1.2 : 1) * (1 + 0.7 * taut) * E.drain;
      S.dir.copy(_a).divideScalar(d);
      if (!F.float && taut >= 1 && F.said === 0 && F.tautT > 0.4) { F.said = 1; player.say(`The ${F.name} is towing you. Hold on until it tires.`, t); }
      if (shot.monster && F.tautT > 2.2 * E.hold) { F.on = false; return 'lost'; }
      // a tight line works the point loose; swimming with the fish, or a float, spares it (E.tear: the helper)
      F.wear += dt / F.T * E.drain * (0.3 + 1.2 * taut) * E.tear;
      if (shot.last < 9 && F.wear >= shot.last) { F.on = false; return 'tear'; }
      if (F.stam <= 0) { F.on = false; player.say(`The ${F.name} is spent. Hauling it in.`, t); return 'land'; }
      return 'fight';
    },

    /**
     * Where the gun sits. hand: the grip (world); dir: the barrel's axis (world, unit); show: draw it.
     * recoil 0..1 kicks it back and the muzzle up; slide (m) holds a home shaft that far out of the muzzle (sliding back
     * in after the reel-in); seated: the shaft is home, so the spear mesh is put in the gun (the caller shows it).
     * Also refreshes kit.muzzle (world) and kit.loadHand / kit.loadHandOn (where the free hand works the load).
     */
    placeGun(hand, dir, show, recoil = 0, slide = 0, seated = false) {
      const on = show && K.gear.mode === 'gun' && !K.lost;
      gun.visible = on; kit.loadHandOn = false; if (!on) return;
      const pneu = K.gear.id === 'pneu', G = pneu ? GUN_GEO.pneu : GUN_GEO.gun, nb = pneu ? 0 : K.gear.bands;
      gunBasis(dir, gun.quaternion);
      if (recoil > 0) gun.quaternion.multiply(_q.setFromAxisAngle(_x, -0.16 * recoil));
      gun.position.copy(hand).addScaledVector(dir, -0.07 * recoil);
      // loading: the band that is going on, or the one push of the pneumatic's shaft
      const ph = K.loading ? clamp(K.bandT / K.gear.bandTime, 0, 1) : 0;
      if (pneu && K.bands < 1) slide += 0.5 * (1 - sstep(clamp((ph - 0.25) / 0.6, 0, 1)));   // the shaft rests half out until it is pushed home
      if (seated && spear) {
        spear.quaternion.copy(gun.quaternion);
        spear.position.copy(_a.set(0, G.track, G.seat + slide).applyQuaternion(gun.quaternion).add(gun.position));
        if (pneu && K.loading && K.bands < 1 && ph < 0.88) { kit.loadHandOn = true; kit.loadHand.copy(spear.position).addScaledVector(dir, TIP + 0.12); }   // a palm on the point
      }
      kit.muzzle.copy(_a.set(0, G.track, G.muzzle).applyQuaternion(gun.quaternion).add(gun.position));
      for (let i = 0; i < 3; i++) {
        const B = bands[i]; B.a.visible = B.b.visible = B.w.visible = i < nb; if (i >= nb) continue;
        // where the wishbone is: in its notch, hanging slack under the muzzle, or on its way back to the notch
        const nz = G.notch[i] + (seated ? slide : 0), hang = _b.set((i - 1) * 0.012, 0.045 - 0.022 * i, G.muzzle - 0.05 - 0.02 * i);
        if (seated && i < K.bands) B.at.set(0, G.notchY, nz);
        else if (seated && i === K.bands && K.loading && ph > 0.18) {
          const u = clamp((ph - 0.18) / 0.62, 0, 1), up = sstep(clamp(u / 0.25, 0, 1)), back = sstep(clamp((u - 0.2) / 0.8, 0, 1));
          B.at.copy(hang).lerp(_s.set(0, G.notchY + 0.02, G.muzzle - 0.02), up); B.at.z += (nz - B.at.z) * back; B.at.y += (G.notchY - B.at.y) * back;
          if (ph < 0.86) { kit.loadHandOn = true; kit.loadHand.copy(B.at).applyQuaternion(gun.quaternion).add(gun.position); }
        } else {
          B.at.copy(hang);
          if (seated && i === K.bands && K.loading) { kit.loadHandOn = true; kit.loadHand.copy(hang).applyQuaternion(gun.quaternion).add(gun.position); }   // reaching for it
        }
        B.w.position.copy(B.at); B.w.rotation.x = B.at.y > 0.09 ? 0 : 1.2;
        strand(B.a, -0.026, G, B.at); strand(B.b, 0.026, G, B.at);
      }
    },
    muzzle: new THREE.Vector3(), loadHand: new THREE.Vector3(), loadHandOn: false,
    /** The origin moved (origin.js; player.shift calls it): the gun, the float and its line, the beacon, the sand, the last
     *  hand place (the speed), the hiding fish's targets and the stringer, by (-dx, -dz). */
    shift(dx, dz) {
      shiftObjects(dx, dz, gun, floatBuoy, floatLine, beacon);
      shiftArray(sand.p, dx, dz); sandGeo.attributes.position.needsUpdate = true;
      K.lx -= dx; K.lz -= dz;
      for (const R of K.hiders) { R.tx -= dx; R.tz -= dz; }
      shiftXZ(dx, dz, kit.muzzle, kit.loadHand);
      for (const m of stringer.meshes.values()) shiftInstances(m, dx, dz);
    },
    /** Where a home shaft's grip point is for a gun held at `hand` along `dir` (world). */
    seatFor(hand, dir, out, slide = 0) {
      const G = K.gear.id === 'pneu' ? GUN_GEO.pneu : GUN_GEO.gun;
      gunBasis(dir, _q2);
      return out.set(0, G.track, G.seat + slide).applyQuaternion(_q2).add(hand);
    },
    /** 0..1 through loading the next band (or the pneumatic's push), -1 while not loading. */
    get loadPhase() { return K.loading ? clamp(K.bandT / K.gear.bandTime, 0, 1) : -1; },
    /** A lost spear: lies at S.pos on the seabed. True when the diver has reached it. */
    lostUpdate(S, hand, t) {
      const gy = world.groundAt(S.pos.x, S.pos.z) + 0.08;
      if (S.pos.y > gy) S.pos.y = Math.max(gy, S.pos.y - 0.05); else S.pos.y = gy;
      K.lostDist = Math.hypot(S.pos.x - hand.x, S.pos.y - hand.y, S.pos.z - hand.z);
      beacon.visible = true; beacon.position.set(S.pos.x, S.pos.y + 0.5, S.pos.z); beacon.quaternion.copy(camera.quaternion);
      beacon.scale.setScalar(clamp(K.lostDist / 9, 0.7, 4) * (1 + 0.15 * Math.sin(t * 5)));
      return K.lostDist < 1.9;
    },

    update(dt, t, input) {
      const pos = player.position, mode = player.mode, wet = mode === 'dive' && pos.y < -0.45, spearOn = player.tool === 'spear';
      if (state && level() !== K.lvl) refreshGear();
      // how fast the diver really moves (the swim code keeps its vertical speed to itself)
      if (K.has && dt > 0) { const v = Math.hypot(pos.x - K.lx, pos.y - K.ly, pos.z - K.lz) / dt; if (v < 20) K.speed += (v - K.speed) * Math.min(1, dt * 5); }
      K.lx = pos.x; K.ly = pos.y; K.lz = pos.z; K.has = true;
      K.fastT = clamp(K.fastT + (K.speed > 2.8 ? dt * 1.5 : -dt * 0.4), 0, 1.5);
      // gun: bands go on one at a time while the shaft is home and you are not aiming
      const g = K.gear, S = player.debug.spear;
      K.loading = g.mode === 'gun' && K.bands < g.bands && S.state === 'hand' && !player.reloading && !K.lost && !(player.charge > 0) && mode !== 'helm';
      if (K.loading) {
        if (K.bandT === 0 && g.id === 'pneu' && spearOn) snd.pump();
        K.bandT += dt;
        if (K.bandT >= g.bandTime) { K.bandT = 0; K.bands++; if (spearOn) (g.id === 'pneu' ? snd.click() : snd.band(K.bands)); }
      }
      // the draw creaks as it tightens
      const c = player.charge;
      if (c > 0 && g.mode === 'throw') { const a = Math.floor(K.wasCharge * 5), b = Math.floor(c * 5); if (b > a) snd.creak(c); }
      K.wasCharge = c;
      // stillness: lie still near the bottom and the fish forget you
      const gy = wet ? world.groundAt(pos.x, pos.z) : 0, onBottom = wet && pos.y - gy < 2.2;
      const still = wet && K.speed < 0.45;
      K.hide = clamp(K.hide + (still ? dt / (onBottom ? 3 : 7) : K.speed > 1.2 ? -dt / 0.6 : -dt / 2.5), 0, onBottom ? 1 : 0.5);
      if (K.huntT > 0) K.huntT -= dt / 120;   // two quiet minutes and the reef relaxes again
      if (K.lureT > 0) K.lureT -= dt; if (K.scratchCool > 0) K.scratchCool -= dt; K.noise = Math.max(0, K.noise - dt / 9);
      if ((K.pressT -= dt) <= 0) { K.pressT = 2; K.press = pressureAt(pos.x, pos.z); }
      if (wet && input && input.pressed && held(input.pressed, 'sailGroup') && spearOn) scratch(t);
      if (!wet && K.hiders.length) K.hiders.length = 0;
      if (wet && kit.craft && (K.scanT -= dt) <= 0) { K.scanT = 0.2; herd(t); }
      if (K.hide > 0.6 && !K.saidStill && wet && spearOn) { K.saidStill = true; player.say('Lying still. The fish forget you and come closer.', t); }
      if (K.press > 3.5 && wet && spearOn && t - K.saidWary > 240) { K.saidWary = t; player.say('The fish here have been hunted hard and keep their distance. Give this place a few days.', t); }
      updateSand(dt); updateStringer(dt, t); updateFloat(t, S); updateHud(dt, t, wet, spearOn, S);
      if (!K.lost && beacon.visible) beacon.visible = false;
    },

    connect({ market } = {}) {
      if (market && market.addTab) market.addTab({ id: 'spear', label: 'Spear gear', render: renderShop, act: actShop });
      return kit;
    },
    debug: { K, covered: (h) => covered(h), coverFor, gun, bandGun, pneuGun, bands, floatBuoy, sandPts, get stringer() { return stringer; }, get hud() { return hud; }, get best() { return best; } },
  };
  // the gun's orientation: barrel along dir, kept upright (no roll), whichever way it points
  const _gx = new THREE.Vector3(), _gy = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _up = new THREE.Vector3(0, 1, 0), _q2 = new THREE.Quaternion();
  function gunBasis(dir, out) {
    _gx.crossVectors(_up, dir); if (_gx.lengthSq() < 1e-6) _gx.set(1, 0, 0); _gx.normalize();
    _gy.crossVectors(dir, _gx);
    _m.makeBasis(_gx, _gy, dir); return out.setFromRotationMatrix(_m);
  }
  // one rubber strand from the muzzle (side x) to the wishbone at `to` (gun space)
  function strand(mesh, x, G, to) {
    mesh.position.set(x, G.notchY - 0.035, G.muzzle);
    _c.copy(to).sub(mesh.position); const len = Math.max(0.01, _c.length());
    mesh.quaternion.setFromUnitVectors(_z, _c.divideScalar(len)); mesh.scale.set(1, 1, len);
  }
  const _c = new THREE.Vector3();
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

  // ---------------- hunting craft ----------------
  /** Five times a second: fish near a moving diver keep their distance; fish near a still one drift in. */
  function herd(t) {
    const pos = player.position, v = K.speed, fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    const hits = life.fishNear(pos.x, pos.y, pos.z, K.lureT > 0 ? 20 : 15, FAM), n = Math.min(hits.length, 70);
    const pk = 1 + 0.22 * Math.min(K.press, 6), pace = v < 0.45 ? 0 : v < 1.4 ? 0.5 : v < 2.05 ? 0.72 : v < 2.8 ? 1 : 1.5;   // drifting, easing along (tap W), swimming, sprinting
    const lure = K.lureT > 0 ? 1 : 0, spooked = K.noise > 1, hunt = 0.72 + 0.28 * clamp(K.huntT, 0, 1);   // a diver who has not thrown yet is just a visitor
    for (let i = 0; i < n; i++) {
      const h = hits[i], d = h.dist; if (d < 0.3) continue;
      const w = wariness(h.species), ux = (h.x - pos.x) / d, uy = (h.y - pos.y) / d, uz = (h.z - pos.z) / d;
      if (duck(h, w, d, ux, uz, fx, fz, v, t, pace, spooked)) continue;   // behind a rock: its own rules (see cover)
      if (pace > 0 || spooked) {
        const yaw = h.pop.yaw[h.index], behind = ux * Math.sin(yaw) + uz * Math.cos(yaw) > 0.5;   // it faces away from us
        let r = w * pk * hunt * (spooked ? 1.5 : pace) * (behind ? 0.6 : 1) * (uy > 0.25 ? 0.75 : 1);
        if (ux * fx + uz * fz < 0.2) r *= 0.7;                // we are not heading its way
        if (d < r && r > 3) push(h, ux, uy, uz, 1 + 3.4 * (1 - d / r));   // it keeps ahead of you: closing the gap takes patience, not speed
      } else if (K.hide > 0.3 || lure) {
        const cur = clamp(1.35 - w / 6.5, 0.3, 1) / (1 + 0.3 * K.press), near = 1.7 + h.radius + (1 - K.hide) * 1.5;
        if (d > near && d < (lure ? 20 : 13)) push(h, -ux, -uy, -uz, (0.35 + 0.7 * cur) * Math.max(K.hide, lure * 0.8) * (lure ? 1.4 : 1));
        else if (d < near - 0.5) push(h, ux, uy, uz, 0.25);
      }
    }
  }
  const FAM = { families: ['bony'] };

  // ---------------- cover: wary fish duck behind coral heads ----------------
  // A fish that is wary (wariness >= HIDE_W), not huge, and near a coral head, and that the diver is closing on (heading
  // its way, moving or drawing a shot, within HIDE_R), swims behind the head: the point on the far side of it from the
  // diver. It holds there, and every few seconds slides out to the head's edge to peek. Each scan the far side is worked out
  // again from where the diver is, so it follows the diver round the head (at its own pace: a slow circle outflanks it only
  // if you are patient and a fast one scares it off). A shot whose line crosses the head cannot reach it (covered()); a
  // fish peeking is in the open. Close (< HIDE_NEAR), sprinting or a shot taken: it bolts like any other fish.
  // Cover = world.reefAnchors.heads (the home reef) and the heads of every coral site that is loaded (corals.js).
  const HIDE_W = 3.8, HIDE_R = 9.5, HIDE_NEAR = 2.0, HIDE_REACH = 5.5, HIDE_KEEP = 14, HIDE_HOLD = 2.8, PEEK = 2.2;   // (HIDE_HOLD: not HOLD, which is the hold chances above)
  let coverHook = null;
  kit.coverSource = (fn) => { coverHook = typeof fn === 'function' ? fn : null; };   // fn() -> sites [{ state, anchors: { heads } }] (default: window.__tw.corals.sites)
  /** The nearest coral head (anchor { x, y, z, r }) the fish at (x, y, z) could hide behind, or null. No allocation. */
  function coverFor(x, y, z) {
    let best = null, bd = HIDE_REACH;
    const look = (heads) => {
      if (!heads) return;
      for (let i = 0; i < heads.length; i++) {
        const c = heads[i]; if (!(c.r >= 0.7)) continue;
        const d = Math.hypot(c.x - x, c.z - z) - c.r;
        if (d < bd && d > -c.r * 0.6 && y < c.y + 1 && y > c.y - c.r * 2.4 - 1) { bd = d; best = c; }
      }
    };
    look(world.reefAnchors && world.reefAnchors.heads);
    const sites = coverHook ? coverHook() : globalThis.__tw && globalThis.__tw.corals && globalThis.__tw.corals.sites;
    if (sites) for (let i = 0; i < sites.length; i++) { const s = sites[i]; if (s.state === 'in' && s.anchors) look(s.anchors.heads); }
    return best;
  }
  // Rock stops the shaft: the same heads that hide a fish (and the home reef's 3D colliders) also stop the spear on screen.
  const _rp = { x: 0, y: 0, z: 0 };
  /**
   * The first point where the tip's path a -> b enters rock: a coral head (the sphere covered() uses) or a reef collider
   * (world.reefCollide). Returns the fraction 0..1 along the path, or -1 for clear water. No allocation.
   */
  function rockEntry(ax, ay, az, bx, by, bz) {
    let best = 2;
    const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz;
    const look = (heads) => {
      if (!heads) return;
      for (let i = 0; i < heads.length; i++) {
        const c = heads[i]; if (!(c.r >= 0.7)) continue;
        const cx = c.x, cy = c.y - c.r * 0.5, cz = c.z, R = c.r * 0.95;
        if (Math.abs(cx - ax) > R + Math.abs(dx) + 0.1 || Math.abs(cz - az) > R + Math.abs(dz) + 0.1) continue;
        const fx = ax - cx, fy = ay - cy, fz = az - cz, B = fx * dx + fy * dy + fz * dz, Cc = fx * fx + fy * fy + fz * fz - R * R;
        if (Cc <= 0) { best = 0; continue; }                 // already inside
        if (l2 < 1e-12) continue;
        const disc = B * B - l2 * Cc; if (disc < 0) continue;
        const u = (-B - Math.sqrt(disc)) / l2; if (u >= 0 && u <= 1 && u < best) best = u;
      }
    };
    look(world.reefAnchors && world.reefAnchors.heads);
    const sites = coverHook ? coverHook() : globalThis.__tw && globalThis.__tw.corals && globalThis.__tw.corals.sites;
    if (sites) for (let i = 0; i < sites.length; i++) { const q = sites[i]; if (q.state === 'in' && q.anchors) look(q.anchors.heads); }
    if (world.reefCollide) for (let k = 1; k <= 4; k++) {   // the reef's arch, ledges and overhangs: probe along the path
      const u = k / 4; if (u >= best) break;
      _rp.x = ax + dx * u; _rp.y = ay + dy * u; _rp.z = az + dz * u;
      if (world.reefCollide(_rp, 0.02)) { best = u; break; }
    }
    return best <= 1 ? best : -1;
  }
  function hiderOf(h) { const H = K.hiders; for (let i = 0; i < H.length; i++) if (H[i].pop === h.pop && H[i].index === h.index) return H[i]; return null; }
  /** Called for each nearby fish by herd(). True when the fish is hiding (or ducking), so the plain keep-away push is skipped. */
  function duck(h, w, d, ux, uz, fx, fz, v, t, pace, spooked) {
    let R = hiderOf(h);
    if (!R) {
      if (w < HIDE_W || h.length > 1.1 || d > HIDE_R || d < HIDE_NEAR + 0.6 || K.hiders.length >= 16 || player.tool !== 'spear') return false;
      const stalked = ux * fx + uz * fz > 0.45 && (v > 0.4 || player.charge > 0) && !spooked && pace < 1.5;
      if (!stalked) return false;
      const c = coverFor(h.x, h.y, h.z); if (!c) return false;
      // (a fish already on the far side of its head from us just stays: the target is computed below either way)
      R = { pop: h.pop, index: h.index, c, state: 'duck', t0: t, until: t + HIDE_KEEP, peek: 0, tx: 0, ty: 0, tz: 0 };
      K.hiders.push(R); K.counts.hides++;
      if (!K.saidHide) { K.saidHide = true; player.say('The fish slips behind the rock. Work round it slowly and wait for it to peek out.', t); }
    } else if (t > R.until || d > HIDE_R + 3 || d < HIDE_NEAR || pace >= 1.5 || spooked || Math.hypot(h.x - R.c.x, h.z - R.c.z) > R.c.r + HIDE_REACH + 3) {   // (or it has been driven far from its cover)
      K.hiders.splice(K.hiders.indexOf(R), 1);   // out of patience, too far, found too close or chased: it bolts the usual way
      return false;
    }
    const pos = player.position, c = R.c;
    if ((ux * fx + uz * fz > 0.45 && (v > 0.4 || player.charge > 0))) R.until = t + HIDE_KEEP;   // still being stalked
    // the far side of the head from the diver, hugging it
    let ax = c.x - pos.x, az = c.z - pos.z; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const rr = c.r + 0.45 + h.radius * 0.5, hold = R.state !== 'peek', tt = t - R.t0;
    const phT = Math.atan2(ax, az);   // the far side, seen from the head's centre
    if (R.state === 'duck' && Math.hypot(h.x - (c.x + ax * rr), h.z - (c.z + az * rr)) < 1.0) { R.state = 'hid'; R.t0 = t; }
    else if (R.state === 'hid' && tt > HIDE_HOLD * (0.8 + 0.4 * ((h.index * 0.618) % 1)) && K.speed < 1.3) { R.state = 'peek'; R.t0 = t; K.counts.peeks++; }
    else if (R.state === 'peek' && tt > PEEK) { R.state = 'hid'; R.t0 = t; }
    // where to: the far side, or (peeking) the edge of the head, nose out. A fish on the near side cannot swim through the
    // head (it would slide down the slope): it goes round, a step along a ring outside the slope at a time.
    const goal = hold ? phT : phT + ((R.index & 1) ? 1 : -1) * 0.95;
    const phF = Math.atan2(h.x - c.x, h.z - c.z), dl = Math.atan2(Math.sin(goal - phF), Math.cos(goal - phF));
    let ph = goal, rad = rr;
    if (Math.abs(dl) > 0.6) { ph = phF + Math.sign(dl) * 0.7; rad = c.r + 1.5 + h.radius; }
    const tx = c.x + Math.sin(ph) * rad, tz = c.z + Math.cos(ph) * rad;
    const gy = world.groundAt(tx, tz), ty = Math.max(gy + 0.4 + h.radius, Math.min(h.y, c.y - 0.2));
    life.hideAt(h, tx, ty, tz, 0.5);
    return true;
  }
  /** True when the shot from the throw's start to this fish crosses the coral head it hides behind (it is not peeking). */
  function covered(h) {
    const R = hiderOf(h); if (!R || R.state === 'peek') return false;
    const S = player.debug.spear, c = R.c;
    const sx = S.start.x, sy = S.start.y, sz = S.start.z, dx = h.x - sx, dy = h.y - sy, dz = h.z - sz, l2 = dx * dx + dy * dy + dz * dz;
    const cy = c.y - c.r * 0.5, u = l2 > 1e-9 ? clamp(((c.x - sx) * dx + (cy - sy) * dy + (c.z - sz) * dz) / l2, 0, 1) : 0;
    return Math.hypot(sx + dx * u - c.x, sy + dy * u - cy, sz + dz * u - c.z) < c.r * 0.95;
  }

  // ---------------- the near miss: octopus ink ----------------
  /** The spear's tip went from where it was thrown to (x, y, z) without a hit on an octopus: any octopus near the path jets off in ink. */
  function nearMiss(S, x, y, z) {
    const C = player.spearTargets; if (!C || !C.spearNearMiss || !S.start) return;
    _a.copy(S.start).addScaledVector(S.dir, TIP);
    K.counts.inks += C.spearNearMiss(_a.x, _a.y, _a.z, x, y, z, 1.7);   // (critters.js says the line about the ink itself)
  }

  /** G under water: scratch the rock or the sand. Curious fish come to look; too much of it drives them off. */
  function scratch(t) {
    if (K.scratchCool > 0) return;
    K.scratchCool = 1.6; K.noise += 0.45; K.counts.scratches++; snd.scratch();
    const p = player.position, gy = world.groundAt(p.x, p.z);
    if (p.y - gy < 2.5) sandPuff(p.x + Math.sin(player.facing) * 0.6, gy + 0.1, p.z + Math.cos(player.facing) * 0.6, 8, 0.4);
    if (K.noise > 1) { K.lureT = 0; life.scare(p.x, p.y, p.z, 12, 2.5); addPressure(p.x, p.z, 0.2); player.say('Too much noise. The fish back off.', t); }
    else { K.lureT = 5; if (K.counts.scratches <= 2) player.say('You scratch the bottom. Stay still: curious fish come to look.', t); }
  }

  // ---------------- the stringer at the hip ----------------
  const stringer = { meshes: new Map(), shown: 0, sig: '', items: [], n: 0 };
  function updateStringer(dt, t) {
    const mode = player.mode, on = (mode === 'dive' || mode === 'swim' || mode === 'walk') && player.model.visible && !!state;
    const bag = state ? state.g.bag : null;
    let sig = '';
    if (on) { let c = 0; for (let i = bag.length - 1; i >= 0 && c < 4; i--) if (bag[i].method === 'spear') { sig += bag[i].id + ','; c++; } }
    if (sig !== stringer.sig) {
      stringer.sig = sig; stringer.items.length = 0;
      for (const m of stringer.meshes.values()) { m.count = 0; m.visible = false; }
      if (on) for (let i = bag.length - 1; i >= 0 && stringer.items.length < 4; i--) { const it = bag[i]; if (it.method !== 'spear') continue; const sp = speciesById(it.speciesId); if (sp) stringer.items.push({ sp, scale: Math.min(it.length, 0.5) / sp.length }); }   // (drawn no longer than half a metre: a big fish would hide the diver)
      stringer.n = stringer.items.length;
    }
    player.stringer = stringer.n;   // for sharks.js and anyone else: how many speared fish hang at the hip
    if (!stringer.n) return;
    const water = mode !== 'walk', yaw = player.facing, rx = Math.cos(yaw), rz = -Math.sin(yaw), bx = -Math.sin(yaw), bz = -Math.cos(yaw);
    const trail = water ? clamp(K.speed / 2.5, 0, 1) : 0;
    for (const m of stringer.meshes.values()) m.count = 0;
    for (let i = 0; i < stringer.n; i++) {
      const it = stringer.items[i]; let m = stringer.meshes.get(it.sp.id);
      if (!m) { m = buildSpeciesMesh(it.sp, 4); m.castShadow = false; m.frustumCulled = false; m.name = 'stringer-' + it.sp.id; scene.add(m); stringer.meshes.set(it.sp.id, m); m.count = 0; }
      const k = m.count++, drop = 0.12 + i * 0.1 + it.sp.length * it.scale * 0.5, sway = Math.sin(t * 2.1 + i * 1.7) * 0.12;
      // hangs head up from the hip; trails behind when you swim
      _a.set(player.position.x + rx * 0.24 + bx * (0.15 + trail * drop), player.position.y + (water ? -0.05 : 0.95) - drop * (1 - trail * 0.8), player.position.z + rz * 0.24 + bz * (0.15 + trail * drop));
      _e.set(-Math.PI / 2 + trail * 1.25 + sway * 0.5, yaw + sway, i * 0.9, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_a, _q, _s.setScalar(it.scale)); m.setMatrixAt(k, _m); m.instanceMatrix.needsUpdate = true; m.visible = true;
    }
  }

  // ---------------- the float ----------------
  function updateFloat(t, S) {
    const F = K.fight, on = F.on && F.float && S.state === 'fight';
    floatBuoy.visible = floatLine.visible = on; if (!on) return;
    // the float rides the surface, dragged along above the line
    const k = clamp((F.pay - K.gear.line) / 6, 0, 1), fx = lerp(player.position.x, S.pos.x, 0.15 + 0.55 * k), fz = lerp(player.position.z, S.pos.z, 0.15 + 0.55 * k);
    const pull = F.taut * 0.35;
    floatBuoy.position.set(fx, ocean.heightAt(fx, fz, t) - pull, fz); floatBuoy.rotation.set(0, Math.atan2(S.pos.x - fx, S.pos.z - fz), 0);
    _a.copy(S.pos).sub(floatBuoy.position); const len = _a.length();
    floatLine.position.copy(floatBuoy.position); floatLine.scale.set(1, 1, Math.max(0.01, len));
    if (len > 1e-3) floatLine.quaternion.setFromUnitVectors(_z, _a.divideScalar(len));
  }

  // ---------------- HUD: one quiet line above the breath bar, and the personal-best toast ----------------
  let hud = null, best = null, bestTimer = 0;
  if (typeof document !== 'undefined') {
    const css = document.createElement('style');
    css.textContent = `.tw-spear { position: fixed; left: 50%; bottom: calc(118px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); padding: 5px 12px; border-radius: 9px;
      background: rgba(8, 30, 46, 0.72); color: #eaf7ff; font-size: 12.5px; pointer-events: none; opacity: 0; transition: opacity .25s; white-space: nowrap; z-index: 6; max-width: calc(100vw - 32px); overflow: hidden; text-overflow: ellipsis; }
      .tw-spear.show { opacity: 1; } .tw-spear b { color: #ffd27a; font-weight: 600; } .tw-spear i { font-style: normal; color: #a9cbe0; }
      .tw-best { position: fixed; left: 50%; top: calc(84px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); padding: 9px 16px; border-radius: 10px; background: rgba(46, 34, 8, 0.9);
      color: #fff3c4; font-size: 14px; pointer-events: none; opacity: 0; transition: opacity .3s, transform .3s; text-align: center; z-index: 20; max-width: calc(100vw - 64px); }
      .tw-best.show { opacity: 1; transform: translate(-50%, 0); } .tw-best b { color: #ffd27a; } .tw-best span { display: block; font-size: 12px; color: #e6d6a0; }`;
    document.head.appendChild(css);
    hud = document.createElement('div'); hud.className = 'tw-spear'; hud.setAttribute('aria-live', 'off'); document.body.appendChild(hud);
    best = document.createElement('div'); best.className = 'tw-best'; best.setAttribute('role', 'status'); document.body.appendChild(best);
  }
  const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 1 : 0)} kg`);
  function showBest(h, was) {
    if (!best) return;
    best.innerHTML = `Personal best: <b>${String(h.species.name)}</b><span>${fmtKg(h.weight)}${was > 0 ? `, up from ${fmtKg(was)}` : ', your first'}</span>`;
    best.classList.add('show'); clearTimeout(bestTimer); bestTimer = setTimeout(() => best.classList.remove('show'), 3600);
  }
  const PIPS = ['', '●', '●●', '●●●'], HOLLOW = ['', '○', '○○', '○○○'];
  function updateHud(dt, t, wet, spearOn, S) {
    if (!hud || (K.hudT -= dt) > 0) return;
    K.hudT = 0.12;
    let s = '';
    const g = K.gear, F = K.fight, inWater = player.mode === 'dive' || player.mode === 'swim';
    if (spearOn && player.mode !== 'helm') {
      if (K.lost) s = `Spear on the seabed, <b>${Math.round(K.lostDist)} m</b> away`;
      else if (F.on && S.state === 'fight') { const n = Math.ceil(clamp(F.stam, 0, 1) * 5); s = `<b>${fmtKg(F.kg)} ${F.name}</b> on the line <i>${F.float ? 'float out' : F.taut > 0.6 ? 'towing you' : 'running'}</i> ${'▮'.repeat(n)}${'▯'.repeat(5 - n)}`; }
      else if (g.mode === 'gun' && inWater && g.id !== 'pneu' && (K.bands < g.bands || player.charge > 0)) s = `Bands <b>${PIPS[K.bands]}</b>${HOLLOW[g.bands - K.bands]}`;
      else if (g.mode === 'gun' && inWater && g.id === 'pneu' && K.bands < 1) s = '<i>Loading</i>';
      else if (wet && K.hide > 0.5) s = `<i>Still</i> ${K.lureT > 0 ? '· fish are coming to look' : '· fish come closer'}`;
      else if (wet && K.lureT > 0) s = '<i>Stay still</i>';
    }
    if (s !== K.hudText) { K.hudText = s; if (s) hud.innerHTML = s; hud.classList.toggle('show', !!s); }
  }

  // ---------------- the market tab ----------------
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function gearStats(lv) {
    const g = GEAR[lv], up = state.g.upgrades, was = up.spear; up.spear = lv; const r = state.stat('spearRange'), v = state.stat('spearSpeed'); up.spear = was;
    const load = g.mode === 'gun' ? (g.bands > 1 ? `${g.bands} bands, ${g.bandTime.toFixed(1)} s each` : `${g.bandTime.toFixed(1)} s to load`) : `${g.charge.toFixed(2)} s draw`;
    return `Range <b>${r} m</b> · shaft speed <b>${Math.round(17 * v)} m/s</b> · ${load} · fights fish over <b>${g.big} kg</b>`;
  }
  function renderShop() {
    const d = data(), lv = level(), money = state.g.money;
    let h = '<p class="twm-hint top">A clean shot from the side, behind the gill plate, holds. A shot from straight behind goes in at the tail and can tear free. Lie still on the bottom and fish come to you; G scratches the bottom to make them curious.</p><div class="twm-rows">';
    for (let i = 0; i < GEAR.length; i++) {
      const g = GEAR[i], price = state.UPGRADES.spear.price[i], next = i === lv + 1, can = next && money >= price;
      h += `<div class="twm-row${i === lv ? ' best' : ''}"><div class="twm-name"><b>${esc(g.name)}</b> ${i === lv ? '<em>In use</em>' : i < lv ? '<small>owned</small>' : ''}<span>${esc(g.text)}<br>${gearStats(i)}</span></div>
        ${i <= lv ? '<div class="twm-val dim">Owned</div>' : `<div class="twm-val${can ? '' : ' dim'}">${price}<small> coins</small></div>${next ? `<button class="${can ? 'go' : ''}" data-act="gun" data-key="sg-${i}">Buy</button>` : ''}`}</div>`;
    }
    for (const id of Object.keys(TIPS)) {
      const T = TIPS[id], own = !!d.tips[id], on = d.tip === id, can = money >= T.price;
      h += `<div class="twm-row${on ? ' best' : ''}"><div class="twm-name"><b>${esc(T.name)}</b> ${on ? '<em>Fitted</em>' : '<small>spear point</small>'}<span>${esc(T.text)}</span></div>
        ${own ? (on ? '<div class="twm-val dim">Fitted</div>' : `<div class="twm-val dim">Owned</div><button class="go" data-act="fit" data-tip="${id}" data-key="st-${id}">Fit</button>`)
        : `<div class="twm-val${can ? '' : ' dim'}">${T.price}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="tip" data-tip="${id}" data-key="st-${id}">Buy</button>`}</div>`;
    }
    const canF = money >= FLOAT_PRICE;
    h += `<div class="twm-row"><div class="twm-name"><b>Float line</b> <small>for big fish</small><span>A long line to a float on the surface. A big fish runs with the float instead of towing you, tires against it and rarely tears free. Without one, a very big fish can rip the spear from your hand.</span></div>
      ${d.float ? '<div class="twm-val dim">Owned</div>' : `<div class="twm-val${canF ? '' : ' dim'}">${FLOAT_PRICE}<small> coins</small></div><button class="${canF ? 'go' : ''}" data-act="float" data-key="sf">Buy</button>`}</div>`;
    return h + '</div>';
  }
  function pay(price) {
    if (state.g.money < price) return `Not enough money: it costs ${price} coins and you have ${state.g.money}.`;
    state.addMoney(-price); return null;
  }
  function actShop(a, dset) {
    const d = data();
    if (a === 'gun') { const r = state.buyUpgrade('spear'); refreshGear(); return r.ok ? { note: `Bought: ${K.gear.name.toLowerCase()}.` } : { note: r.reason, bad: true }; }
    if (a === 'tip') { const T = TIPS[dset.tip]; if (!T || d.tips[dset.tip]) return; const e = pay(T.price); if (e) return { note: e, bad: true }; d.tips[dset.tip] = 1; d.tip = dset.tip; refreshGear(); state.save(); return { note: `Bought and fitted: ${T.name.toLowerCase()}.` }; }
    if (a === 'fit') { if (!TIPS[dset.tip] || !d.tips[dset.tip]) return; d.tip = dset.tip; refreshGear(); state.emit('change'); state.save(); return { note: `Fitted: ${TIPS[dset.tip].name.toLowerCase()}.` }; }
    if (a === 'float') { if (d.float) return; const e = pay(FLOAT_PRICE); if (e) return { note: e, bad: true }; d.float = 1; state.save(); return { note: 'Bought: float line. It is used on its own when a big fish runs.' }; }
  }
  return kit;
}
