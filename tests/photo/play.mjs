// Photo mode in the browser (agent photo): 3 takes your camera in hand (tool bar), a left click raises it to the eyes at the helm, on deck, walking ashore,
// swimming at the surface and diving; a click takes the picture; it lands in the album with the right subject (an animal
// through wildlife.js, else a landscape); a right click or Esc lowers it and the body comes back.
//   node --import ./tests/zone/on-index.mjs tests/photo/play.mjs [shots dir]   (NOSHOTS=1 skips the pictures on a busy machine)
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = (process.argv[2] || new URL('../../p8shots/photo/', import.meta.url).pathname).replace(/\/?$/, '/');
mkdirSync(SHOTS, { recursive: true });
const h = await open('index-photo.html', 'play=1', { width: 1280, height: 720 });
const ev = h.ev, page = h.page;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const shot = async (name) => { if (process.env.NOSHOTS) return; await ev(() => { const tw = window.__tw; tw.post.render(tw.scene, tw.camera); }); try { await page.screenshot({ path: SHOTS + name + '.png', timeout: 180000 }); console.log('shot', SHOTS + name + '.png'); } catch (e) { console.log('no shot (the machine is busy):', name, e.message.split('\n')[0]); } };   // pictures for people, not checks
// Headless Chrome grants the mouse capture (pointer lock) to a scripted click and then its renderer grows by gigabytes until it
// crashes (the base game does the same), so the page here is told no; losing the capture is checked with its event instead.
await ev(() => { Element.prototype.requestPointerLock = function () { return Promise.reject(new Error('no mouse capture in this test')); }; });
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.state.g.time = 12 / 24 * 1200; tw.state.g.money = 5000; tw.wildlife.camera.buy(); tw.advance(1); });

// aim the raised camera at a world point (the mouse does this in play), give the view a step, and say what the lens sees
const aimAt = (p) => ev((p) => {
  const tw = window.__tw, ph = tw.photo;
  tw.advance(1 / 30);
  const e = ph.eye, dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z;
  ph.look(Math.atan2(dx, dz), Math.atan2(dy, Math.hypot(dx, dz)));
  tw.advance(1 / 30);
  const L = tw.wildlife.camera.look(), S = tw.photo.sceneLook();
  return { look: L && L.score.total >= 12 ? { key: L.key, total: L.score.total, rescue: !!(L.extra && L.extra.rescue) } : null, scene: S.key };
}, p);
// a click on the game as the canvas gets it (a real mouse click also asks for pointer lock, which crashes the headless software
// renderer here); button 0 is the left mouse, 2 the right
const press = (button = 0) => ev((button) => { const el = window.__tw.renderer.domElement, o = { bubbles: true, cancelable: true, button, buttons: button === 2 ? 2 : 1, clientX: 640, clientY: 360, pointerType: 'mouse' };
  el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })); }, button);
const view = () => ev(() => { const tw = window.__tw, P = tw.player, c = tw.camera, e = tw.photo.eye;
  return { up: tw.photo.active, cam: tw.wildlife.camera.active, tool: P.tool, mode: P.mode, eyeOff: Math.hypot(c.position.x - e.x, c.position.y - e.y, c.position.z - e.z), body: P.model.visible, capt: P.captain ? P.captain.visible : false,
    inHand: tw.photo.model.visible, ovf: !!document.querySelector('.twp-ovf.on'), readout: tw.photo.readout, hint: document.getElementById('hint') ? document.getElementById('hint').textContent : '' }; });
// 3 takes the camera in hand (the tool bar), a left click raises it to the eye
const raise = async () => {
  await page.keyboard.press('Digit3'); const hand = await ev(() => { const tw = window.__tw; tw.advance(0.2); tw.inv.update(0); return { tool: tw.player.tool, inHand: tw.photo.model.visible, slot: !!document.querySelector('.inv-slot.on[data-tool="camera"]') }; });
  await press(0); await ev(() => window.__tw.advance(0.4));
  return { ...(await view()), hand };
};
const click = async () => { const n0 = await ev(() => window.__tw.photo.shots); await press(0); return ev((n0) => { const tw = window.__tw, r = tw.wildlife.camera.last, d = tw.state.g.wild.ph;
  return { r: r && { key: r.key, name: r.name, stars: r.stars, scene: !!r.scene, none: !!r.none, paid: r.paid }, inAlbum: !!(r && d[r.key]), thumb: !!(r && tw.wildlife.camera.thumbs.has(r.key)), counted: tw.photo.shots === n0 + 1,
    blink: !!document.querySelector('.twp-ovf .bo.on') }; }, n0); };
