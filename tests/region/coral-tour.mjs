// A tour of the far coral chain in the real page (Phase 12 task 3.6). One headless browser, a few minutes on software GL, run alone:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-tour.mjs
// index.html?region=coral, with the boat off Brightwater's jetty at mid morning. In one session, as a player would:
//   1. walk Brightwater: ashore on the green, W for two seconds, and E at Nauren, the cook, who teaches her dish;
//   2. trade at the stall: E at Akesin opens it, and the Buy button puts a green coconut in the pantry;
//   3. open the canoe shed with E at its door and buy the reef outrigger there (the boat lies at its slip);
//   4. sail her in the lagoon: a beam reach in a breeze for 20 s, in lagoon water and off the reef;
//   5. fish on the reef: anchored inside the ring, cast, strike and land a far coral fish (the species is fixed to the bluestripe
//      snapper and the wait for the bite cut to 2.6 s with fishing.js's own test switches; the cast, the strike and the fight are real);
//   6. cook a coral dish: the snapper in coconut milk at the deck grill, the real Cook and Take off buttons;
//   7. dive Manta Rock: the cleaning station is out, and the camera's picture is of the sight (photocam.js: the package's sights);
//   8. dive the Blue Edge: over the face, the floor falls away below you;
//   9. visit the wreck on the wall: she streams in as you dive to her, the steamer the region names (the Helford once task 2.6 lands);
//      with her pick points (task 2.6) a page of hers is read with E;
//  10. the reef stones (task 2.6, on wip/p12-story until Colin approves the text): when the package has them, E at the first
//      stone reads it; otherwise the step says it was skipped.
// No console errors throughout.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const lap = () => `${((performance.now() - t0) / 1000).toFixed(0)} s`;
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const LY = await import('../../regions/coral/layout.js');
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height), S = LY.SITES, je = plan.jetty.end;
let face = LY.crestX(S.wall.z); while (P.seabed(face, S.wall.z) > -150) face += 2;   // out over the Blue Edge's face
const lagoon = { x: S.lagoon.x + 300, z: S.lagoon.z - 200 };

