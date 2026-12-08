// The workshop bench and the dive lamps in the real game (agent workshop, Phase 7).
//   node --import ./tests/zone/on-index.mjs tests/craft/browser.mjs        (screenshots in p4shots/craft/)
// Builds the workshop on Driftwood Key, walks to the bench, makes things through the panel (tackle, a fly, a pot, a lamp),
// orders supplies, checks the step gating and Esc; then the lamps: each hand lamp reshapes the dive light's cone and beam,
// the blue lamp makes coloured surfaces fluoresce (measured on screen against the same frame with the glow off), Shift and L
// changes lamps, the head lamp lights a pool on land at night and goes out under water, and no lamp adds a draw call.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = ROOT + 'p4shots/craft/'; mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&mute=1&hour=11');
await h.page.waitForFunction(() => window.__tw && window.__tw.crafting && window.__tw.lamps, null, { timeout: 120000 });
const frames = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
// the main pass's draw calls, drawn directly (the frame loop's post passes reset renderer.info)
const draw = async () => { await h.ev(() => { window.__tw.noRender = false; }); await frames(); return h.ev(() => { const T = window.__tw; T.renderer.render(T.scene, T.camera); const r = T.renderer.info.render; return { calls: r.calls, tris: r.triangles }; }); };
const shot = async (name, clip) => { await draw(); await h.page.waitForTimeout(200); const b = await h.page.screenshot({ path: SHOTS + name + '.png', clip, timeout: 180000 }); await h.ev(() => { window.__tw.noRender = true; }); return b; };
const click = (sel) => h.ev((sel) => { const b = document.querySelector(sel); if (!b) return false; b.click(); return true; }, sel);

// ---- 1. a fresh game: no workshop, no bench
await h.ev(() => { const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear(); T.state.newGame(); });
const A = await h.ev(() => { const T = window.__tw, it = T.state.interactables.find((i) => i.id === 'craft-bench'); return { found: !!it, enabled: it && it.enabled(), craft: JSON.stringify(T.state.g.craft), lamps: JSON.stringify(T.state.g.lamps) }; });
ok(A.found && !A.enabled, 'the bench is there but closed until the workshop stands', A);
ok(/"stock":\{\}/.test(A.craft) && /"own":\{\}/.test(A.lamps), 'a new game has an empty bench and no lamps', A);

// ---- 2. build the work shelter and go to the bench
const B = await h.ev(() => { const T = window.__tw, H = T.home; H.claim(); H.build('house', { free: true, instant: true }); const r = H.build('workshop', { free: true, instant: true });
  const it = T.state.interactables.find((i) => i.id === 'craft-bench'), b = H.spot('workshop', 'bench');
  __twTeleport(it.x + 0.5, it.z + 0.3, 'walk'); T.advance(0.3); T.advance(0.3);
  return { r: r && r.ok, lv: H.level('workshop'), bench: b && [+b.x.toFixed(1), +b.z.toFixed(1)], at: [+it.x.toFixed(1), +it.z.toFixed(1)], prompt: T.player.prompt, enabled: it.enabled() }; });
ok(B.r && B.lv === 1 && B.enabled && B.bench && B.bench[0] === B.at[0], 'the work shelter is built and its bench opens', B);
ok(/work at the bench/.test(B.prompt || ''), 'standing at the bench offers to work there', B.prompt);
await h.ev(() => window.__tw.state.interactables.find((i) => i.id === 'craft-bench').use());
const C1 = await h.ev(() => ({ open: window.__tw.crafting.isOpen, paused: window.__tw.state.paused, text: document.querySelector('.twk-panel')?.innerText || '' }));
ok(C1.open && C1.paused && /Workshop bench/.test(C1.text) && /Beaten brass spoon/.test(C1.text), 'E opens the bench on the lures shelf and pauses the game', C1.text.slice(0, 120));
ok(/Not enough materials/.test(C1.text), 'with nothing in store each recipe says what is missing');