const cool = () => ev(() => window.__tw.advance(1));
const results = {};

// ---------- 1. at the helm: Emberpeak from 1.6 km off, the boat sailing on ----------
{
  await ev(() => { window.__nearestBird = window.__tw.birds.nearest; window.__tw.birds.nearest = () => null; });   // (no passing gull in the landscape)
  await ev(() => { const tw = window.__tw, B = tw.boat; tw.player.setMode('helm'); B.position.set(-1100, 0, 1500); B.heading = 1.2; B.speed = 3; tw.cam.reset(B.heading); tw.cam.settle(); tw.advance(1); });
  const s = await raise();
  ok('helm: 3 takes the camera in hand (the tool bar slot lights)', s.hand.tool === 'camera' && s.hand.slot, JSON.stringify(s.hand));
  ok('helm: a left click raises it, the view goes to the eyes behind the optical viewfinder', s.up && s.cam && s.mode === 'helm' && s.eyeOff < 1e-6 && s.ovf && /^1\/\d+ +F[\d.]+$/.test(s.readout.left) && /^\d+mm +\d+$/.test(s.readout.right), JSON.stringify(s));
  ok('helm: the helmsman is hidden while the camera is up', !s.body && !s.capt, JSON.stringify(s));
  ok('helm: the hint bar shows the camera keys', /take a picture/.test(s.hint) && /lower the camera/.test(s.hint), s.hint);
  const still = await ev(() => { const tw = window.__tw, B = tw.boat, a = [B.position.x, B.position.z, B.heading, B.speed, B.sheet, B.rudder]; for (let i = 0; i < 20; i++) tw.photo.update(1 / 30); const b = [B.position.x, B.position.z, B.heading, B.speed, B.sheet, B.rudder]; return { same: JSON.stringify(a) === JSON.stringify(b) }; });
  ok('helm: the camera never touches the boat', still.same);
  const a = await aimAt({ x: -2700, y: 60, z: 1500 });
  const sail = await ev(() => { const tw = window.__tw, B = tw.boat, x0 = B.position.x, z0 = B.position.z; tw.advance(2); return { moved: Math.hypot(B.position.x - x0, B.position.z - z0), speed: B.speed, eyeOff: tw.camera.position.distanceTo(new tw.camera.position.constructor(tw.photo.eye.x, tw.photo.eye.y, tw.photo.eye.z)) }; });
  ok('helm: the boat sails on while the camera is up, and the view rides with her', sail.moved > 1 && sail.eyeOff < 1e-6, JSON.stringify(sail));
  await aimAt({ x: -2700, y: 60, z: 1500 });
  await shot('helm-emberpeak');
  const c = await click(); results.helm = c;
  ok('helm: a picture of Emberpeak goes in the album as a landscape', c.r && c.r.key === 'scene:isle-volcano' && c.r.scene && c.inAlbum && c.thumb && c.r.paid === 0, JSON.stringify({ a, c }));
  ok('helm: the shot counts and the viewfinder blinks', c.counted && c.blink, JSON.stringify(c));
  ok('helm: it is named after the island', c.r && c.r.name === 'Emberpeak', c.r && c.r.name);
  await ev(() => { window.__tw.birds.nearest = window.__nearestBird; });
  await press(2);
  const d = await ev(() => { const tw = window.__tw; tw.advance(0.2); return { up: tw.photo.active, tool: tw.player.tool, body: tw.player.model.visible, capt: tw.player.captain ? tw.player.captain.visible : null }; });
  ok('helm: a right click lowers it, the helmsman is back, the camera still in hand', !d.up && !d.body && d.capt !== false && d.tool === 'camera', JSON.stringify(d));
}

