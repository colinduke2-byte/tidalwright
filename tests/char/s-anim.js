// a row of characters, each frozen mid-motion in one animation state
const T3 = V.THREE;
const set = window.SET || 'ground';
const SETS = {
  ground: [['idle', { speed: 0 }, 3.2], ['walk', { speed: 3.3 }, 1.13], ['run', { speed: 6 }, 1.08], ['turn', { speed: 6, yawRate: 4 }, 1.3], ['wade', { speed: 1.8, wade: 0.9 }, 1.4],
    ['jump', { speed: 3, grounded: false, vy: 3 }, 0.4], ['fall', { speed: 3, grounded: false, vy: -4 }, 0.4], ['land', { speed: 0, grounded: true, vy: 0, _land: 1 }, 0.07]],
  water: [['tread', { mode: 'swim', speed: 0 }, 2.0], ['crawl', { mode: 'swim', speed: 1.9 }, 2.2], ['crawl2', { mode: 'swim', speed: 1.9 }, 2.75], ['dive', { mode: 'dive', speed: 2.3, vy: -1 }, 2.0],
    ['hover', { mode: 'dive', speed: 0, vy: 0 }, 2.0], ['knock', { mode: 'swim', speed: 0, knocked: 1 }, 0.5], ['spear', { mode: 'dive', speed: 2.0, tool: 'spear', holding: true }, 2.0], ['charge', { mode: 'dive', speed: 0.5, tool: 'spear', holding: true, charge: 1 }, 2.0]],
  moves: [['hop.15', { transit: { kind: 'hop', u: 0.14 } }, 0.3], ['hop.45', { transit: { kind: 'hop', u: 0.46 } }, 0.3], ['hop.9', { transit: { kind: 'hop', u: 0.9 } }, 0.3], ['dive.6', { transit: { kind: 'dive', u: 0.7 } }, 0.3],
    ['climb.2', { transit: { kind: 'climb', u: 0.2 } }, 0.3], ['climb.4', { transit: { kind: 'climb', u: 0.4 } }, 0.3], ['climb.6', { transit: { kind: 'climb', u: 0.6 } }, 0.3], ['climb.8', { transit: { kind: 'climb', u: 0.8 } }, 0.3], ['tumble', { transit: { kind: 'tumble', u: 0.4 } }, 0.3]],
  tools: [['carry', { tool: 'spear', holding: true, speed: 0 }, 2], ['carry-walk', { tool: 'spear', holding: true, speed: 3.3 }, 1.13], ['charge', { tool: 'spear', holding: true, charge: 1 }, 1], ['throw', { tool: 'spear', holding: false, throwT: 0.55 }, 0.3],
    ['rod', { tool: 'rod', rod: 0 }, 2], ['windup', { tool: 'rod', rod: 1, rodPower: 1 }, 1], ['whip', { tool: 'rod', rod: 2 }, 0.1], ['wait', { tool: 'rod', rod: 4 }, 1], ['fight', { tool: 'rod', rod: 6, rodT: 0.8, reel: 9 }, 1.33], ['landed', { tool: 'rod', rod: 7 }, 1]],
  seat: [['helm', { mode: 'helm' }, 2], ['helm-port', { mode: 'helm', rudder: 1 }, 2], ['helm-trim', { mode: 'helm', trim: 1 }, 2.2], ['sails', { mode: 'sails', trim: 1 }, 2.2]],
};
const list = SETS[set], n = list.length, gap = 1.25, yaw = window.YAW ?? 0.6;
const spearGeo = new T3.CylinderGeometry(0.022, 0.022, 1.9, 6).rotateX(Math.PI / 2).translate(0, 0, 0.2);
const rodGeo = new T3.CylinderGeometry(0.012, 0.022, 2.2, 6).rotateX(Math.PI / 2).translate(0, 0, 1.1);
const wood = new T3.MeshToonMaterial({ color: '#c99a62' });
const ROD_PITCH = [0.95, 1.95, 0.5, 0.62, 0.62, 0.6, 0.6, 1.3, 0.9];
list.forEach(([name, S, dur], i) => {
  const r = V.add({ palette: ['islander', 'coral', 'moss', 'dusk'][i % 4] }, (i - (n - 1) / 2) * gap, 0, yaw);
  const water = S.mode === 'swim' || S.mode === 'dive';
  r.root.position.y = water ? 1.0 : S.mode ? 0.5 : S.transit && S.transit.kind === 'climb' ? 0.9 : 0.0;
  const a = V.CH.createAnimator(r);
  let tool = null, dir = null;
  if (S.tool) { tool = new T3.Mesh(S.tool === 'spear' ? spearGeo : rodGeo, wood); V.scene.add(tool); dir = new T3.Vector3(); }
  const fwd = new T3.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const state = Object.assign({ mode: 'walk', grounded: true }, S);
  const steps = Math.round(dur * 60);
  for (let k = 0; k <= steps; k++) {
    const t = k / 60;
    if (S._land) { state.grounded = k > steps - 5; state.vy = state.grounded ? 0 : -6; }
    if (dir) {
      if (S.tool === 'spear') { if (S.charge || S.throwT) dir.copy(fwd).setY(-0.1).normalize(); else if (water) dir.copy(fwd); else dir.copy(fwd).setY(0.9).normalize(); }
      else { const p = ROD_PITCH[S.rod] ?? 0.95; dir.copy(fwd).multiplyScalar(Math.cos(p)).setY(Math.sin(p)); }
      state.toolDir = dir;
    }
    if (S.transit && S.transit.kind === 'climb') state.transit.edge = (state._e ??= new T3.Vector3()).set(r.root.position.x + fwd.x * 0.3, 0.9 + 1.0, r.root.position.z + fwd.z * 0.3);
    a.update(1 / 60, t, state);
  }
  r.root.updateMatrixWorld(true);
  if (tool) { r.hand.getWorldPosition(tool.position); tool.quaternion.setFromUnitVectors(new T3.Vector3(0, 0, 1), dir); }
  console.log(name, a.state);
});
V.ground.visible = false;
const w = n * gap;
V.cam(0, 1.5, w * 0.6 + 1.2, 0, 1.0, 0);