const h = await open('index.html', `region=coral&hour=10&mute=1&x=${(je.x + 9).toFixed(1)}&z=${je.z.toFixed(1)}`, { width: 640, height: 360 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'coral', null, { timeout: 180000 }).catch(() => {});
await h.ev(() => { window.__tw.noRender = true; window.__tw.state.g.money = 6000; });
await h.adv(1);
const sys = () => h.ev(() => { const R = window.__tw.regionLoader.regions.get('coral'); return { state: window.__tw.regionLoader.state, parts: R && R.sys ? Object.keys(R.sys.parts) : [] }; });
const S0 = await sys();
ok(`in the far coral chain, the region's systems installed (${S0.parts.join(', ')})`, S0.state === 'coral' && S0.parts.includes('village') && S0.parts.includes('trade'));

// ---- 1. walk Brightwater, talk to a teacher ----
const g = plan.centre, M = plan.meeting, yaw = Math.atan2(M.x - g.x, M.z - g.z);
await h.ev(([x, z, yaw]) => window.__twTeleport(x, z, 'walk', null, yaw, 0.12), [g.x, g.z, yaw]);
await h.adv(1);
const w0 = await h.ev(() => ({ x: window.__tw.player.position.x, z: window.__tw.player.position.z }));
await h.page.keyboard.down('KeyW'); await h.adv(2); await h.page.keyboard.up('KeyW'); await h.adv(0.3);
const W1 = await h.ev(() => { const tw = window.__tw, p = tw.player.position; return { mode: tw.player.mode, x: p.x, z: p.z, y: p.y }; });
const walked = Math.hypot(W1.x - w0.x, W1.z - w0.z);
ok(`you walk on Brightwater's green (${walked.toFixed(1)} m in 2 s, ${W1.mode}, ${W1.y.toFixed(1)} m up)`, W1.mode === 'walk' && walked > 2 && W1.y > 0.3);
const T = await h.ev(() => {
  const tw = window.__tw, vil = tw.regionLoader.regions.get('coral').sys.parts.village;
  let n = null;
  for (let k = 0; k < 30; k++) {   // she moves about her day: follow her until E next to her finds her
    const q = vil.person('nauren'); if (!q) break;
    window.__twTeleport(q.x + 1, q.z, q.inside ? 'walk' : 'walk', null, 0, 0.12); tw.advance(0.1);
    const p = tw.player.position; n = tw.state.nearestInteractable(p.x, p.z);
    if (n && n.id === 'brightwater-nauren') break; tw.advance(1);
  }
  if (!n || n.id !== 'brightwater-nauren') return { id: n && n.id };
  const before = tw.cooking.knows('snappercoconut'); n.use(); tw.advance(0.3);
  return { id: n.id, before, after: tw.cooking.knows('snappercoconut'), said: tw.player.lastSaid || null };
});
ok('E at Nauren, the cook, talks to her, and she teaches her dish', T.id === 'brightwater-nauren' && T.after && !T.before, JSON.stringify(T));
console.log(`  (${lap()})`);

// ---- 2. trade at the stall ----
const ST = await h.ev(() => {
  const tw = window.__tw, vil = tw.regionLoader.regions.get('coral').sys.parts.village;
  let n = null;
  for (let k = 0; k < 30; k++) { const q = vil.person('akesin'); window.__twTeleport(q.x + 1, q.z, 'walk', null, 0, 0.12); tw.advance(0.1); const p = tw.player.position; n = tw.state.nearestInteractable(p.x, p.z); if (n && n.id === 'brightwater-akesin') break; tw.advance(1); }
  if (!n || n.id !== 'brightwater-akesin') return { id: n && n.id };
  n.use();
  const r = { id: n.id, open: tw.trade.isOpen, stall: tw.trade.stall, title: document.querySelector('.twt-panel .twm-head b')?.textContent, before: tw.cooking.pantry.coconut || 0, m0: tw.state.g.money };
  document.querySelector('.twt-panel [data-act="st-buy"][data-line="coconut"][data-n="1"]')?.click();
  r.after = tw.cooking.pantry.coconut || 0; r.paid = r.m0 - tw.state.g.money; r.note = document.querySelector('.twt-panel .twm-note')?.textContent;
  tw.trade.close(); return r;
});
ok('E at Akesin opens the Brightwater stall', ST.open && ST.stall === 'coral' && ST.title === 'The Brightwater stall', JSON.stringify(ST));
ok(`the Buy button there puts a green coconut in the pantry (${ST.paid} coins)`, ST.after === ST.before + 1 && ST.paid > 0, ST.note);

// ---- 3. the canoe shed: open it and buy the outrigger ----
const Y = await h.ev(async ([door, slip]) => {
  const tw = window.__tw, { tierOf } = await import('/shipyard.js'), oi = tierOf('outrigger');
  window.__twTeleport(door.x, door.z, 'walk', null, 0, 0.12); tw.boat.position.set(slip.x, 0, slip.z); tw.boat.speed = 0; tw.advance(0.2);
  const p = tw.player.position, n = tw.state.nearestInteractable(p.x, p.z); if (!n) return { id: null };
  n.use();
  const r = { id: n.id, oi, open: tw.yard.isOpen, title: document.querySelector('.twy-head b')?.textContent, outrigger: /Reef outrigger/.test(document.querySelector('.twy-body')?.textContent || '') };
  document.querySelector(`.twy-body [data-act="pick"][data-i="${oi}"]`)?.click(); const b = document.querySelector(`.twy-body [data-act="tier"][data-i="${oi}"]`); r.button = !!b; if (b) { b.click(); document.querySelector(`.twy-body [data-act="tier"][data-i="${oi}"]`)?.click(); }   // (a boat asks twice: Phase 14 shops)
  for (let k = 0; k < 40 && b && tw.yard.spec().tier !== r.oi; k++) { await new Promise((q) => setTimeout(q, 250)); tw.advance(0.05); }   // (she is built over the next frames, then she is yours)
  r.tier = tw.yard.spec().tier; r.note = document.querySelector('.twy-note, .twm-note')?.textContent || '';
  tw.yard.close(); tw.advance(0.2); return r;
}, [plan.shed.door, plan.shed.slip]);
ok('E at the canoe shed\'s door opens it, and it sells the reef outrigger', Y.id === 'brightwater-shed' && Y.open && Y.title === 'The Brightwater canoe shed' && Y.outrigger, JSON.stringify(Y));
ok('Buy makes her yours and the boat you sail', Y.oi >= 0 && Y.tier === Y.oi, JSON.stringify({ tier: Y.tier, oi: Y.oi, note: Y.note }));
console.log(`  (${lap()})`);

// ---- 4. sail the outrigger in the lagoon ----
// A beam reach in a breeze for 20 s. The helmsman trims as the game asks: W hauls in while it says "Haul in the sail", S eases
// while it says "Ease the sail out" (ocean.js trimHint), checked every half second.
await h.ev(([lg]) => {
  const tw = window.__tw, B = tw.boat;
  tw.weather.force('breezy', { instant: true });
  tw.player.setMode('helm'); B.restoreRig({ reef: 0, anchor: 0 });
  B.position.set(lg.x, 0, lg.z); B.heading = tw.ocean.wind.dir + Math.PI / 2; B.speed = 0;   // the wind on the beam
  tw.cam.reset(B.heading); tw.cam.settle(); tw.advance(0.5);
  window.__sail = { x0: B.position.x, z0: B.position.z, vmax: 0, shoal: 99, aground: false, q: [] };
}, [lagoon]);
let held = null;
for (let k = 0; k < 40; k++) {
  const hint = await h.ev(() => window.__tw.boat.trimHint);
  const want = hint > 0 ? 'KeyW' : hint < 0 ? 'KeyS' : null;
  if (want !== held) { if (held) await h.page.keyboard.up(held); if (want) await h.page.keyboard.down(want); held = want; }
  await h.ev(() => { const tw = window.__tw, B = tw.boat, Z = window.__sail; tw.advance(0.5);
    Z.vmax = Math.max(Z.vmax, Math.abs(B.speed)); Z.shoal = Math.min(Z.shoal, -tw.world.groundAt(B.position.x, B.position.z)); if (B.aground) Z.aground = true; Z.q.push(B.trimQuality); });
}
if (held) await h.page.keyboard.up(held);
const SA = await h.ev(() => { const tw = window.__tw, B = tw.boat, Z = window.__sail;
  return { run: Math.hypot(B.position.x - Z.x0, B.position.z - Z.z0), vmax: Z.vmax, shoal: Z.shoal, aground: Z.aground, tier: tw.yard.spec().tier, mode: tw.player.mode, wind: tw.ocean.wind.speed,
    point: B.pointOfSail, trim: +(Z.q.slice(-10).reduce((a, b) => a + b, 0) / 10).toFixed(2) }; });
ok(`the outrigger sails in the lagoon: ${SA.run.toFixed(0)} m in 20 s on a ${SA.point.toLowerCase()}, up to ${(SA.vmax * 1.944).toFixed(1)} kn in a ${(SA.wind * 1.944).toFixed(0)} kn breeze (trim ${SA.trim})`, SA.mode === 'helm' && SA.tier === Y.oi && SA.run > 40 && SA.vmax > 1.5, JSON.stringify(SA));
ok(`in lagoon water throughout (${SA.shoal.toFixed(1)} m at the least), never aground`, SA.shoal > 0.5 && !SA.aground);

// ---- 5. fish on the reef ----
// anchored in reef water inside the ring: the first spot from the lagoon toward Manta Rock that fishing.js reads as reef, 3 to 12 m deep
const FS = await h.ev(([lg, m]) => {
  const tw = window.__tw, B = tw.boat, F = tw.fishing.debug;
  let at = null;
  for (let k = 0; k <= 60 && !at; k++) { const x = lg.x + (m.x - lg.x) * k / 60, z = lg.z + (m.z - lg.z) * k / 60, d = -tw.world.groundAt(x, z); if (F.zoneAt(x, z) === 'reef' && d > 3 && d < 12) at = { x, z, d }; }
  if (!at) return null;
  B.restoreRig({ reef: 0, anchor: 0 }); B.position.set(at.x, 0, at.z); B.heading = tw.ocean.wind.dir + Math.PI; B.speed = 0; B.restoreRig({ reef: 0, anchor: 1 });
  tw.player.setMode('helm'); tw.advance(1);
  for (let k = 0, still = 0; k < 180 && still < 6; k++) { tw.advance(0.5); still = Math.abs(B.speed) < 0.5 ? still + 1 : 0; }   // she falls back and lies to her anchor first: with way on her the rod trolls, it does not cast
  tw.player.tool = 'rod'; tw.advance(0.5);
  F.fastBite = true; F.forceSpecies = 'bluestripesnapper'; F.trueCast = true; F.safeHands = true;
  return at;
}, [lagoon, S.mantaRock]);
ok(`reef water inside the ring to fish from (${FS ? FS.d.toFixed(1) + ' m deep' : 'none found'})`, !!FS);
// the first click on the game only captures the mouse (camera.js), as for a player: click until the game's button is down
for (let i = 0; i < 3; i++) {
  if (await h.ev(() => { const tw = window.__tw; tw.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, pointerType: 'mouse' })); return tw.player.mouse.held; })) break;
  await h.page.waitForTimeout(300);
  await h.ev(() => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true, pointerType: 'mouse' })));
}
await h.ev(() => { window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true, pointerType: 'mouse' })); window.__tw.advance(0.3); });
await h.ev(() => {
  const tw = window.__tw, el = tw.renderer.domElement;
  window.__bot = {
    down() { el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, pointerType: 'mouse' })); },
    up() { window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true, pointerType: 'mouse' })); },
  };
});
const FI = await h.ev(async () => {
  const tw = window.__tw, F = tw.fishing.debug, b = window.__bot, B = tw.boat, log = [];
  const bag0 = tw.state.g.bag.length;
  for (let attempt = 0; attempt < 4; attempt++) {
    b.down(); tw.advance(0.9); b.up(); tw.advance(0.5);   // at the helm the cast is hold-for-distance, astern
    log.push(`cast ${F.state} ${F.zone}`);
    let t = 0; while (F.state === 'wait' && t < 20) { tw.advance(0.1); t += 0.1; }
    if (F.state !== 'bite' && F.state !== 'fight') { log.push(`no bite: ${F.state} ${F.events.slice(-4).join(' ')}`); continue; }
    if (F.state === 'bite') { tw.advance(0.3); b.down(); tw.advance(0.05); b.up(); tw.advance(0.05); }   // strike
    if (F.state !== 'fight') { log.push(`missed: ${F.state}`); continue; }
    let held = false; t = 0;
    while (F.state === 'fight' && t < 120) { const want = F.tension < 0.62 && !F.fishRun; if (want && !held) { b.down(); held = true; } else if (!want && held) { b.up(); held = false; } tw.advance(1 / 30); t += 1 / 30; }
    if (held) b.up();
    for (let k = 0; k < 60 && F.state !== 'idle'; k++) tw.advance(0.1);   // landed: it goes in the bag
    log.push(`fight ${t.toFixed(1)} s, end ${JSON.stringify(F.lastEnd)}`);
    if (tw.state.g.bag.length > bag0) break;
  }
  F.fastBite = false; F.forceSpecies = null; F.trueCast = false; F.safeHands = false; tw.player.tool = null;
  const got = tw.state.g.bag.slice(bag0).map((f) => f.speciesId);
  return { got, log, zone: F.zone };
});
ok(`a far coral fish landed on the reef (${FI.got.join(', ') || 'none'}, fishing in ${FI.zone})`, FI.got.includes('bluestripesnapper') && FI.zone === 'reef', FI.log.join(' | '));
console.log(`  fishing: ${FI.log.join(' | ')} (${lap()})`);

