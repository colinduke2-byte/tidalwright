// Every sail of a boat drawn as one mesh (ship.js makeSailBatch), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/ship/sailbatch-node.mjs
// Per boat (shipyard.js TIERS), fully upgraded, sailing with her sails up, then reefed (near, and from the helm camera, where the
// reef points are left out), then lowering them and with them down:
//   batch    a boat with more than one sail has one batch holding all of them; each sail is on no layer (never drawn itself)
//   copy     after drawExtraRig (which syncs the batch, once a frame, after every sail is shaped: no render hook, so nothing is a
//            frame late) each sail's points in the batch are its own points in the boat's frame (as the renderer would draw the
//            sail), its reef points' ribbons only while its draw range takes them in, and a hidden sail is all one point; the
//            batch is hidden when every sail is, a second sync in the same frame changes nothing (no upload), refitBoatModel
//            syncs it once, the headsails come last (the order the faded rig blends in) and no ray hits the batch
//   shader   the batch's shader declares every per-sail value it reads (as varyings) and keeps the cloth shader damage.js patches
// Exit code 1 on any failure.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const { refitBoatModel, drawExtraRig, syncSailBatch, SAIL_ROWS, SAIL_COLS } = await import('../../ship.js');
let batchHidden = 0, lastBatch = null;   // (the last boat of the list may have a single sail, and so no batch of her own)

const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -12, spawn: { x: 0, z: 0, heading: 0.7 } });
const model = boat.debug.model, st = boat.debug.st, h = 1 / 30, NG = (SAIL_ROWS + 1) * (SAIL_COLS + 1);
let plan = null, t = 0, fails = 0, checked = 0, ribbons = 0, noRibbons = 0, hidden = 0;
const fail = (id, msg) => { fails++; console.log('FAIL', id.padEnd(10), msg); };
const advance = (sec, crewed) => { for (let i = 0, n = Math.round(sec / h); i < n; i++) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h;
  boat.crewed = crewed; boat.update(h, t, { rudder: 0, trim: 0, crewed }); drawExtraRig(model, st, boat.debug.mainClear, plan, h, t, 0.62, createMainClearance); } };
