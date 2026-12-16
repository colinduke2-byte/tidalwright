// Tidewright compass: a slim strip at the top of the screen.
// createCompass({ camera, boat, player, ocean, state, map, hidden }) -> { update(dt), root, debug, addMarkers(fn) }
//   addMarkers(fn): other modules' bearings. fn(me) -> array (may be reused) of { id, name, x, z, color, range (m) }; shown
//   on the strip like an island when within range (lighthouse.js: the Lantern Cays light at night).
//
// Shows the direction the camera is looking (heading ticks, N E S W), a small cream mark for where the boat's bow points when
// you are aboard, the waypoint (from the map) with its distance, the bearings of islands you have found (within 6 km on the strip;
// ones off the strip are pinned to its edge within 3 km), and a wind arrow with direction and speed in knots on the right.
// The wind arrow points where the wind blows to, relative to the view, so it reads like a masthead vane; the label says which way
// it blows from. ocean.wind.dir is used the way ocean.js uses it (the wind vector is (sin dir, cos dir)).
// Phase 13 (3.1): the waypoint is the map's (map.waypoint: the saved waypoint in this region's local metres, worldchart-rules.js
// waypointHere), so one in another region (the planner's harbour of a far sea) or a home one seen from away is shown at its
// global place, through every origin shift, with its distance. Without a map, a home waypoint only, as before.
// Hidden while any menu, the market, the bag or the map is open (the `hidden` callback), and while the game is paused.
// Bearings: 0 = north (-z), 90 = east (+x). Size follows the window up to a cap, so it stays small at 4K. Respects safe areas.
import * as THREE from 'three';
import { hudZoom } from './hud.js';   // the display's one size rule: the strip is drawn at that scale (hud.js sets --hud-z)

const W0 = 420, H0 = 50, STRIP_L = 62, STRIP_R = 352, FOV = 50;      // logical units; strip shows heading +- FOV degrees
const INK = '#eaf7ff', QUIET = '#a9cbe0', ACCENT = '#ffd27a', WAYPOINT = '#ff8e72', CREAM = '#fff0c8';
const KN = 1.943844;
const CARD8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const SHOW_IN = 6000, SHOW_PIN = 3000;
const deg = (r) => (r * 180 / Math.PI % 360 + 360) % 360;
const wrap = (d) => ((d + 540) % 360) - 180;
const DEG3 = Array.from({ length: 360 }, (_, i) => `${String(i).padStart(3, '0')}°`);
const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m / 10) * 10} m`);

const CSS = `
.twc { zoom: var(--hud-z, 1); position: fixed; left: 50%; top: max(8px, env(safe-area-inset-top)); transform: translateX(-50%); z-index: 10; pointer-events: none;
  background: rgba(8,30,46,0.62); border-radius: 12px; backdrop-filter: blur(3px); opacity: 1; transition: opacity .25s; }