// ---- 6. cook a coral dish ----
const CK = await h.ev(() => new Promise((res) => {
  const tw = window.__tw; tw.cooking.addIngredient('lime', 1);   // the lime comes from home
  tw.cooking.open('station', 'grill'); document.querySelector('[data-act=tab][data-tab=cook]')?.click();
  const btn = document.querySelector('[data-act=cook][data-id=snappercoconut]');
  const r = { open: tw.cooking.isOpen, title: document.querySelector('.twc-panel .twm-head b')?.textContent, can: !!btn && !btn.disabled };
  if (!r.can) { tw.cooking.close(); return res(r); }
  btn.click(); const t1 = performance.now();
  const look = () => { const m = document.querySelector('.twc-mark'), x = m ? parseFloat(m.style.left) : NaN;
    if (!m) { r.gone = Math.round(performance.now() - t1); return done(); }
    if (x >= 66) { document.querySelector('[data-act=take]').click(); r.took = x; return done(); }
    setTimeout(look, 15); };
  const done = () => { const c = tw.state.g.cook; r.dish = (c.dishes || []).find((d) => d.r === 'snappercoconut') || null; r.note = document.querySelector('.twc-panel .twm-note')?.textContent; tw.cooking.close(); res(r); };
  look();
}));
ok('the cook panel at the deck grill offers the snapper in coconut milk', CK.open && CK.can, JSON.stringify(CK));
ok(`cooked: Bluestripe snapper in coconut milk (quality ${CK.dish ? CK.dish.q.toFixed(2) : '-'})`, !!CK.dish && CK.dish.q >= 0.9, CK.note);
console.log(`  (${lap()})`);