// ---------- 2. on deck: a sea turtle in a net beside the boat ----------
{
  await ev(() => { const tw = window.__tw, B = tw.boat, P = tw.player; B.position.set(3000, 0, 1200); B.speed = 0; B.heading = 0; P.setMode('crew'); tw.advance(1.5); tw.crew.standAt(-1.0, 2.0); tw.advance(0.5);
    tw.wildlife.rescue.clear(); tw.wildlife.rescue.spawn('turtle', P.position.x + 9, P.position.z + 3, { quiet: true }); tw.advance(0.5); });
  const s = await raise();
  ok('deck: the camera comes up on deck, at standing eye height', s.up && s.mode === 'crew' && s.eyeOff < 1e-6 && !s.body, JSON.stringify(s));
  const t = await ev(() => { const m = window.__tw.wildlife.rescue.model; return m ? { x: m.position.x, y: m.position.y + 0.15, z: m.position.z } : null; });
  ok('deck: the turtle is in the water', !!t, JSON.stringify(t));
  const a = await aimAt(t);
  await shot('deck-turtle');
  const c = await click(); results.deck = c;
  ok('deck: the turtle is recognised and scored by wildlife.js', a.look && a.look.key === 'turtle' && c.r && c.r.key === 'turtle' && !c.r.scene && c.inAlbum && c.thumb, JSON.stringify({ a, c }));
  await press(2); await ev(() => { const tw = window.__tw; tw.advance(0.2); tw.wildlife.rescue.clear(); });
  ok('deck: lowered, the body is back', await ev(() => !window.__tw.photo.active && window.__tw.player.model.visible));
}

// ---------- 3. walking ashore: a land animal on Driftwood Key ----------
{
  let pick = null;
  for (const hr of [12, 9, 15, 22]) {
    pick = await ev((hr) => { const tw = window.__tw, D = tw.world.dock, L = tw.landlife; tw.state.g.time = hr / 24 * 1200; tw.player.setMode('walk', { x: D.x, z: D.zroot + 8, facing: Math.PI }); tw.advance(6);
      const a = L.animals.filter((q) => q.vis > 0.9 && tw.world.groundAt(q.x + 1.6, q.z + 1.6) > 0.3 && !['bat', 'monarch', 'julia', 'bee'].includes(q.A.id)).sort((p, q) => q.A.len - p.A.len)[0];
      return a ? { id: a.A.id, x: a.x, y: a.y, z: a.z, hr } : null; }, hr);
    if (pick) break;
  }
  ok('walk: a land animal is out to photograph', !!pick, JSON.stringify(pick));
  if (pick) {
    await ev((p) => { const tw = window.__tw; tw.player.setMode('walk', { x: p.x + 1.6, z: p.z + 1.6 }); tw.advance(0.3); }, pick);
    const s = await raise();
    ok('walk: the camera is in the walker\'s hand before it comes up', s.hand.inHand, JSON.stringify(s.hand));
    ok('walk: it comes up ashore, the walker and the camera model hidden', s.up && s.mode === 'walk' && s.eyeOff < 1e-6 && !s.body && !s.inHand, JSON.stringify(s));
    const net = await ev(async () => { const RP = await import('./remote-players.js'), tw = window.__tw; return RP.localAvatarState(tw.player, null).tool; });
    ok('walk: friends are told the camera is at the eye', net === 'camera-up', net);
    const a = await ev((p) => { const tw = window.__tw, a = tw.landlife.animals.find((q) => q.A.id === p.id); return { x: a.x, y: a.y + 0.05, z: a.z }; }, pick).then(aimAt);
    await shot('walk-' + pick.id);
    const c = await click(); results.walk = c;
    ok('walk: the land animal is recognised and kept as land:<id>', c.r && c.r.key === 'land:' + pick.id && c.inAlbum && c.thumb, JSON.stringify({ a, c }));
    const yaw = await ev(() => { const tw = window.__tw; return Math.abs(Math.atan2(Math.sin(tw.cam.yaw - tw.photo.yaw), Math.cos(tw.cam.yaw - tw.photo.yaw))); });
    ok('walk: W A S D move you the way the camera looks', yaw < 1e-6, String(yaw));
    await page.keyboard.press('Escape');
    const d = await ev(() => { const tw = window.__tw; tw.advance(0.2); return { up: tw.photo.active, body: tw.player.model.visible, menu: tw.menu.isOpen }; });
    ok('walk: Esc lowers the camera (and does not open the pause menu), the walker is back', !d.up && d.body && !d.menu, JSON.stringify(d));
    await press(0);
    const lk = await ev(() => { const tw = window.__tw; tw.advance(0.2); const up0 = tw.photo.active; document.dispatchEvent(new Event('pointerlockchange')); tw.advance(0.2); return { up0, up: tw.photo.active, menu: tw.menu.isOpen }; });
    ok('walk: losing the mouse capture (the browser\'s own Esc) lowers it too', lk.up0 && !lk.up && !lk.menu, JSON.stringify(lk));
    const hand = await ev(async () => { const RP = await import('./remote-players.js'), tw = window.__tw, m = tw.photo.model, c = tw.camera; tw.advance(0.1);
      const out = { inHand: m.visible, net: RP.localAvatarState(tw.player, null).tool, d: m.position.distanceTo(tw.player.position) };
      const fwd = { x: Math.sin(tw.player.facing), z: Math.cos(tw.player.facing) };
      c.position.set(m.position.x + fwd.x * 0.32 - fwd.z * 0.18, m.position.y + 0.08, m.position.z + fwd.z * 0.32 + fwd.x * 0.18); c.lookAt(m.position); c.near = 0.02; c.updateProjectionMatrix(); c.updateMatrixWorld(); return out; });
    ok('walk: lowered, the camera is back in the hand and friends see it there', hand.inHand && hand.net === 'camera' && hand.d < 2, JSON.stringify(hand));
    await shot('camera-in-hand');
    await ev(() => { const c = window.__tw.camera; c.near = 0.5; c.updateProjectionMatrix(); window.__tw.advance(0.1); });
  }
  await ev(() => { window.__tw.state.g.time = 12 / 24 * 1200; });
}

