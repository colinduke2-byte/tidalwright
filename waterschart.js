// Tidewright: "The waters you charted", the framed chart in Gullhaven's harbour museum once all 36 quests are done (returnvoyage.js).
// A pen and wash chart of the home sea on old paper, drawn from the ground itself: coasts, shoals and soundings, with the captain's own marks in red
// ink, numbered, and two harbour plans beside it: the channel sounded at Gullhaven's quay and the landing marked on Whalebone.
//   const chart = createWatersChart({ world });
//   chart.update(room, marks, dt)   while the room is furnished: a step of the drawing a frame, then the mesh hangs in the room (and is drawn with it)
//   chart.hide()                    another game was loaded, one that has no chart
// One mesh (picture and frame) and one canvas texture; nothing is made before somebody with the chart comes near the museum.
//   drawChart(g, W, H, { ground, marks })   the drawing alone, a generator (pure but for the canvas)
import * as THREE from 'three';
import { ISLANDS } from './atlas.js';
import { SHARED } from './shared.js';

const INK = '#3b2f28', INK2 = 'rgba(59,47,40,.62)', RED = '#a8352a', PAPER = '#efe3c4', SEA = '#b9d3cd', SHOAL = '#d9e3cd', LAND = '#d8bd84', GREEN = '#a9ae76';
export const HANG = { x: 0.12, y: 1.62, w: 1.5, h: 0.961, frame: 0.055, deep: 0.035 };   // in the room's own metres, on its back wall
const CW = 1536, CH = 1024, PIC = 984;                                                 // the canvas; the picture is its upper part, the wood of the frame the rest
const rnd = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

/** The lines where a field f(i, j) crosses `level` on an n by m grid: [[x, y], ...] each, closed where they close (marching squares). */
export function contours(f, n, m, level) {
  const next = new Map(), at = new Map(), key = (i, j, d) => j * 4096 * 2 + i * 2 + d, V = (i, j) => f[j * n + i] - level;
  const cut = (i, j, d) => { const k = key(i, j, d); if (!at.has(k)) { const a = V(i, j), b = d ? V(i, j + 1) : V(i + 1, j), t = a / (a - b); at.set(k, d ? [i, j + t] : [i + t, j]); } return k; };
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) {
    const c = (V(i, j) > 0 ? 1 : 0) | (V(i + 1, j) > 0 ? 2 : 0) | (V(i + 1, j + 1) > 0 ? 4 : 0) | (V(i, j + 1) > 0 ? 8 : 0); if (c === 0 || c === 15) continue;
    const T = () => cut(i, j, 0), R = () => cut(i + 1, j, 1), B = () => cut(i, j + 1, 0), L = () => cut(i, j, 1), go = (a, b) => next.set(a, b);   // (the high side always on the same hand, so ends meet)
    switch (c) { case 1: go(L(), T()); break; case 2: go(T(), R()); break; case 3: go(L(), R()); break; case 4: go(R(), B()); break; case 5: go(L(), T()); go(R(), B()); break; case 6: go(T(), B()); break; case 7: go(L(), B()); break;
      case 8: go(B(), L()); break; case 9: go(B(), T()); break; case 10: go(T(), R()); go(B(), L()); break; case 11: go(B(), R()); break; case 12: go(R(), L()); break; case 13: go(R(), T()); break; case 14: go(T(), L()); break; default: }
  }
  const out = [], heads = new Set(next.keys()); for (const b of next.values()) heads.delete(b);
  const walk = (a) => { const P = [at.get(a)]; let k = a; while (next.has(k)) { const q = next.get(k); next.delete(k); P.push(at.get(q)); k = q; if (k === a) break; } if (P.length > 2) out.push(P); };
  for (const a of heads) walk(a); for (const a of [...next.keys()]) if (next.has(a)) walk(a); return out;
}