// ---- 3. order supplies and make things through the panel
await h.ev(() => { const T = window.__tw; T.state.g.money = 5000; T.home.addMaterial('iron', 20); T.home.addMaterial('timber', 20); T.home.addMaterial('rope', 10); T.home.addMaterial('stone', 6); });
await click('.twk-panel [data-act="tab"][data-id="supplies"]');
const S1 = await h.ev(() => ({ text: document.querySelector('.twk-panel').innerText, btn: !!document.querySelector('.twk-panel [data-act="buy"][data-m="brass"]') }));
ok(S1.btn && /Brass/.test(S1.text) && /Ironwork/.test(S1.text) && /Key's store/.test(S1.text), 'the supplies tab lists every material and where it comes from');
await click('.twk-panel [data-act="buy"][data-m="brass"]');
const S2 = await h.ev(() => ({ money: window.__tw.state.g.money, brass: window.__tw.crafting.have('brass'), note: document.querySelector('.twk-note')?.textContent }));
ok(S2.money === 5000 - 16 && S2.brass === 2 && /Ordered 2 brass/.test(S2.note || ''), 'ordering brass takes the coins and stocks the bench', S2);
await click('.twk-panel [data-act="tab"][data-id="lures"]');
ok(await click('.twk-panel [data-act="make"][data-id="brass-spoon"]:not([disabled])'), 'the brass spoon can be made now');
const M1 = await h.ev(() => { const T = window.__tw; return { spoon: T.state.g.tackle.n.spoon, iron: T.home.materials().iron, brass: T.crafting.have('brass'), note: document.querySelector('.twk-note')?.textContent }; });
ok(M1.spoon === 1 && M1.iron === 19 && M1.brass === 1 && /in the tackle box/.test(M1.note || ''), 'making it takes brass and ironwork and puts a spoon in the tackle box', M1);
// a fly and a pot, and the step gating
const M2 = await h.ev(() => { const T = window.__tw, c = T.crafting; for (const m of ['thread', 'feather', 'cane', 'cork']) c.buy(m);
  const f = c.craft('tarpon-streamer'), p0 = T.state.g.activities.potsOwned, p = c.craft('cane-trap'), gate = c.check('crab-pot'), slip = c.check('slip-tip');
  return { f: f.text, fly: T.state.g.fly.n['fly-minnow'], p: p.text, pots: T.state.g.activities.potsOwned - p0, gate: gate.reason, slip: slip.reason, avail: T.activities.potsAvailable() }; });
ok(M2.fly === 2 && /fly box/.test(M2.f), 'a tarpon streamer ties two flies into the fly box', M2.f);
ok(M2.pots === 1 && M2.avail >= 1 && /set them from the deck/.test(M2.p), 'a cane trap is one more pot to set', M2);
ok(/needs the tool shop/.test(M2.gate) && /needs the fitting workshop/.test(M2.slip), 'the bigger work needs the next workshop step', [M2.gate, M2.slip]);
await shot('bench-lures');
await h.page.keyboard.press('Escape');
ok(await h.ev(() => !window.__tw.crafting.isOpen && !window.__tw.state.paused && !document.querySelector('.twk-panel')), 'Esc closes the bench and resumes');

// ---- 4. the fitting workshop makes a lamp; the market sells the rest
const L1 = await h.ev(() => { const T = window.__tw, H = T.home, c = T.crafting; H.build('workshop', { free: true, instant: true }); H.build('workshop', { free: true, instant: true });
  for (let i = 0; i < 6; i++) { c.buy('brass'); c.buy('carbide'); } c.addMaterial('feather', 3);
  H.addMaterial('glass', 6); T.state.g.cook = T.state.g.cook || {}; T.state.g.cook.goods = { ...(T.state.g.cook.goods || {}), leather: 4, oil: 4 };
  const r = c.craft('lamp-long');
  return { lv: H.level('workshop'), r: r.text, own: JSON.stringify(T.state.g.lamps.own), cur: T.state.g.lamps.cur, owned: T.dive.light.owned, feather: c.have('feather') }; });
ok(L1.lv === 3 && /Long-throw carbide lamp made/.test(L1.r) && L1.cur === 'long' && L1.owned, 'the fitting workshop makes the long-throw lamp, which counts as a dive light', L1);
ok(L1.feather >= 3, 'other modules can add craft materials (feathers)', L1.feather);
const L2 = await h.ev(() => { const T = window.__tw; T.state.g.money = 20000; const a = T.lamps.buy('blue'), b = T.lamps.buy('wide'), c = T.lamps.buy('head'), d = T.lamps.buy('head');
  const tab = T.market.addTab && true; return { a: a.note, b: b.note, c: c.note, d: d.note, bad: d.bad, cur: T.lamps.cur, money: T.state.g.money }; });
ok(/Bought the blue-glass reef lamp/.test(L2.a) && L2.bad && L2.money === 20000 - 2750 - 420 - 960, 'the market tab sells the lamps once each', L2);
ok(L2.cur === 'wide', 'the last hand lamp bought is the one carried', L2.cur);

// ---- 5. under water at night: each hand lamp shapes the light
const site = await h.ev(() => { const s = window.__tw.corals.spearSpots?.() || []; const b = s.find((x) => x.built) || s[0]; return b ? { x: b.x, z: b.z, r: b.r } : null; });
const at = site || { x: -200, z: -300, r: 4 };
const goDive = (yaw = 0) => h.ev(([x, z, yaw]) => { const T = window.__tw; T.state.g.time = 23 / 24 * 1200; const g = T.world.groundAt(x, z); __twTeleport(x - Math.sin(yaw) * 5, z - Math.cos(yaw) * 5, 'dive', Math.min(-2, g + 3), yaw, 0.35);
  T.advance(0.6); T.player.velocity.set(0, 0, 0); T.cam.reset(yaw, 0.35); T.cam.settle?.(); T.player.breath = 1; T.advance(0.4); return { mode: T.player.mode, under: T.dive.under, g: +g.toFixed(1) }; }, [at.x, at.z, yaw]);
const G1 = await goDive(0.3);
ok(G1.mode === 'dive' && G1.under, 'diving at night beside a coral head', { ...G1, site });
await h.page.keyboard.press('KeyL'); await h.ev(() => window.__tw.advance(0.6));
const spot = () => h.ev(async () => { const { SHARED } = await import('./shared.js'); const T = window.__tw, b = T.dive.debug.beam.u;
  return { on: T.dive.light.on, k: +T.dive.light.k.toFixed(2), reach: +SHARED.spotPos.value.w.toFixed(2), cos: +SHARED.spotDir.value.w.toFixed(3), col: SHARED.spotCol.value.toArray().map((v) => +v.toFixed(2)), fl: +SHARED.spotFl.value.toFixed(2), len: +b.uLen.value.toFixed(1), cur: T.lamps.cur }; });
const W = await spot();
ok(W.on && W.k > 0.9 && W.cur === 'wide' && W.reach === 15 && Math.abs(W.cos - Math.cos(1.0)) < 0.002 && W.len === 9 && W.fl === 0, 'L lights the wide-beam lamp: a wide, short cone', W);
const calls = {}; calls.wide = await draw(); await shot('lamp-wide');
await h.page.keyboard.down('Shift'); await h.page.keyboard.press('KeyL'); await h.page.keyboard.up('Shift'); await h.ev(() => window.__tw.advance(0.3));
const Lg = await spot();
ok(Lg.cur === 'long' && Lg.on && Lg.reach === 42 && Math.abs(Lg.cos - Math.cos(0.3)) < 0.002 && Lg.len === 30, 'Shift and L changes to the long-throw lamp: narrow and far, and the light stays on', Lg);
calls.long = await draw(); await shot('lamp-long');
await h.page.keyboard.down('Shift'); await h.page.keyboard.press('KeyL'); await h.page.keyboard.up('Shift'); await h.ev(() => window.__tw.advance(0.3));
const Bl = await spot();
ok(Bl.cur === 'blue' && Bl.fl > 0.9 && Bl.col[2] > Bl.col[0] * 3 && Bl.reach === 13, 'then the blue-glass lamp: blue, and it makes things glow', Bl);
// the glow, measured: the same frame with the fluorescence off and on (nothing else moves: the game is frozen)
const clip = { x: 320, y: 180, width: 640, height: 360 };
const meanRGB = (buf) => h.page.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let r = 0, gg = 0, bb = 0; const n = d.length / 4; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; } return [r / n, gg / n, bb / n].map((v) => +v.toFixed(2)); }, buf.toString('base64'));
calls.blue = await draw();
const on = await meanRGB(await shot('lamp-blue', clip));
// the game is frozen (the frame loop draws but does not step), so the glow can be switched off for one picture by hand
const flWas = await h.ev(async () => { const { SHARED } = await import('./shared.js'); const v = SHARED.spotFl.value; SHARED.spotFl.value = 0; return v; });
const noGlow = await meanRGB(await shot('lamp-blue-noglow', clip));
await h.ev(async (v) => { const { SHARED } = await import('./shared.js'); SHARED.spotFl.value = v; }, flWas);
ok(on[0] + on[1] > noGlow[0] + noGlow[1] + 0.3, 'with the blue lamp, the coral and fish in the beam glow (red and green rise on screen)', { on, noGlow, flWas });
const same = await h.ev(async () => { const T = window.__tw, out = {}; T.state.g.upgrades.diveLight = 1;
  for (const id of ['std', 'wide', 'long', 'blue']) { T.lamps.carry(id); T.dive.update(1 / 30); T.renderer.render(T.scene, T.camera); out[id] = T.renderer.info.render.calls; }
  T.dive.light.on = false; T.dive.update(1 / 30); T.dive.update(1 / 30); T.renderer.render(T.scene, T.camera); out.off = T.renderer.info.render.calls; T.dive.light.on = true; T.lamps.carry('blue'); T.dive.update(1 / 30); return out; });
