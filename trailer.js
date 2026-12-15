// Tidewright trailer mode (hidden: the page option ?trailer=1). Plays the set camera moves of trailer-rules.js with the display
// hidden, so Colin can record them with OBS on his PC (docs/STEAM-ART.md). The normal camera is left alone: nothing here runs
// unless the page was opened with ?trailer=1, and Esc gives the game back.
//
// ?trailer=1 skips the title screen. Set the look with the page's other options (&hour=18 &wx=breezy &x= &z= &h=) or sail
// there first. The boat is yours to steer while the moves play. Keys: Esc stops and shows the display; Enter plays the list from the start.
// Usage (index.html): const trailer = createTrailer({ camera, boat, ocean, cam, menu, state }); trailer.place(dt) right after photoMode.place(dt).
import { MOVES, TRAILER, createSequence, toWorld } from './trailer-rules.js';
import { SHARED } from './shared.js';

// the key layer (window, capture phase, registered as this module loads: before the menu's own Esc, so Esc stops the trailer first)
let live = null;
if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (live) live(e); }, true);

const CSS = 'body.tw-trailer > :not(canvas):not(script):not(style):not(#err){visibility:hidden!important}body.tw-trailer{cursor:none}';

export function createTrailer({ camera, boat, ocean, cam, menu, state, moves = MOVES, wanted = false } = {}) {
  const api = { on: false, wanted, restart, stop, place, get move() { return seq ? seq.index : -1; } };
  let seq = null, was = null;
  function start() {
    if (api.on) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    document.body.classList.add('tw-trailer');
    menu.skipTitle();
    was = { fov: camera.fov, near: camera.near };
    seq = createSequence({ moves, delay: TRAILER.startDelay, loop: TRAILER.loop });
    api.on = true; live = onKey;
  }
  function restart() { if (api.on && seq) seq.restart(); }
  function stop() {
    if (!api.on) return;
    api.on = false; live = null; document.body.classList.remove('tw-trailer');
    camera.fov = was.fov; camera.near = was.near; camera.updateProjectionMatrix();
  }
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); }
    else if (e.code === 'Enter' && !e.repeat) { e.preventDefault(); restart(); }
  }
  /** Put the game camera on the move's pose; before the first move (the start delay) the normal camera shows. */
  function place(dt) {
    if (!api.on) return;
    const r = seq.step(dt);
    if (!r.pose) return;
    const k = cam && Number.isFinite(cam.boatScale) ? cam.boatScale : 1;
    const f = { x: boat.position.x, y: boat.position.y, z: boat.position.z, h: boat.heading };
    const p = toWorld(r.pose.p, f, k), at = toWorld(r.pose.at, f, k);
    const sea = ocean.heightAt(p[0], p[2], SHARED.time.value);
    camera.position.set(p[0], Math.max(p[1], sea + TRAILER.minAboveSea), p[2]);
    camera.up.set(0, 1, 0); camera.lookAt(at[0], at[1], at[2]);
    if (camera.fov !== r.pose.fov) { camera.fov = r.pose.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    if (boat.viewFade) boat.viewFade(camera.position, null, false, dt);
  }
  if (wanted) start();
  return api;
}