/** The chart, a step at a time. ground(x, z): metres above the water; marks: returnvoyage.js ownMarks. */
export function* drawChart(g, W, H, { ground, marks }) {
  const serif = (px, st = '') => { g.font = `${st} ${px}px Georgia, "Times New Roman", serif`; };
  const text = (t, x, y, al = 'left') => { g.textAlign = al; g.fillText(t, x, y); };
  const line = (P, close) => { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  // the paper: a warm sheet, darker at the edges, with the marks of its folds
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.lineJoin = g.lineCap = 'round'; g.textBaseline = 'alphabetic';
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) { const x = rnd(i) * W, y = rnd(i, 1) * H, r = 40 + rnd(i, 2) * 170, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${i % 3 ? '176,140,84' : '255,250,232'},.09)`); q.addColorStop(1, 'rgba(176,140,84,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  { const q = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.62); q.addColorStop(0, 'rgba(140,98,48,0)'); q.addColorStop(1, 'rgba(140,98,48,.3)'); g.fillStyle = q; g.fillRect(0, 0, W, H); }
  yield;
  /** A piece of the sea in the box [x, y, w, h] of the sheet: k sheet units a metre, middle at (mx, mz). */
  const plan = (x, y, w, h, k, mx, mz) => ({ x, y, w, h, k, X: (px) => x + w / 2 + (px - mx) * k, Y: (pz) => y + h / 2 + (pz - mz) * k, wx: (u) => mx + (u - x - w / 2) / k, wz: (v) => mz + (v - y - h / 2) / k });
  const M = plan(34, 34, 934, H - 68, 0.0818, 60, 1010), box = (P, w = 2.4) => { g.strokeStyle = INK; g.lineWidth = w; g.strokeRect(P.x, P.y, P.w, P.h); };
  const inside = (P) => { g.beginPath(); g.rect(P.x, P.y, P.w, P.h); g.clip(); };
  /** The coast in one square of a plan: a wash of shoal water, the lines the engraver puts off a shore, the land and its ink edge. */
  const coast = (P, x0, y0, size, n, fine) => {
    const f = new Float32Array(n * n), s = size / (n - 1); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) f[j * n + i] = (i && j && i < n - 1 && j < n - 1) || fine ? ground(P.wx(x0 + i * s), P.wz(y0 + j * s)) : -99;
    const rings = (lv) => { const p = new Path2D(); for (const L of contours(f, n, n, lv)) { L.forEach(([i, j], q) => { const u = x0 + i * s, v = y0 + j * s; if (q) p.lineTo(u, v); else p.moveTo(u, v); }); if (Math.hypot(L[0][0] - L[L.length - 1][0], L[0][1] - L[L.length - 1][1]) < 0.01) p.closePath(); } return p; };
    // (in a harbour plan the land runs off the edge: there it is filled cell by cell under the ink)
    const cells = (lv, col) => { g.fillStyle = col; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) if ((f[j * n + i] + f[j * n + i + 1] + f[j * n + n + i] + f[j * n + n + i + 1]) / 4 > lv) g.fillRect(x0 + i * s, y0 + j * s, s + 0.7, s + 0.7); };
    const shoal = rings(-6), dry = rings(0.1), high = rings(fine ? 6 : 14);
    if (fine) { cells(-4, SHOAL); g.strokeStyle = 'rgba(70,110,112,.5)'; g.setLineDash([3, 4]); g.lineWidth = 1.3; g.stroke(rings(-4)); g.setLineDash([]); }
    else { g.fillStyle = SHOAL; g.fill(shoal, 'evenodd'); g.strokeStyle = 'rgba(70,110,112,.55)'; g.setLineDash([2, 3.4]); g.lineWidth = 1.1; g.stroke(shoal); g.setLineDash([]); }
    for (const [w, a] of [[15, 0.1], [10, 0.13], [5.5, 0.18]]) { g.strokeStyle = `rgba(62,112,118,${a})`; g.lineWidth = w * (fine ? 1.5 : 1); g.stroke(dry); }
    if (fine) { cells(0.1, LAND); cells(6, GREEN); } else { g.fillStyle = LAND; g.fill(dry, 'evenodd'); g.fillStyle = GREEN; g.fill(high, 'evenodd'); }
    g.strokeStyle = 'rgba(90,80,48,.5)'; g.lineWidth = 1; g.stroke(high); g.strokeStyle = INK; g.lineWidth = fine ? 2.6 : 2; g.stroke(dry);
  };
  const sounding = (P, px, pz, size) => { const d = -ground(px, pz); if (d < 1.5) return false; serif(size, 'italic'); g.fillStyle = INK2; text(String(Math.round(d)), P.X(px), P.Y(pz), 'center'); return true; };

  // the sea: a wash laid on by hand, rhumb lines from the rose
  const rose = [M.x + 170, M.y + M.h - 190];
  g.save(); inside(M); g.fillStyle = SEA; g.globalAlpha = 0.8; g.fillRect(M.x, M.y, M.w, M.h); g.globalAlpha = 1;
  for (let i = 0; i < 70; i++) { const x = M.x + rnd(i, 5) * M.w, y = M.y + rnd(i, 6) * M.h, w = 120 + rnd(i, 7) * 240; g.fillStyle = `rgba(${i % 2 ? '236,240,220' : '118,168,168'},.07)`; g.beginPath(); g.ellipse(x, y, w, 14 + rnd(i, 8) * 40, (rnd(i, 9) - 0.5) * 0.3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(59,47,40,.17)'; g.lineWidth = 1; for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; g.beginPath(); g.moveTo(...rose); g.lineTo(rose[0] + Math.sin(a) * 1500, rose[1] - Math.cos(a) * 1500); g.stroke(); }
  g.restore(); yield;
  for (const I of ISLANDS) { const half = I.r * 1.45 * M.k + 6; g.save(); inside(M); coast(M, M.X(I.x) - half, M.Y(I.z) - half, half * 2, Math.min(84, Math.round(half * 1.1) + 18), false); g.restore(); yield; }
  // where the islands' names stand: below or above the island, clear of the numbers of its marks
  const LAY = { atoll: [104, 4], volcano: [0, -1], cliffs: [0, -1], cays: [0, 1, 40], home: [0, 1, 18], mangrove: [0, 1, 10], whalebone: [0, 1, 10] };
  const NAMES = ISLANDS.map((I) => { const [dx, dy, gap = 8] = LAY[I.id] || [0, 1], k = I.r * M.k; serif(23, 'italic bold'); const w = g.measureText(I.name).width / 2; return { t: I.name, w, x: Math.max(M.x + w + 8, Math.min(M.x + M.w - w - 8, M.X(I.x) + dx)), y: M.Y(I.z) + (dx ? dy + 4 : dy < 0 ? -k - 14 : k + 20 + gap) }; });
  // soundings over the open water, clear of the land, the rose, the scale and the names
  { const spots = []; g.save(); inside(M);
    for (let j = 0; j < 12; j++) for (let i = 0; i < 13; i++) { const u = M.x + 46 + i * 71 + (rnd(i, j) - 0.5) * 44, v = M.y + 40 + j * 74 + (rnd(j, i + 9) - 0.5) * 44, px = M.wx(u), pz = M.wz(v); if (Math.hypot(u - rose[0], v - rose[1]) < 112 || (u > M.x + M.w - 230 && v > M.y + M.h - 70) || NAMES.some((N) => Math.abs(u - N.x) < N.w + 18 && Math.abs(v - N.y + 4) < 25) || ISLANDS.some((I) => Math.hypot(px - I.x, pz - I.z) < I.r * 1.1 + 330)) continue; spots.push([px, pz]); }
    for (let i = 0; i < spots.length; i++) sounding(M, spots[i][0], spots[i][1], 15); g.restore(); yield; }
  // the rose
  { const [x, y] = rose, R = 78, star = (r, a0, dark, light) => { for (let i = 0; i < 4; i++) { const a = a0 + i * Math.PI / 2, p = (d, q) => [x + Math.sin(q) * d, y - Math.cos(q) * d], tip = p(r, a), l = p(r * 0.2, a - Math.PI / 4), q = p(r * 0.2, a + Math.PI / 4); g.lineWidth = 1.3; g.strokeStyle = INK; g.fillStyle = dark; line([[x, y], tip, l], true); g.fill(); g.stroke(); g.fillStyle = light; line([[x, y], tip, q], true); g.fill(); g.stroke(); } };
    g.fillStyle = 'rgba(239,227,196,.75)'; g.beginPath(); g.arc(x, y, R * 0.78, 0, 7); g.fill(); g.strokeStyle = INK; for (const [r, w] of [[0.78, 2], [0.7, 1]]) { g.lineWidth = w; g.beginPath(); g.arc(x, y, R * r, 0, 7); g.stroke(); }
    for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, r0 = R * 0.7, r1 = R * (i % 6 ? 0.74 : 0.78); g.beginPath(); g.moveTo(x + Math.sin(a) * r0, y - Math.cos(a) * r0); g.lineTo(x + Math.sin(a) * r1, y - Math.cos(a) * r1); g.stroke(); }
    star(R * 0.66, Math.PI / 4, '#7d9b94', PAPER); star(R, 0, '#8c3a2c', PAPER); serif(24, 'bold'); g.fillStyle = INK; text('N', x, y - R - 9, 'center'); }
  for (const N of NAMES) { serif(23, 'italic bold'); g.lineWidth = 5; g.strokeStyle = 'rgba(214,228,214,.8)'; g.textAlign = 'center'; g.strokeText(N.t, N.x, N.y); g.fillStyle = INK; text(N.t, N.x, N.y, 'center'); }
  yield;

  // the marks, numbered in red ink: those that would lie over one another are moved apart, with a line to the place
  const T = marks.map((m, i) => ({ ...m, n: i + 1, px: M.X(m.x), py: M.Y(m.z) })); for (const t of T) { const I = ISLANDS.find((q) => q.id === t.island), a = Math.atan2(t.px - M.X(I.x), t.py - M.Y(I.z)); t.ux = t.px + Math.sin(a) * 26; t.uy = t.py + Math.cos(a) * 26; }
  for (let k = 0; k < 90; k++) for (let i = 0; i < T.length; i++) { for (const N of NAMES) { const dx = T[i].ux - N.x, dy = T[i].uy - (N.y - 7); if (Math.abs(dx) < N.w + 14 && Math.abs(dy) < 24) T[i].uy += dy < 0 ? -1.6 : 1.6; } for (let j = 0; j < T.length; j++) { if (i === j) continue; for (const [qx, qy, need] of [[T[j].ux, T[j].uy, 31], [T[j].px, T[j].py, 20]]) { const dx = T[i].ux - qx || 0.1 * (i - j), dy = T[i].uy - qy || 0.1, d = Math.hypot(dx, dy); if (d < need) { T[i].ux += dx / d * 1.4; T[i].uy += dy / d * 1.4; } } } T[i].ux = Math.max(M.x + 20, Math.min(M.x + M.w - 20, T[i].ux)); T[i].uy = Math.max(M.y + 20, Math.min(M.y + M.h - 20, T[i].uy)); }
  for (const t of T) { g.strokeStyle = RED; g.lineWidth = 1.6; line([[t.px, t.py], [t.ux, t.uy]]); g.stroke(); g.fillStyle = RED; g.beginPath(); g.arc(t.px, t.py, 3.6, 0, 7); g.fill(); }
  const badge = (x, y, n, r = 12.5) => { g.fillStyle = '#f6ecd2'; g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = RED; serif(16, 'bold'); text(String(n), x, y + 5.6, 'center'); };
  for (const t of T) badge(t.ux, t.uy, t.n);
  // the edge of the sheet: a double line with the degrees marked off
  box(M, 2.6); g.lineWidth = 1.2; g.strokeRect(M.x - 11, M.y - 11, M.w + 22, M.h + 22);
  for (const [len, hor] of [[M.w, true], [M.h, false]]) { const n = Math.round(len / 38); for (let i = 0; i < n; i += 2) for (const s of [0, 1]) { g.fillStyle = INK; if (hor) g.fillRect(M.x + len * i / n, s ? M.y + M.h + 2 : M.y - 9, len / n, 7); else g.fillRect(s ? M.x + M.w + 2 : M.x - 9, M.y + len * i / n, 7, len / n); } }
  { const km = 1000 * M.k, x = M.x + M.w - 40 - km * 2, y = M.y + M.h - 34; g.strokeStyle = INK; g.lineWidth = 1.4; for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? PAPER : INK; g.fillRect(x + i * km / 2, y, km / 2, 7); g.strokeRect(x + i * km / 2, y, km / 2, 7); } serif(15, 'italic'); g.fillStyle = INK; text('0', x, y - 6, 'center'); text('1', x + km, y - 6, 'center'); text('2 km', x + km * 2, y - 6, 'center'); }
  yield;

  // the title
  const CX = 1000, CWD = W - CX - 34; g.fillStyle = INK; serif(41, 'italic bold'); text('The waters you charted', CX + CWD / 2, 76, 'center');
  { g.strokeStyle = INK; g.lineWidth = 1.6; const y = 100, m = CX + CWD / 2; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(m + s * 12, y); g.bezierCurveTo(m + s * 60, y - 13, m + s * 90, y + 13, m + s * 190, y); g.stroke(); } g.fillStyle = RED; line([[m, y - 6], [m + 7, y], [m, y + 6], [m - 7, y]], true); g.fill(); }
  // the two harbour plans
  const q1 = marks.find((m) => m.pts), q31 = marks.find((m) => m.id === 'q31'), PW = (CWD - 18) / 2, PH = 262, PY = 126, num = (m) => marks.indexOf(m) + 1;
  const title = (P, t) => { serif(18, 'italic bold'); g.fillStyle = INK; text(t, P.x + P.w / 2, P.y + P.h + 23, 'center'); };
  if (q1) {
    const P = plan(CX, PY, PW, PH, 1.36, -1490, -2985); g.save(); inside(P); g.fillStyle = SEA; g.fillRect(P.x, P.y, P.w, P.h); coast(P, P.x - 6, P.y - 6, Math.max(P.w, P.h) + 12, 66, true);
    for (const [x, z] of [[-1430, -2905], [-1410, -2950], [-1465, -2902], [-1424, -2990], [-1500, -2905], [-1440, -3030], [-1475, -2960]]) if (q1.pts.every(([a, b]) => Math.hypot(a - x, b - z) > 13)) sounding(P, x, z, 15);
    const L = q1.pts.map(([x, z]) => [P.X(x), P.Y(z)]); g.strokeStyle = 'rgba(246,236,210,.75)'; g.lineWidth = 9; line(L); g.stroke(); g.strokeStyle = RED; g.lineWidth = 3; g.setLineDash([9, 6]); line(L); g.stroke(); g.setLineDash([]);
    { const [a, b] = [L[L.length - 2], L[L.length - 1]], t = Math.atan2(b[1] - a[1], b[0] - a[0]); g.fillStyle = RED; line([[b[0] + Math.cos(t) * 9, b[1] + Math.sin(t) * 9], [b[0] + Math.cos(t + 2.5) * 11, b[1] + Math.sin(t + 2.5) * 11], [b[0] + Math.cos(t - 2.5) * 11, b[1] + Math.sin(t - 2.5) * 11]], true); g.fill(); }
    for (const [x, z] of q1.pts) { serif(16, 'italic bold'); g.fillStyle = RED; text(String(Math.round(-ground(x, z))), P.X(x) + 13, P.Y(z) + 5); }
    badge(L[0][0], L[0][1] - 17, num(q1)); g.restore(); box(P, 2); title(P, 'Gullhaven quay'); yield;
  }
  if (q31) {
    const P = plan(CX + PW + 18, PY, PW, PH, 0.86, 545, 5405); g.save(); inside(P); g.fillStyle = SEA; g.fillRect(P.x, P.y, P.w, P.h); coast(P, P.x - 6, P.y - 6, Math.max(P.w, P.h) + 12, 66, true);
    for (const [x, z] of [[440, 5320], [500, 5300], [560, 5290], [620, 5310], [660, 5340], [420, 5370]]) sounding(P, x, z, 15);
    const q = q31.post || [q31.x, q31.z], x = P.X(q[0]), y = P.Y(q[1]); if (q31.post) { const L = [[P.X(q31.x), P.Y(q31.z)], [x, y]]; for (const [w, c] of [[8, 'rgba(246,236,210,.75)'], [3, RED]]) { g.lineWidth = w; g.strokeStyle = c; g.setLineDash(c === RED ? [8, 6] : []); line(L); g.stroke(); } g.setLineDash([]); g.fillStyle = RED; g.beginPath(); g.arc(L[0][0], L[0][1], 5, 0, 7); g.fill(); }
    g.strokeStyle = RED; g.lineWidth = 2.6; line([[x, y], [x, y - 25]]); g.stroke(); g.fillStyle = RED; line([[x, y - 26], [x + 18, y - 20], [x, y - 13]], true); g.fill(); g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); badge(P.X(q31.x) - 21, P.Y(q31.z) - 4, num(q31)); g.restore(); box(P, 2); title(P, 'The Whalebone landing'); yield;
  }
  // the marks by name
  { const y0 = q1 || q31 ? PY + PH + 66 : 150, two = marks.length > 12, rows = two ? Math.ceil(marks.length / 2) : marks.length, dy = Math.min(38, (H - 60 - y0 - 34) / Math.max(1, rows)); g.fillStyle = INK; serif(21, 'italic bold'); text('Your marks', CX, y0); g.strokeStyle = INK; g.lineWidth = 1.2; line([[CX, y0 + 9], [CX + CWD, y0 + 9]]); g.stroke();
    marks.forEach((m, i) => { const x = CX + (i >= rows ? CWD / 2 + 4 : 0) + 13, y = y0 + 34 + (i % rows) * dy, I = ISLANDS.find((q) => q.id === m.island); badge(x, y - 5, i + 1); g.fillStyle = INK; serif(two ? 17.5 : 20); text(m.name, x + 22, y); if (!two) { const w = g.measureText(m.name).width; serif(17, 'italic'); g.fillStyle = INK2; text(I.name, x + 32 + w, y); } else { serif(14, 'italic'); g.fillStyle = INK2; text(I.name, x + 22, y + 15); } }); }
  // a little ship under the list, where there is room for her
  { const two = marks.length > 12, y0 = (q1 || q31 ? PY + PH + 66 : 150) + 34 + (two ? Math.ceil(marks.length / 2) : marks.length) * 38, room = H - 40 - y0; if (room > 74) { const k = Math.min(1.25, room / 100), x = CX + CWD / 2, y = y0 + room / 2 + 36 * k, p = (L, fill, close = true) => { line(L.map(([a, b]) => [x + a * k, y - b * k]), close); if (fill) { g.fillStyle = fill; g.fill(); } g.stroke(); }; g.strokeStyle = INK; g.lineWidth = 1.6;
    for (const m of [-20, 12]) { p([[m, 8], [m, 84]], null, false); for (const [b, t, w0, w1] of [[18, 44, 17, 14], [47, 64, 13, 10], [66, 78, 9, 7]]) { g.beginPath(); g.moveTo(x + (m - w0) * k, y - b * k); g.lineTo(x + (m - w1) * k, y - t * k); g.lineTo(x + (m + w1) * k, y - t * k); g.lineTo(x + (m + w0) * k, y - b * k); g.quadraticCurveTo(x + (m + 3) * k, y - (b + 7) * k, x + (m - w0) * k, y - b * k); g.fillStyle = '#f6ecd2'; g.fill(); g.stroke(); } }
    p([[50, 20], [30, 14], [16, 60]], '#f6ecd2'); p([[-42, 14], [-38, -4], [28, -4], [38, 9], [52, 20], [36, 11], [-30, 9]], '#8c6a48'); g.strokeStyle = 'rgba(62,112,118,.75)'; for (const [a, b, w] of [[-70, -8, 60], [-10, -10, 74], [30, -16, 50], [-60, -17, 70]]) { g.beginPath(); for (let i = 0; i <= 24; i++) { const u = x + (a + w * i / 24) * k, v = y - (b + Math.sin(i * 0.8) * 1.7) * k; if (i) g.lineTo(u, v); else g.moveTo(u, v); } g.stroke(); } } }
  // the folds
  for (const x of [W / 3, W * 2 / 3]) { const q = g.createLinearGradient(x - 7, 0, x + 7, 0); q.addColorStop(0, 'rgba(110,80,40,0)'); q.addColorStop(0.5, 'rgba(110,80,40,.13)'); q.addColorStop(0.56, 'rgba(255,250,232,.3)'); q.addColorStop(1, 'rgba(255,250,232,0)'); g.fillStyle = q; g.fillRect(x - 7, 0, 14, H); }
  g.restore();
}

/** Picture and frame in one: the picture's face, then four mitred bars with a bevel, coloured from the strip of wood under the picture. */
function frameGeometry() {
  const { w, h, frame: b, deep } = HANG, pos = [], uv = [], idx = [], v1 = 1 - PIC / CH;
  const quad = (P, U) => { const n = pos.length / 3; for (const p of P) pos.push(...p); for (const u of U) uv.push(...u); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const X = w / 2, Y = h / 2, O = [[-X - b, -Y - b], [X + b, -Y - b], [X + b, Y + b], [-X - b, Y + b]], I = [[-X, -Y], [X, -Y], [X, Y], [-X, Y]], R = [[-X - b * 0.55, -Y - b * 0.55], [X + b * 0.55, -Y - b * 0.55], [X + b * 0.55, Y + b * 0.55], [-X - b * 0.55, Y + b * 0.55]];
  quad([[-X, -Y, 0.012], [X, -Y, 0.012], [X, Y, 0.012], [-X, Y, 0.012]], [[0, v1], [1, v1], [1, 1], [0, 1]]);
  const wood = (row, a, c) => { const v = (3 - row + 0.5) / 4 * v1; return [[a, v - v1 * 0.09], [c, v - v1 * 0.09], [c, v + v1 * 0.09], [a, v + v1 * 0.09]]; };   // rows of the strip: lit, middle, dark, edge
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, z = (p, d) => [p[0], p[1], d], outer = [1, 2, 0, 2][i], inner = [0, 2, 2, 1][i], a = i * 0.21, c = a + (i % 2 ? 0.3 : 0.45);
    quad([z(O[i], 0), z(O[j], 0), z(O[j], deep * 0.7), z(O[i], deep * 0.7)], wood(3, a, c)); quad([z(O[i], deep * 0.7), z(O[j], deep * 0.7), z(R[j], deep), z(R[i], deep)], wood(outer, a, c)); quad([z(R[i], deep), z(R[j], deep), z(I[j], 0.012), z(I[i], 0.012)], wood(inner, a, c)); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(idx); G.computeBoundingSphere(); return G;
}
function woodStrip(g) { const h = (CH - PIC) / 4; ['#a06c43', '#875735', '#6a4228', '#4e3120'].forEach((c, r) => { g.fillStyle = c; g.fillRect(0, PIC + r * h, CW, h + 1); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${i % 2 ? '40,22,10' : '230,180,120'},.10)`; g.fillRect(rnd(i, r) * CW, PIC + r * h + rnd(i, r + 4) * h, 60 + rnd(i, r + 8) * 260, 1); } }); }