// ---- 7. dive Manta Rock, and photograph a sight ----
const MR = await h.ev(async ([m]) => {
  const tw = window.__tw, W = tw.world, Wc = tw.wildlife.camera;
  const top = W.groundAt(m.x, m.z), y = Math.min(-3, top + 4), back = 14;   // 14 m off the bommie, level with its top
  const a = 0.6, x = m.x - Math.sin(a) * back, z = m.z - Math.cos(a) * back;
  window.__twTeleport(x, z, 'dive', y, a, 0.05);
  for (let k = 0; k < 8; k++) tw.advance(0.5);
  let station = 0; tw.scene.traverse((o) => { if (/^reeflife-region-station/.test(o.name)) station += o.children.length; });
  const r = { under: tw.dive.under, depth: tw.dive.depth, top, station };
  tw.wildlife.data().cam = 1; tw.player.tool = 'camera';
  r.raised = tw.photo.raise(); tw.advance(0.5);
  const p = tw.player.position, aim = Math.atan2(m.x - p.x, m.z - p.z), pitch = Math.atan2((top + 3) - p.y, Math.hypot(m.x - p.x, m.z - p.z));
  tw.photo.look(aim, pitch); tw.advance(1.2);
  const look = tw.photo.sceneLook(), shot = Wc.shoot();
  tw.photo.lower(); tw.player.tool = null; tw.advance(0.2);
  r.look = { place: look.place, name: look.name }; r.shot = shot ? { key: shot.key, name: shot.name, scene: !!shot.scene } : null; r.album = !!(shot && tw.wildlife.data().ph[shot.key]);
  return r;
}, [S.mantaRock]);
ok(`diving at Manta Rock (${MR.depth != null ? MR.depth.toFixed(1) : '?'} m, the bommie's top at ${(-MR.top).toFixed(1)} m), the cleaning station is out`, MR.under && MR.station > 0, JSON.stringify(MR));
ok('a picture of the sight goes in the album (Manta Rock, or an animal at it)', MR.raised && MR.shot && MR.album && (MR.shot.key === 'scene:coral.manta-rock' || !MR.shot.scene), JSON.stringify({ look: MR.look, shot: MR.shot }));

