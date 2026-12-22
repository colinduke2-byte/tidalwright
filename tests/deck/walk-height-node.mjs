// The height you walk at against the deck that is drawn, at a grid of points on every boat, as built and with every part:
//   node tests/deck/walk-height-node.mjs [boat ids] [--list]
// At every 10 cm of the deck the crew can stand on (crew.js constrain, with the boxes of what stands on it), a floor that is broad enough
// for a foot (level for 10 cm all round) must be within 3 cm of the height the feet are put at (crew.js deckY). Not counted: what is
// stepped over or stands on deck (coamings, cleats, coils, masts' wedges); --list prints how many points of those there are.
// Exit code 1 on any fault.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three'), { createOcean, createBoat } = await import('../../ocean.js'), { refitBoatModel, RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js'), CR = await import('../../crew.js'), PB = await import('../../partboxes.js');
const TOL = 0.03, STEP = 0.1, NOT = /^$/, RING = [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2], [0.15, 0.15], [-0.15, 0.15], [0.15, -0.15], [-0.15, -0.15]], FLOOR = /^(deck|cockpit|helmgrating|hatch|floor|smackpounds|house|housetrunk|cap)/;
const args = process.argv.slice(2), LIST = args.includes('--list'), ids = args.filter((a) => !a.startsWith('--')).flatMap((a) => a.split(','));
const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
const v = [0, 1, 2].map(() => new THREE.Vector3()), inv = new THREE.Matrix4(), m = new THREE.Matrix4();
// every upward-facing triangle of the hull and its fittings, in cells of STEP * 2: [ax, az, ay, bx, ..., part]
function floors() {
  const cells = new Map(), root = model.root; root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
  for (const name of ['ship-hull', 'ship-detail']) {
    const o = root.getObjectByName(name); if (!o) continue; const P = o.geometry.attributes.position, ix = o.geometry.index, parts = o.userData.parts || []; m.multiplyMatrices(inv, o.matrixWorld);
    const tag = (i) => { let t = '?'; for (const [n, s] of parts) { if (s > i) break; t = n; } return t; };
    for (let k = 0, n = ix ? ix.count : P.count; k + 2 < n; k += 3) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(P, ix ? ix.getX(k + j) : k + j).applyMatrix4(m);
      const [a, b, c] = v, ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z), area = Math.abs(ny) / 2; if (area < 1e-6) continue;
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z, nn = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx); if (Math.abs(ny) / nn < 0.8) continue;
      const t = [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, tag(ix ? ix.getX(k) : k)], q = 0.2;
      for (let i = Math.floor(Math.min(a.x, b.x, c.x) / q); i <= Math.floor(Math.max(a.x, b.x, c.x) / q); i++) for (let j = Math.floor(Math.min(a.z, b.z, c.z) / q); j <= Math.floor(Math.max(a.z, b.z, c.z) / q); j++) { const key = i + ',' + j; (cells.get(key) || cells.set(key, []).get(key)).push(t); }
    }
  }
  return (x, z, y0, y1, skip) => { let best = null; for (const t of cells.get(Math.floor(x / 0.2) + ',' + Math.floor(z / 0.2)) || []) {
    const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]), l = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, u = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, w = 1 - l - u;
    if (l < -1e-6 || u < -1e-6 || w < -1e-6) continue; const y = l * t[1] + u * t[4] + w * t[7]; if (y > y0 && y < y1 && !skip.test(t[9]) && (!best || y > best.y)) best = { y, tag: t[9] }; } return best; };
}
let fails = 0;
for (const T of Y.TIERS.map((T, i) => ({ ...T, i }))) for (const kit of ['bare', 'full']) {
  if (ids.length && !ids.includes(T.id)) continue;
  const up = {}; if (kit === 'full') for (const k of Y.UP_KEYS) if (Y.partFits(T.i, k)) up[k] = Y.UPGRADES[k].levels.length;
  refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier: T.i, owned: [T.i], up }), 0));
  const D = PB.fitDeck(T.i ? RIG[T.i].deck : CR.SLOOP_DECK, model.root).deck; CR.setDeck(D);
  const at = floors(), p = { x: 0, z: 0 }, bad = {}, gear = {}; let n = 0;
  const w = Math.max(...D.W);
  for (let z = D.zmin; z <= D.zmax; z += STEP) for (let x = -Math.floor(w / STEP) * STEP; x <= w; x += STEP) {
    p.x = x; p.z = z; CR.constrain(p); if (Math.abs(p.x - x) > 1e-6 || Math.abs(p.z - z) > 1e-6) continue; n++;
    const y = CR.deckY(z, x), lo = y - 0.6, hi = y + 0.25, h = at(x, z, lo, hi, NOT); if (!h || Math.abs(h.y - y) <= TOL) continue;
    const flat = FLOOR.test(h.tag) && [[0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1], [0.07, 0.07], [-0.07, 0.07], [0.07, -0.07], [-0.07, -0.07]].every(([dx, dz]) => { const q = at(x + dx, z + dz, lo, hi, NOT); return q && Math.abs(q.y - h.y) < 0.02; });
    if (h.y < y && RING.some(([dx, dz]) => { const q = at(x + dx, z + dz, lo, y + 0.4, NOT); return q && q.y > y - TOL; })) continue;   // (a foot's length before a step up: the feet are on their way up)
    (flat ? bad : gear)[h.tag] = ((flat ? bad : gear)[h.tag] || []).concat([[+x.toFixed(2), +z.toFixed(2), +(h.y - y).toFixed(3)]]);
  }
  const say = (o) => Object.entries(o).map(([k, a]) => `${k} ${a.length} (${Math.min(...a.map((q) => q[2]))}..${Math.max(...a.map((q) => q[2]))} m) x ${Math.min(...a.map((q) => q[0]))}..${Math.max(...a.map((q) => q[0]))} z ${Math.min(...a.map((q) => q[1]))}..${Math.max(...a.map((q) => q[1]))}`).join(' | '), f = Object.keys(bad).length;
  if (f) fails++; console.log(`${f ? 'FAIL' : 'ok  '} ${T.id} ${kit}: ${n} points${f ? `, ${say(bad)}` : ''}`); if (LIST && f) console.log(JSON.stringify(bad)); if (LIST) console.log(`     stepped over: ${say(gear)}`);
}
CR.setDeck(null);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