export function createWatersChart({ world }) {
  let cv = null, job = null, mesh = null, key = '', dark = -1;
  const day = new THREE.Color(0xfff8ec), night = new THREE.Color(0xe9d0a0);
  function start(marks) { cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const g = cv.getContext('2d'); woodStrip(g); job = drawChart(g, CW, PIC, { ground: (x, z) => world.groundAt(x, z), marks }); }
  function hang() {
    if (mesh) { mesh.material.map.image = cv; mesh.material.map.needsUpdate = true; return; }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; mesh = new THREE.Mesh(frameGeometry(), new THREE.MeshBasicMaterial({ map: t })); mesh.name = 'waters-chart'; mesh.castShadow = mesh.receiveShadow = false;
  }
  return {
    get mesh() { return mesh; }, get canvas() { return cv; }, get busy() { return !!job; },
    /** room: town-rooms.js' museum, furnished. A step a frame until the chart hangs; after that only its light. */
    update(room, marksOf) {
      if (mesh && !job && mesh.parent === room.mesh && mesh.visible) { if (!room.mesh.visible) return; const d = Math.max(0, Math.min(1, (SHARED.night.value - 0.15) / 0.5)); if (d !== dark) { dark = d; mesh.material.color.lerpColors(day, night, d); } return; }
      if (job) { if (!job.next().done) return; job = null; hang(); }
      if (!mesh || !mesh.visible) { const M = marksOf(), k = JSON.stringify(M); if (k !== key || !mesh) { key = k; start(M); if (mesh) mesh.visible = true; return; } mesh.visible = true; }
      if (mesh.parent !== room.mesh) { const R = room.room; mesh.position.set(HANG.x, (R.y0 || 0) + HANG.y, R.z0 + 0.012); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; room.mesh.add(mesh); mesh.updateMatrixWorld(true); dark = -1; }
    },
    hide() { job = null; key = ''; if (mesh) { mesh.visible = false; mesh.removeFromParent(); } },
  };
}