ok(same.std === same.wide && same.wide === same.long && same.long === same.blue, 'every lamp draws the same calls as the plain dive light, in the same frame', same);
// back to the plain dive light: no shaping left behind
const Std = await h.ev(async () => { const { SHARED } = await import('./shared.js'); const T = window.__tw; T.state.g.upgrades.diveLight = 1; T.lamps.carry('std'); T.advance(0.3); const b = T.dive.debug.beam.u;
  return { cur: T.lamps.cur, reach: SHARED.spotPos.value.w, cos: +SHARED.spotDir.value.w.toFixed(3), fl: SHARED.spotFl.value, len: b.uLen.value }; });
ok(Std.cur === 'std' && Std.reach === 24 && Math.abs(Std.cos - Math.cos(0.62)) < 0.002 && Std.fl === 0 && Std.len === 15, 'carrying the plain dive light again puts its own beam back', Std);

// ---- 6. the head lamp: on land at night, never under water
const HL = await h.ev(async () => { const { SHARED } = await import('./shared.js'); const T = window.__tw, it = T.state.interactables.find((i) => i.id === 'craft-bench');
  T.dive.light.on = false; __twTeleport(it.x + 2, it.z + 2, 'walk'); T.state.g.time = 23 / 24 * 1200; T.advance(0.5); return { mode: T.player.mode }; });