.twc.off { opacity: 0; }
/* phone: the pause button owns the top-right corner (44 px + 16 px edge), so the strip hugs the left and shrinks to fit (layout() sizes it) */
@media (pointer: coarse) and (max-width: 760px) { .twc { left: max(8px, env(safe-area-inset-left, 0px)); transform: none; } }
.twc canvas { display: block; }
`;

export function createCompass({ camera, boat, player, ocean, state, map, hidden = () => false } = {}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'twc off'; root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'Compass: heading, waypoint, islands and wind');
  const cv = document.createElement('canvas'); root.appendChild(cv); document.body.appendChild(root);
  const ctx = cv.getContext('2d');
  let u = 1, dpr = 1, lastW = -1, lastDpr = -1;
  const _d = new THREE.Vector3();
  let view = 0, off = true, blind = false;
  const debug = { heading: 0, boatBearing: 0, hidden: true, waypoint: null, markers: [], wind: { toward: 0, from: 0, kn: 0 }, redraws: 0 };

  function layout() {
    const z = hudZoom(), w = window.innerWidth / z; dpr = Math.min(2, window.devicePixelRatio || 1) * z;   // the strip is zoomed by hud.js: size it in the zoomed units, draw it at full resolution
    if (w === lastW && dpr === lastDpr) return; lastW = w; lastDpr = dpr;
    u = Math.min(1.25, Math.max(0.75, w * 0.34 / W0));            // about a third of the window, capped (525 px) before the display zoom
    // phone: leave the top-right corner to the pause button (8 px edge, 16 px + 44 px button, 8 px gap)
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (max-width: 760px)').matches) u = Math.min(u, Math.max(0.5, (w - 76) / W0));
    cv.style.width = `${Math.round(W0 * u)}px`; cv.style.height = `${Math.round(H0 * u)}px`;
    cv.width = Math.round(W0 * u * dpr); cv.height = Math.round(H0 * u * dpr); last.k = -1;
  }

  // what the last drawing was based on, so we only redraw when something visible changed
  const last = { k: -1, view: 1e9, bx: 1e9, bz: 1e9, bh: 1e9, wp: '', wd: 1e9, ws: 1e9, n: -1, aboard: 0 };
  const strip = (b) => STRIP_L + (STRIP_R - STRIP_L) / 2 + wrap(b - view) / FOV * ((STRIP_R - STRIP_L) / 2);
  const text = (t, x, y, size, color, align = 'center', weight = 600) => {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(t, x, y);
  };
  const cands = [], placed = [], extraFns = [];

  function draw(me, windDir, windSpeed, wp, aboard) {
    debug.redraws++;
    ctx.setTransform(dpr * u, 0, 0, dpr * u, 0, 0);
    ctx.clearRect(0, 0, W0, H0); ctx.textBaseline = 'alphabetic';
    const mid = (STRIP_L + STRIP_R) / 2, half = (STRIP_R - STRIP_L) / 2;

    // heading ticks and letters
    ctx.save(); ctx.beginPath(); ctx.rect(STRIP_L, 0, STRIP_R - STRIP_L, 31); ctx.clip();
    const b0 = Math.floor((view - FOV - 5) / 5) * 5;
    ctx.lineWidth = 1; ctx.beginPath();
    for (let b = b0; b <= view + FOV + 5; b += 5) {
      const x = mid + (b - view) / FOV * half, m = ((b % 360) + 360) % 360, len = m % 45 === 0 ? 8 : m % 15 === 0 ? 6 : 4;
      ctx.moveTo(Math.round(x) + 0.5, 8); ctx.lineTo(Math.round(x) + 0.5, 8 + len);
    }
    ctx.strokeStyle = 'rgba(234,247,255,0.7)'; ctx.stroke();
    for (let b = Math.floor((view - FOV - 10) / 15) * 15; b <= view + FOV + 10; b += 15) {
      const m = ((b % 360) + 360) % 360, x = mid + (b - view) / FOV * half;
      if (m % 90 === 0) text(CARD8[m / 45], x, 28, 13, m === 0 ? ACCENT : INK, 'center', 700);
      else if (m % 45 === 0) text(CARD8[m / 45], x, 27.5, 10.5, QUIET);
      else if (m % 30 === 0) text(String(m), x, 27.5, 9.5, 'rgba(169,203,224,0.8)', 'center', 500);
    }
    ctx.restore();
    // soft ends of the strip
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    for (const [x0, x1, a0, a1] of [[STRIP_L, STRIP_L + 34, 1, 0], [STRIP_R - 34, STRIP_R, 0, 1]]) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, `rgba(0,0,0,${a0})`); g.addColorStop(1, `rgba(0,0,0,${a1})`);
      ctx.fillStyle = g; ctx.fillRect(x0, 0, x1 - x0, 31);
    }
    ctx.restore();

    // caret (view) and the boat's bow
    ctx.beginPath(); ctx.moveTo(mid - 4.5, 0.5); ctx.lineTo(mid + 4.5, 0.5); ctx.lineTo(mid, 6.5); ctx.closePath(); ctx.fillStyle = ACCENT; ctx.fill();
    debug.boatBearing = deg(Math.PI - boat.heading);
    if (aboard) {
      const rel = wrap(debug.boatBearing - view);
      if (Math.abs(rel) < FOV - 2 && Math.abs(rel) > 1.5) {
        const x = mid + rel / FOV * half; ctx.beginPath(); ctx.moveTo(x - 3, 1); ctx.lineTo(x + 3, 1); ctx.lineTo(x, 6); ctx.closePath(); ctx.lineWidth = 1.2; ctx.strokeStyle = CREAM; ctx.stroke();
      }
    }

    // markers: waypoint first, then islands by distance
    cands.length = 0; debug.markers.length = 0; debug.waypoint = null;
    if (wp) {
      const d = Math.hypot(wp.x - me.x, wp.z - me.z), b = deg(Math.atan2(wp.x - me.x, -(wp.z - me.z)));
      cands.push({ id: 'waypoint', name: fmtDist(d), b, d, color: WAYPOINT, kind: 'wp' });
      debug.waypoint = { bearing: b, dist: d, rel: wrap(b - view), region: (state && state.g && state.g.waypoint && state.g.waypoint.region) || 'home' };
    }
    if (map && map.foundIslands) {
      const isl = [];
      for (const I of map.foundIslands) {
        const d = Math.max(0, Math.hypot(I.x - me.x, I.z - me.z) - I.r * 0.5), b = deg(Math.atan2(I.x - me.x, -(I.z - me.z)));
        const rel = wrap(b - view), inStrip = Math.abs(rel) < FOV - 4;
        // Close in, an island's own marker hides (its bearing means little). Inside a big island or island group (the Tangle Isles) it stays,
        // or the only name left on the strip is some other island's and reads as the name of this place.
        const inside = d <= I.r * 0.4, big = I.r >= 300 && Math.hypot(I.x - me.x, I.z - me.z) > 60;
        if (d <= (inStrip ? SHOW_IN : SHOW_PIN) && (!inside || big)) isl.push({ id: I.id, name: I.name, b, d, color: INK, kind: 'isl' });
      }
      isl.sort((p, q) => p.d - q.d);
      for (let i = 0; i < isl.length && i < 5; i++) cands.push(isl[i]);
    }
    for (const fn of extraFns) for (const m of fn(me) || []) {
      const d = Math.hypot(m.x - me.x, m.z - me.z), b = deg(Math.atan2(m.x - me.x, -(m.z - me.z)));
      if (d <= (m.range ?? SHOW_IN) && d > 30) cands.push({ id: m.id, name: m.name, b, d, color: m.color || ACCENT, kind: 'extra' });
    }
    placed.length = 0;
    for (const c of cands) {
      const rel = wrap(c.b - view), pin = Math.abs(rel) >= FOV - 4;
      ctx.font = '600 10.5px system-ui, sans-serif';
      const w = ctx.measureText(c.name).width + 4;
      let x = pin ? (rel < 0 ? STRIP_L + 8 : STRIP_R - 8) : mid + rel / FOV * half, align = 'center';
      let x0 = x - w / 2, x1 = x + w / 2;
      if (pin) { align = rel < 0 ? 'left' : 'right'; x0 = rel < 0 ? x - 4 : x - w + 4; x1 = x0 + w; }
      else if (x0 < STRIP_L) { x0 = STRIP_L; x1 = x0 + w; x = (x0 + x1) / 2; } else if (x1 > STRIP_R) { x1 = STRIP_R; x0 = x1 - w; x = (x0 + x1) / 2; }
      let clash = false, label = c.name;
      for (const p of placed) if (x0 < p[1] && x1 > p[0]) { clash = true; break; }
      if (clash && pin) {                                   // a pinned name is shortened to fit beside the label it met
        for (let n = label.length - 2; n >= 3 && clash; n--) {
          label = `${c.name.slice(0, n)}\u2026`; const w2 = ctx.measureText(label).width + 4;
          if (rel < 0) { x0 = STRIP_L + 4; x1 = x0 + w2; } else { x1 = STRIP_R - 4; x0 = x1 - w2; }
          clash = false; for (const p of placed) if (x0 < p[1] && x1 > p[0]) { clash = true; break; }
        }
      }
      debug.markers.push({ id: c.id, bearing: c.b, dist: c.d, rel, pinned: pin, labelled: !clash || c.kind === 'wp' });
      const labelled = !clash || c.kind === 'wp';
      if (labelled) placed.push([x0, x1]);
      const gx = pin ? (rel < 0 ? STRIP_L + 5 : STRIP_R - 5) : x;
      ctx.beginPath();
      if (pin) { const s = rel < 0 ? -1 : 1; ctx.moveTo(gx - s * 3, 32); ctx.lineTo(gx + s * 2, 35); ctx.lineTo(gx - s * 3, 38); ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.strokeStyle = c.color; ctx.stroke(); }
      else if (c.kind === 'wp') { ctx.moveTo(gx, 31); ctx.lineTo(gx + 4, 35); ctx.lineTo(gx, 39); ctx.lineTo(gx - 4, 35); ctx.closePath(); ctx.fillStyle = c.color; ctx.fill(); }
      else { ctx.moveTo(gx, 31.5); ctx.lineTo(gx + 3.6, 37); ctx.lineTo(gx - 3.6, 37); ctx.closePath(); ctx.fillStyle = c.color; ctx.fill(); }
      if (labelled) text(label, pin ? (rel < 0 ? x0 + 4 : x1 - 4) : x, 47, 10.5, c.kind === 'wp' ? '#ffd3c6' : QUIET, pin ? align : 'center');
    }

    // heading readout, left block
    const hd = Math.round(view) % 360;
    text(DEG3[hd], 31, 23, 17, INK, 'center', 700);
    text(CARD8[Math.round(view / 45) % 8], 31, 40, 11, ACCENT, 'center', 600);

    // wind, right block: the arrow points where the wind blows to, relative to the view
    const toward = deg(Math.PI - windDir), from = (toward + 180) % 360, kn = windSpeed * KN;
    debug.wind.toward = toward; debug.wind.from = from; debug.wind.kn = kn;
    const cx = 388, cy = 17, rot = (toward - view) * Math.PI / 180;
    ctx.beginPath(); ctx.arc(cx, cy, 13.5, 0, 6.2832); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(234,247,255,0.28)'; ctx.stroke();
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
    ctx.beginPath(); ctx.moveTo(0, 9); ctx.lineTo(0, -6); ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5, -3); ctx.lineTo(0, -10); ctx.lineTo(5, -3); ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
    ctx.restore();
    text(`${CARD8[Math.round(from / 45) % 8]} ${Math.round(kn)} kn`, cx, 41, 10.5, QUIET);
  }

  const api = {
    root, debug,
    /** Extra bearings from other modules: fn(me) -> [{ id, name, x, z, color?, range? }]. Returns a remover. */
    addMarkers(fn) { extraFns.push(fn); last.k = -1; return () => { const i = extraFns.indexOf(fn); if (i >= 0) extraFns.splice(i, 1); last.k = -1; }; },
    /** Star voyage hook (starvoyage.js): true hides the whole strip (heading, islands, waypoint, wind) until false. */
    setBlind(on) { blind = !!on; },
    get blind() { return blind; },
    /** Bearing of the camera in degrees (0 north), for tests. */
    get heading() { return view; },
    update(dt) {
      const off2 = blind || hidden() || !!(state && state.paused) || !!(map && map.isOpen);
      if (off2 !== off) { off = off2; root.classList.toggle('off', off); }
      debug.hidden = off;
      if (off) return;
      layout();
      camera.getWorldDirection(_d);
      if (Math.abs(_d.x) + Math.abs(_d.z) > 1e-3) view = deg(Math.atan2(_d.x, -_d.z));
      debug.heading = view;
      const me = player.mode === 'helm' || player.mode === 'crew' ? boat.position : player.position;
      const wind = (ocean && ocean.wind) || { dir: 0, speed: 0 };
      const w = state && state.g && state.g.waypoint;
      const wp = map && 'waypoint' in map ? map.waypoint : w && (!w.region || w.region === 'home') && Number.isFinite(w.x) && Number.isFinite(w.z) ? w : null;   // (Phase 13 3.1: the map's, any region)
      const wkey = wp ? `${Math.round(wp.x)},${Math.round(wp.z)}` : '', aboard = player.mode === 'helm' || player.mode === 'crew' ? 1 : 0;
      let n = map && map.foundIslands ? map.foundIslands.length : 0;
      for (const fn of extraFns) { const l = fn(me); n += l ? l.length * 100 : 0; }
      const changed = last.k !== 0 || Math.abs(wrap(view - last.view)) > 0.25 || Math.abs(me.x - last.bx) > 4 || Math.abs(me.z - last.bz) > 4
        || Math.abs(wrap(deg(boat.heading) - last.bh)) > 0.5 || wkey !== last.wp || Math.abs(wind.dir - last.wd) > 0.01 || Math.abs(wind.speed - last.ws) > 0.25 || n !== last.n || aboard !== last.aboard;
      if (!changed) return;
      last.k = 0; last.view = view; last.bx = me.x; last.bz = me.z; last.bh = deg(boat.heading); last.wp = wkey; last.wd = wind.dir; last.ws = wind.speed; last.n = n; last.aboard = aboard;
      draw(me, wind.dir, wind.speed, wp, aboard === 1);
    },
  };
  layout(); window.addEventListener('resize', () => { lastW = -1; });
  return api;
}
