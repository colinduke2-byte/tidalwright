// Swim screenshots as contact sheets in p4shots/swim/: strokes, waves, duck-dive, surfacing, climbs, jump, wade.
// node tests/swim/shots.mjs [label] [only,comma,separated]     label "before" serves the Demo 3 modules (see numbers.mjs)
import { open, ROOT, OUT } from './harness.mjs';
import { readFileSync, mkdirSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
const label = process.argv[2] || 'after', only = process.argv[3] ? process.argv[3].split(',') : null;
const override = {};
if (label === 'before') for (const f of ['player.js', 'character.js', 'camera.js']) override[f] = readFileSync(ROOT + 'tests/swim/before/' + f);
if (process.env.BEFORE_DIR) for (const f of ['player.js', 'character.js', 'camera.js', 'remote-players.js']) override[f] = readFileSync(process.env.BEFORE_DIR + '/' + f);   // any earlier copy of the swim modules
// W: cell width in pixels. ZOOM below 1 gives close-ups: the page is drawn larger and each cell is cut out around the swimmer.
const CW = +(process.env.W || 640), ZM = Math.min(1, +(process.env.ZOOM || 1));
const h = await open(process.env.PAGE || 'index.html', 'play=1&hour=11&mute=1', { width: Math.round(CW / ZM), height: Math.round(CW / ZM * 9 / 16), override });
await h.page.addScriptTag({ path: ROOT + 'tests/swim/lib.js' });
await h.ev(() => { __tw.freeze = true; __tw.noRender = false; document.querySelectorAll('.twc-hint').forEach((e) => (e.style.display = 'none')); if (!window.__keepHud) { const st = document.createElement('style'); st.textContent = 'body > *:not(canvas) { display: none !important; }'; document.head.appendChild(st); } });
const TMP = OUT + 'cells/'; mkdirSync(TMP, { recursive: true });
let cells = [];
const cell = async () => { const f = `${TMP}${label}-${cells.length}.png`; await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); let clip;
  if (ZM < 1) { const c = await h.ev(() => { const v = __tw.player.position.clone(); v.y += 0.2; v.project(__tw.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, innerWidth, innerHeight]; }), ch = CW * 9 / 16;
    clip = { x: Math.max(0, Math.min(c[2] - CW, c[0] - CW / 2)), y: Math.max(0, Math.min(c[3] - ch, c[1] - ch / 2)), width: CW, height: ch }; }
  await h.page.screenshot({ path: f, clip }); cells.push(f); };
const sheet = (name, cols) => { if (!cells.length) return; execFileSync('python3', [ROOT + 'tests/char/mont.py', `${OUT}${label}-${name}.png`, String(cols), ...cells]); for (const f of cells) rmSync(f); cells = []; console.log('sheet', `${OUT}${label}-${name}.png`); };
const adv = (s) => h.ev((s) => SW.step(Math.round(s * 60)), s);
const run = async (name, fn) => { if (only && !only.includes(name)) return; try { await fn(); } catch (e) { console.log(name, 'FAILED', String(e.message).split('\n')[0]); cells = []; } };
const frames = async (times) => { let t = 0; for (const x of times) { await adv(Math.max(0, x - t)); t = Math.max(t, x); await cell(); } };
const zoom = (z) => h.ev((z) => { __tw.cam.footZoom = z; }, z);