await h.page.keyboard.press('KeyL'); await h.ev(() => window.__tw.advance(0.6));
const HL2 = await h.ev(async () => { const { SHARED } = await import('./shared.js'); const T = window.__tw, P = SHARED.lampPos.value[4], p = T.player.position;
  return { on: T.lamps.headOn, k: +T.lamps.headK.toFixed(2), hold: !!SHARED.lampHold[4], reach: +P.w.toFixed(1), d: +Math.hypot(P.x - p.x, P.z - p.z).toFixed(2), col: SHARED.lampCol.value[4].toArray().map((v) => +v.toFixed(2)), dive: T.dive.light.on }; });
ok(HL.mode === 'walk' && HL2.on && HL2.hold && HL2.reach === 8.5 && HL2.d < 1.6 && HL2.col[0] > 0.5 && !HL2.dive, 'L on land at night lights the head lamp: a warm pool just ahead, not the dive light', HL2);
await shot('head-lamp');
const HL3 = await h.ev(async () => { const { SHARED } = await import('./shared.js'); const T = window.__tw, it = T.state.interactables.find((i) => i.id === 'craft-bench'); T.state.g.time = 11 / 24 * 1200; T.advance(0.5);
  const day = { hold: !!SHARED.lampHold[4], w: SHARED.lampPos.value[4].w }; return { day }; });
ok(!HL3.day.hold && HL3.day.w === 0, 'by day the head lamp gives no light and lets the slot go', HL3);
const HL4 = await goDive(0.3);
const HL5 = await h.ev(async () => { const { SHARED } = await import('./shared.js'); const T = window.__tw; T.advance(0.5); return { headK: T.lamps.headK, hold: !!SHARED.lampHold[4], under: T.dive.under }; });
ok(HL5.under && HL5.headK < 0.05 && !HL5.hold, 'under water the head lamp is out and sky.js has the diver\'s slot back', HL5);

// ---- 7. the save keeps it all
const SV = await h.ev(() => { const T = window.__tw; T.state.save(); const raw = Object.keys(localStorage).map((k) => localStorage.getItem(k)).find((v) => v && v.includes('"lamps"')); const g = raw && JSON.parse(raw);
  const G2 = g && (g.g || g); return G2 ? { lamps: JSON.stringify(G2.lamps), craft: G2.craft && G2.craft.made } : null; });
ok(SV && /"long":1/.test(SV.lamps) && /"head":1/.test(SV.lamps) && SV.craft && SV.craft['brass-spoon'] === 1, 'the save holds the lamps and what the bench made', SV);

console.log(h.errors.length ? 'CONSOLE ERRORS:\n' + h.errors.slice(0, 20).join('\n') : 'no console errors');
ok(h.errors.length === 0, 'no console errors', h.errors.length);
console.log(`${fails ? 'FAIL' : 'ALL PASS'} (${fails} failed)`);
await h.close();
process.exit(fails ? 1 : 0);
