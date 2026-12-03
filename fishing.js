// Tidewright rod-and-line fishing.
// createFishing({ scene, ocean, world, life, log, camera, state }) -> { update(dt, t, ctx), active, state, debug }
// ctx (every frame): { enabled, hand, origin (Vector3, world pos of the hand), facing, aim (Vector3 on y=0 or null),
//                      press, held, release, cancel,
//                      aimRay ({ origin, direction } or null: with it, the cast lands where that ray meets the water) }
// States: idle, charge, whip, flight, wait (approach + nibbles), bite, fight, landed, retract.
// Cast: hold and release left mouse (casts toward land snap to the nearest water on the cast line).
// Hook: click when the bobber is pulled under. Fight: hold to reel, let go while the fish runs; keep the line in the green.
// Upgrades are read live from state.stat: castRange, lineStrength, reelSpeed.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { SPECIES, buildSpeciesMesh, weightOf } from './sealife.js';

const ROD_L = 2.2, NS = 14, RAD = 5, LINE_N = 32, ARC_N = 16;
const MIN_RANGE = 5, MIN_LAND = 3, CHARGE_TIME = 1.1, HOOK_WINDOW = 0.95, APPROACH = 2.2, WATER_DEPTH = 0.6;
const BONY = SPECIES.filter((s) => s.family === 'bony');
const byId = (id) => BONY.find((s) => s.id === id) ?? null;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ water zones and bite tables
// wait = mean seconds to a bite; table = species weights; size = [min, max] fraction of the species' adult length.
export const ZONES = {
  flats: { label: 'Sand flats', what: 'sardines and small snappers', wait: 6.5,
    table: { sardine: 0.65, snapper: 0.35 }, size: { sardine: [0.85, 1.12], snapper: [0.42, 0.7] } },
  reef:  { label: 'Reef edge', what: 'clownfish and snappers', wait: 5.5,
    table: { clownfish: 0.4, snapper: 0.6 }, size: { clownfish: [0.85, 1.15], snapper: [0.7, 1.05] } },
  dock:  { label: 'Dock and channel', what: 'snappers and sardines', wait: 6,
    table: { snapper: 0.6, sardine: 0.4 }, size: { snapper: [0.65, 1.0], sardine: [0.9, 1.15] } },
  open:  { label: 'Open water', what: 'snappers, sometimes a tuna', wait: 8,
    table: { snapper: 0.72, tuna: 0.28 }, size: { snapper: [0.85, 1.2], tuna: [0.65, 0.9] } },
  deep:  { label: 'Deep water', what: 'tuna and big snappers', wait: 9,
    table: { snapper: 0.4, tuna: 0.6 }, size: { snapper: [0.95, 1.25], tuna: [0.7, 1.0] } },
};
for (const z of Object.values(ZONES)) for (const id of Object.keys(z.table)) if (!byId(id)) delete z.table[id];   // bony species only

// ------------------------------------------------------------------ fight model (pure; no three.js)
// FIGHT-MODEL-BEGIN
// The fish alternates rest -> tell (a short warning) -> run. Holding reels it in while it rests; holding while it runs
// sends the tension past the snap line. Letting go while it rests lets the line go slack and it throws the hook.
// Every second of pressure tires it; a tired fish stops running and can be landed. Big fish cannot be landed fresh.
export const FIGHT = { slackT: 0.2, warnT: 0.85, snapT: 0.95, snapHold: 0.5, slackHold: 2.4, tell: 0.5, tired: 0.3, maxLine: 75 };
export function fightK(wt) { return Math.min(1, Math.max(0, Math.log10(1 + wt * 10) / Math.log10(1201))); }
export function newFight(f, wt, x, z, ox, oz, rnd) {
  const k = fightK(wt);
  f.k = k; f.stam = 1; f.phase = 'rest'; f.pt = 0.7 + 0.6 * rnd(); f.x = x; f.z = z; f.T = 0.35; f.over = 0; f.slack = 0;
  f.rdx = 0; f.rdz = 1; f.runPow = 0; f.notYet = 0; f.spool = false; f.outV = 0; f.inV = 0;
  f.tire = 3 + 90 * Math.pow(k, 1.8);                 // seconds of steady pressure to tire it out
  f.d = Math.hypot(x - ox, z - oz);
  return f;
}
function runDir(f, ux, uz, env, outward) {
  const rnd = env.rnd;
  let a = Math.atan2(ux, uz);
  if (!outward) a += (rnd() < 0.5 ? -1 : 1) * (0.35 + 0.95 * rnd());
  // surf: a fish in shallow water runs along the beach, not up it
  const dep = env.depthAt(f.x, f.z);
  if (dep < 1.6 && !outward) {
    const gx = env.depthAt(f.x + 1, f.z) - env.depthAt(f.x - 1, f.z), gz = env.depthAt(f.x, f.z + 1) - env.depthAt(f.x, f.z - 1);
    if (gx * gx + gz * gz > 1e-6) { const s = rnd() < 0.5 ? -1 : 1; a = Math.atan2(-gz * s, gx * s); }
  }
  for (let i = 0; i < 4; i++) {                       // avoid running aground
    const tx = f.x + Math.sin(a) * 4, tz = f.z + Math.cos(a) * 4;
    if (env.depthAt(tx, tz) > 0.6) break;
    a = i === 0 ? a + Math.PI : i === 1 ? Math.atan2(ux, uz) + 0.6 : Math.atan2(ux, uz) - 0.6;
  }
  f.rdx = Math.sin(a); f.rdz = Math.cos(a);
}
/** One step. env: { ox, oz, rnd, lineStrength, reelSpeed, depthAt(x,z), landR }. Returns '' or an event name. */
export function stepFight(f, held, dt, env) {
  const k = f.k, rnd = env.rnd;
  let ev = '';
  let dx = f.x - env.ox, dz = f.z - env.oz, d = Math.hypot(dx, dz);
  const ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 1;
  f.pt -= dt; f.notYet -= dt;
  if (f.pt <= 0) {
    if (f.phase === 'rest') {
      if (f.stam > 0.08) {
        // big fish sometimes bolt with almost no warning
        f.phase = 'tell'; f.pt = k > 0.6 && rnd() < 0.25 ? 0.22 : FIGHT.tell * (1.1 - 0.4 * k); runDir(f, ux, uz, env, false); ev = 'tell';
      }
      else f.pt = 1;
    } else if (f.phase === 'tell') {
      f.phase = 'run'; f.pt = (0.8 + 0.6 * rnd()) * (0.7 + 1.5 * k) * (0.45 + 0.55 * f.stam);
      f.runPow = (0.4 + 0.6 * f.stam) * (0.85 + 0.15 * rnd()); ev = 'run';
    } else {
      f.phase = 'rest'; f.pt = (1.6 + 1.6 * rnd()) * (1.3 - 0.5 * k) * (1 + 0.8 * (1 - f.stam));
      ev = f.stam < FIGHT.tired ? 'tired' : 'rest';
    }
  }
  // movement: the run carries the fish along its run direction; reeling pulls it straight in
  const reelV = 2.6 * env.reelSpeed * (1 - 0.55 * k * f.stam);
  let outV = 0, inV = 0;
  if (f.phase === 'run') { const rs = (2.2 + 4.5 * k) * f.runPow; outV = held ? rs * 0.3 : rs; }
  else if (held) inV = reelV * (f.phase === 'tell' ? 0.5 : 1);
  else outV = 0.25 * f.stam;
  f.outV = outV; f.inV = inV;
  if (outV > 0) {
    let mx = f.phase === 'rest' ? ux : f.rdx, mz = f.phase === 'rest' ? uz : f.rdz;
    const nx = f.x + mx * outV * dt, nz = f.z + mz * outV * dt;
    if (env.depthAt(nx, nz) > 0.25) { f.x = nx; f.z = nz; }
    else if (f.phase === 'run') runDir(f, ux, uz, env, true);
  }
  if (inV > 0) { const s = Math.min(inV * dt, Math.max(0, d - 0.3)); f.x -= ux * s; f.z -= uz * s; }
  dx = f.x - env.ox; dz = f.z - env.oz; d = Math.hypot(dx, dz);
  f.spool = d > FIGHT.maxLine;
  if (f.spool) { f.x = env.ox + dx / d * FIGHT.maxLine; f.z = env.oz + dz / d * FIGHT.maxLine; d = FIGHT.maxLine; }
  f.d = d;
  // tension
  const pull = (0.35 + 0.65 * k) * f.runPow / env.lineStrength;
  let tgt;
  if (f.phase === 'run') tgt = held ? 0.55 + 0.75 * pull : 0.32 + 0.38 * pull;
  else if (f.phase === 'tell') tgt = held ? 0.62 + 0.1 * k : 0.3;
  else tgt = held ? 0.4 + 0.18 * k * f.stam : 0.08 + 0.06 * f.stam;
  if (f.spool) tgt += 0.45;
  f.T += (tgt - f.T) * Math.min(1, dt * (tgt > f.T ? 7 : 5));
  // stamina: pressure tires it, runs tire it more
  const work = f.phase === 'run' ? 1.6 : f.phase === 'tell' || held ? 1 : 0.2;
  if (f.T >= FIGHT.slackT) f.stam = Math.max(0, f.stam - work * dt / f.tire);
  // snap and slack
  if (f.T > FIGHT.snapT) f.over += dt; else f.over = Math.max(0, f.over - dt * 2);
  if (f.T < FIGHT.slackT) f.slack += dt; else f.slack = Math.max(0, f.slack - dt * 2);
  if (f.over > FIGHT.snapHold * (1 - 0.4 * k)) return 'snap';   // big fish break a tight line sooner
  if (f.slack > FIGHT.slackHold) return 'thrown';
  // landing: close in (or slid into the shallows) and tired; small fish come in any time
  if (d < env.landR || (env.depthAt(f.x, f.z) < 0.2 && d < 8)) {   // close in, or slid up the beach near the angler
    if (f.stam <= FIGHT.tired || k < 0.3) return 'land';
    if (f.phase === 'rest' && f.notYet <= 0) { f.phase = 'tell'; f.pt = FIGHT.tell; runDir(f, ux, uz, env, true); f.notYet = 4; return 'notyet'; }
  }
  return ev;
}
// FIGHT-MODEL-END

