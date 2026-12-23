// Tidewright: the found story in the world, from Hale's chart room to the Long Gate (Phase 7, agent story).
// The words, the rules and the save are in story.js (story.p7); this module puts the pieces where they lie and runs them.
//
//   createTavaren({ scene, world, state, player, camera, journal?, story, discoveries?, ruins?, wrecks?, lighthouse? }) -> api
//     api.update(dt, t, focus)   once per frame: what is in reach (E), the fire, the dawn the gate rises, rumours heard ashore
//     api.collide(p, r) -> bool  the Long Gate's wall, gate, passage and the fallen stone behind it (also wrapped into
//                                world.reefCollide here, so index.html need not chain it); api.solidAt(x, y, z) for the camera
//     api.sites                  { chart, sub, wren, sill, gate, ada } world positions (tests)
//     api.use(id)                tests: as if E were pressed beside interaction `id`; api.near: the one in reach now
//     api.toasts                 the last toasts shown (tests)
//
// Where things are (decided here; docs/WRITING.md section 8, docs/drafts/phase7-found-story.md):
//   chart room   the shrine of the sunken temple off Emberpeak (discoveries.js), behind the three-suns door: three carved
//                wall panels and Hale's page on the floor. Hidden behind the door until it opens.
//   submarine    Okafor's fourth page, in a tin wedged by the open forward escape hatch on her back (wrecks.js 'sub').
//                Shown once the chart room is known.
//   the Wren     a small wreck on the trench lip, about 180 m from the gate toward Whalebone: the storm caught her there
//                after the second page. Her two log leaves are in the stern and by the bow.
//   Ada's notes  one pinned to the bell bracket on the lighthouse gallery, one under the oil jug in the keeper's cottage,
//                with the stoppered flask beside it (lighthouse.js BELL_NOTE, OIL_JUG).
//   the sill     a stone sill at the head of the Tide Stair (ruins.js), awash at mean tide; a standing stone with tide marks
//                beside it, the notch and the oil cup. The fire is lit here: the flask, the cays light relit, after dark,
//                at a spring low water (story.js fireBlocker).
//   the gate     on the line from the Lantern Cays light through the sill, where it meets the trench lip: a straight harbour
//                wall whose top is 40 m down (Okafor's shelf), the Long Gate in it, a short passage, then fallen stone with
//                a gap you can see through: a wide stair down into the dark and the first houses of the drowned capital.
//                The way in is sealed; the capital is a region for a later phase.
import * as THREE from 'three';
import { ISLANDS } from './atlas.js';
import * as P from './poi-props.js';
import { sdBox, pushOut } from './poi-sdf.js';
import { gameHours } from './tides.js';
import { TOWER, BELL_NOTE, OIL_JUG } from './lighthouse.js';
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
const TAU = Math.PI * 2;
// Every number of the layout in one place.
export const TAV = {
  temple: { ry: 2.75, y0: -23.3, rise: 3.4 },             // discoveries.js: the temple terrace bearing (bM) and its shrine floor
  sub: { cy: 2.3, R: 2.3, hatchZ: 15.0 },                 // wrecks.js SUB: the forward escape hatch on her back
  stair: { bear: 5.25, from: 300, edge: -3.6, sillTop: -0.15, back: 4 },   // ruins.js stair(): where the steps start
  gate: { top: -40, open: 4, halfW: 4, height: 12, wall: 60, thick: 3, passage: 14, maxDepth: -63, lip: -85, search: 6000 },
  wren: { along: 180, len: 14 },
  reach: 2.3, rumourGap: 45,                               // seconds between two rumours heard ashore
  lod: 420,                                                // m: the near meshes show within this of the camera
};

/** The gate's place: march from the sill along the line from the cays light until the seabed falls past maxDepth. Pure. */
export function gateSite(G, light, sill) {
  const dx = sill.x - light.x, dz = sill.z - light.z, L = Math.hypot(dx, dz) || 1, fx = dx / L, fz = dz / L;
  // the lip: the first place on the line where the seabed has fallen far past the shelf; then back up onto the shelf
  for (let d = 60; d < TAV.gate.search; d += 10) {
    if (G(sill.x + fx * d, sill.z + fz * d) > TAV.gate.lip) continue;
    let b = d; while (b > d - 400 && G(sill.x + fx * b, sill.z + fz * b) < TAV.gate.maxDepth) b -= 4;
    b -= 6; const x = sill.x + fx * b, z = sill.z + fz * b;
    return { x, z, fx, fz, floor: G(x, z), found: true };
  }
  const x = sill.x + fx * 3500, z = sill.z + fz * 3500;
  return { x, z, fx, fz, floor: G(x, z), found: false };
}
/** The sill: the head of the Tide Stair (the same march as ruins.js stair()), a few metres back toward the island. Pure. */
export function sillSite(G) {
  const M = ISL.mangrove, S = TAV.stair, fx = Math.sin(S.bear), fz = Math.cos(S.bear);
  let d0 = S.from; while (d0 < 800 && G(M.x + fx * d0, M.z + fz * d0) > S.edge) d0 += 3;
  const d = d0 - S.back;
  return { x: M.x + fx * d, z: M.z + fz * d, fx, fz, ground: G(M.x + fx * d, M.z + fz * d) };
}

