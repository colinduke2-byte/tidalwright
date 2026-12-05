// Tidewright boat marker: a faint arrow on the ground around your feet that points at your boat, and a small
// chevron at the screen edge (with the distance in metres) when the boat is off screen.
// createBoatMarker({ scene, camera, boat, player }) -> { update(dt), debug }
// Also exports createEdgeMarker, a reusable screen-edge chevron (map.js uses it for the waypoint).
//
// Rules: shown only on foot (walk, swim, dive) and more than about 12 m from the boat. Hidden aboard and when close,
// fades in and out smoothly, dims while a spear is being aimed or a line is out, and allocates nothing per frame.
import * as THREE from 'three';
import { SHARED } from './shared.js';

const CREAM = '#fff0c8';
const AHEAD = '#ffd27a';
const SHOW_FAR = 14, SHOW_NEAR = 10;           // metres: fully on beyond SHOW_FAR, fully off inside SHOW_NEAR
const ARROW_BASE = 0.46;                       // peak opacity of the ground arrow
const EDGE_BASE = 0.62;                        // peak opacity of the edge chevron

const CARD_BOTTOM = 215, CARD_L = 390, CARD_R = 340;   // px: the HUD card columns in the top corners and where they end

const STYLE_ID = 'tw-edge-marker-style';
const CSS = `
.twe { position: fixed; left: 0; top: 0; z-index: 12; pointer-events: none; opacity: 0; display: none; will-change: transform, opacity; }
.twe svg { display: block; width: 24px; height: 24px; margin: -12px 0 0 -12px; overflow: visible; filter: drop-shadow(0 0 3px rgba(8,30,46,0.75)); }
.twe .twe-l { position: absolute; left: 0; top: 0; white-space: nowrap; font: 12.5px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: #eaf7ff; background: rgba(8,30,46,0.62); padding: 4px 7px; border-radius: 10px; }
`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style'); s.id = STYLE_ID; s.textContent = CSS; document.head.appendChild(s);
}

const SMOOTH = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A chevron pinned to the screen edge, pointing toward a world point that is off screen. */
export function createEdgeMarker({ camera, color = CREAM, name = 'Boat' } = {}) {
  ensureStyle();
  const root = document.createElement('div'); root.className = 'twe'; root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `<svg viewBox="-12 -12 24 24"><g class="rot"><path d="M-5 -7 L5 0 L-5 7" fill="none" stroke="rgba(8,30,46,0.9)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M-5 -7 L5 0 L-5 7" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g></svg><span class="twe-l"></span>`;
  document.body.appendChild(root);
  const rot = root.querySelector('.rot'), lab = root.querySelector('.twe-l');
  const p = new THREE.Vector3();
  let alpha = 0, shown = false, text = '', lastRot = 1e9, lastX = -1e9, lastY = -1e9, lastA = -1, lw = 0;
  const state = { visible: false, x: 0, y: 0, angle: 0, alpha: 0 };
  const inset = { l: 34, r: 34, t: 84, b: 132 };    // keep clear of the HUD cards, hint bar and safe areas

  /** world: Vector3-like. want: true when the marker should be shown if the point is off screen. */
  function update(world, want, dt, label, extraDim = 1) {
    const W = window.innerWidth, H = window.innerHeight;
    let off = false, sx = 0, sy = 0;
    if (want) {
      p.copy(world).applyMatrix4(camera.matrixWorldInverse);
      const front = p.z < -0.01;
      p.copy(world).project(camera);
      let nx = p.x, ny = p.y;
      if (!front) { nx = -nx; ny = -ny; if (Math.abs(nx) < 1e-4 && Math.abs(ny) < 1e-4) ny = -1; }
      off = !front || Math.abs(nx) > 0.94 || Math.abs(ny) > 0.9;
      if (off) {
        // push the direction out to the edge rectangle (inside the inset)
        const hx = W / 2 - inset.l, hy = H / 2 - inset.t, hyb = H / 2 - inset.b;
        let dx = nx * W / 2, dy = -ny * H / 2;                       // screen px, y down
        const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
        const lim = (c, a) => (c === 0 ? Infinity : a / Math.abs(c));
        const k = Math.min(lim(dx, dx < 0 ? W / 2 - inset.l : W / 2 - inset.r), lim(dy, dy < 0 ? hy : hyb));
        sx = W / 2 + dx * k; sy = H / 2 + dy * k;
        // the HUD cards (title card and journal toast on the left, wind and coins on the right) fill the top corners:
        // keep the chevron and its label below them (they used to sit on top of the cards)
        if (sy < CARD_BOTTOM && (sx < CARD_L || sx > W - CARD_R)) sy = CARD_BOTTOM;
        state.angle = Math.atan2(dy, dx); state.x = sx; state.y = sy;
      }
    }
    const target = want && off ? EDGE_BASE * extraDim : 0;
    alpha += (target - alpha) * Math.min(1, dt * 5);
    state.alpha = alpha; state.visible = alpha > 0.01;
    if (alpha < 0.01) { if (shown) { root.style.display = 'none'; shown = false; } return state; }
    if (!shown) { root.style.display = 'block'; shown = true; lastRot = 1e9; lw = 0; }
    // Only touch the DOM when something visibly changed (no per-frame string building otherwise).
    const moved = Math.abs(state.x - lastX) > 0.4 || Math.abs(state.y - lastY) > 0.4;
    if (label !== text) { text = label; lab.textContent = label; lw = 0; }
    if (moved || lw === 0) {
      lastX = state.x; lastY = state.y;
      // label sits toward the middle of the screen from the chevron
      const lx = -Math.cos(state.angle) * 0.5, ly = -Math.sin(state.angle) * 0.5;
      lw = lab.offsetWidth || 70; const lh = 20;
      lab.style.transform = `translate(${(lx * (lw + 34) - lw / 2).toFixed(1)}px, ${(ly * (lh + 30) - lh / 2).toFixed(1)}px)`;
      root.style.transform = `translate(${state.x.toFixed(1)}px, ${state.y.toFixed(1)}px)`;
    }
    if (Math.abs(alpha - lastA) > 0.01) { lastA = alpha; root.style.opacity = alpha.toFixed(2); }
    if (Math.abs(state.angle - lastRot) > 0.004) { lastRot = state.angle; rot.setAttribute('transform', `rotate(${(state.angle * 180 / Math.PI).toFixed(1)})`); }
    return state;
  }
  return { update, state, el: root, name, destroy() { root.remove(); } };
}

function arrowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); g.moveTo(64, 8); g.lineTo(114, 92); g.lineTo(64, 66); g.lineTo(14, 92); g.closePath();
  g.strokeStyle = 'rgba(8,30,46,0.85)'; g.lineWidth = 12; g.stroke();
  const grad = g.createLinearGradient(0, 8, 0, 92); grad.addColorStop(0, '#fffbe8'); grad.addColorStop(1, AHEAD);
  g.fillStyle = grad; g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

export function createBoatMarker({ scene, camera, boat, player, ground = false }) {
  const tex = arrowTexture();
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2);          // lies flat, texture "up" points to +z
  const group = new THREE.Group(); group.name = 'boat-marker'; group.visible = false; group.renderOrder = 30;
  const N = 3, RADII = [2.7, 3.9, 5.1], SIZES = [1.7, 1.35, 1.05];
  const arrows = [];
  for (let i = 0; i < N; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, mat); m.scale.set(SIZES[i], 1, SIZES[i]); m.renderOrder = 30 + i; m.frustumCulled = false;
    m.position.set(0, 0, RADII[i]); group.add(m); arrows.push(m);
  }
  scene.add(group);
  const edge = createEdgeMarker({ camera, color: CREAM, name: 'Boat' });
  const _b = new THREE.Vector3();
  let fade = 0, time = 0, dim = 1, edgeDim = 1, lastRd = -1, lastLabel = '';
  const debug = { yaw: 0, dist: 0, fade: 0, alpha: 0, group, arrows, edge: edge.state, aboard: false, scale: 1 };   // scale: the boat's length over the sloop's (api.scale)

  const aboard = () => player.mode === 'helm' || player.mode === 'crew';

  function update(dt) {
    time += dt;
    const ab = aboard();
    const dx = boat.position.x - player.position.x, dz = boat.position.z - player.position.z;
    const dist = Math.hypot(dx, dz);
    const want = !ab && dist > SHOW_NEAR * debug.scale;
    const target = want ? SMOOTH(SHOW_NEAR * debug.scale, SHOW_FAR * debug.scale, dist) : 0;
    fade += (target - fade) * Math.min(1, dt * 4);
    // dim while the player is aiming a spear or has a line out, so the arrow never competes with it
    const busy = (player.charge || 0) > 0 || !!(player.mouse && player.mouse.held);
    // (dive camera, agent I: seen from under water the flat arrows sit right in the view, so they stay faint there)
    dim += ((busy ? 0.3 : SHARED.uw.value.x > 0.5 ? 0.4 : 1) - dim) * Math.min(1, dt * 5);
    debug.dist = dist; debug.fade = fade; debug.aboard = ab;

    if (fade < 0.01) {
      if (group.visible) group.visible = false;
      debug.alpha = 0;
    } else {
      group.visible = ground;   // the arrows on the ground are off by default: the compass and the edge marker show the way
      const yaw = Math.atan2(dx, dz);
      debug.yaw = yaw;
      group.position.set(player.position.x, player.position.y + 0.12, player.position.z);
      group.rotation.y = yaw;
      for (let i = 0; i < N; i++) {
        // a slow wave runs outward along the arrows, toward the boat
        const ph = (time * 0.75 - i / N) % 1, w = Math.sin(Math.PI * (ph < 0 ? ph + 1 : ph));
        const a = ARROW_BASE * fade * dim * (0.32 + 0.68 * w * w);
        arrows[i].material.opacity = a;
        if (i === 0) debug.alpha = a;
        arrows[i].position.z = RADII[i] + 0.35 * Math.sin(time * 1.6 - i);
      }
    }
    // screen-edge chevron: only while the arrow would be wanted (on foot, away from the boat)
    _b.set(boat.position.x, boat.position.y + 3, boat.position.z);
    edgeDim += ((busy ? 0.6 : 1) - edgeDim) * Math.min(1, dt * 5);
    const rd = Math.round(dist); if (rd !== lastRd) { lastRd = rd; lastLabel = `Boat · ${rd} m`; }
    edge.update(_b, want, dt, lastLabel, edgeDim * target);
  }
  return { update, debug, group, edge, get scale() { return debug.scale; }, set scale(v) { debug.scale = Math.min(3, Math.max(1, Number(v) || 1)); } };
}