const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), v = new THREE.Vector3();
function check(id, when) {
  const B = model.sailBatch, root = model.root;   // (drawExtraRig synced it at the end of the last step)
  let anyShown = false;
  root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
  const P = B.geometry.attributes.position.array;
  for (const p of B.userData.sailParts) {
    const s = p.s, g = s.geometry; let shown = true, o = s;
    for (; o && o !== root; o = o.parent) if (!o.visible) shown = false;
    if (o !== root) shown = false;
    const nShow = g.drawRange.count < g.index.count ? g.userData.gridV : p.n;
    if (shown && g.userData.reefPts && g.userData.reefPts.length) { if (nShow < p.n) noRibbons++; else ribbons++; }
    if (!shown) hidden++; else anyShown = true;
    rel.multiplyMatrices(inv, s.matrixWorld);
    const S = g.attributes.position.array;
    let worst = 0;
    for (let q = 0; q < p.n; q++) {
      const r = q < nShow ? q * 3 : 0, j = (p.v0 + q) * 3;
      if (shown) v.set(S[r], S[r + 1], S[r + 2]).applyMatrix4(rel); else v.set(0, 0, 0);
      worst = Math.max(worst, Math.abs(P[j] - v.x), Math.abs(P[j + 1] - v.y), Math.abs(P[j + 2] - v.z));
    }
    checked++;
    if (worst > 1e-4) fail(id, `${when}: a sail in the batch is ${worst.toFixed(4)} m from where it is drawn (${shown ? 'shown' : 'hidden'})`);
  }
  if (B.visible !== anyShown) fail(id, `${when}: the batch is ${B.visible ? 'drawn' : 'hidden'} with ${anyShown ? 'a sail' : 'no sail'} showing`);
  if (!B.visible) batchHidden++;
  const v0 = B.geometry.attributes.position.version;
  if (syncSailBatch(B) || B.geometry.attributes.position.version !== v0) fail(id, `${when}: a second sync in the same frame uploaded the sails again`);
}
for (const T of Y.TIERS) {
  const tier = Y.tierOf(T.id), id = T.id, up = {};
  for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
  const rec = Y.cleanYard({ tier, owned: [tier], up, look: { figure: 1, pattern: 2, finish: 1, cloth: 1, rope: 1, boot: 1 }, name: 'Sea Otter' });
  refitBoatModel(model, ocean.look, Y.specOf(rec, 3)); Y.applyTune(boat, tier, rec.up); plan = Y.createSailPlan(boat, tier); boat.reef = 0; if (plan) plan.followReef(0);
  const sails = []; model.root.traverse((o) => { if (o.isMesh && o.userData.sailK && o.geometry.userData.gridV === NG) { let q = o; while (q && q !== model.hidden) q = q.parent; if (!q) sails.push(o); } });
  if (sails.length < 2) { if (model.sailBatch) fail(id, `a batch for ${sails.length} sail`); continue; }
  const B = model.sailBatch;
  if (!B || B.parent !== model.root) { fail(id, `${sails.length} sails and no batch on the boat`); continue; }
  if (B.userData.sailParts.length !== sails.length) fail(id, `the batch holds ${B.userData.sailParts.length} of her ${sails.length} sails`);
  for (const s of sails) if (s.layers.mask !== 0) fail(id, 'a sail is still on a layer: it would be drawn twice');
  if (!B.layers.isEnabled(0) || !B.castShadow) fail(id, 'the batch is not drawn in the main pass or casts no shadow');
  if (B.userData.sailParts.some((p) => p.shown === null)) fail(id, 'refitBoatModel did not sync the batch');
  { const heads = model.extra.heads.map((q) => q.mesh), at = B.userData.sailParts.map((p) => heads.includes(p.s));
    if (at.some((h, i) => h && at.slice(i).some((q) => !q))) fail(id, 'a headsail is drawn before another sail in the batch'); }
  { const hits = []; B.raycast(new THREE.Raycaster(new THREE.Vector3(0, 5, 20), new THREE.Vector3(0, 0, -1)), hits); if (hits.length) fail(id, 'a ray hits the batch'); }
  lastBatch = B;
  advance(3, true); check(id, 'sails up');
  boat.reef = 2; if (plan) plan.followReef(2); advance(4, true); check(id, 'reefed');
  st.fine = false; advance(0.5, true); check(id, 'reefed, seen from the helm camera (no reef points)'); st.fine = true;   // (ocean.js viewFade sets it by the camera's distance)
  boat.reef = 0; if (plan) plan.followReef(0); advance(1.2, false); check(id, 'lowering');
  advance(8, false); check(id, 'sails down');
  console.log(`ok   ${id.padEnd(10)} ${sails.length} sails in one batch, ${B.geometry.index.count / 3} triangles`);
}
// the shader: every per-sail value SAIL_FRAG_GLSL reads is declared (varyings in the batch), the cloth shader damage.js patches is there
{
  const B = lastBatch, sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
  B.material.onBeforeCompile(sh, null);
  for (const n of ['uBand', 'uReefMarks', 'uSailPat', 'uSeamN', 'uTieN', 'uCloth']) {
    if (!new RegExp(`varying [^;]*\\b${n}\\b`).test(sh.fragmentShader) || !new RegExp(`varying [^;]*\\b${n}\\b`).test(sh.vertexShader)) fail('shader', `${n} is not a varying in both stages`);
    if (new RegExp(`uniform [^;]*\\b${n}\\b`).test(sh.fragmentShader)) fail('shader', `${n} is still a uniform`);
  }
  for (const k of ['diffuseColor.rgb *= vSailTint;', 'diffuseColor.rgb *= 0.55;', 'twCloth', 'uSailGlow']) if (!sh.fragmentShader.includes(k)) fail('shader', `missing ${k}`);
  if (!sh.uniforms.uSailGlow) fail('shader', 'no uSailGlow uniform');
}
console.log(`${checked} sail copies checked (reef points drawn on ${ribbons}, left out on ${noRibbons}; ${hidden} hidden; the whole batch hidden ${batchHidden} times)`);
if (!ribbons || !noRibbons) fail('cover', 'the reef points\' ribbons were not both drawn and left out');
if (!hidden) fail('cover', 'no case hid a sail');
if (!batchHidden) fail('cover', 'no case hid the whole batch (every sail furled)');
console.log(fails ? `${fails} failures` : 'every boat: one batch for her sails, each sail copied where it is drawn');
process.exit(fails ? 1 : 0);