// ---- 8. dive the Blue Edge ----
const BE = await h.ev(([x, z]) => {
  const tw = window.__tw; window.__twTeleport(x, z, 'dive', -12, Math.PI / 2, 0.05);
  for (let k = 0; k < 6; k++) tw.advance(0.5);
  const p = tw.player.position; return { under: tw.dive.under, mode: tw.player.mode, y: p.y, floor: tw.world.groundAt(p.x, p.z), crest: tw.world.groundAt(p.x - 300, p.z) };
}, [face, S.wall.z]);
ok(`diving over the Blue Edge: ${(-BE.y).toFixed(0)} m down, the floor ${(-BE.floor).toFixed(0)} m below the surface and ${(-BE.crest).toFixed(0)} m back on the reef`, BE.under && BE.mode === 'dive' && BE.floor < -120 && BE.crest > -10, JSON.stringify(BE));
console.log(`  (${lap()})`);

// ---- 9. the wreck on the wall ----
const WR = await h.ev(async () => {
  const tw = window.__tw, pkg = tw.regionLoader.regions.get('coral').pkg, w = pkg.atlas.wrecks.find((q) => /^coral-/.test(q.id));
  window.__twTeleport(w.x + 8, w.z + 8, 'dive', Math.max(tw.world.groundAt(w.x + 8, w.z + 8) + 6, -26), 0, 0.05);
  for (let k = 0; k < 160 && !tw.wrecks.sections.some((s) => s.region && s.state === 'live'); k++) tw.advance(0.25);
  const live = tw.wrecks.sections.filter((s) => s.region && s.state === 'live').map((s) => s.id);
  const r = { name: w.name, live, picks: Array.isArray(w.pick) ? w.pick.length : 0, pages: Array.isArray(w.pages) ? w.pages.length : 0 };
  const pg = Array.isArray(w.pick) ? w.pick.find((q) => q.kind === 'page') : null;
  if (pg) {   // task 2.6: read a page of hers with E (her points are saved and found under '<wreck id>/<point id>')
    const pid = `${w.id}/${pg.id}`;
    for (let k = 0; k < 120 && !tw.wrecks.pickupWorld(pid); k++) tw.advance(0.25);   // her other half may stream in after the first
    const at = tw.wrecks.pickupWorld(pid);
    if (at) { window.__twTeleport(at.x, at.z, 'dive', at.y + 0.6, 0, 0); tw.player.velocity.set(0, 0, 0); tw.advance(0.2); r.near = tw.wrecks.near; }
    r.pageId = pid;
  }
  return r;
});
if (WR.pageId) { await h.page.keyboard.press('KeyE'); await h.adv(0.5); }
const WRf = WR.pageId ? await h.ev((id) => !!(window.__tw.state.g.found || {})[id], WR.pageId) : false;
ok(`the wreck on the wall streams in as you dive to her: ${WR.name} (${WR.live.join(', ')})`, WR.live.length > 0 && (!WR.picks || /Helford/.test(WR.name)), JSON.stringify(WR));
if (WR.pageId) ok(`E beside a page of hers reads it (${WR.near ? WR.near.label : 'no prompt'})`, WR.near && WR.near.id === WR.pageId && WRf, JSON.stringify(WR.near));
else console.log('SKIP  her pages: the wreck has no pick points on this branch (task 2.6, wip/p12-story)');