const CSS = `
.fx-panel { position: fixed; left: 0; top: 0; padding: 9px 12px 10px; background: rgba(8, 30, 46, 0.78); color: #eaf7ff;
  border-radius: 10px; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: left; width: 218px;
  pointer-events: none; display: none; backdrop-filter: blur(4px); will-change: transform; box-shadow: 0 3px 14px rgba(0,0,0,0.25); }
.fx-status { font-size: 14px; font-weight: 600; }
.fx-status.warn { color: #ff9d8f; } .fx-status.good { color: #8ff0b8; } .fx-status.gold { color: #ffd27a; }
.fx-sub { color: #a9cbe0; font-size: 12px; margin-top: 2px; }
.fx-sub:empty { display: none; }
.fx-row { display: none; align-items: center; gap: 8px; margin-top: 7px; }
.fx-row span { width: 30px; color: #a9cbe0; font-size: 11.5px; }
.fx-bar { flex: 1; height: 12px; border-radius: 6px; background: rgba(255,255,255,0.14); overflow: hidden; position: relative; }
.fx-bar i { position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0); background: #ffd27a; border-radius: 6px; }
.fx-tension .fx-bar { background: linear-gradient(90deg, rgba(127,182,214,0.35) 0 20%, rgba(123,224,168,0.28) 20% 85%, rgba(255,123,107,0.45) 85% 100%); }
.fx-tension .fx-bar i { background: #7be0a8; }
.fx-tension.warn .fx-bar i { background: #ff7b6b; } .fx-tension.slack .fx-bar i { background: #7fb6d6; }
.fx-tension b { position: absolute; top: -1px; bottom: -1px; width: 2px; background: rgba(255,255,255,0.7); }
.fx-tension .lo { left: 20%; } .fx-tension .hi { left: 85%; }
.fx-energy .fx-bar { height: 7px; } .fx-energy .fx-bar i { background: #ffb25e; }
.fx-energy.tired .fx-bar i { background: #8fd0ff; }
.fx-bang { position: fixed; left: 0; top: 0; width: 38px; height: 38px; border-radius: 50%; background: #ffd27a; color: #08202f;
  font: 800 26px/38px system-ui, sans-serif; text-align: center; pointer-events: none; display: none; box-shadow: 0 2px 10px rgba(0,0,0,0.35); will-change: transform; }
`;

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _s = new THREE.Vector3(), _p = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);