export function createTavaren({ scene, world, state, player = null, camera = null, journal = null, story, discoveries = null, ruins = null, wrecks = null, lighthouse = null }) {
  const p7 = story.p7, G = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -30; };
  const root = new THREE.Group(); root.name = 'tavaren'; scene.add(root);
  const toasts = [];
  const toast = (title, line, secs = 7) => {
    toasts.push(title); if (toasts.length > 20) toasts.shift();
    const e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    if (journal && journal.toast) journal.toast(`<b>${e(title)}</b><br>${e(line)}`, secs);
    else if (player && player.say) player.say(`${title}. ${line}`);
  };
  const solids = [];           // oriented boxes { x, y, z, hx, hy, hz, ry } that the diver and the camera bump into
  const gateBox = { x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 0, ry: 0 };
  const meshes = [];           // { mesh, x, z } near meshes, shown within TAV.lod of the camera
  const addMesh = (b, x, z, name, lightAt = null) => { const m = b.mesh(lightAt); m.name = name; root.add(m); meshes.push({ mesh: m, x, z }); return m; };
  const inter = [];            // E interactions { id, x, y, z, reach, enabled(), label(), use() }
  const read = (id) => () => {
    const res = p7.read(id); if (!res) return;
    if (res.chart) toast(...p7.TOASTS.chart);
    if (res.ending) setTimeout(() => toast(...p7.TOASTS.end, 9), 400);
  };
  const addRead = (id, at, label, extra = () => true) => inter.push({ id, ...at, reach: at.reach || TAV.reach, enabled: () => p7.available(id) && extra(), label: () => label, use: read(id) });
  const sites = {};

  // ---------------------------------------------------------------------------------------------------------------
  // The chart room: the temple shrine off Emberpeak
  // ---------------------------------------------------------------------------------------------------------------
  const templeDef = discoveries && discoveries.defs ? (discoveries.defs.find((r) => r.d && r.d.id === 'temple') || {}).d : null;
  const doorOpen = () => !!(discoveries && discoveries.isFound && discoveries.isFound('temple-door'));
  if (templeDef) {
    const ry = TAV.temple.ry, c = Math.cos(ry), s = Math.sin(ry), sy = TAV.temple.y0 + TAV.temple.rise;
    const L = (u, v, y) => ({ x: templeDef.x + u * c + v * s, y, z: templeDef.z - u * s + v * c });
    const b = new P.Batch(), INK = '#5d5446', STONE = '#b5ad98';
    // three panels: left wall (steps), right wall (boats), back wall above the altar (the knot line). Grooves are thin dark bars.
    const panel = (u, v, y, rot, w, h, grooves) => {
      const p = L(u, v, y); b.add(P.boxG(), p.x, p.y, p.z, { ry: ry + rot, sx: w, sy: h, sz: 0.08, color: STONE, jitter: 0.05 });
      for (const [gx, gy, gw, ga] of grooves) { const q = L(u, v, y); const ox = gx * Math.cos(ry + rot), oz = -gx * Math.sin(ry + rot), nx = Math.sin(ry + rot) * 0.05, nz = Math.cos(ry + rot) * 0.05;
        b.add(P.boxG(), q.x + ox + nx, y + gy, q.z + oz + nz, { ry: ry + rot, rz: ga, sx: gw, sy: 0.035, sz: 0.03, color: INK, jitter: 0 }); }
    };
    const coast = []; for (let k = 0; k < 9; k++) coast.push([-0.8 + k * 0.2, 0.25 + Math.sin(k * 0.9) * 0.1, 0.22, Math.cos(k * 0.9) * 0.5]);
    const lower = coast.map(([x, y, w, a]) => [x, y - 0.35, w, a]);
    const steps = []; for (let k = 0; k < 5; k++) steps.push([-0.05 + k * 0.1, 0.05 - k * 0.1, 0.1, 0]);
    panel(-3.3, -1, sy + 1.7, Math.PI / 2, 2.0, 1.3, [...coast, ...lower, ...steps]);
    const boats = []; for (let k = 0; k < 6; k++) boats.push([-0.6 + (k % 3) * 0.3, 0.2 - Math.floor(k / 3) * 0.25, 0.2, 0.15]);
    panel(3.3, -1, sy + 1.7, -Math.PI / 2, 2.0, 1.3, [...coast.slice(0, 5), ...boats, [0.1, -0.45, 1.4, 0]]);
    panel(0, -4.3, sy + 2.4, 0, 2.6, 1.1, [[-0.8, 0.3, 1.5, -0.02], [-0.4, 0, 1.3, -0.9], [0.4, -0.3, 0.25, 0.8], [0.5, -0.3, 0.25, -0.8]]);
    const pg = L(-1.2, 0.8, sy + 0.04); b.add(P.boxG(), pg.x, pg.y, pg.z, { ry: ry + 0.4, sx: 0.24, sy: 0.01, sz: 0.32, color: '#e8dfc6', jitter: 0 });
    addMesh(b, templeDef.x, templeDef.z, 'tav-chart', () => 0.35);
    const at = (u, v, y, reach = 2.0) => ({ ...L(u, v, y), reach });
    addRead('c01', at(-2.8, -1, sy + 1.4), 'read the carving on the left wall', doorOpen);
    addRead('c02', at(2.8, -1, sy + 1.4), 'read the carving on the right wall', doorOpen);
    addRead('c03', at(0, -3.6, sy + 2.0), 'read the carving above the altar', doorOpen);
    addRead('c04', at(-1.2, 0.8, sy + 0.4, 1.8), 'read the page on the floor', doorOpen);
    sites.chart = L(0, -1, sy);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The submarine: Okafor's fourth page in a tin by the open forward hatch
  // ---------------------------------------------------------------------------------------------------------------
  let subTin = null;
  function placeSub() {   // wrecks.js sites its own wrecks on its first update, so this waits until the submarine is there
    const subSec = wrecks && wrecks.sections ? wrecks.sections.find((s) => s.id === 'sub') : null; if (!subSec) return false;
    const v = new THREE.Vector3(0.55, TAV.sub.cy + TAV.sub.R + 0.08, TAV.sub.hatchZ).applyMatrix4(subSec.M);
    const b = new P.Batch(); b.add(P.boxG(), v.x, v.y, v.z, { ry: 0.4, sx: 0.22, sy: 0.08, sz: 0.3, color: '#6d6a5a', jitter: 0.1 });
    subTin = addMesh(b, v.x, v.z, 'tav-sub-tin');
    addRead('c05', { x: v.x, y: v.y + 0.2, z: v.z }, 'open the tin by the hatch');
    sites.sub = { x: v.x, y: v.y, z: v.z };
    return true;
  }
  placeSub();

  // ---------------------------------------------------------------------------------------------------------------
  // Ada's notes and the stoppered flask (Lantern Cays)
  // ---------------------------------------------------------------------------------------------------------------
  {
    const wh = (x, z) => { const h = world.walkHeight ? world.walkHeight(x, z) : null; return Number.isFinite(h) ? h : G(x, z); };
    const b = new P.Batch();
    b.add(P.boxG(), BELL_NOTE.x, BELL_NOTE.y, BELL_NOTE.z, { ry: TOWER.GAL_A, sx: 0.16, sy: 0.2, sz: 0.02, color: '#ece3c9', jitter: 0 });
    const jy = wh(OIL_JUG.x, OIL_JUG.z);
    b.add(P.cylG(), OIL_JUG.x, jy + 0.22, OIL_JUG.z, { sx: 0.22, sy: 0.44, sz: 0.22, color: '#8a5a3a' });
    b.add(P.boxG(), OIL_JUG.x + 0.05, jy + 0.01, OIL_JUG.z + 0.24, { ry: 0.3, sx: 0.2, sy: 0.01, sz: 0.26, color: '#ece3c9', jitter: 0 });
    addMesh(b, TOWER.X, TOWER.Z, 'tav-ada');
    const fb = new P.Batch(); fb.add(P.sphG(), OIL_JUG.x + 0.34, jy + 0.13, OIL_JUG.z - 0.1, { sx: 0.16, sy: 0.22, sz: 0.1, color: '#6b5a40' });
    fb.add(P.cylG(), OIL_JUG.x + 0.34, jy + 0.27, OIL_JUG.z - 0.1, { sx: 0.05, sy: 0.08, sz: 0.05, color: '#3a2e22' });
    const flaskMesh = addMesh(fb, TOWER.X, TOWER.Z, 'tav-flask');
    flaskMesh.userData.hideWhen = () => p7.hasFlask;
    addRead('c08', { x: BELL_NOTE.x, y: BELL_NOTE.y, z: BELL_NOTE.z, reach: 1.8 }, 'read the note pinned by the bell');
    addRead('c09', { x: OIL_JUG.x, y: jy + 0.5, z: OIL_JUG.z, reach: 1.9 }, 'read the note under the oil jug');
    inter.push({ id: 'flask', x: OIL_JUG.x + 0.34, y: jy + 0.5, z: OIL_JUG.z - 0.1, reach: 1.9, enabled: () => p7.isRead('c09') && !p7.hasFlask,
      label: () => 'take the stoppered flask and fill it from the jug',
      use: () => { if (p7.takeFlask()) toast('Ada\'s stoppered flask', 'You fill it from the oil jug. The narrow strap fits over your coat.'); } });
    sites.ada = { bell: { ...BELL_NOTE }, jug: { x: OIL_JUG.x, y: jy, z: OIL_JUG.z } };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The sill at the head of the Tide Stair, and the fire
  // ---------------------------------------------------------------------------------------------------------------
  const sill = sillSite(G);
  {
    const ry = Math.atan2(sill.fx, sill.fz), c = Math.cos(ry), s = Math.sin(ry), top = TAV.stair.sillTop;
    const L = (a, f) => ({ x: sill.x + a * c + f * s, z: sill.z - a * s + f * c });
    const b = new P.Batch(), g0 = sill.ground - 0.6;
    b.add(P.boxG(), sill.x, (top + g0) / 2, sill.z, { ry, sx: 5, sy: top - g0, sz: 3.4, color: '#a89c82' });
    for (let k = 0; k < 3; k++) { const p = L(-1.6 + k * 1.6, 1.7); b.add(P.boxG(), p.x, top - 0.08, p.z, { ry, sx: 1.5, sy: 0.18, sz: 0.25, color: k === 1 ? '#8f846c' : '#9d927a' }); }
    const n = L(0, 1.72); b.add(P.boxG(), n.x, top + 0.02, n.z, { ry: ry + Math.PI / 4, sx: 0.22, sy: 0.06, sz: 0.22, color: '#5a5040', jitter: 0 });   // the notch
    b.add(P.cylG(), sill.x, top + 0.08, sill.z, { sx: 1.1, sy: 0.16, sz: 1.1, color: '#7d725e' });   // the fire hollow
    const st = L(3.2, -0.4), sg = G(st.x, st.z); b.add(P.boxG(), st.x, (sg + 1.4) / 2, st.z, { ry: ry + 0.1, sx: 0.8, sy: 1.4 - sg, sz: 0.5, color: '#b4a68c' });
    for (let m = 0; m < 6; m++) { const yy = -0.6 + m * (0.12 + m * 0.05); b.add(P.boxG(), st.x - Math.sin(ry) * 0.26, yy, st.z - Math.cos(ry) * 0.26, { ry: ry + 0.1, sx: 0.6, sy: 0.04, sz: 0.04, color: m % 2 ? '#6a2a1c' : '#3a3026', jitter: 0 }); }
    const cup = L(-1.6, 0.4); b.add(P.cylG(), cup.x, top + 0.1, cup.z, { sx: 0.16, sy: 0.12, sz: 0.16, color: '#a0603a' });
    addMesh(b, sill.x, sill.z, 'tav-sill');
    addRead('c10', { x: st.x - Math.sin(ry) * 0.7, y: 0.2, z: st.z - Math.cos(ry) * 0.7, reach: 2.4 }, 'read the tide marks on the standing stone');
    addRead('c11', { x: n.x, y: top + 0.3, z: n.z, reach: 2.4 }, 'look at the notch in the sill');
    addRead('c12', { x: cup.x, y: top + 0.3, z: cup.z, reach: 2.2 }, 'look at the clay cup');
    inter.push({ id: 'fire', x: sill.x, y: top + 0.3, z: sill.z, reach: 3.2, enabled: () => p7.hasFlask && !p7.fireAt,
      label: () => 'set the oil above the notch and light it', use: lightFire });
    sites.sill = { x: sill.x, y: top, z: sill.z, fx: sill.fx, fz: sill.fz };
  }
  // the fire: a flame and a far glow (it has to be seen from the gate, 3 km off)
  const flameTex = (() => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.25, 'rgba(255,190,90,0.9)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: '#ffd08a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  flame.name = 'tav-fire'; flame.position.set(sill.x, TAV.stair.sillTop + 0.7, sill.z); flame.visible = false; root.add(flame);
  let tremorAt = -1;
  function lightFire() {
    const why = p7.strike(!!(lighthouse && lighthouse.isLit));   // judged by the host's sea, written on this player's own calendar (story.js)
    if (why) { toast('Not yet', why, 6); return; }
    toast(...p7.TOASTS.fire); tremorAt = 6;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The Long Gate on the trench lip, the passage, the sealed way in and the view of the drowned capital
  // ---------------------------------------------------------------------------------------------------------------
  const light = { x: TOWER.X, z: TOWER.Z };
  const gate = gateSite(G, light, sill);
  const GA = TAV.gate, gry = Math.atan2(gate.fx, gate.fz), gc = Math.cos(gry), gs = Math.sin(gry);
  const GL = (a, f) => ({ x: gate.x + a * gc + f * gs, z: gate.z - a * gs + f * gc });
  const F = gate.floor;
  const gateLocal = (x, z) => { const dx = x - gate.x, dz = z - gate.z; return { a: dx * gc - dz * gs, f: dx * gs + dz * gc }; };
  let gateSlab = null;
  {
    const b = new P.Batch(), W = '#7d7868', W2 = '#6d6a5c';
    const box = (a, f, y0, y1, ha, hf, color = W) => { const p = GL(a, f), yc = (y0 + y1) / 2, hy = (y1 - y0) / 2; b.add(P.boxG(), p.x, yc, p.z, { ry: gry, sx: ha * 2, sy: hy * 2, sz: hf * 2, color, jitter: 0.08 }); solids.push({ x: p.x, y: yc, z: p.z, hx: ha, hy, hz: hf, ry: gry }); };
    // the wall: 10 m blocks either side of the opening, from the seabed up to 40 m down (Okafor's shelf)
    for (const side of [-1, 1]) for (let a = GA.halfW; a < GA.wall; a += 10) {
      const am = side * (a + 5), p = GL(am, 0), g = Math.max(-95, Math.min(G(p.x, p.z), G(GL(side * a, 0).x, GL(side * a, 0).z), G(GL(side * (a + 10), 0).x, GL(side * (a + 10), 0).z)) - 1);
      box(am, 0, g, GA.top, 5, GA.thick, (a / 10) % 2 ? W : W2);
      if ((a / 10) % 3 === 1) box(am, -GA.thick - 0.4, GA.top - 0.4, GA.top + 0.2, 4.6, 0.4, '#8a8472');   // a coping course on the harbour side
    }
    box(0, 0, F + GA.height, GA.top, GA.halfW + 1, GA.thick, W2);                 // over the gate
    box(0, 0, F - 3, F, GA.halfW + 1, GA.thick);                                  // the sill of the gate
    // the passage behind it, toward the deep: two walls and a roof
    for (const side of [-1, 1]) box(side * (GA.halfW + 0.6), GA.thick + GA.passage / 2, F - 1, F + GA.height, 0.6, GA.passage / 2);
    box(0, GA.thick + GA.passage / 2, F + GA.height, F + GA.height + 1.5, GA.halfW + 1.2, GA.passage / 2, W2);
    // the fallen stone that closes it, with a gap too small for a diver but wide enough to look through
    const fz = GA.thick + GA.passage + 1, gapY = F + 8.4;
    box(-(GA.halfW + 0.5) / 2 - 0.25, fz, F - 1, F + GA.height, (GA.halfW - 0.5) / 2 + 0.05, 1.2, '#6a665a');
    box((GA.halfW + 0.5) / 2 + 0.25, fz, F - 1, F + GA.height, (GA.halfW - 0.5) / 2 + 0.05, 1.2, '#6a665a');
    box(0, fz, F - 1, gapY, 0.55, 1.2, '#6a665a'); box(0, fz, gapY + 0.6, F + GA.height, 0.55, 1.2, '#6a665a');
    // the harbour master's bar, broken in two on the passage floor, and the stone box with the tablet above it
    { const p = GL(-1.6, GA.thick + 3), q = GL(1.2, GA.thick + 5.5); b.add(P.boxG(), p.x, F + 0.35, p.z, { ry: gry + 1.3, sx: 0.7, sy: 0.7, sz: 4.2, color: '#5d5a50' }); b.add(P.boxG(), q.x, F + 0.35, q.z, { ry: gry + 1.9, sx: 0.7, sy: 0.7, sz: 3.6, color: '#5d5a50' }); }
    const tb = GL(-(GA.halfW - 0.3), GA.thick + 8); b.add(P.boxG(), tb.x, F + 0.45, tb.z, { ry: gry, sx: 0.8, sy: 0.9, sz: 1.0, color: '#77705e' });
    b.add(P.boxG(), tb.x, F + 1.25, tb.z, { ry: gry, sx: 0.08, sy: 0.6, sz: 0.5, color: '#b0805a' });
    // the view through the gap: a wide stair down into the dark, and the first houses of the city below it
    for (let k = 0; k < 30; k++) { const f = fz + 3 + k * 1.6, p = GL(0, f), y = F - 1.2 - k * 1.1, g = G(p.x, p.z); if (y < g - 0.5) break; b.add(P.boxG(), p.x, (y + Math.max(g, y - 4)) / 2, p.z, { ry: gry, sx: 22, sy: y - Math.max(g, y - 4), sz: 1.7, color: k % 2 ? '#6f6a5c' : '#666254' }); }
    let seed = 41; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 18; k++) {
      const f = fz + 22 + rnd() * 70, a = (rnd() - 0.5) * 90, p = GL(a, f), g = G(p.x, p.z), top = F - 14 - (f - fz) * 0.45 - rnd() * 8;
      if (top < g + 2) continue;
      b.add(P.boxG(), p.x, (top + g) / 2, p.z, { ry: gry + (rnd() - 0.5) * 0.2, sx: 4 + rnd() * 6, sy: top - g, sz: 4 + rnd() * 6, color: '#59574e', jitter: 0.1 });
      if (rnd() < 0.5) b.add(P.boxG(), p.x, top + 0.6, p.z, { ry: gry, sx: 2.2, sy: 1.2, sz: 2.2, color: '#4e4c45' });
    }
    addMesh(b, gate.x, gate.z, 'tav-gate');
    // the gate itself: its own mesh, it rises
    const gb = new P.Batch(), gp = GL(0, 0);
    gb.add(P.boxG(), 0, 0, 0, { sx: GA.halfW * 2 + 0.4, sy: GA.height + 1, sz: 0.9, color: '#6a5e4c', jitter: 0.12 });
    for (let k = 0; k < 5; k++) gb.add(P.boxG(), 0, -GA.height / 2 + 1.5 + k * 2.4, 0.5, { sx: GA.halfW * 2, sy: 0.25, sz: 0.12, color: '#55493a', jitter: 0 });
    gb.add(P.boxG(), 0, 1.0, 0.52, { sx: 1.4, sy: 1.0, sz: 0.06, color: '#4a4034', jitter: 0 });   // the turning knot, cut in a square
    gateSlab = gb.mesh(); gateSlab.name = 'tav-gate-slab'; gateSlab.matrixAutoUpdate = true; gateSlab.rotation.y = gry;
    gateSlab.position.set(gp.x, F + (GA.height + 1) / 2, gp.z); root.add(gateSlab); meshes.push({ mesh: gateSlab, x: gate.x, z: gate.z });
    Object.assign(gateBox, { x: gp.x, y: F + (GA.height + 1) / 2, z: gp.z, hx: GA.halfW + 0.2, hy: (GA.height + 1) / 2, hz: 0.45, ry: gry });
    const tab = GL(-(GA.halfW - 0.9), GA.thick + 8);
    addRead('c13', { x: tab.x, y: F + 1.3, z: tab.z, reach: 2.2 }, 'read the clay tablet');
    sites.gate = { x: gate.x, z: gate.z, floor: F, top: GA.top, fx: gate.fx, fz: gate.fz, found: gate.found, passage: GL(0, GA.thick + 6), tablet: { x: tab.x, y: F + 1.3, z: tab.z } };
  }
  let gateLift = p7.gateOpen ? 1 : 0;
  const placeGate = () => { if (!gateSlab) return; gateSlab.position.y = F + (GA.height + 1) / 2 + GA.open * gateLift; gateBox.y = gateSlab.position.y; };
  placeGate();

  // ---------------------------------------------------------------------------------------------------------------
  // The Wren: on the trench lip, toward Whalebone
  // ---------------------------------------------------------------------------------------------------------------
  {
    const WB = ISL.whalebone, toW = (WB.x - gate.x) * gc - (WB.z - gate.z) * gs, side = toW >= 0 ? 1 : -1;
    let p = GL(side * TAV.wren.along, -10); for (let k = 0; k < 40 && G(p.x, p.z) < GA.maxDepth; k++) p = GL(side * TAV.wren.along, -10 - k * 5);
    const hy = gry + side * 1.35, c = Math.cos(hy), s = Math.sin(hy), g = G(p.x, p.z);
    const WL = (u, v) => ({ x: p.x + u * c + v * s, z: p.z - u * s + v * c });   // u across, v along the hull
    const b = new P.Batch(), WOOD = '#4f3f2e', WOOD2 = '#5e4a35', N = TAV.wren.len;
    { const q = WL(0, 0); b.add(P.boxG(), q.x, g + 0.25, q.z, { ry: hy, rz: 0.35, sx: 0.35, sy: 0.5, sz: N, color: WOOD }); }
    for (let k = 0; k < 9; k++) { const v = -N / 2 + 1 + k * (N - 2) / 8, w = 1.7 * Math.sin(Math.PI * (k + 0.6) / 9.2);
      for (const sd of [-1, 1]) { if (sd > 0 && k % 3 === 2) continue; const q = WL(sd * w * 0.9, v); b.add(P.boxG(), q.x, g + 0.9, q.z, { ry: hy, rz: sd * 0.5 + 0.35, sx: 0.12, sy: 1.9, sz: 0.14, color: WOOD2 }); } }
    for (let r = 0; r < 3; r++) { const q = WL(-1.4 + r * 0.1, -1); b.add(P.boxG(), q.x, g + 0.4 + r * 0.45, q.z, { ry: hy, rz: 0.75, sx: 0.06, sy: 0.4, sz: N * (0.8 - r * 0.15), color: WOOD }); }
    { const q = WL(0.3, -N / 2 + 2); b.add(P.boxG(), q.x, g + 0.9, q.z, { ry: hy, rz: 0.35, sx: 2.2, sy: 1.2, sz: 2.4, color: '#5a4934' }); }
    { const q = WL(3.4, 2); b.add(P.cylG(), q.x, g + 0.15, q.z, { ry: hy + 0.6, rz: Math.PI / 2, sx: 0.2, sy: 9, sz: 0.2, color: '#4a3a2a' }); }
    const nb = WL(0.6, N / 2 - 2.5); b.add(P.boxG(), nb.x, g + 0.95, nb.z, { ry: hy, sx: 0.4, sy: 0.12, sz: 0.06, color: '#d9c9a0' });   // the nameboard
    addMesh(b, p.x, p.z, 'tav-wren');
    const st = WL(0.3, -N / 2 + 2), bw = WL(0.4, N / 2 - 3.5);
    addRead('c06', { x: st.x, y: g + 1.2, z: st.z, reach: 2.4 }, 'read the log leaf in the stern');
    addRead('c07', { x: bw.x, y: g + 0.8, z: bw.z, reach: 2.4 }, 'read the log leaf by the bow');
    sites.wren = { x: p.x, z: p.z, y: g, stern: { x: st.x, y: g + 1.2, z: st.z }, bow: { x: bw.x, y: g + 0.8, z: bw.z } };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Collision, E, the map
  // ---------------------------------------------------------------------------------------------------------------
  const gR = Math.hypot(GA.wall + 10, GA.thick + GA.passage + 6) + 4;
  const nearGate = (x, y, z, pad) => Math.abs(x - gate.x) < gR + pad && Math.abs(z - gate.z) < gR + pad && y < GA.top + 3 + pad;
  function sdf(x, y, z) {
    let d = 1e9;
    for (let i = 0; i < solids.length; i++) { const q = solids[i]; d = Math.min(d, sdBox(x, y, z, q.x, q.y, q.z, q.hx, q.hy, q.hz, q.ry)); }
    return Math.min(d, sdBox(x, y, z, gateBox.x, gateBox.y, gateBox.z, gateBox.hx, gateBox.hy, gateBox.hz, gateBox.ry));
  }
  const collide = (p, r) => (nearGate(p.x, p.y, p.z, r) ? pushOut(sdf, p, r) : false);
  const solidAt = (x, y, z) => nearGate(x, y, z, 0.3) && sdf(x, y, z) < 0.3;
  { const rc = world.reefCollide; world.reefCollide = (p, r) => { let hit = rc ? rc(p, r) : false; if (collide(p, r)) hit = true; return hit; }; }

  let near = null;
  function nearest() {
    if (!player) return null;
    const p = player.position; let best = null, bd = Infinity;
    for (const it of inter) { if (!it.enabled()) continue; const d = Math.hypot(p.x - it.x, (p.y - it.y) * 0.8, p.z - it.z); if (d < it.reach && d < bd) { bd = d; best = it; } }
    return best;
  }
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const ok = () => player.mode !== 'helm' && player.mode !== 'crew';
    const mineI = (t) => {
      if (story.cardOpen) { story.close(); return true; }
      if (ok() && near) { near.use(); near = nearest(); return true; }
      return otherI ? otherI(t) : false;
    };
    const mineN = () => { if (otherN) otherN(); if (ok() && near && !player.near?.boat) player.prompt = 'E ' + near.label(); };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }
  function syncMap() {
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const Lm = world.mapPlaces, rum = p7.rumours(), f = state.g.found || {};
    for (let i = Lm.length - 1; i >= 0; i--) if (Lm[i] && typeof Lm[i].id === 'string' && Lm[i].id.startsWith('t7-')) Lm.splice(i, 1);
    const gateKnown = !!f['t7site:gate'] || p7.groupKnown('gate');
    if (gateKnown) Lm.push({ id: 't7-gate', kind: 'ruin', name: 'The Long Gate', x: gate.x, z: gate.z });
    else if (rum.has('gate')) Lm.push({ id: 't7-gate', kind: 'ruin-rumour', name: 'The turning knot?', x: gate.x + 90, z: gate.z - 60, r: 200, always: true });
    if (sites.wren) {
      if (p7.groupKnown('wren')) Lm.push({ id: 't7-wren', kind: 'landmark', name: 'The Wren', x: sites.wren.x, z: sites.wren.z });
      else if (rum.has('wren')) Lm.push({ id: 't7-wren', kind: 'ruin-rumour', name: 'The Wren?', x: sites.wren.x - 120, z: sites.wren.z + 80, r: 260, always: true });
    }
  }
  story.onChange(syncMap); if (state.on) state.on('load', () => { syncMap(); gateLift = p7.gateOpen ? 1 : 0; placeGate(); }); syncMap();

  // ---------------------------------------------------------------------------------------------------------------
  // Per frame
  // ---------------------------------------------------------------------------------------------------------------
  let nearT = 0, slowT = 0, rumT = 0, lastRumour = -1e9, clock = 0;
  const _c = new THREE.Vector3();
  const api = {
    root, sites, toasts, TAV, collide, solidAt,
    get near() { return near ? near.id : null; },
    interactions: () => inter.filter((i) => i.enabled()).map((i) => ({ id: i.id, x: i.x, y: i.y, z: i.z, label: i.label() })),
    use(id) { const it = inter.find((q) => q.id === id); if (it && it.enabled()) { it.use(); return true; } return false; },
    get gateLift() { return gateLift; },
    update(dt, t) {
      clock += dt;
      if (!subTin && wrecks) placeSub();
      const cp = camera ? camera.getWorldPosition(_c) : (player ? player.position : _c);
      for (const M of meshes) { const show = Math.abs(cp.x - M.x) < TAV.lod && Math.abs(cp.z - M.z) < TAV.lod; M.mesh.visible = show && !(M.mesh.userData.hideWhen && M.mesh.userData.hideWhen()); }
      if (subTin) subTin.visible = subTin.visible && p7.available('c05');
      // the fire burns from the night it is lit until the gate rises; a glow big enough to be seen from far off
      const burning = p7.fireAt > 0 && !p7.gateOpen;
      flame.visible = burning;
      if (burning) { const d = cp.distanceTo(flame.position), k = Math.max(1.4, d * 0.004) * (1 + 0.12 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23)); flame.scale.set(k, k * 1.3, 1); }
      if (tremorAt >= 0) { tremorAt -= dt; if (tremorAt < 0) { toast(...p7.TOASTS.tremor); if (lighthouse && lighthouse.ringBell) lighthouse.ringBell(); } }
      if (gateSlab && p7.gateOpen && gateLift < 1) { gateLift = Math.min(1, gateLift + dt / 6); placeGate(); }
      // E
      if ((nearT -= dt) <= 0) { nearT = 0.1; near = player && player.mode !== 'helm' && player.mode !== 'crew' ? nearest() : null; }
      if ((slowT -= dt) > 0) return;
      slowT = 0.5;
      // the dawn after the fire
      if (p7.tick(gameHours(state)) === 'gate') { toast(...p7.TOASTS.gate, 9); syncMap(); }
      if (!player) return;
      const pp = player.position, f = state.g.found || (state.g.found = {});
      // the gate found, and passed beneath
      if (!f['t7site:gate'] && Math.hypot(pp.x - gate.x, pp.z - gate.z) < 60 && pp.y < -20) {
        f['t7site:gate'] = state.g.day || 1; toast('A wall on the trench lip', 'Cut stone, straight as a rule, with a closed gate in it.'); syncMap(); if (state.save) state.save();
      }
      if (p7.gateOpen && gateLift > 0.95 && !p7.data().basin) {
        const q = gateLocal(pp.x, pp.z);
        if (Math.abs(q.a) < GA.halfW && q.f > GA.thick && q.f < GA.thick + GA.passage && pp.y < F + GA.height) { if (p7.enterGate()) toast(...p7.TOASTS.gateIn, 9); }
      }
      // rumours heard ashore, once the chart room is known (one at a time, a while apart)
      if ((rumT -= 0.5) <= 0 && player.mode === 'walk' && p7.groupKnown('chart') && clock - lastRumour > TAV.rumourGap) {
        rumT = 2;
        for (const R of p7.RUMOURS) {
          if (p7.heard(R.id)) continue; const I = ISL[R.island];
          if (I && Math.hypot(pp.x - I.x, pp.z - I.z) < I.r) { if (p7.hear(R.id)) { lastRumour = clock; toast(R.who, `“${R.text}”`, 9); } break; }
        }
      }
    },
  };
  return api;
}