// ---- 10. the reef stones (task 2.6), only when the package has them ----
const RS = await h.ev(() => {
  const tw = window.__tw, R = tw.regionLoader.regions.get('coral'), st = R.sys && (R.sys.stones || R.sys.parts.stones);
  if (!R.pkg.story || !Array.isArray(R.pkg.story.stones) || !st || !st.sites || !st.sites.length) return { present: false };
  const s = st.sites[0], gr = tw.world.groundAt(s.x + 1.5, s.z);
  window.__twTeleport(s.x + 1.5, s.z, gr > 0.2 ? 'walk' : 'swim', null, -Math.PI / 2, 0.1); tw.advance(0.3);
  const p = tw.player.position, n = tw.state.nearestInteractable(p.x, p.z), want = `${R.pkg.story.thread}/${s.id}`;
  if (!n || n.id !== want) return { present: true, id: n && n.id, want };
  n.use(); tw.advance(0.2);
  const read = st.thread ? st.thread.isRead(s.id) : !!(tw.state.g.found || {})[want];
  if (st.card && st.card.hide) st.card.hide();
  return { present: true, id: n.id, want, read, label: n.label };
});
if (RS.present) ok('E at the first reef stone reads it', RS.id === RS.want && RS.read, JSON.stringify(RS));
else console.log('SKIP  the reef stones: not in the package on this branch (task 2.6, wip/p12-story, waits on Colin\'s approval of the text)');

const S1 = await sys();
ok('still in the far coral chain at the end of the tour', S1.state === 'coral');
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.close();
console.log(`(${lap()})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
