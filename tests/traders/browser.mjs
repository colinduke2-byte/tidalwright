// node --import ./tests/zone/on-index.mjs tests/traders/browser.mjs [--shots]
// The trading ships in the real game (traders.js): the full model up close and the far one beyond it, riding the swell, the
// wake, lights at night, the hail prompt and panel, a purchase, a sale, a delivery job paid at its island, and four game days
// of the fleet sailed over the real sea bed. Prints PASS or FAIL per check; exits 1 on a failure or a console error.
// --shots writes p3shots/traders/*.png (each ship close by day, one far, one at night).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = process.argv.includes('--shots');
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) bad++; };
const h = await open('index.html', 'play=1&hour=11');
h.page.setDefaultTimeout(300000);   // (a shared machine: a screenshot can take a minute)
await h.page.waitForFunction(() => window.__tw.traders && window.__tw.town, null, { timeout: 300000 });

const a = await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, P = tw.player, T = tw.traders, S = tw.state; tw.freeze = true;
  const M = await import('/traders.js'), SH = await import('/ship.js'), roller0 = JSON.stringify(SH.ROLLER);
  tw.weather.force('breezy'); S.g.time = 11 * 50; tw.advance(1);
  B.position.set(3000, 0, 1200); B.heading = 0; B.speed = 0; P.setMode('helm'); if (B.anchorState !== 'set') B.toggleAnchor(); tw.advance(1);
  const o = {};
  o.count = T.ships.length; o.townSails = tw.town.sails.map((s) => s.name).join(','); o.townHidden = !tw.scene.getObjectByName('town-sails').visible;
  if (!tw.town.layout) tw.town.computeLayout();
  o.scope = tw.town.scopeTargets ? tw.town.scopeTargets().filter((q) => q.kind === 'sail').map((q) => q.name)[0] : '';
  // every ship well away, one 45 m off the beam
  const away = (keep) => { for (let i = 0; i < 8; i++) if (i !== keep) T.put(i, 3000 + 1500 + 250 * i, 4200, 1); };
  away(0); T.put(0, 3045, 1215, 0.2, 0.5); tw.advance(2.5);
  const s0 = T.ships[0]; o.near = s0.near; o.built = s0.built; o.stats = { ...T.stats }; o.prompt = P.prompt;
  const v = T.view(0); let meshes = 0; v.near.model.root.traverse((q) => { if (q.isMesh && q.visible) meshes++; });
  o.nearMeshes = meshes; o.nearTris = v.near.model.triangles.far; o.farHidden = !v.far.root.visible; o.captain = !!v.near.person;
  o.roller = JSON.stringify(SH.ROLLER) === roller0; o.rollerAt = roller0;
  // the swell lifts and tilts her
  let y0 = 1e9, y1 = -1e9, p0 = 1e9, p1 = -1e9; const e = new (await import('three')).Euler();
  for (let k = 0; k < 40; k++) { T.put(0, 3045, 1215, 0.2, 0.5); tw.advance(0.25); y0 = Math.min(y0, v.root.position.y); y1 = Math.max(y1, v.root.position.y); e.setFromQuaternion(v.root.quaternion, 'YXZ'); p0 = Math.min(p0, e.x); p1 = Math.max(p1, e.x); }
  o.heave = y1 - y0; o.pitch = p1 - p0;
  // wake and waterline: she is one of the hulls the sea is cut round, with a wake of her own
  T.put(0, 3045, 1215, 0.2); tw.advance(2);
  const slot = tw.ocean.hulls.slots.find((q) => q && q.object === v.root); o.hullSlot = !!slot; o.wake = !!(slot && slot._wake); o.hullSpeed = slot ? slot.speed : 0;
  // sails: set under way, and they come down when she lies off a port
  o.sailsUp = v.near.st.hoist; v.S.mode = 'port'; v.S.wait = 60; tw.advance(5); o.sailsDown = v.near.st.hoist; v.S.mode = 'sail'; v.S.wait = 0;
  // day: lamps dark; the far ships show no lights
  o.dayGlass = v.near.model.lanternMat.color.r; o.dayFarLamps = T.view(3).far.lamps.visible;
  return o;
});
ok('eight ships; town.js hands out their names and puts its own stand-ins away', a.count === 8 && a.townSails.startsWith('Skylark,Good Measure') && a.townHidden, a.townSails);
ok('the telescope names a ship and where she is bound', /^Skylark, bound for /.test(a.scope || ''), a.scope);
ok('close by she is the ship builder\'s model with her captain, and the far one is hidden', a.near && a.built && a.farHidden && a.nearMeshes >= 12 && a.nearTris > 5000 && a.captain, { meshes: a.nearMeshes, tris: a.nearTris, stats: a.stats });
ok('building her leaves the player\'s own bow roller where it was (the anchor reads it)', a.roller === true, a.rollerAt);
ok('the helm prompt offers the hail', a.prompt === 'E hail the schooner Skylark', a.prompt);
ok('she rides the swell (heave and pitch)', a.heave > 0.08 && a.pitch > 0.01, { heave: +a.heave.toFixed(3), pitch: +a.pitch.toFixed(3) });
ok('the sea is cut round her hull and she leaves a wake', a.hullSlot && a.wake && a.hullSpeed > 1, { speed: a.hullSpeed });
ok('her sails are set under way and come down off a port', a.sailsUp > 0.95 && a.sailsDown < 0.2, { up: a.sailsUp, down: +a.sailsDown.toFixed(2) });
if (SHOTS) {
  mkdirSync(`${ROOT}p3shots/traders`, { recursive: true });
  const shot = async (name, i, side, up, ahead = 0, fov = 45) => { await h.ev(([i, side, up, ahead, fov]) => { const tw = window.__tw, S = tw.traders.ships[i], c = tw.camera, ux = Math.sin(S.h), uz = Math.cos(S.h); c.position.set(S.x + uz * side + ux * ahead, up + S.y, S.z - ux * side + uz * ahead); c.fov = fov; c.updateProjectionMatrix(); c.lookAt(S.x + ux * 3, 4, S.z + uz * 3); tw.traders.update(0.016, performance.now() / 1000); if (tw.fx && tw.fx.prepass) tw.fx.prepass(true); tw.renderer.render(tw.scene, c); }, [i, side, up, ahead, fov]); await h.page.screenshot({ path: `${ROOT}p3shots/traders/${name}.png` }); };
  for (let i = 0; i < 8; i++) { await h.ev((i) => { const tw = window.__tw, T = tw.traders; for (let j = 0; j < 8; j++) if (j !== i) T.put(j, 4500 + 250 * j, 4200, 1); T.put(i, 3045, 1215, 1.2); tw.advance(4); }, i); await shot(`near-${i}`, i, 26, 5, 3); if (i === 0) { await shot('alongside-0', i, 9, 3, -2, 60); } }
  await h.ev(() => { const tw = window.__tw, T = tw.traders; for (let j = 0; j < 8; j++) T.put(j, 3400 + 40 * j, 1500 + 60 * j, 1.2 + 0.2 * j); tw.advance(2); const c = tw.camera; c.position.set(3000, 6, 1200); c.fov = 30; c.updateProjectionMatrix(); c.lookAt(3540, 4, 1700); T.update(0.016, 1); if (tw.fx && tw.fx.prepass) tw.fx.prepass(true); tw.renderer.render(tw.scene, c); });
  await h.page.screenshot({ path: `${ROOT}p3shots/traders/far-fleet.png` });
}
const n = await h.ev(async () => {
  const tw = window.__tw, T = tw.traders, S = tw.state, o = {};
  for (let i = 1; i < 8; i++) T.put(i, 4500 + 250 * i, 4200, 1);
  T.put(3, 3000 + 420, 1400, 1); T.put(0, 3045, 1215, 0.2, 0.5);
  S.g.time = 23 * 50; tw.advance(3);
  const v = T.view(0), f = T.view(3);
  o.night = (await import('/shared.js')).SHARED.night.value;
  o.glass = v.near.model.lanternMat.color.r; o.nav = v.near.model.navMat.color.r;
  o.farLamps = f.far.lamps.visible && !f.nearOn; o.farGlow = f.far.lamps.material.color.r;
  return o;
});
ok('by day her lamps are dark and the far ships show no lights', a.dayGlass < 0.5 && a.dayFarLamps === false, { glass: +a.dayGlass.toFixed(2) });
ok('at night her cabin windows, lantern and side lights are lit, and a far ship shows her running lights', n.night > 0.6 && n.glass > 0.9 && n.nav > 0.9 && n.farLamps && n.farGlow > 0.9, n);
if (SHOTS) {
  const shot = async (name) => { await h.ev(() => { const tw = window.__tw, S = tw.traders.ships[0], c = tw.camera, ux = Math.sin(S.h), uz = Math.cos(S.h); c.position.set(S.x + uz * 24 + ux * 3, 5, S.z - ux * 24 + uz * 3); c.fov = 45; c.updateProjectionMatrix(); c.lookAt(S.x + ux * 3, 4, S.z + uz * 3); tw.traders.update(0.016, 1); if (tw.fx && tw.fx.prepass) tw.fx.prepass(true); tw.renderer.render(tw.scene, c); }); await h.page.screenshot({ path: `${ROOT}p3shots/traders/${name}.png` }); };
  await shot('night-near-0');
  await h.ev(() => { const tw = window.__tw, c = tw.camera, S = tw.traders.ships[3]; c.position.set(3000, 5, 1200); c.fov = 14; c.updateProjectionMatrix(); c.lookAt(S.x, 4, S.z); tw.traders.update(0.016, 1); if (tw.fx && tw.fx.prepass) tw.fx.prepass(true); tw.renderer.render(tw.scene, c); });
  await h.page.screenshot({ path: `${ROOT}p3shots/traders/night-far-3.png` });
}
// the hail: E at the helm opens the panel; trade and a job
const t = await h.ev(async () => {
  const tw = window.__tw, T = tw.traders, S = tw.state, P = tw.player, B = tw.boat, M = await import('/traders.js'), o = {};
  S.g.time = 11 * 50; tw.advance(1);
  B.position.set(3000, 0, 1200); P.setMode('helm'); T.put(0, 3045, 1215, 0.2, 0.5); tw.advance(1);
  S.g.money = 1000; S.g.traders = null;
  o.prompt = P.prompt; o.took = P.onInteract(1); o.open = T.isOpen; o.paused = S.paused;
  o.html = document.querySelector('.twt-panel') ? document.querySelector('.twt-panel').textContent.replace(/\s+/g, ' ') : '';
  const iron0 = tw.home.keyMaterials().iron | 0, q = T.quote('skylark', 'irontools');
  document.querySelector('.twt-panel [data-act="buy"][data-good="irontools"]').click();
  o.buy = { price: q.price, side: q.side, iron: (tw.home.keyMaterials().iron | 0) - iron0, money: S.g.money, note: document.querySelector('.twt-note').textContent };
  for (let k = 0; k < 6; k++) T.act('buy', { good: 'irontools' });
  o.soldOut = { iron: (tw.home.keyMaterials().iron | 0) - iron0, note: document.querySelector('.twt-note').textContent };
  S.g.money = 3; o.poor = T.act('buy', { good: 'sailcloth' }); S.g.money = 1000;   // (sailcloth cannot be held without economy.js)
  o.job = T.act('job', { k: '0' }); o.saved = JSON.stringify(S.g.traders.job); o.mark = (tw.world.mapPlaces || []).find((m) => m.id === 'trader-job')?.name;
  o.second = T.act('job', { k: '1' }).ok;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true })); o.closed = !T.isOpen && !S.paused && !tw.menu.isOpen; if (T.isOpen) T.close();
  // sell the iron to the Grey Rain, who buys iron tools
  T.put(0, 5200, 4200, 1); T.put(2, 3045, 1215, 0.2, 0.5); tw.advance(1.5);
  const m0 = S.g.money, q2 = T.quote('greyrain', 'irontools'); T.hail(2); const r = T.act('sell', { good: 'irontools' }); T.close();
  o.sell = { ok: r.ok, text: r.text, price: q2.price, side: q2.side, got: S.g.money - m0, iron: (tw.home.keyMaterials().iron | 0) - iron0 };
  // the job: sailcloth to Driftwood Key
  const pay = M.jobPay(M.SHIPS[0], M.SHIPS[0].jobs[0]), m1 = S.g.money;
  B.position.set(0, 0, 330); tw.advance(2.5);
  o.paid = { pay, got: S.g.money - m1, job: S.g.traders.job, done: S.g.traders.done['skylark:0'], mark: (tw.world.mapPlaces || []).some((m) => m.id === 'trader-job') };
  return o;
});
ok('E at the helm hails her: the panel opens with her captain, greeting, goods and jobs', t.took === true && t.open && t.paused && /The schooner Skylark/.test(t.html) && /Tressa, of Gullhaven/.test(t.html) && /Come up on the lee side/.test(t.html) && /She carries sailcloth, hooks, lamp oil and iron tools/.test(t.html) && /It pays \d+ coins/.test(t.html), t.html.slice(0, 160));
ok('buying a lot of iron tools adds 5 ironwork to the home store and takes the coins', t.buy.side === 'sell' && t.buy.iron === 5 && t.buy.money === 1000 - 5 * t.buy.price && /Bought 5 units of iron tools for \d+ coins\./.test(t.buy.note), t.buy);
ok('she has 20 units a day to spare and then says so', t.soldOut.iron === 20 && /no more iron tools to spare today/.test(t.soldOut.note), t.soldOut);
ok('a good the boat cannot hold yet is refused in a plain sentence', t.poor && t.poor.ok === false && t.poor.text.length > 10, t.poor);
ok('taking a job saves it and marks the island; a second job is refused until it is done', t.job.ok && /"ship":"skylark"/.test(t.saved) && /Deliver 30 metres of sailcloth/.test(t.mark || '') && t.second === false, { text: t.job.text, mark: t.mark });
ok('Escape casts off: the panel closes and the game runs on', t.closed);
ok('a ship that buys iron tools pays for them with her captain\'s line', t.sell.ok && t.sell.side === 'buy' && t.sell.got === 5 * t.sell.price && t.sell.iron === 15 && /The jar holds water/.test(t.sell.text), t.sell);
ok('arriving off Driftwood Key delivers the cargo and pays the job', t.paid.got === t.paid.pay && t.paid.job === null && Number.isFinite(t.paid.done) && !t.paid.mark, t.paid);
// the fleet over the real sea bed: four game days, never in shoal water, never ashore
const s = await h.ev(async () => {
  const tw = window.__tw, M = await import('/traders.js'), depthAt = (x, z) => tw.world.groundAt(x, z);
  const F = M.createFleet({ depthAt }); F.place(700);
  const env = { windDir: 0.8, windSpeed: 8, px: NaN, pz: NaN, hail: -1 }, least = new Array(8).fill(1e9), ports = F.ships.map(() => new Set());
  const t0 = performance.now();
  for (let k = 0; k < 4 * 1200 * 2; k++) {
    env.windDir = 0.8 + 1.5 * Math.sin(k / 2000);
    F.step(0.5, env);
    if (k % 4 === 0) for (const S of F.ships) { least[S.i] = Math.min(least[S.i], -depthAt(S.x, S.z)); if (S.mode === 'port') ports[S.i].add(S.leg); }
  }
  return { least: least.map((d) => +d.toFixed(1)), ports: ports.map((p) => p.size), ms: Math.round(performance.now() - t0), standOff: F.ships.map((S) => S.wp.map((w) => Math.round(-depthAt(w.x, w.z))).join('/')) };
});
ok('over the real sea bed no ship is ever in less than 3 m of water in four days', s.least.every((d) => d >= 3), s);
ok('and every ship has called at two ports or more', s.ports.every((p) => p >= 2), s.ports.join(' '));
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
if (h.errors.length) bad++;
await h.close();
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
