// Tidewright sound wire (Phase 9): reads what the game already knows a few times a second and hands it to the music cues (cues.js
// -> music.js), the mix rules (mix.js -> music.js) and the ambient sounds (ambience.js). Only reads: it changes nothing in another
// module. index.html makes one and calls update(dt) once a frame (after music.update); without it every module plays as before.
//
//   const wire = createSoundWire(() => window.__tw);   wire.update(dt);   wire.scene / wire.memo / wire.mix   (tests)
import { newScene, newCueMemo, cueFor } from './cues.js';
import { newMixScene, duckFor } from './mix.js';
import { music } from './music.js';
import { ambience } from './ambience.js';

export const WIRE = {
  hz: 5,            // reads per second
  warnHold: 6,      // s the score stays ducked when a storm warning first sounds (mix rule 1)
  reef: 0.3,        // zones.js reef weight at the diver above which the dive is "on the reef"
  homePath: 30,     // m from the garden gate: on the garden path
  tensionRun: 0.7,  // fishing tension marking a strained line
};

const d2 = (a, x, z) => (a && Number.isFinite(a.x) && Number.isFinite(a.z) ? Math.hypot(a.x - x, a.z - z) : 1e9);

export function createSoundWire(get = () => globalThis.__tw) {
  const s = newScene(), m = newCueMemo(), x = newMixScene();
  let acc = 0, warnT = 0, warnSeen = null;
  function read(tw, dt) {
    const p = tw.player?.position, cam = tw.camera?.position, fx = p ? p.x : 0, fz = p ? p.z : 0;
    s.hour = typeof tw.state?.hour === 'function' ? tw.state.hour() : 12;
    s.under = !!tw.dive?.under; s.depth = tw.dive?.depth ?? 0; s.air = Number.isFinite(tw.player?.breath) ? tw.player.breath : 1;
    s.onReef = s.under && (tw.zones?.weights?.reef ?? 0) > WIRE.reef;
    const W = tw.weather?.state; s.storm = W?.storm ?? 0; s.rain = W?.rain ?? 0; s.wind = W?.wind?.speed ?? 4;
    const sn = typeof tw.seasons?.now === 'function' ? tw.seasons.now() : null, st = sn?.storm;
    s.stormWarn = !!(st && st.id && st.dt < 0);
    // mix rule 1: the warning sounds once per storm (seasons.js toasts "Storm warning"); hold the score down while it is up
    if (s.stormWarn && warnSeen !== st.id) { warnSeen = st.id; warnT = WIRE.warnHold; }
    warnT = Math.max(0, warnT - dt);
    s.festival = !!sn?.festival;
    const boat = tw.boat;
    s.sailing = tw.player?.mode === 'helm' && boat?.anchorState === 'up' && !tw.docking?.moored && !tw.rowing?.out;
    s.speed = Math.abs(boat?.speed ?? 0);
    const L = tw.town?.layout;
    s.quayDist = L ? d2(L.centre, fx, fz) : 1e9; s.tavernDist = L?.spots?.tavern ? d2(L.spots.tavern, fx, fz) : 1e9;
    let rd = 1e9; for (const r of tw.ruins?.sites ?? []) { const d = d2(r, fx, fz); if (d < rd) rd = d; }
    s.ruinsDist = rd; s.reading = !!(tw.journal?.isOpen || tw.menu?.isOpen);
    const F = tw.fishing?.debug; s.fishFight = F?.state === 'fight'; s.fishRun = !!F?.fishRun; s.fishPull = F?.tension ?? 0; s.fishTired = (F?.stamina ?? 1) < 0.3;
    const H = tw.home; s.homeDist = 1e9; s.mooredHome = false; s.homePath = false;
    if (H?.claimed) {
      const pl = typeof H.plot === 'function' ? H.plot('house') : null; s.homeDist = d2(pl, fx, fz);
      s.mooredHome = !!tw.docking?.moored && s.homeDist < 140;
      const gate = typeof H.spot === 'function' ? H.spot('garden', 'gate') : null; s.homePath = tw.player?.mode !== 'helm' && d2(gate, fx, fz) < WIRE.homePath;
    }
    s.town = false;
    // the mix
    x.stormWarn = warnT > 0; x.speaking = (tw.barks?.shown?.length ?? 0) > 0; x.glasses = !!tw.birding?.active;
    x.reeling = s.fishFight && (tw.fishing?.rodState?.reel ?? 0) > 0.05; x.tension = s.fishFight ? s.fishPull : 0;
    x.under = s.under; x.air = s.air; x.singing = false;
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