await run('strokes', async () => {
  await h.ev(() => { const D = SW.deep(12); SW.place('swim', D.x, D.z, null, 0, 0.2); __tw.cam.footZoom = 0.6; SW.keys(['KeyD']); SW.step(200); });
  await frames([0, 0.17, 0.34, 0.51, 0.68, 0.85]);                    // one cruise stroke cycle, seen from the side
  await h.ev(() => SW.keys(['KeyD', 'ShiftLeft'])); await frames([1.5, 1.65, 1.8]);   // sprint
  await h.ev(() => SW.keys([])); await frames([0.4, 1.1, 4.5]);           // glide, slowing, treading
  sheet('strokes', 4);
});
await run('front', async () => {   // from behind and above: what the player sees
  await h.ev(() => { const D = SW.deep(12); SW.place('swim', D.x, D.z, null, 0, 0.32); __tw.cam.footZoom = 1; SW.keys(['KeyW']); SW.step(200); });
  await frames([0, 0.25]);
  await h.ev(() => { __tw.cam.turn(-1.2, 0); }); await frames([0.3, 0.6, 0.9, 1.3]);   // a turn to the left: body roll, arc
  sheet('view-turn', 3);
});
await run('waves', async () => {
  await h.ev(() => { const o = __tw.ocean, set = o.setWeather; o._set = set; o.setWeather = (w) => set.call(o, { ...w, wave: 2.4, chop: 2 }); const D = SW.deep(12); SW.place('swim', D.x, D.z, null, 0.6, 0.16); __tw.cam.footZoom = 0.8; SW.step(120); });
  await frames([0, 0.9, 1.8, 2.7]);
  await h.ev(() => SW.keys(['KeyW'])); await frames([2, 2.9, 3.8, 4.7]);
  await h.ev(() => { const o = __tw.ocean; o.setWeather = o._set; SW.keys([]); SW.step(60); });
  sheet('waves', 4);
});
await run('duck', async () => {
  await h.ev(() => { const D = SW.deep(12); SW.place('swim', D.x, D.z, null, 0, 0.3); __tw.cam.footZoom = 0.6; SW.keys(['KeyD']); SW.step(200); SW.keys(['KeyD', 'KeyC']); });
  await frames([0.1, 0.25, 0.4, 0.6, 0.9, 1.4]);
  sheet('duck-dive', 3);
});
await run('surface', async () => {
  await h.ev(() => { const D = SW.deep(12); SW.place('dive', D.x, D.z, -3.2, 0, 0.1); __tw.cam.footZoom = 0.6; SW.keys(['Space']); let n = 0; while (__tw.player.position.y < -1.0 && n++ < 400) SW.step(1); });
  await frames([0, 0.2, 0.4, 0.6, 0.9, 1.6]);
  sheet('surfacing', 3);
});
await run('dock', async () => {
  await h.ev(() => { const a = __tw.world.dockDeck.segments[0]; SW.place('swim', a.x1 + 1.3, -44, null, -Math.PI / 2, 0.35); __tw.cam.reset(-2.4, 0.3); __tw.cam.settle(); __tw.cam.footZoom = 0.55; SW.step(40); });
  await cell(); await h.ev(() => SW.press('KeyE')); await frames([0.25, 0.5, 0.75, 1.0, 1.4]);
  sheet('climb-dock', 3);
});
await run('boat', async () => {
  await h.ev(() => { const D = SW.deep(12), b = __tw.boat; SW.place('swim', D.x, D.z, null, 0); b.position.set(D.x + 30, 0, D.z); b.speed = 0; SW.step(30);
    const hd = b.heading, x = b.position.x + Math.cos(hd) * 2.5 - Math.sin(hd) * 1.2, z = b.position.z - Math.sin(hd) * 2.5 - Math.cos(hd) * 1.2;
    __tw.player.setMode('swim', { x, z, facing: hd - 1.57 }); __tw.cam.reset(hd - 2.3, 0.3); __tw.cam.settle(); __tw.cam.footZoom = 0.7; SW.step(40); });
  await cell(); await h.ev(() => SW.press('KeyE')); await frames([0.3, 0.6, 0.9, 1.3, 2.0]);
  await h.ev(() => { SW.step(30); SW.press('KeyE'); }); await frames([0.3, 0.55, 0.8, 1.0, 1.3, 2.2]);   // and over the side again
  sheet('boat', 6);
});
await run('jump', async () => {
  await h.ev(() => { const b = __tw.world.dockDeck.segments[1]; SW.place('walk', (b.x0 + b.x1) / 2, b.z0 + 3.2, null, Math.PI, 0.25); __tw.cam.reset(Math.PI, 0.25); __tw.cam.settle(); __tw.cam.footZoom = 0.9; SW.step(20); SW.keys(['KeyD', 'ShiftLeft']);
    __tw.cam.turn(-1.2, 0); SW.keys(['KeyW', 'ShiftLeft']); __tw.cam.reset(Math.PI, 0.25); let n = 0; while (__tw.player.position.z > b.z0 + 0.45 && n++ < 300) { SW.step(1); } SW.press('Space'); __tw.cam.turn(1.0, 0); });
  await frames([0.15, 0.4, 0.65, 0.85, 1.05, 1.3, 1.7, 2.4]);
  sheet('jump-dock', 4);
});
await run('under', async () => {
  await h.ev(() => { const D = SW.deep(16); SW.place('dive', D.x, D.z, -6, 0, 0.12); __tw.cam.footZoom = 0.7; SW.keys(['KeyD']); SW.step(200); });
  await frames([0, 0.2, 0.4, 0.6]);
  await h.ev(() => SW.keys([])); await frames([0.5, 1.5, 4]);
  await h.ev(() => SW.keys(['KeyD', 'ShiftLeft'])); await frames([1.5]);
  sheet('under', 4);
});
await run('wade', async () => {
  await h.ev(() => { SW.place('walk', 56, 0, null, Math.PI / 2, 0.3); __tw.cam.reset(0.2, 0.25); __tw.cam.settle(); __tw.cam.footZoom = 0.6; SW.step(20); SW.keys(['KeyW']); __tw.cam.reset(Math.PI / 2, 0.25); __tw.cam.turn(1.3, 0);
    SW.keys(['KeyA']); let n = 0; while (__tw.player.mode === 'walk' && __tw.world.groundAt(__tw.player.position.x, 0) > -0.95 && n++ < 900) SW.step(1); });
  await frames([0, 0.35, 0.7, 1.0, 1.3, 1.6, 2.0, 2.6]);
  sheet('wade-in', 4);
  await h.ev(() => { SW.place('swim', 74, 0, null, -Math.PI / 2, 0.3); __tw.cam.reset(-Math.PI / 2, 0.25); __tw.cam.turn(1.3, 0); __tw.cam.settle(); __tw.cam.footZoom = 0.6; SW.keys(['KeyA']); let n = 0; while (__tw.player.mode === 'swim' && __tw.world.groundAt(__tw.player.position.x, 0) < -1.2 && n++ < 900) SW.step(1); });
  await frames([0, 0.35, 0.7, 1.0, 1.3, 1.6, 2.0, 2.6]);
  sheet('wade-out', 4);
});
await h.close();
