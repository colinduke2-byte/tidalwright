// Tidewright sound wire (Phase 9): reads what the game already knows a few times a second and hands it to the music cues (cues.js
// -> music.js), the mix rules (mix.js -> music.js) and the ambient sounds (ambience.js). Only reads: it changes nothing in another
// module. index.html makes one and calls update(dt) once a frame (after music.update); without it every module plays as before.
//
//   const wire = createSoundWire(() => window.__tw);   wire.update(dt);   wire.scene / wire.memo / wire.mix   (tests)
import { newScene, newCueMemo, cueFor } from './cues.js';
import { newMixScene, duckFor } from './mix.js';
import { music } from './music.js';
import { ambience, AMB } from './ambience.js';
import { audio } from './audio.js';
import { NOW } from './oneworld.js';
import { FALLS } from './runwater.js';
import { FJORD } from './regions/north/layout.js';
import { warnDue, FESTIVALS } from './seasons-rules.js';

export const WIRE = {
  hz: 5,            // reads per second
  warnHold: 6,      // s the score stays ducked when a storm warning first sounds (mix rule 1)
  reefIn: 0.3, reefOut: 0.2,   // zones.js reef weight at the diver: on the reef above reefIn, off it below reefOut (no flicker on the edge)
  shoreR: [5, 12, 26, 55, 110],   // m: the rings it looks for the water's edge on
  homePath: 30,     // m from the garden gate: on the garden path
  homeNear: 140,    // m from the house plot: moored at home (as cues.js homeR)
};
const FEST_AT = Object.fromEntries(FESTIVALS.map((f) => [f.id, f.at]));   // festival id -> 'cliffs' (Gullhaven quay) or 'home' (Driftwood Key)

const d2 = (a, x, z) => (a && Number.isFinite(a.x) && Number.isFinite(a.z) ? Math.hypot(a.x - x, a.z - z) : 1e9);

