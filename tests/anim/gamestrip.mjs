// In-game six-frame strips of moving animals (real game, a camera that follows one animal from beside it).
// node --import ./tests/zone/on-index.mjs tests/anim/gamestrip.mjs [school|shark|dolphin|otter|ray|turtle]  -> p4shots/anim/game-<name>.png
import { open } from '../dive/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/anim/'; mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '';
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 560, height: 360 });
await h.page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important; }' });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.sharks.debug.G.censusT = 1e9; });
const adv = (s) => h.ev((s) => { __tw.player.breath = 1; __tw.advance(s); }, s);
// nearest drawn instance of a mesh whose name matches `re`: its position, rotation and length scale
const FIND = `(re, maxD) => { const T = __tw, P = T.player.position, m4 = new T.camera.matrix.constructor(), v = new T.camera.position.constructor(), q = new T.camera.quaternion.constructor(), sc = new T.camera.position.constructor();
  let best = null, bd = maxD * maxD; T.scene.traverse((o) => { if (!o.isInstancedMesh || !re.test(o.name) || !o.visible) return;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); m4.decompose(v, q, sc); if (v.y < -9000 || sc.x < 1e-4) continue; const d = (v.x - P.x) ** 2 + (v.y - P.y) ** 2 + (v.z - P.z) ** 2; if (d < bd) { bd = d; best = { name: o.name, i, x: v.x, y: v.y, z: v.z, q: q.toArray(), s: sc.x }; } } });
  return best; }`;
// follow: the instance is found again each frame by staying nearest to where it was
async function strip(name, re, { len = 1, side = 3, up = 0.25, from = 0, step = 0.3, look = 0.5, maxD = 60, view = 'side' } = {}) {
  const bufs = []; let last = null;
  for (let f = 0; f < 6; f++) {
    await adv(f === 0 ? from : step);
    const r = await h.ev(([re, maxD, last, len, side, up, look, view]) => {
      const T = __tw, find = eval(FIND_SRC); const P = T.player.position; let keep = null;
      if (last) { const sv = P.clone(); P.set(last.x, last.y, last.z); keep = find(new RegExp(re), 4 + len * 2); P.copy(sv); }
      const a = keep || find(new RegExp(re), maxD); if (!a) return null;
      const qq = new T.camera.quaternion.constructor().fromArray(a.q), L = len * a.s;
      const off = view === 'top' ? new T.camera.position.constructor(0, side * L, -0.2 * L) : new T.camera.position.constructor(side * L, up * L, -0.1 * L);
      off.applyQuaternion(qq);
      const c = T.camera; c.position.set(a.x + off.x, a.y + off.y, a.z + off.z); const fw = new T.camera.position.constructor(0, 0, look * L).applyQuaternion(qq);
      c.lookAt(a.x + fw.x, a.y + fw.y, a.z + fw.z); c.updateMatrixWorld(); T.noRender = false; return a;
    }, [re.source, maxD, last, len, side, up, look, view]);
    if (!r) { console.log(name, 'no animal found at frame', f); return false; }
    last = r;
    await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    bufs.push((await h.page.screenshot()).toString('base64'));
    await h.ev(() => { __tw.noRender = true; });
  }
  const p2 = await h.browser.newPage({ viewport: { width: 560 * 3, height: 360 * 2 } });
  await p2.setContent('<body style="margin:0;background:#000"><canvas id=c width=1680 height=720></canvas></body>');
  await p2.evaluate(async (b) => { const c = document.getElementById('c').getContext('2d'); for (let i = 0; i < b.length; i++) { const im = new Image(); im.src = 'data:image/png;base64,' + b[i]; await im.decode(); c.drawImage(im, (i % 3) * 560, Math.floor(i / 3) * 360); } }, bufs);
  await (await p2.$('#c')).screenshot({ path: OUT + 'game-' + name + '.png' });
  await p2.close(); console.log(name, 'ok', last.name); return true;
}
await h.ev((src) => { window.FIND_SRC = src; }, FIND);
const go = (x, z, mode, y, yaw = 0, pitch = 0.1) => h.ev(([x, z, mode, y, yaw, pitch]) => { const T = __tw; T.sharks.debug.clear(); __twTeleport(x, z, mode, y, yaw, pitch); T.life.reset(T.player.position); T.player.breath = 1; T.advance(2); if (mode === 'dive') { T.player.position.y = y; T.cam.reset(yaw, pitch); T.cam.settle(); } }, [x, z, mode, y, yaw, pitch]);
const want = (n) => !only || only === n;
if (want('school')) { await go(-200, -300, 'dive', -4, 0, 0.3); await adv(10); await strip('school', /sealife-(sardine|bluerunner|snapper|bluetang|yellowtail)|schools-bait|pelagic-bait/, { len: 0.3, side: 5, from: 0, step: 0.25, maxD: 30 }); }
if (want('shark')) {
  const w = await h.page.evaluate(([x, z]) => { let best = null; for (let d = 0; d <= 400; d += 20) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = __tw.world.groundAt(px, pz); if (g < -7 && g > -12) return { x: px, z: pz }; } return best; }, [4300, -300]);
  await go(w.x, w.z, 'dive', -4, 0.6, 0.1);
  await h.ev(() => { const S = __tw.sharks, a = S.debug.spawn('greyreef', 9, 0); S.debug.force(a, 'orbit', { esc: 0.3, rad: 8, interest: 1 }); __tw.advance(1); });
  await strip('shark', /^shark-/, { len: 2, side: 1.6, from: 0, step: 0.4, look: 0.1, maxD: 40 });
}
if (want('dolphin')) { await h.ev(() => { __tw.encounters.force('dolphins'); __tw.advance(6); }); await strip('dolphin', /encounter-dolphin|schools-dolphin/, { len: 2.4, side: 1.4, up: 0.2, from: 0, step: 0.25, maxD: 200 }); }
if (want('otter')) { const o = await h.ev(() => __tw.kelp.otter.raft); if (o) { await go(o.x - 6, o.z, 'swim', -0.2, 1.57, 0); await adv(2); await strip('otter', /kelp-otters/, { len: 1.1, side: 2.2, up: 1.5, from: 0, step: 0.35, look: -0.2, maxD: 40, view: 'side' }); } }
if (want('ray')) { await go(-200, -300, 'dive', -4, 0, 0.1); await adv(2); await strip('ray', /manta|ray|stingray/, { len: 1.5, side: 1.6, up: 1.0, from: 0, step: 0.4, maxD: 120 }); }
const errs = h.errors.filter((x) => !/favicon/.test(x)); console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no console errors');
await h.browser.close();
