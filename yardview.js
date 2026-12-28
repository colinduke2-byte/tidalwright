// Tidewright: your boat in view while the shipyard's panel is open. The panel stands at the right side of the screen, and the camera
// goes to her and shows her whole in the room left of it, so a new part or a coat of paint is seen as it is tried or fitted.
// Drag to look round her, the wheel to come closer. On closing, the camera comes back to where you stood.
//   const v = createYardView({ camera, boat, ground, root, panel, on, size })
//     ground(x, z) -> height of the land or the seabed;  on() -> show her now;  size() -> { L, H, mid, tier }: metres long and high, her middle ahead of boat.position
//   v.place(dt)   once a frame, after camera.js (which takes over again the next frame);  v.dragged   the last press was a drag
import * as THREE from 'three';
import { SHARED } from './shared.js';

export const YARD_VIEW = { ease: 0.9, el: 0.2, angles: [50, -50, 70, -70, 95, -95, 125, -125], fill: 0.8, minK: 0.45, maxK: 1.5, clear: 1.2 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (k) => k * k * (3 - 2 * k);

/** How far off the camera stands to show a boat L long and H high in the left `free` part (0..1) of a view (pure). */
export function viewDistance(L, H, fovDeg, aspect, free, fill = YARD_VIEW.fill) {
  const tv = Math.tan(fovDeg * Math.PI / 360), th = tv * aspect * Math.max(0.2, free);
  return Math.max(L / 2 / (th * fill), H / 2 / (tv * fill)) + L * 0.25;
}
/** The side to look from: water all the way to her first, then the sun on her, then the quarter ahead of the beam (pure).
 *  at: her middle; heading: 0 looks along +z; sun: { x, z } towards the light. */
export function viewSide(at, heading, dist, ground, sun = null) {
  let win = 0, bs = Infinity;
  YARD_VIEW.angles.forEach((deg, n) => {
    const a = heading + deg * Math.PI / 180, dx = Math.sin(a), dz = Math.cos(a); let bad = n * 0.12;
    for (let k = 0.25; k <= 1.01; k += 0.15) { const y = ground(at.x + dx * dist * k, at.z + dz * dist * k); if (y > -0.3) bad += y > 1.5 ? 2 : 1; }
    if (sun) bad -= 0.8 * (sun.x * dx + sun.z * dz) / (Math.hypot(sun.x, sun.z) || 1);
    if (bad < bs) { bs = bad; win = a; }
  });
  return win;
}

export function createYardView({ camera, boat, ground, root, panel, on, size }) {
  const pos = new THREE.Vector3(), at = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion();
  let k = 0, side = 0, el = YARD_VIEW.el, zoom = 1, tier = -1, free = 0.5, drag = null, dragged = false, dist = 0;
  root.addEventListener('pointerdown', (e) => { dragged = false; drag = e.target === root && e.button === 0 && k > 0 ? { x: e.clientX, y: e.clientY, far: 0 } : null; if (drag) try { root.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is gone */ } });
  root.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy); if (drag.far > 6) { dragged = true; side -= dx * 0.006; el = clamp(el + dy * 0.004, 0.04, 1.2); } });
  for (const n of ['pointerup', 'pointercancel']) root.addEventListener(n, () => { drag = null; });
  root.addEventListener('wheel', (e) => { if (e.target === root && k > 0) zoom = clamp(zoom * Math.exp(e.deltaY * 0.001), YARD_VIEW.minK, YARD_VIEW.maxK); }, { passive: true });
  return {
    get dragged() { return dragged; }, get k() { return k; },
    place(dt) {
      const want = on(); if (!want && k <= 0) return false;
      const { L, H, mid, tier: t } = size(), h = boat.heading;
      if (want) { const r = panel.getBoundingClientRect(), w = globalThis.innerWidth || 1; if (r.width) free = clamp(r.left / w, 0.25, 1); }
      const near = viewDistance(L, H, camera.fov, camera.aspect, free);
      at.set(boat.position.x + Math.sin(h) * mid, boat.position.y + H * 0.45, boat.position.z + Math.cos(h) * mid);
      if (want && (k <= 0 || t !== tier)) { if (k <= 0) { side = viewSide(at, h, near, ground, SHARED.sunDir.value); el = YARD_VIEW.el; zoom = 1; } tier = t; }
      dist = near * zoom; k = clamp(k + (want ? dt : -dt * 1.6) / YARD_VIEW.ease, 0, 1);
      pos.set(at.x + Math.sin(side) * Math.cos(el) * dist, 0, at.z + Math.cos(side) * Math.cos(el) * dist);
      pos.y = Math.max(at.y + Math.sin(el) * dist, ground(pos.x, pos.z) + YARD_VIEW.clear, 1.2);
      q1.setFromRotationMatrix(m.lookAt(pos, at, UP));
      q1.premultiply(turn.setFromAxisAngle(UP, -Math.atan((1 - free) * Math.tan(camera.fov * Math.PI / 360) * camera.aspect)));   // (she stands in the middle of the room left of the panel)
      const s = smooth(k); q0.copy(camera.quaternion);
      camera.position.lerp(pos, s); camera.quaternion.copy(q0).slerp(q1, s); camera.updateMatrixWorld();
      if (boat.viewFade) boat.viewFade(pos.copy(camera.position), null, false, dt);   // her detail for this distance, nothing see-through
      return true;
    },
  };
}
export const YARD_VIEW_CSS = `
.twy-root.side{justify-content:flex-end;background:linear-gradient(90deg,rgba(3,14,22,0) 35%,rgba(3,14,22,.4));cursor:grab;user-select:none;-webkit-user-select:none}.twy-root.side:active{cursor:grabbing}.twy-root.side .twy-panel{cursor:auto}
`;