// ---------- 4. swimming at the surface: Driftwood Key from the water ----------
{
  // open water off Driftwood Key with no animal in the middle of the frame (a passing turtle or gull would be the picture)
  const spots = await ev(() => { const tw = window.__tw, W = tw.world, out = []; for (let a = 0; a < 6.28; a += 0.5) for (let r = 220; r < 400; r += 20) { const x = Math.sin(a) * r, z = Math.cos(a) * r; if (W.groundAt(x, z) < -4) { out.push({ x, z }); break; } } return out; });
  ok('swim: open water off Driftwood Key', spots.length > 0, JSON.stringify(spots[0]));
  let s = null, spot = null;
  for (const p of spots) {
    await ev((p) => { const tw = window.__tw; window.__twTeleport(p.x, p.z, 'swim'); tw.advance(1); }, p);
    if (!s) s = await raise();
    const a = await aimAt({ x: 0, y: 12, z: 0 });
    if (!a.look) { spot = p; break; }
  }
  const e = await ev(() => { const tw = window.__tw, e = tw.photo.eye; return { y: e.y, sea: tw.ocean.heightAt(e.x, e.z, tw.clock.t) }; });
  ok('swim: the camera comes up with the head just above the water', s.up && s.mode === 'swim' && s.eyeOff < 1e-6 && !s.body && e.y > e.sea && !!spot, JSON.stringify({ s, e, spot }));
  await shot('swim-driftwood-key');
  const c = await click(); results.swim = c;
  ok('swim: Driftwood Key goes in the album as a landscape', c.r && c.r.key === 'scene:isle-home' && c.r.name === 'Driftwood Key' && c.inAlbum && c.thumb, JSON.stringify(c));
  await page.keyboard.press('Digit1');
  const sw = await ev(() => { const tw = window.__tw; tw.advance(0.2); return { up: tw.photo.active, tool: tw.player.tool }; });
  ok('swim: 1 takes the spear and puts the camera down', !sw.up && sw.tool === 'spear', JSON.stringify(sw));
}