export function createFishing({ scene, ocean, world, life, log, camera, state: game = null }) {
  const stat = (name, def) => { try { const v = game && game.stat ? game.stat(name) : def; return Number.isFinite(v) ? v : def; } catch (e) { return def; } };
  const depthAt = (x, z) => -world.groundAt(x, z);
  const deckSegs = world.dockDeck?.segments ?? [];
  const onDeck = (x, z) => { for (const s of deckSegs) if (x >= s.x0 - 0.4 && x <= s.x1 + 0.4 && z >= s.z0 - 0.4 && z <= s.z1 + 0.4) return true; return false; };
  const isWater = (x, z) => depthAt(x, z) > WATER_DEPTH && !onDeck(x, z);
  const standY = (x, z) => (world.walkHeight ? world.walkHeight(x, z) : world.groundAt(x, z));

  // ------------------------------------------------------------------ DOM
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const panel = document.createElement('div'); panel.className = 'fx-panel';
  panel.innerHTML = '<div class="fx-status"></div><div class="fx-sub"></div>'
    + '<div class="fx-row fx-power"><span>Power</span><div class="fx-bar"><i></i></div></div>'
    + '<div class="fx-row fx-tension"><span>Line</span><div class="fx-bar"><i></i><b class="lo"></b><b class="hi"></b></div></div>'
    + '<div class="fx-row fx-energy"><span>Fish</span><div class="fx-bar"><i></i></div></div>';
  const bang = document.createElement('div'); bang.className = 'fx-bang'; bang.textContent = '!';
  document.body.append(panel, bang);
  const elStatus = panel.querySelector('.fx-status'), elSub = panel.querySelector('.fx-sub');
  const rowPower = panel.querySelector('.fx-power'), rowTension = panel.querySelector('.fx-tension'), rowEnergy = panel.querySelector('.fx-energy');
  const fillPower = rowPower.querySelector('i'), fillTension = rowTension.querySelector('i'), fillEnergy = rowEnergy.querySelector('i');
  const cache = { status: '', sub: '', tone: '', power: false, tension: false, energy: false, cls: '', ecls: '', shown: false, bang: false };
  const setShow = (el, key, on, disp) => { if (cache[key] !== on) { cache[key] = on; el.style.display = on ? disp : 'none'; } };

  // ------------------------------------------------------------------ rod
  const rod = new THREE.Group(); rod.name = 'fishing-rod'; rod.visible = false;
  const rodMat = makeToonMaterial({ vertexColors: true, key: 'fx-rod' });
  const rodGeo = new THREE.BufferGeometry();
  const rodPos = new Float32Array((NS + 1) * RAD * 3), rodNor = new Float32Array((NS + 1) * RAD * 3), rodCol = new Float32Array((NS + 1) * RAD * 3);
  const rodIdx = [];
  for (let i = 0; i < NS; i++) for (let r = 0; r < RAD; r++) {
    const a = i * RAD + r, b = i * RAD + (r + 1) % RAD, c = (i + 1) * RAD + r, d = (i + 1) * RAD + (r + 1) % RAD;
    rodIdx.push(a, c, b, b, c, d);
  }
  for (let i = 0; i <= NS; i++) {
    const u = i / NS, col = new THREE.Color().setHSL(0.09, 0.55, lerp(0.42, 0.62, u));
    if (u < 0.17) col.set('#4a3020');   // cork-like grip
    for (let r = 0; r < RAD; r++) { const k = (i * RAD + r) * 3; rodCol[k] = col.r; rodCol[k + 1] = col.g; rodCol[k + 2] = col.b; }
  }
  rodGeo.setAttribute('position', new THREE.BufferAttribute(rodPos, 3).setUsage(THREE.DynamicDrawUsage));
  rodGeo.setAttribute('normal', new THREE.BufferAttribute(rodNor, 3).setUsage(THREE.DynamicDrawUsage));
  rodGeo.setAttribute('color', new THREE.BufferAttribute(rodCol, 3));
  rodGeo.setIndex(rodIdx);
  const rodMesh = new THREE.Mesh(rodGeo, rodMat); rodMesh.frustumCulled = false; rodMesh.castShadow = true;
  const reel = new THREE.Group(); reel.position.set(0, -0.1, 0.5);
  { const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12).rotateZ(Math.PI / 2), makeToonMaterial({ color: 0xd5dde2, key: 'fx-reel' }));
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.2).translate(0.08, 0, 0.1), makeToonMaterial({ color: 0xffd27a, key: 'fx-reel-arm' }));
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.09).translate(0, 0.07, 0), makeToonMaterial({ color: 0x59656d, key: 'fx-reel-foot' }));
    reel.add(spool); spool.add(arm); rod.add(foot); foot.position.copy(reel.position); }
  rod.add(rodMesh, reel);
  scene.add(rod);
  const bendAt = (u, d) => -d * u * u;   // rod-frame y at fraction u along the rod
  function updateRodGeometry(bend) {
    const d = bend * 0.62;
    for (let i = 0; i <= NS; i++) {
      const u = i / NS, y = bendAt(u, d), z = u * ROD_L * (1 - 0.05 * Math.abs(bend));
      const dy = (-2 * d * u) / ROD_L, inv = 1 / Math.hypot(dy, 1);
      _v.set(0, dy * inv, inv);
      _v2.crossVectors(_v, AX).normalize();
      const rad = lerp(0.085, 0.034, Math.pow(u, 0.7)) * (u < 0.17 ? 1.15 : 1);
      for (let r = 0; r < RAD; r++) {
        const a = (r / RAD) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (i * RAD + r) * 3;
        const nx = c, ny = _v2.y * s, nz = _v2.z * s;
        rodNor[k] = nx; rodNor[k + 1] = ny; rodNor[k + 2] = nz;
        rodPos[k] = nx * rad; rodPos[k + 1] = y + ny * rad; rodPos[k + 2] = z + nz * rad;
      }
    }
    rodGeo.attributes.position.needsUpdate = true; rodGeo.attributes.normal.needsUpdate = true;
  }
  updateRodGeometry(0);

  // ------------------------------------------------------------------ bobber (scaled with camera distance so it reads from the top-down view)
  const bobber = new THREE.Group(); bobber.visible = false;
  {
    const g = new THREE.SphereGeometry(0.36, 14, 10), col = new Float32Array(g.attributes.position.count * 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); const c = y > 0.12 ? [1.0, 0.24, 0.16] : y > -0.02 ? [1, 0.86, 0.3] : [0.97, 0.97, 0.97]; col.set(c, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ball = new THREE.Mesh(g, makeToonMaterial({ vertexColors: true, key: 'fx-bobber' })); ball.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6).translate(0, 0.6, 0), makeToonMaterial({ color: 0xffd27a, key: 'fx-stem' }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
    halo.position.y = -0.02; halo.renderOrder = 3; halo.name = 'halo';
    bobber.add(ball, stem, halo);
  }
  const halo = bobber.getObjectByName('halo');
  scene.add(bobber);

  // ------------------------------------------------------------------ line (camera-facing ribbon, coloured by tension)
  const linePos = new Float32Array(LINE_N * 2 * 3), lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage));
  { const idx = []; for (let i = 0; i < LINE_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } lineGeo.setIndex(idx); }
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf, side: THREE.DoubleSide });
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.frustumCulled = false; lineMesh.visible = false;
  scene.add(lineMesh);
  const LINE_CALM = new THREE.Color(0xfff3cf), LINE_TIGHT = new THREE.Color(0xffb54d), LINE_DANGER = new THREE.Color(0xff4f3f);

  // ------------------------------------------------------------------ rings, droplets, landing marker, arc preview, run arrow
  const RINGS = 10, ringGeo = new THREE.RingGeometry(0.82, 1, 36).rotateX(-Math.PI / 2), rings = [];
  for (let i = 0; i < RINGS; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; m.renderOrder = 3; m.frustumCulled = false; scene.add(m); rings.push({ m, age: 0, life: 1, size: 1, x: 0, z: 0 });
  }
  let ringNext = 0;
  function spawnRing(x, z, size, life = 1.1) { const r = rings[ringNext++ % RINGS]; r.age = 0; r.life = life; r.size = size; r.x = x; r.z = z; r.m.visible = true; }
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.62, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthWrite: false }));
  marker.visible = false; marker.renderOrder = 3; marker.frustumCulled = false; scene.add(marker);
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7b6b, transparent: true, opacity: 0.9, depthWrite: false }));
  { const c2 = new THREE.Mesh(cross.geometry, cross.material); c2.rotation.y = Math.PI / 2; cross.add(c2); }
  cross.visible = false; cross.renderOrder = 3; scene.add(cross);

  const dropTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 2, 16, 16, 15); gr.addColorStop(0, '#fff'); gr.addColorStop(0.6, '#f4fbff'); gr.addColorStop(1, 'rgba(244,251,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const arcPos = new Float32Array(ARC_N * 3), arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3).setUsage(THREE.DynamicDrawUsage));
  const arc = new THREE.Points(arcGeo, new THREE.PointsMaterial({ size: 0.75, map: dropTex, color: 0xffd27a, transparent: true, opacity: 0.85, depthWrite: false }));
  arc.frustumCulled = false; arc.visible = false; arc.renderOrder = 3; scene.add(arc);

  const arrow = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, 1.6); s.lineTo(0.95, 0.35); s.lineTo(0.38, 0.35); s.lineTo(0.38, -1.0); s.lineTo(-0.38, -1.0); s.lineTo(-0.38, 0.35); s.lineTo(-0.95, 0.35); s.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a55, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 4; m.frustumCulled = false; scene.add(m); return m;
  })();

  const DROPS = 72, dropPos = new Float32Array(DROPS * 3), dropVel = new Float32Array(DROPS * 3), dropLife = new Float32Array(DROPS);
  for (let i = 0; i < DROPS; i++) dropPos[i * 3 + 1] = -1000;
  const dropGeo = new THREE.BufferGeometry(); dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3).setUsage(THREE.DynamicDrawUsage));
  const drops = new THREE.Points(dropGeo, new THREE.PointsMaterial({ size: 0.3, map: dropTex, transparent: true, depthWrite: false, sizeAttenuation: true }));
  drops.frustumCulled = false; drops.renderOrder = 3; scene.add(drops);
  let dropNext = 0;
  function splash(x, y, z, n, speed) {
    for (let i = 0; i < n; i++) {
      const k = (dropNext++ % DROPS) * 3, a = Math.random() * 6.283, h = rand(0.35, 1) * speed;
      dropPos[k] = x + Math.sin(a) * 0.1; dropPos[k + 1] = y + 0.1; dropPos[k + 2] = z + Math.cos(a) * 0.1;
      dropVel[k] = Math.sin(a) * rand(0.2, 0.9) * speed * 0.5; dropVel[k + 1] = h * 2.4; dropVel[k + 2] = Math.cos(a) * rand(0.2, 0.9) * speed * 0.5;
      dropLife[k / 3] = rand(0.5, 0.9);
    }
  }
  function updateDrops(dt, t) {
    for (let i = 0; i < DROPS; i++) {
      if (dropLife[i] <= 0) continue;
      const k = i * 3; dropLife[i] -= dt; dropVel[k + 1] -= 9.8 * dt;
      dropPos[k] += dropVel[k] * dt; dropPos[k + 1] += dropVel[k + 1] * dt; dropPos[k + 2] += dropVel[k + 2] * dt;
      if (dropLife[i] <= 0 || dropPos[k + 1] < Math.max(ocean.heightAt(dropPos[k], dropPos[k + 2], t), world.groundAt(dropPos[k], dropPos[k + 2])) - 0.05) { dropLife[i] = 0; dropPos[k + 1] = -1000; }
    }
    dropGeo.attributes.position.needsUpdate = true;
  }
  function updateRings(dt, t) {
    for (const r of rings) {
      if (!r.m.visible) continue;
      r.age += dt; const u = r.age / r.life;
      if (u >= 1) { r.m.visible = false; continue; }
      const s = r.size * (0.25 + 0.75 * (1 - (1 - u) * (1 - u)));
      r.m.scale.set(s, 1, s); r.m.position.set(r.x, ocean.heightAt(r.x, r.z, t) + 0.05, r.z); r.m.material.opacity = (1 - u) * 0.9;
    }
  }

  // ------------------------------------------------------------------ fish meshes (real species meshes, one instance each)
  const fishMeshes = new Map(); let fishMesh = null;
  const warmQueue = BONY.slice();
  function meshFor(sp) {
    let f = fishMeshes.get(sp.id);
    if (!f) { const mesh = buildSpeciesMesh(sp, 1); mesh.visible = false; scene.add(mesh); f = { mesh, swim: mesh.geometry.getAttribute('aSwim') }; fishMeshes.set(sp.id, f); }
    return f;
  }
  let fishPhase = 0;
  function placeFish(f, sp, len, x, y, z, yaw, pitch, roll, amp, dt, freqMul, show = 1) {
    fishPhase += dt * 6.2832 * (sp.swim?.freq ?? 3) * freqMul;
    _e.set(-pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.setScalar((len / sp.length) * (sp.show ?? 1) * show));
    f.mesh.setMatrixAt(0, _m); f.mesh.instanceMatrix.needsUpdate = true;
    f.swim.array[0] = fishPhase; f.swim.array[1] = amp; f.swim.needsUpdate = true;
    f.mesh.visible = true;
  }
  function hideFish() { if (fishMesh) { fishMesh.mesh.visible = false; fishMesh = null; } }

  // ------------------------------------------------------------------ state
  const api = { active: false, get state() { return state; },
    // Where the camera should also look while fishing: the bobber once it is out, the cast marker while aiming, else null.
    get lookAt() { return bobber.visible ? bobber.position : marker.visible ? marker.position : null; } };
  let state = 'idle', st = 0, clockT = 0;   // st = seconds in the current state
  let power = 0, castYaw = 0, yaw = 0, pitch = 0.95, bend = 0, bendTarget = 0, heldTime = 0, reeling = false, reelRate = 0, reelSpin = 0;
  let msg = '', msgT = 0, msgTone = '', msgSub = '';
  const bob = new THREE.Vector3(), tip = new THREE.Vector3(), handPos = new THREE.Vector3(), handQ = new THREE.Quaternion(), qW = new THREE.Quaternion();
  const fl = { sx: 0, sy: 0, sz: 0, tx: 0, tz: 0, dur: 1, apex: 3, started: false };
  const aimRes = { ok: false, x: 0, z: 0, d: 0, snapped: false };
  let bobDip = 0, twitch = 0, zone = 'flats', surf = false;
  const shore = { x: 0, z: 0 };   // unit vector toward the shore at the bobber (surf wash)
  const bite = { t: 0, sec: 0, nibbles: 0, gap: 0, nibbling: false, picked: false, fast: false, ang: 0 };
  const fish = { sp: null, len: 0.3, wt: 0.5, hit: null, y: -0.6, yaw: 0, thrash: 0, roll: 0, best: 0 };
  const F = {};             // fight model state (see stepFight)
  const env = { ox: 0, oz: 0, rnd: Math.random, lineStrength: 1, reelSpeed: 1, depthAt, landR: 2.4 };
  const landed = { where: 'bag', fx: 0, fy: 0, fz: 0, released: false };
  const retract = { sx: 0, sy: 0, sz: 0, dur: 0.45 };
  const dbg = { fastBite: false, tensionPin: -1, pinCharge: false, lastEnd: '', events: [] };
  let lastCtx = null;

  function say(s, secs = 2.4, tone = '', sub = '') { msg = s; msgT = secs; msgTone = tone; msgSub = sub; }
  function setState(s) { state = s; st = 0; api.active = s !== 'idle'; }
  function surfaceY(x, z, t) { return ocean.heightAt(x, z, t); }
  function note(ev) { dbg.events.push(ev); if (dbg.events.length > 40) dbg.events.shift(); }

  function reset() {
    setState('idle'); hideFish(); bobber.visible = false; lineMesh.visible = false; marker.visible = false; cross.visible = false; arc.visible = false;
    arrow.visible = false; bite.nibbling = false; bite.nibbles = 0; bite.picked = false; reeling = false; for (const r of rings) r.m.visible = false;
  }
  function startRetract(text, secs, tone = '', sub = '') {
    if (text) say(text, secs ?? 2.6, tone, sub);
    retract.sx = bob.x; retract.sy = bob.y; retract.sz = bob.z; retract.dur = clamp(Math.hypot(bob.x - tip.x, bob.z - tip.z) * 0.03, 0.35, 0.8);
    hideFish(); arrow.visible = false; setState('retract');
  }

  // ------------------------------------------------------------------ zones and bites
  const reefD = (x, z) => { const r = world.reef; if (!r) return 9; return Math.hypot((x - r.x) / r.rx, (z - r.z) / r.rz); };
  function zoneAt(x, z) {
    const dep = depthAt(x, z), dk = world.dock;
    if (dk && Math.abs(x - dk.x) < 10 && z < dk.zroot && z > dk.zend - 12 && dep > 1.2) return 'dock';
    if (reefD(x, z) < 1.0 && dep > 1.2) return 'reef';
    if (world.channelCx && z < -50 && z > -115 && Math.abs(x - world.channelCx(z)) < 14 && dep > 2.6) return 'dock';
    if (dep < 2.6) return 'flats';
    return dep < 10 ? 'open' : 'deep';
  }
  function liveHits() {
    const Z = ZONES[zone];
    const hits = life.fishNear(bob.x, Math.max(-3, -depthAt(bob.x, bob.z) * 0.5), bob.z, 10, { families: ['bony'] });
    let n = 0; for (const h of hits) if (Z.table[h.species.id]) n++;
    return { hits, n };
  }
  function scheduleBite(extra = 0) {
    const Z = ZONES[zone];
    let mean = Z.wait;
    if (surf) mean *= 0.8;                         // the surf stirs up food: fish feed in the wash
    if (liveHits().n) mean *= 0.7;                 // real fish nearby
    bite.sec = (dbg.fastBite ? 2.6 : clamp(mean * rand(0.45, 1.4), 2.6, 18)) + extra;
    bite.t = 0; bite.nibbles = 0; bite.nibbling = false; bite.gap = 0; bite.picked = false; bite.fast = dbg.fastBite;
  }
  function rollSpecies(Z) {
    let sum = 0; for (const k in Z.table) sum += Z.table[k];
    let r = Math.random() * sum;
    for (const k in Z.table) { r -= Z.table[k]; if (r <= 0) return byId(k); }
    return byId(Object.keys(Z.table)[0]) ?? BONY[0];
  }
  function pickCatch() {
    const Z = ZONES[zone], { hits } = liveHits();
    fish.hit = null;
    if (Math.random() < 0.5) for (const h of hits) {
      if (!Z.table[h.species.id]) continue;
      const r = Z.size[h.species.id] ?? [0.8, 1.1], f = clamp(h.length / h.species.length, r[0], r[1]);
      fish.sp = h.species; fish.len = h.species.length * f; fish.hit = h; life.take(h, 60);
      break;
    }
    if (!fish.hit) {
      fish.sp = rollSpecies(Z);
      const r = Z.size[fish.sp.id] ?? [0.85, 1.15];
      fish.len = fish.sp.length * lerp(r[0], r[1], (Math.random() + Math.random()) / 2);
    }
    fish.wt = weightOf(fish.sp, fish.len);
    if (dbg.forceSpecies && byId(dbg.forceSpecies)) {
      fish.sp = byId(dbg.forceSpecies); const r = ZONES.deep.size[fish.sp.id] ?? [0.85, 1.1];
      fish.len = fish.sp.length * lerp(r[0], r[1], 0.5); fish.wt = weightOf(fish.sp, fish.len);
    }
    fishMesh = meshFor(fish.sp);
    bite.picked = true; bite.ang = Math.random() * 6.283;
  }
  function beginBite() {
    if (!bite.picked) pickCatch();
    setState('bite'); bobDip = 1;
    spawnRing(bob.x, bob.z, 2.6, 1.0); spawnRing(bob.x, bob.z, 1.4, 0.6); splash(bob.x, surfaceY(bob.x, bob.z, clockT), bob.z, 18, 2.6);
    fish.yaw = bite.ang + Math.PI / 2;
    say('', 0); note('bite');
  }
  function beginFight(ctx) {
    lastCtx = ctx;
    newFight(F, fish.wt, bob.x, bob.z, ctx.origin.x, ctx.origin.z, Math.random);
    if (F.d < 2) { F.x = ctx.origin.x + Math.sin(castYaw) * 4; F.z = ctx.origin.z + Math.cos(castYaw) * 4; F.d = 4; }
    fish.y = -0.6; fish.thrash = 1; fish.roll = 0; fish.best = game?.g?.stats?.best?.[fish.sp.id] ?? 0;
    setState('fight'); reeling = false;
    spawnRing(bob.x, bob.z, 2.8, 1.1); splash(bob.x, surfaceY(bob.x, bob.z, clockT), bob.z, 20, 2.8);
    say('Fish on! Hold to reel', 1.6, 'good'); note('hooked:' + fish.sp.id);
  }

  // ------------------------------------------------------------------ fight (per frame)
  let lastEv = '', evT = 0;
  function updateFight(dt, t, ctx, held) {
    env.ox = ctx.origin.x; env.oz = ctx.origin.z;
    env.lineStrength = stat('lineStrength', 1); env.reelSpeed = stat('reelSpeed', 1);
    env.landR = 2.2 + Math.min(1.2, fish.len * 0.5);
    const ev = stepFight(F, held, dt, env);
    if (dbg.tensionPin >= 0) F.T = dbg.tensionPin;
    if (ev) { lastEv = ev; evT = 0; note(ev); } else evT += dt;
    const sy = surfaceY(F.x, F.z, t), g = world.groundAt(F.x, F.z);
    // fish depth: fresh fish stay down, runs come up and throw water, a tired fish lies on its side at the surface
    const tired = F.stam < FIGHT.tired;
    fish.roll = lerp(fish.roll, tired ? 1.25 * (1 - F.stam / FIGHT.tired) + 0.3 : 0, Math.min(1, dt * 2));
    const yT = F.phase === 'run' ? -0.25 - 0.1 * Math.sin(t * 9) : tired ? -0.12 : lerp(-0.3, -0.65, F.stam);
    fish.y = lerp(fish.y, Math.max(sy + yT, g + 0.12), Math.min(1, dt * 4));
    fish.thrash = lerp(fish.thrash, F.phase === 'run' ? 1 : F.phase === 'tell' ? 0.8 : tired ? 0.08 : 0.3, Math.min(1, dt * 5));
    const ox = ctx.origin.x, oz = ctx.origin.z, inv = 0.6 / Math.max(F.d, 0.6);
    bob.set(lerp(F.x, ox, inv), sy + 0.08, lerp(F.z, oz, inv));
    bobDip = lerp(bobDip, F.phase === 'run' ? 1 : F.phase === 'tell' ? 0.7 : tired ? 0 : 0.25, Math.min(1, dt * 5));
    if (F.phase === 'run' && Math.random() < dt * (5 + 6 * F.k)) { spawnRing(F.x, F.z, 1.4 + F.k, 0.8); splash(F.x, sy, F.z, 3 + Math.round(4 * F.k), 1.6 + F.k); }
    if (F.phase === 'tell' && st > 0 && Math.random() < dt * 6) splash(F.x, sy, F.z, 4, 1.4 + F.k);
    if (tired && Math.random() < dt * 0.8) spawnRing(F.x, F.z, 0.9, 0.9);
    if (ev === 'tell' || ev === 'notyet') { spawnRing(F.x, F.z, 2.2 + F.k, 0.8); splash(F.x, sy, F.z, 8 + Math.round(10 * F.k), 2 + F.k); }
    if (ev === 'snap') {
      splash(F.x, sy, F.z, 14, 2.5); startRetract('The line snapped', 3.2, 'warn', 'Let go of the button while the fish runs.'); dbg.lastEnd = 'snap'; return;
    }
    if (ev === 'thrown') {
      splash(F.x, sy, F.z, 14, 2.5); startRetract('It threw the hook', 3.2, 'warn', 'The line went slack. Keep reeling while it rests.'); dbg.lastEnd = 'thrown'; return;
    }
    if (ev === 'land') { landFish(ctx, t); return; }
    bendTarget = 0.25 + F.T * 1.1;
    reeling = held;
    reelRate = held && F.inV > 0 ? 6 + 3 * F.inV : F.outV > 0.4 ? -2.5 * F.outV : 0;
  }
  function landFish(ctx, t) {
    landed.fx = F.x; landed.fy = fish.y; landed.fz = F.z;
    const entry = { speciesId: fish.sp.id, name: fish.sp.name, length: fish.len, weight: fish.wt, method: 'rod' };
    let where;
    try { where = log.add(entry); } catch (e) { console.error(e); where = null; }
    landed.where = where === undefined ? 'bag' : where;   // older catch logs return nothing
    landed.released = landed.where === null;
    setState('landed'); bobber.visible = false; arrow.visible = false;
    splash(F.x, surfaceY(F.x, F.z, t), F.z, 16, 2.4); spawnRing(F.x, F.z, 2.2, 1);
    dbg.lastEnd = 'landed:' + fish.sp.id; note(dbg.lastEnd);
    say('', 0);
  }

  // ------------------------------------------------------------------ casting
  /** Landing point for a cast at distance R along yaw. Snaps to the nearest water along the line within reach. */
  function resolveLanding(o, a, R, maxR, out) {
    const sx = Math.sin(a), sz = Math.cos(a);
    out.ok = false; out.snapped = false;
    let best = -1, bd = 1e9;
    for (let d = MIN_LAND; d <= maxR + 1e-6; d += 0.5) {
      const x = o.x + sx * d, z = o.z + sz * d;
      if (!isWater(x, z)) continue;
      const k = Math.abs(d - R); if (k < bd) { bd = k; best = d; }
      if (d > R && best >= 0) break;
    }
    if (best < 0) { out.d = R; out.x = o.x + sx * R; out.z = o.z + sz * R; return out; }
    out.ok = true; out.snapped = bd > 0.5; out.d = best; out.x = o.x + sx * best; out.z = o.z + sz * best;
    return out;
  }
  function castRange(p) { const maxR = stat('castRange', 28); return MIN_RANGE + (maxR - MIN_RANGE) * p; }
  // camera.js: with ctx.aimRay (the crosshair ray, mouse captured) the cast goes to where that ray meets the water,
  // kept within the cast range; without it the distance comes from how long the button was held, as before.
  function castDist(ctx) {
    const r = ctx.aimRay;
    if (r && r.direction.y < -1e-4) {
      const k = -r.origin.y / r.direction.y;
      if (k > 0) return clamp(Math.hypot(r.origin.x + r.direction.x * k - ctx.origin.x, r.origin.z + r.direction.z * k - ctx.origin.z), MIN_RANGE, castRange(1));
    }
    return r ? castRange(1) : castRange(power);   // a ray that never meets the water (looking at the sky) is a full cast
  }
  function groundClear(x, z, t) { const g = standY(x, z); return Math.max(g, surfaceY(x, z, t)); }

  // ------------------------------------------------------------------ rod pose
  function pose(dt, ctx) {
    let yawT = yawTarget(ctx), pitchT = 0.95, k = 6;
    switch (state) {
      case 'idle': pitchT = 0.95; bendTarget = 0.06 + 0.03 * Math.sin(clockT * 1.7); break;
      case 'charge': pitchT = lerp(0.95, 1.95, power); bendTarget = -0.1 * power; k = 10; break;
      case 'whip': pitchT = st < 0.3 ? 0.18 : 0.8; bendTarget = st < 0.1 ? -0.9 : 0.1; k = 24; break;
      case 'flight': pitchT = 0.62; bendTarget = 0.1; k = 8; break;
      case 'wait': pitchT = 0.62 + 0.05 * Math.sin(clockT * 1.3); bendTarget = 0.12 + twitch * 0.5; k = 4; break;
      case 'bite': pitchT = 0.6; bendTarget = 0.5 + 0.2 * Math.sin(st * 40); k = 14; break;
      case 'fight': pitchT = 0.45 + 0.35 * (1 - F.T); k = 7; break;
      case 'landed': pitchT = 1.3; bendTarget = 0.35 + 0.15 * Math.min(1, fish.wt / 10); k = 6; break;
      case 'retract': pitchT = 0.9; bendTarget = 0.1; k = 6; break;
    }
    pitch += (pitchT - pitch) * Math.min(1, dt * k);
    yaw += wrap(yawT - yaw) * Math.min(1, dt * (state === 'whip' ? 20 : 9));
    bend += (bendTarget - bend) * Math.min(1, dt * 12);
    updateRodGeometry(bend);
  }
  function yawTarget(ctx) {
    if (state === 'idle') return ctx.facing;
    if (state === 'charge') return castYaw;
    if (state === 'landed') return yaw;
    const ex = state === 'fight' ? F.x : bob.x, ez = state === 'fight' ? F.z : bob.z;
    const dx = ex - ctx.origin.x, dz = ez - ctx.origin.z;
    return dx * dx + dz * dz > 0.5 ? Math.atan2(dx, dz) : yaw;
  }
  function placeRod(ctx, dt) {
    const hand = ctx.hand;
    if (hand) {
      if (rod.parent !== hand) hand.add(rod);
      hand.updateWorldMatrix(true, false); hand.getWorldPosition(handPos); hand.getWorldQuaternion(handQ);
    } else {
      if (rod.parent !== scene) scene.add(rod);
      handPos.copy(ctx.origin); handQ.identity();
    }
    _q.setFromAxisAngle(AY, yaw); _q2.setFromAxisAngle(AX, -pitch); qW.copy(_q).multiply(_q2);
    if (hand) { rod.position.set(0, 0, 0); rod.quaternion.copy(handQ).invert().multiply(qW); }
    else { rod.position.copy(handPos); rod.quaternion.copy(qW); }
    rod.visible = true;
    const d = bend * 0.62;
    tip.set(0, bendAt(1, d), ROD_L * (1 - 0.05 * Math.abs(bend))).applyQuaternion(qW).add(handPos);
    reelSpin += reelRate * dt; reel.children[0].rotation.x = reelSpin;   // rad/s, frame-rate independent
  }

  // ------------------------------------------------------------------ line: sags with slack, drapes over terrain, never below the water
  function drawLine(end, tension, t) {
    const dist = Math.hypot(end.x - tip.x, end.z - tip.z);
    const sag = clamp((1 - tension) * (1 - tension) * dist * 0.1, 0, 2.2) + (state === 'flight' ? 0.02 * dist : 0);
    const cam = camera.position, camD = cam.distanceTo(tip), w = Math.max(0.035, camD * 0.0021) * (0.5 + 0.25 * tension);
    for (let i = 0; i < LINE_N; i++) {
      const u = i / (LINE_N - 1);
      const x = lerp(tip.x, end.x, u), z = lerp(tip.z, end.z, u);
      let y = lerp(tip.y, end.y, u) - sag * 4 * u * (1 - u);
      if (u > 0.04 && u < 0.999) { const c = groundClear(x, z, t) + 0.06; if (y < c) y = c; }
      linePos[i * 6] = x; linePos[i * 6 + 1] = y; linePos[i * 6 + 2] = z;
    }
    // smooth the draped points a little so the line rolls over ridges instead of kinking
    for (let i = 1; i < LINE_N - 1; i++) {
      const a = linePos[(i - 1) * 6 + 1], b = linePos[i * 6 + 1], c = linePos[(i + 1) * 6 + 1];
      linePos[i * 6 + 1] = Math.max(b, (a + c) * 0.5 - 0.02);
    }
    for (let i = 0; i < LINE_N; i++) { linePos[i * 6 + 3] = linePos[i * 6]; linePos[i * 6 + 4] = linePos[i * 6 + 1]; linePos[i * 6 + 5] = linePos[i * 6 + 2]; }
    for (let i = 0; i < LINE_N; i++) {
      const a = Math.max(0, i - 1) * 6, b = Math.min(LINE_N - 1, i + 1) * 6;
      _v.set(linePos[b] - linePos[a], linePos[b + 1] - linePos[a + 1], linePos[b + 2] - linePos[a + 2]);
      _v2.set(linePos[i * 6] - cam.x, linePos[i * 6 + 1] - cam.y, linePos[i * 6 + 2] - cam.z);
      _v3.crossVectors(_v, _v2); const l = _v3.length(); if (l > 1e-9) _v3.multiplyScalar(w / l); else _v3.set(w, 0, 0);
      linePos[i * 6] += _v3.x; linePos[i * 6 + 1] += _v3.y; linePos[i * 6 + 2] += _v3.z;
      linePos[i * 6 + 3] -= _v3.x; linePos[i * 6 + 4] -= _v3.y; linePos[i * 6 + 5] -= _v3.z;
    }
    lineGeo.attributes.position.needsUpdate = true; lineMesh.visible = true;
    if (state === 'fight') {
      const T = F.T;
      if (T < 0.6) lineMat.color.copy(LINE_CALM); else if (T < FIGHT.warnT) lineMat.color.copy(LINE_CALM).lerp(LINE_TIGHT, (T - 0.6) / (FIGHT.warnT - 0.6));
      else lineMat.color.copy(LINE_TIGHT).lerp(LINE_DANGER, clamp((T - FIGHT.warnT) / 0.12, 0, 1));
    } else lineMat.color.copy(LINE_CALM);
  }

  function aimYaw(ctx) {
    const a = ctx.aim, o = ctx.origin;
    if (a) { const dx = a.x - o.x, dz = a.z - o.z; if (dx * dx + dz * dz > 0.6) return Math.atan2(dx, dz); }
    return ctx.facing;
  }
  function shoreDir(x, z) {   // unit vector toward shallower water (the beach), or zero far from shore
    const gx = depthAt(x - 1, z) - depthAt(x + 1, z), gz = depthAt(x, z - 1) - depthAt(x, z + 1), l = Math.hypot(gx, gz);
    if (l < 1e-4) { shore.x = shore.z = 0; } else { shore.x = gx / l; shore.z = gz / l; }
  }

  api.update = function update(dt, t, ctx) {
    dt = clamp(dt, 0, 0.05); clockT = t; lastCtx = ctx; st += dt;
    if (msgT > 0) { msgT -= dt; if (msgT <= 0) { msg = ''; msgSub = ''; msgTone = ''; } }
    if (!ctx.enabled) {
      if (state !== 'idle') reset();
      rod.visible = false; heldTime = 0; setShow(panel, 'shown', false, 'block'); setShow(bang, 'bang', false, 'block');
      updateRings(dt, t); updateDrops(dt, t);
      return;
    }
    if (warmQueue.length && state === 'idle') meshFor(warmQueue.pop());   // build species meshes one per frame
    const held = ctx.held; heldTime = held ? heldTime + dt : 0; twitch = Math.max(0, twitch - dt * 3);
    if (ctx.cancel && state !== 'idle') {
      if (state === 'charge') reset(); else if (state !== 'retract' && state !== 'landed') startRetract(state === 'fight' ? 'You let the fish go' : 'Line reeled in', 1.6);
    }
    reeling = false; reelRate = 0;
    let lineEnd = null, lineTension = 0.3;

    switch (state) {
      case 'idle':
        if (ctx.press && !ctx.cancel) { power = 0; castYaw = aimYaw(ctx); setState('charge'); say('', 0); }
        break;
      case 'charge': {
        if (!dbg.pinCharge) power = Math.min(1, power + dt / CHARGE_TIME);
        castYaw += wrap(aimYaw(ctx) - castYaw) * Math.min(1, dt * 12);
        resolveLanding(ctx.origin, castYaw, castDist(ctx), castRange(1), aimRes);
        if ((ctx.release || !held) && !dbg.pinCharge) {
          if (!aimRes.ok) { reset(); say('No water within reach that way', 2.8, 'warn', 'Turn toward the sea and cast again.'); note('nowater'); break; }
          fl.started = false; setState('whip'); say('', 0);
        }
        break;
      }
      case 'whip':
        if (st >= 0.13 && !fl.started) {
          fl.started = true;
          resolveLanding(ctx.origin, castYaw, castDist(ctx), castRange(1), aimRes);
          if (!aimRes.ok) { reset(); say('No water within reach that way', 2.8, 'warn', 'Turn toward the sea and cast again.'); note('nowater'); break; }
          fl.sx = tip.x; fl.sy = tip.y; fl.sz = tip.z; fl.tx = aimRes.x; fl.tz = aimRes.z;
          fl.dur = 0.5 + aimRes.d * 0.025; fl.apex = 1.2 + aimRes.d * 0.13;
          bob.set(fl.sx, fl.sy, fl.sz); bobber.visible = true; marker.visible = false; cross.visible = false; arc.visible = false;
          setState('flight'); note('cast:' + aimRes.d.toFixed(1) + (aimRes.snapped ? ':snapped' : ''));
        }
        break;
      case 'flight': {
        const u = Math.min(1, st / fl.dur);
        const gy = surfaceY(fl.tx, fl.tz, t) + 0.08;
        const x = lerp(fl.sx, fl.tx, u), z = lerp(fl.sz, fl.tz, u);
        bob.set(x, Math.max(lerp(fl.sy, gy, u) + 4 * fl.apex * u * (1 - u), u < 1 ? groundClear(x, z, t) + 0.35 : -99), z);
        lineEnd = bob; lineTension = 0.75;
        if (u >= 1) {
          bobDip = 0.6;
          spawnRing(bob.x, bob.z, 2.4, 1.2); spawnRing(bob.x, bob.z, 1.4, 0.8); splash(bob.x, surfaceY(bob.x, bob.z, t), bob.z, 14, 2.2);
          zone = zoneAt(bob.x, bob.z); surf = zone === 'flats' && depthAt(bob.x, bob.z) < 1.4; shoreDir(bob.x, bob.z);
          scheduleBite(); setState('wait'); note('zone:' + zone + (surf ? ':surf' : ''));
        }
        break;
      }
      case 'wait': {
        const o = ctx.origin;
        if (held && heldTime > 0.25 && !bite.nibbling) {          // hold to reel the bobber back in
          reeling = true; reelRate = 9;
          const dx = o.x - bob.x, dz = o.z - bob.z, dist = Math.hypot(dx, dz);
          if (dist < 1.8) { startRetract('Line reeled in', 1.2); break; }
          const step = Math.min(dist, 6 * stat('reelSpeed', 1) * dt);
          bob.x += dx / dist * step; bob.z += dz / dist * step;
          if (bite.picked) { if (fish.hit) fish.hit = null; bite.picked = false; hideFish(); }
          bite.t = Math.min(bite.t, bite.sec - APPROACH - 0.5);
          if (!isWater(bob.x, bob.z)) { startRetract('', 0); break; }
        } else if (ctx.press && bite.nibbling) {
          say('Too early', 2.4, 'warn', 'Wait until the bobber is pulled right under.');
          bite.nibbling = false; bite.nibbles = 0; hideFish(); scheduleBite(1 + rand(0, 2)); twitch = 1; note('early');
          spawnRing(bob.x, bob.z, 1.6, 0.8); splash(bob.x, bob.y, bob.z, 6, 1.4);
        }
        bob.y = surfaceY(bob.x, bob.z, t) + 0.08;
        if (!reeling) bite.t += dt;
        if (!bite.picked && bite.t > bite.sec - APPROACH && !reeling) pickCatch();
        if (!bite.nibbling && bite.t > bite.sec && !reeling) { bite.nibbling = true; bite.nibbles = bite.fast ? 1 : 1 + Math.floor(Math.random() * 3); bite.gap = rand(0.3, 0.6); }
        if (bite.nibbling) {
          bite.gap -= dt;
          if (bite.gap <= 0) {
            if (bite.nibbles > 0) {
              bite.nibbles--; bobDip = 0.5; twitch = 1; spawnRing(bob.x, bob.z, 1.0, 0.6); splash(bob.x, bob.y - 0.08, bob.z, 3, 0.9);
              bite.gap = bite.nibbles > 0 ? rand(0.6, 1.4) : rand(0.6, 1.2);
            } else { beginBite(); break; }
          }
        }
        bobDip = Math.max(0, bobDip - dt * 3);
        lineEnd = bob; lineTension = reeling ? 0.8 : 0.1;
        if (!bite.nibbling && Math.floor(t / 2.4) !== Math.floor((t - dt) / 2.4)) spawnRing(bob.x, bob.z, 0.9, 1.4);
        break;
      }
      case 'bite': {
        bob.y = surfaceY(bob.x, bob.z, t) + 0.08; bobDip = 1;
        const drag = Math.min(st, HOOK_WINDOW) * 0.9 * dt * 2;   // the fish tows the bobber a little
        if (isWater(bob.x + Math.sin(fish.yaw) * drag, bob.z + Math.cos(fish.yaw) * drag)) { bob.x += Math.sin(fish.yaw) * drag; bob.z += Math.cos(fish.yaw) * drag; }
        lineEnd = bob; lineTension = 0.6;
        if (ctx.press && st <= HOOK_WINDOW) { beginFight(ctx); break; }
        if (st > HOOK_WINDOW) { missBite(t); break; }
        break;
      }
      case 'fight': {
        updateFight(dt, t, ctx, held);
        lineEnd = bob; lineTension = F.T;
        break;
      }
      case 'landed': {
        lineEnd = _v3.set(tip.x, tip.y - 0.5, tip.z); lineTension = 0.9;
        if (landed.released && st > 1.2) {   // bag full: it drops back into the water
          if (st - dt <= 1.2) splash(tip.x, surfaceY(tip.x, tip.z, t), tip.z, 8, 1.6);
        }
        if (st > 2.4 && !dbg.pinCharge) { reset(); hideFish(); }
        break;
      }
      case 'retract': {
        const u = Math.min(1, st / retract.dur);
        const x = lerp(retract.sx, tip.x, u), z = lerp(retract.sz, tip.z, u);
        bob.set(x, Math.max(lerp(retract.sy, tip.y, u) + 4.5 * u * (1 - u), groundClear(x, z, t) + 0.2), z);
        lineEnd = bob; lineTension = 0.85; reelRate = 14;
        if (u >= 1) reset();
        break;
      }
    }

    // ---- visuals shared by all states
    pose(dt, ctx); placeRod(ctx, dt);

    if (state === 'charge') {
      const ok = aimRes.ok, mx = aimRes.x, mz = aimRes.z;
      const my = ok ? surfaceY(mx, mz, t) + 0.07 : groundClear(mx, mz, t) + 0.08;
      marker.visible = ok; cross.visible = !ok;
      if (ok) {
        marker.position.set(mx, my, mz);
        const pulse = (1.1 + 0.1 * Math.sin(t * 8)) * (0.8 + camera.position.distanceTo(marker.position) / 60);
        marker.scale.set(pulse, 1, pulse);
        marker.material.color.set(aimRes.snapped ? 0x9be7ff : 0xffd27a);
      } else { cross.position.set(mx, my, mz); cross.rotation.y = castYaw + Math.PI / 4; cross.scale.setScalar(clamp(camera.position.distanceTo(cross.position) / 30, 1, 2.4)); }
      // arc preview from the rod tip to the landing point
      const d = aimRes.d, apex = 1.2 + d * 0.13;
      for (let i = 0; i < ARC_N; i++) {
        const u = (i + 1) / ARC_N, x = lerp(tip.x, mx, u), z = lerp(tip.z, mz, u);
        arcPos[i * 3] = x; arcPos[i * 3 + 1] = Math.max(lerp(tip.y, my, u) + 4 * apex * u * (1 - u), groundClear(x, z, t) + 0.3); arcPos[i * 3 + 2] = z;
      }
      arcGeo.attributes.position.needsUpdate = true; arc.visible = true;
      arc.material.color.set(ok ? 0xffd27a : 0xff7b6b);
    }
    if (lineEnd) drawLine(lineEnd, lineTension, t); else lineMesh.visible = false;

    // bobber: bigger when the camera is far; nibbles dip it, a bite pulls it under
    if (bobber.visible && state !== 'landed') {
      const camD = camera.position.distanceTo(bob), sc = clamp(camD / 26, 1, 2.4);
      bobber.scale.setScalar(sc);
      const under = state === 'bite' || (state === 'fight' && F.phase !== 'rest');
      const dip = under ? 0.55 * sc * Math.min(1, bobDip) : 0.28 * sc * bobDip;
      let bx = bob.x, bz = bob.z;
      if (surf && state === 'wait') { const w = Math.sin(t * 0.9) * 0.35 + Math.sin(t * 2.3) * 0.08; bx += shore.x * w; bz += shore.z * w; }
      const bobY = bob.y - dip + (state === 'wait' ? Math.sin(t * 2.1) * 0.03 : 0);
      bobber.position.set(bx, bobY, bz);
      const rock = state === 'flight' ? 0 : surf ? 0.22 : 0.12;
      bobber.rotation.set(Math.sin(t * 1.7) * rock, 0, Math.cos(t * 1.3) * rock);
      if (state === 'flight') bobber.rotation.x = st * 8;
      halo.visible = state === 'wait';
      halo.material.opacity = bite.nibbling ? 0.85 : 0.45;
    }
    // fish
    if (state === 'wait' && bite.picked && fishMesh) {
      // the fish is seen coming in under the bobber before it bites
      const u = clamp((bite.t - (bite.sec - APPROACH)) / APPROACH, 0, 1), r = lerp(3.2, 0.55, u), a = bite.ang + u * 2.2 + (bite.nibbling ? Math.sin(t * 5) * 0.2 : 0);
      const x = bob.x + Math.sin(a) * r, z = bob.z + Math.cos(a) * r, y = Math.max(surfaceY(x, z, t) - 0.65, world.groundAt(x, z) + 0.1);
      placeFish(fishMesh, fish.sp, fish.len, x, y, z, a + Math.PI / 2 + (surf ? Math.sin(t * 7) * 0.4 : 0), 0, 0, surf ? 1.4 : 0.9, dt, surf ? 2 : 1);
      fish.yaw = a + Math.PI / 2;
    } else if (state === 'bite' && fishMesh) {
      const x = bob.x - Math.sin(fish.yaw) * 0.3, z = bob.z - Math.cos(fish.yaw) * 0.3;
      placeFish(fishMesh, fish.sp, fish.len, x, Math.max(bob.y - 0.75, world.groundAt(x, z) + 0.1), z, fish.yaw + Math.sin(st * 30) * 0.5, 0.15, Math.sin(st * 22) * 0.3, 1.5, dt, 3);
    } else if (state === 'fight' && fishMesh) {
      const dx = F.x - ctx.origin.x, dz = F.z - ctx.origin.z;
      const heading = F.phase === 'rest' ? Math.atan2(dx, dz) : Math.atan2(F.rdx, F.rdz);
      const th = fish.thrash;
      placeFish(fishMesh, fish.sp, fish.len, F.x, fish.y, F.z, heading + Math.sin(t * 9) * 0.45 * th, F.phase === 'run' ? 0.1 : 0, fish.roll + Math.sin(t * 7) * 0.3 * th, 0.3 + 1.2 * th, dt, 0.4 + 2.4 * th);
    }
    if (state === 'landed') {
      const f = fishMesh ?? (fishMesh = meshFor(fish.sp));
      const s = Math.min(1, st / 0.35), sw = Math.sin(t * 12) * 0.18 * Math.max(0, 1 - st / 2);
      // held up to the camera: small fish are drawn larger so the catch reads from the top-down view
      const big = fish.len > 0.9 ? clamp(camera.position.distanceTo(tip) / 45, 1, 1.8) : clamp(camera.position.distanceTo(tip) / 16, 1, 2.6) * clamp(0.5 / fish.len, 1, 1.8);
      const hang = fish.len * (fish.sp.show ?? 1) * big * 0.5;
      let x = lerp(landed.fx, tip.x, s), y = lerp(landed.fy, tip.y - 0.5 - hang, s) + 1.4 * s * (1 - s), z = lerp(landed.fz, tip.z, s);
      if (landed.released && st > 1.2) { const u = Math.min(1, (st - 1.2) / 0.4); y = lerp(tip.y - 0.5 - hang, surfaceY(x, z, t) - 0.5, u * u); }
      if (landed.released && st > 1.6) f.mesh.visible = false;
      else {
        // shown broadside to the top-down camera: lying across the view with its flank turned up, tail flapping
        const camYaw = Math.atan2(camera.position.x - x, camera.position.z - z), up = s * (landed.released && st > 1.2 ? 0 : 1);
        placeFish(f, fish.sp, fish.len, x, y + hang * 0.6 * up, z, camYaw + Math.PI / 2 + sw * 1.5, lerp(Math.PI / 2 - 0.15, 0.35, up), lerp(sw, 1.25, up), 0.8, dt, 1.4, big);
      }
      if (Math.floor(st * 6) !== Math.floor((st - dt) * 6) && st < 1.6) splash(x, y - hang, z, 1, 0.4);   // drips
    }
    // run arrow: where the fish is going
    const showArrow = state === 'fight' && (F.phase === 'run' || F.phase === 'tell');
    arrow.visible = showArrow;
    if (showArrow) {
      const camD = camera.position.distanceTo(bob), sc = clamp(camD / 22, 1.1, 2.8) * (0.8 + 0.4 * F.k);
      const off = 1.4 * sc;
      arrow.position.set(F.x + F.rdx * off, surfaceY(F.x, F.z, t) + 0.12, F.z + F.rdz * off);
      arrow.rotation.y = Math.atan2(F.rdx, F.rdz);
      const blink = F.phase === 'tell' ? 0.55 + 0.45 * Math.sin(st * 30) : 0.92;
      arrow.material.opacity = blink; arrow.scale.setScalar(sc * (F.phase === 'tell' ? 0.85 : 1));
    }
    updateRings(dt, t); updateDrops(dt, t);
    updateUI(dt, ctx, t, held);
  };

  function missBite(t) {
    say('Missed it', 2.4, 'warn', 'Click as soon as the bobber goes under.');
    hideFish(); bobDip = 0; bite.nibbling = false; bite.nibbles = 0; bite.picked = false;
    scheduleBite(2 + rand(0, 3)); setState('wait'); note('missed');
    spawnRing(bob.x, bob.z, 1.8, 0.9); splash(bob.x, bob.y, bob.z, 8, 1.6);
  }

  // ------------------------------------------------------------------ UI
  const proj = new THREE.Vector3();
  const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 1 : 0)} kg`);
  function updateUI(dt, ctx, t, held) {
    let text = '', sub = '', tone = '';
    if (msgT > 0 && msg) { text = msg; sub = msgSub; tone = msgTone; }
    else if (state === 'charge') {
      text = aimRes.ok ? (power > 0.97 ? 'Full power. Release to cast' : 'Release to cast') : 'No water within reach that way';
      tone = aimRes.ok ? '' : 'warn';
      sub = !aimRes.ok ? 'Turn toward the sea.' : aimRes.snapped ? `Lands in the nearest water, ${Math.round(aimRes.d)} m out.` : ctx.aimRay ? `${Math.round(aimRes.d)} m, at the crosshair.` : `${Math.round(aimRes.d)} m. Hold longer to cast farther.`;
    } else if (state === 'flight') { text = ' '; sub = ''; }
    else if (state === 'wait') {
      const Z = ZONES[zone];
      if (reeling) { text = 'Reeling in'; sub = 'Let go to wait for a bite.'; }
      else if (bite.nibbling) { text = 'Something is nibbling'; sub = 'Wait until the bobber goes right under.'; tone = 'gold'; }
      else { text = 'Waiting for a bite'; sub = `${Z.label}${surf ? ', in the surf' : ''}: ${Z.what}. Hold to reel in.`; }
    } else if (state === 'bite') { text = 'Bite! Click now'; tone = 'gold'; sub = ''; }
    else if (state === 'fight') {
      const tired = F.stam < FIGHT.tired;
      if (F.phase === 'run') {
        if (held) { text = 'Let go! It is running'; tone = 'warn'; sub = 'Holding now will snap the line.'; }
        else { text = 'It is running. Let it go'; sub = 'Reel again when it stops.'; }
      } else if (F.phase === 'tell') { text = lastEv === 'notyet' ? 'Not yet. It is still strong' : 'It is about to run'; tone = 'warn'; sub = 'Let go of the button.'; }
      else if (F.slack > 0.5) { text = 'Slack line. Reel!'; tone = 'warn'; sub = 'Hold the button or it throws the hook.'; }
      else if (tired) { text = held ? 'It is tired. Reel it in' : 'It is tired. Reel it in'; tone = 'good'; sub = `${Math.round(F.d)} m out.`; }
      else { text = held ? 'Reeling in' : 'Hold to reel'; sub = `${Math.round(F.d)} m out. Tire it out, then bring it in.`; }
    } else if (state === 'landed') {
      text = `${fish.sp.name}, ${Math.round(fish.len * 100)} cm, ${fmtKg(fish.wt)}`; tone = 'gold';
      sub = landed.released ? 'Your bag is full, so you let it go.' : landed.where === 'hold' ? 'Into the boat\'s hold.' : fish.wt > fish.best && fish.best > 0 ? 'Your biggest one yet.' : 'Into your bag.';
    } else if (state === 'retract') text = '';
    const showPanel = text !== '';
    if (text !== cache.status) { cache.status = text; elStatus.textContent = text; }
    if (sub !== cache.sub) { cache.sub = sub; elSub.textContent = sub; }
    if (tone !== cache.tone) { cache.tone = tone; elStatus.className = 'fx-status' + (tone ? ' ' + tone : ''); }
    setShow(rowPower, 'power', state === 'charge', 'flex');
    setShow(rowTension, 'tension', state === 'fight', 'flex');
    setShow(rowEnergy, 'energy', state === 'fight', 'flex');
    if (state === 'charge') fillPower.style.transform = `scaleX(${power.toFixed(3)})`;
    if (state === 'fight') {
      fillTension.style.transform = `scaleX(${clamp(F.T, 0.02, 1).toFixed(3)})`;
      const cls = F.T > FIGHT.warnT ? 'warn' : F.T < FIGHT.slackT ? 'slack' : 'good';
      if (cls !== cache.cls) { cache.cls = cls; rowTension.className = 'fx-row fx-tension ' + cls; }
      fillEnergy.style.transform = `scaleX(${Math.max(0.02, F.stam).toFixed(3)})`;
      const ecls = F.stam < FIGHT.tired ? 'tired' : '';
      if (ecls !== cache.ecls) { cache.ecls = ecls; rowEnergy.className = 'fx-row fx-energy ' + ecls; }
    }
    setShow(panel, 'shown', showPanel && text.trim() !== '', 'block');
    if (showPanel) {
      proj.copy(ctx.origin); proj.y += 1.2; proj.project(camera);
      const w = window.innerWidth, h = window.innerHeight, pw = panel.offsetWidth || 218, ph = panel.offsetHeight || 40;
      const x = clamp((proj.x * 0.5 + 0.5) * w - pw - 46, 8, w - pw - 8), y = clamp((-proj.y * 0.5 + 0.5) * h - ph, 8, h - ph - 8);
      panel.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    }
    const showBang = state === 'bite';
    setShow(bang, 'bang', showBang, 'block');
    if (showBang) {
      proj.copy(bob); proj.y += 1.8; proj.project(camera);
      const s = 1 + 0.2 * Math.sin(st * 30);
      bang.style.transform = `translate(${((proj.x * 0.5 + 0.5) * window.innerWidth - 19).toFixed(0)}px, ${((-proj.y * 0.5 + 0.5) * window.innerHeight - 19).toFixed(0)}px) scale(${s.toFixed(2)})`;
    }
  }

  // ------------------------------------------------------------------ test hooks (used by test pages and scripts; harmless in the game)
  api.debug = {
    get state() { return state; },
    get tension() { return F.T ?? 0; },
    get fishRun() { return state === 'fight' && (F.phase === 'run' || F.phase === 'tell'); },
    get phase() { return F.phase; },
    get stamina() { return F.stam; },
    get fishDist() { return F.d; },
    get power() { return power; },
    get bobber() { return bob; },
    get zone() { return zone; },
    get surf() { return surf; },
    get aim() { return aimRes; },
    get fish() { return fish.sp ? { id: fish.sp.id, len: fish.len, wt: fish.wt, k: F.k } : null; },
    get lastEnd() { return dbg.lastEnd; },
    get events() { return dbg.events; },
    get landedWhere() { return landed.where; },
    get line() { return { pos: linePos, n: LINE_N }; },
    zoneAt, resolveLanding: (o, a, R) => resolveLanding(o, a, R, castRange(1), { ok: false, x: 0, z: 0, d: 0, snapped: false }),
    set fastBite(v) { dbg.fastBite = !!v; },
    set tensionPin(v) { dbg.tensionPin = v; },
    set forceSpecies(v) { dbg.forceSpecies = v; },
    /** Force a state for screenshots: 'charge' | 'flight' | 'wait' | 'bite' | 'fight' | 'landed' (needs ctx from a previous update). */
    force(name, ctx = lastCtx, opts = {}) {
      if (!ctx) return;
      lastCtx = ctx; reset();
      const range = opts.range ?? 14, a = opts.yaw ?? ctx.facing, o = ctx.origin;
      dbg.pinCharge = (name === 'charge' || name === 'landed') && opts.pin !== false;
      if (name === 'charge') { power = opts.power ?? 0.7; castYaw = a; setState('charge'); return; }
      bob.set(o.x + Math.sin(a) * range, 0, o.z + Math.cos(a) * range); bobber.visible = true; twitch = 0;
      zone = zoneAt(bob.x, bob.z); surf = zone === 'flats' && depthAt(bob.x, bob.z) < 1.4; shoreDir(bob.x, bob.z);
      if (name === 'flight') { fl.sx = tip.x; fl.sy = tip.y; fl.sz = tip.z; fl.tx = bob.x; fl.tz = bob.z; fl.dur = 1.2; fl.apex = 3.5; fl.started = true; setState('flight'); st = 0.6; return; }
      scheduleBite(30);
      if (name === 'wait') { setState('wait'); return; }
      fl.started = true;
      if (name === 'bite') { beginBite(); return; }
      if (name === 'fight') { beginBite(); beginFight(ctx); }
      if (name === 'landed') { beginBite(); landed.fx = bob.x; landed.fy = -0.5; landed.fz = bob.z; landed.where = 'bag'; landed.released = false; setState('landed'); bobber.visible = false; st = 0.6; }
    },
  };
  return api;
}