export function createSoundWire(get = () => globalThis.__tw) {
  const s = newScene(), m = newCueMemo(), x = newMixScene();
  let acc = 0, warnT = 0, warnSeen = null, shoreA = 0, seaK = 1; const ringD = new Float32Array(16).fill(1e9);
  // How far the water's edge is from (x, z), about: four rings of sixteen bearings, two bearings a read (all of them in 1.6 s).
  function shoreDist(W, x, z) {
    if (typeof W?.groundAt !== 'function') return 1e9;
    const here = W.groundAt(x, z) > 0;
    for (let q = 0; q < 2; q++) {
      shoreA = (shoreA + 5) % 16; const a = shoreA / 16 * Math.PI * 2, c = Math.sin(a), e = Math.cos(a); let d = 1e9;
      for (const r of WIRE.shoreR) if ((W.groundAt(x + c * r, z + e * r) > 0) !== here) { d = r * 0.8; break; }
      ringD[shoreA] = d;
    }
    let d = 1e9; for (const r of ringD) if (r < d) d = r;
    return d;
  }
  function read(tw, dt) {
    const p = tw.player?.position, cam = tw.camera?.position, fx = p ? p.x : 0, fz = p ? p.z : 0;
    s.hour = typeof tw.state?.hour === 'function' ? tw.state.hour() : 12;
    s.under = !!tw.dive?.under; s.depth = tw.dive?.depth ?? 0; s.air = Number.isFinite(tw.player?.breath) ? tw.player.breath : 1;
    const rw = tw.zones?.weights?.reef ?? 0; s.onReef = s.under && rw > (s.onReef ? WIRE.reefOut : WIRE.reefIn);
    const W = tw.weather?.state; s.storm = W?.storm ?? 0; s.rain = (W?.rain ?? 0) * (1 - (W?.snow ?? 0));   // (snow falls without a sound: no drumming on the deck, the leaves or the roofs)
    s.wind = W?.wind?.speed ?? 4;
    const sn = typeof tw.seasons?.now === 'function' ? tw.seasons.now() : null, st = sn?.storm;
    // the harbour master's warning (seasons.js toasts "Storm warning" once warnDue holds), not the first sign hours before it.
    // (Without the barometer's sign: with one aboard the warning can come a little earlier than the cue.)
    s.stormWarn = !!(st && st.id && st.dt < 0 && warnDue(st.dt, false));
    // mix rule 1: the warning sounds once per storm; hold the score down for a few seconds after it
    if (s.stormWarn && warnSeen !== st.id) { warnSeen = st.id; warnT = WIRE.warnHold; }
    warnT = Math.max(0, warnT - dt);
    const fat = sn?.festival ? FEST_AT[sn.festival] : null; s.festival = fat === 'cliffs'; s.festHome = fat === 'home';
    const boat = tw.boat;
    s.aboard = tw.player?.mode === 'helm' || tw.player?.mode === 'crew';
    s.sailing = tw.player?.mode === 'helm' && boat?.anchorState === 'up' && !tw.docking?.moored && !tw.rowing?.out;
    s.speed = Math.abs(boat?.speed ?? 0);
    const L = tw.town?.layout;
    s.quayDist = L ? d2(L.centre, fx, fz) : 1e9; s.tavernDist = L?.spots?.tavern ? d2(L.spots.tavern, fx, fz) : 1e9;
    s.cold = NOW.w.north; s.quayN = s.fallD = 1e9; s.iceK = 0;   // the cold north's own sounds
    if (s.cold > 0) {
      s.quayN = d2(FJORD.town, fx, fz); for (const f of FALLS) { const d = d2(f, fx, fz); if (d < s.fallD) s.fallD = d; }
      const [i0, i1] = AMB.ice.r; s.iceK = Math.min(1, Math.max(0, (i1 - d2(FJORD.iceFront, fx, fz)) / (i1 - i0)));
    }
    { const h = tw.world?.fire, b = tw.state?.g?.activities?.fire; s.fireD = Math.min(d2(h, fx, fz), d2(b, fx, fz)); }   // the camp's fire, and one lit on a beach
    let rd = 1e9; for (const r of tw.ruins?.sites ?? []) { const d = d2(r, fx, fz); if (d < rd) rd = d; }
    s.ruinsDist = rd; s.reading = !!tw.story?.cardOpen;   // an inscription's page (story.js) is showing
    const F = tw.fishing?.debug; s.fishFight = F?.state === 'fight'; s.fishRun = !!F?.fishRun; s.fishPull = F?.tension ?? 0; s.fishTired = (F?.stamina ?? 1) < 0.3;
    const H = tw.home; s.homeDist = 1e9; s.mooredHome = false; s.homePath = false;
    if (H?.claimed) {
      const pl = typeof H.plot === 'function' ? H.plot('house') : null; s.homeDist = d2(pl, fx, fz);
      s.mooredHome = !!tw.docking?.moored && s.homeDist < WIRE.homeNear;
      const gate = typeof H.spot === 'function' ? H.spot('garden', 'gate') : null; s.homePath = tw.player?.mode !== 'helm' && d2(gate, fx, fz) < WIRE.homePath;
    }
    s.town = false;
    // the mix
    x.stormWarn = warnT > 0; x.speaking = (tw.barks?.shown?.length ?? 0) > 0; x.glasses = !!tw.birding?.active;
    x.reeling = s.fishFight && (tw.fishing?.rodState?.reel ?? 0) > 0.05; x.tension = s.fishFight ? s.fishPull : 0;
    x.under = s.under; x.air = s.air; x.singing = false;
    s.shoreD = s.under ? 1e9 : shoreDist(tw.world, fx, fz);
    // walking inland the sea's own bed (weather.js) falls away; afloat it is always all round you
    const inland = !s.aboard && !s.under && s.shoreD > 60 && tw.player?.mode === 'walk';
    seaK += ((inland ? 0.3 : 1) - seaK) * Math.min(1, dt / 4); audio.seaK = seaK;
    s.camY = cam ? cam.y : 0; s.fx = fx; s.fz = fz;
  }
  return {
    scene: s, memo: m, mix: x,
    update(dt) {
      acc += dt; if (acc < 1 / WIRE.hz) return;
      const step = Math.min(1, acc); acc = 0;
      const tw = get(); if (!tw) return;
      try { read(tw, step); } catch (e) { return; }   // a module not there yet: keep the last scene
      cueFor(s, m, step);
      music.cue(m.cue, m.thin, m.silent); music.setDuck(duckFor(x));
      ambience.scene(s, tw, step);
    },
  };
}