// ---------- 5. diving: a reef fish, with the breath running down ----------
{
  const fish = await ev(() => {
    const tw = window.__tw, W = tw.world, L = tw.life;
    for (const A of ((W.reefAnchors && W.reefAnchors.heads) || [])) {
      const g = W.groundAt(A.x, A.z); if (g > -4.5 || g < -16) continue;   // deep enough to stay under (a diver in 3 m floats up)
      window.__twTeleport(A.x, A.z, 'dive', g + 1.5); tw.advance(1); if (tw.player.mode !== 'dive') continue;
      const p = tw.player.position, hits = L.fishNear(p.x, p.y, p.z, 9).filter((f) => f.y < -1 && Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) > 2.5).sort((a, b) => b.length - a.length);
      if (hits.length) { const f = hits[0]; return { id: f.species.id, at: [A.x, A.z, g] }; }
    }
    return null;
  });
  ok('dive: a fish on the reef to photograph', !!fish, JSON.stringify(fish));
  if (fish) {
    const s = await raise();
    const e = await ev(() => { const tw = window.__tw, e = tw.photo.eye; return { y: e.y, sea: tw.ocean.heightAt(e.x, e.z, tw.clock.t), b0: tw.player.breath }; });
    ok('dive: the camera comes up behind the mask, under the surface', s.up && s.mode === 'dive' && s.eyeOff < 1e-6 && !s.body && e.y < e.sea, JSON.stringify({ s, e }));
    const b = await ev(() => { const tw = window.__tw, b0 = tw.player.breath; tw.advance(2); return { b0, b1: tw.player.breath, up: tw.photo.active }; });
    ok('dive: the breath keeps running down while the camera is up', b.b1 < b.b0 && b.up, JSON.stringify(b));
    // the biggest fish near the diver now (they move): aim at it and take it
    const tgt = await ev(() => { const tw = window.__tw, p = tw.player.position, hits = tw.life.fishNear(p.x, p.y, p.z, 9).filter((f) => f.y < -1 && Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) > 2.5).sort((a, b) => b.length - a.length); const f = hits[0]; return f ? { id: f.species.id, x: f.x, y: f.y, z: f.z } : null; });
    const a = tgt ? await aimAt(tgt) : null;
    await shot('dive-' + (tgt ? tgt.id : 'reef'));
    const c = await click(); results.dive = c;
    const isFish = await ev((k) => !!(k && window.__tw.life.fishNear && !k.startsWith('scene:') && !k.startsWith('bird:') && !k.startsWith('land:')), c.r && c.r.key);
    ok('dive: the fish is recognised by wildlife.js and lands in the album', c.r && isFish && a && a.look && c.r.key === a.look.key && c.inAlbum && c.thumb, JSON.stringify({ tgt, a, c }));
    // the same dive, looking at open water: a landscape "Under the sea" or a wreck, never "nothing"
    await cool();
    await ev(() => { const tw = window.__tw; tw.photo.look(tw.photo.yaw, -1.3); tw.advance(1 / 30); });
    const u = await ev(() => window.__tw.photo.sceneLook());
    ok('dive: under water with no animal the picture is a landscape of the water', u.under && /^scene:(underwater|wreck-)/.test(u.key), JSON.stringify(u));
    await press(2);
    ok('dive: lowered, the diver is back', await ev(() => { window.__tw.advance(0.2); return !window.__tw.photo.active && window.__tw.player.model.visible; }));
  }
}

// ---------- the album, the journal and old saves ----------
const alb = await ev(() => { const tw = window.__tw, page = tw.journal && tw.journal.pages ? null : null; const d = tw.state.g.wild.ph; return { keys: Object.keys(d) }; });
const want = Object.values(results).filter((c) => c && c.r && c.r.key).map((c) => c.r.key);
ok('every mode\'s picture is in the album', want.length === 5 && want.every((k) => alb.keys.includes(k)), JSON.stringify({ want, keys: alb.keys }));
const noCam = await ev(() => { const tw = window.__tw, d = tw.state.g.wild; d.cam = 0; const r = tw.photo.raise(); const m = tw.player.message; d.cam = 1; return { r, m }; });
ok('without a camera a click says where to buy one', !noCam.r && /market stall/.test(noCam.m), JSON.stringify(noCam));
const bino = await ev(() => { const tw = window.__tw, D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot + 8 }); tw.advance(0.5); tw.birding.data().opt.bino = 1; tw.birding.open('bino'); const a = tw.birding.active; tw.photo.raise(); tw.advance(0.2); const r = { bino: a, binoAfter: tw.birding.active, up: tw.photo.active }; tw.photo.lower(); tw.advance(0.2); return r; });
ok('the binoculars go down when the camera comes up (one way to take pictures)', bino.bino && !bino.binoAfter && bino.up, JSON.stringify(bino));
const paused = await ev(() => { const tw = window.__tw; tw.photo.raise(); tw.advance(0.2); tw.state.paused = true; tw.photo.update(0); const up = tw.photo.active; tw.state.paused = false; tw.wildlife.update(0.1, tw.clock.t); tw.advance(0.1); return { upWhilePaused: up, camAfter: tw.wildlife.camera.active, body: tw.player.model.visible }; });
ok('a menu lowers the camera and gives the body back', !paused.upWhilePaused && !paused.camAfter && paused.body, JSON.stringify(paused));
console.log('errors', h.errors.length); for (const e of h.errors.slice(0, 10)) console.log(' ', e.slice(0, 400));
ok('zero console errors', h.errors.length === 0);
await h.close();
process.exit(fails ? 1 : 0);
