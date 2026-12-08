// Frame sequences of the big swimmers in the real game, for looking at how they move (natural animal movement).
// node --import ./tests/zone/on-index.mjs tests/anim/seq.mjs <tag> [whale,dolphin,shark,manta,turtle,whaleshark,pod]
//   -> p4shots/swim/<tag>-<target>.png: a contact sheet, two rows per window (side view, then top view), one column per
//      0.1 s frame. The camera follows the animal's position but keeps the world orientation of the window's first frame,
//      so heading pops, rigid sliding and the body bend all show.
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/swim/'; mkdirSync(OUT, { recursive: true });
const tag = process.argv[2] || 'now', only = (process.argv[3] || '').split(',').filter(Boolean);
const W = 300, H = 190, NF = 10;
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: W, height: H });
await h.page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important; }' });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.sharks.debug.G.censusT = 1e9; });

// the pose of instance i of the first visible mesh whose name matches re (or the nearest instance when i < 0)
const POSE = (re, i) => {
  const T = __tw, P = T.player.position, M = new T.camera.matrixWorld.constructor(), v = new T.camera.position.constructor();
  let best = null, bd = Infinity;
  T.scene.traverse((o) => {
    if (!o.isInstancedMesh || !new RegExp(re).test(o.name) || !o.visible) return;
    for (let k = 0; k < o.count; k++) {
      if (i >= 0 && k !== i) continue;
      o.getMatrixAt(k, M); v.setFromMatrixPosition(M); if (v.y < -9000) continue;
      const e = M.elements, sc = Math.hypot(e[8], e[9], e[10]); if (sc < 1e-4) continue;
      const d = v.distanceToSquared(P); if (d < bd) { bd = d; best = { name: o.name, k, x: v.x, y: v.y, z: v.z, fx: e[8] / sc, fy: e[9] / sc, fz: e[10] / sc, s: sc }; }
    }
  });
  return best;
};
async function sequence(name, re, idx, len, windows, STEP = 0.1) {
  const rows = [];
  for (const [skip, label] of windows) {
    await h.ev((s) => { __tw.player.breath = 1; __tw.advance(s); }, skip);
    const side = [], top = []; let first = null;
    for (let f = 0; f < NF; f++) {
      if (f) await h.ev((s) => { __tw.player.breath = 1; __tw.advance(s); }, STEP);
      const a = await h.ev(([src, re, idx]) => eval(src)(re, idx), [POSE.toString(), re, idx]);
      if (!a) { console.log(name, label, 'animal not found at frame', f); break; }
      if (!first) first = a;
      for (const view of ['side', 'top']) {
        await h.ev(([a, first, len, view]) => {
          const T = __tw, c = T.camera, L = len * a.s, hl = Math.hypot(first.fx, first.fz) || 1, fx = first.fx / hl, fz = first.fz / hl;
          if (view === 'side') { c.up.set(0, 1, 0); c.position.set(a.x + fz * 1.25 * L, a.y + 0.15 * L, a.z - fx * 1.25 * L); }
          else { c.up.set(fx, 0, fz); c.position.set(a.x, a.y + 1.4 * L, a.z); }
          c.lookAt(a.x, a.y, a.z); c.updateMatrixWorld(); T.noRender = false;
        }, [a, first, len, view]);
        await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        (view === 'side' ? side : top).push((await h.page.screenshot()).toString('base64'));
        await h.ev(() => { __tw.noRender = true; __tw.camera.up.set(0, 1, 0); });
      }
    }
    rows.push({ label: label + ' side', imgs: side }, { label: label + ' top', imgs: top });
  }
  const p2 = await h.browser.newPage({ viewport: { width: W * NF, height: H * rows.length } });
  await p2.setContent(`<body style="margin:0;background:#000"><canvas id=c width=${W * NF} height=${H * rows.length}></canvas></body>`);
  await p2.evaluate(async ([rows, W, H]) => {
    const c = document.getElementById('c').getContext('2d'); c.font = '13px sans-serif';
    for (let r = 0; r < rows.length; r++) for (let i = 0; i < rows[r].imgs.length; i++) {
      const im = new Image(); im.src = 'data:image/png;base64,' + rows[r].imgs[i]; await im.decode(); c.drawImage(im, i * W, r * H);
      c.fillStyle = '#ff0'; c.fillText(i === 0 ? rows[r].label : '+' + i, i * W + 4, r * H + 14);
    }
  }, [rows, W, H]);
  await (await p2.$('#c')).screenshot({ path: OUT + tag + '-' + name + '.png' });
  await p2.close(); console.log(name, 'written', OUT + tag + '-' + name + '.png');
}
const want = (n) => !only.length || only.includes(n);
const go = (x, z, mode, y, yaw = 0) => h.ev(([x, z, mode, y, yaw]) => { const T = __tw; T.sharks.debug.clear(); __twTeleport(x, z, mode, y, yaw, 0.1); T.life.reset(T.player.position); T.player.breath = 1; T.advance(2); if (mode === 'dive') { T.player.position.y = y; } }, [x, z, mode, y, yaw]);
const deepSpot = (x, z, lo, hi) => h.ev(([x, z, lo, hi]) => { for (let d = 0; d <= 600; d += 20) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = __tw.world.groundAt(px, pz); if (g < lo && g > hi) return { x: px, z: pz }; } return null; }, [x, z, lo, hi]);

const helm = async () => { const w = await deepSpot(400, -900, -40, -400); await h.ev(([x, z]) => { __twTeleport(x, z, 'helm', null, 0); __tw.boat.position.set(x, 0, z); __tw.boat.heading = 0; __tw.advance(1); }, [w.x, w.z]); };
if (want('whale')) {   // humpback and calf from the boat: cruising, then coming up to blow (0.1 s frames, then 0.4 s frames for the slow beat)
  await helm(); await h.ev(() => { __tw.encounters.force('whale'); });
  await sequence('whale', '^encounter-humpback$', 0, 13, [[4, 'cruise 0.1 s']]);
  await sequence('whale-slow', '^encounter-humpback$', 0, 13, [[0, 'cruise 0.4 s'], [4, 'surfacing 0.4 s']], 0.4);
}
if (want('dolphin')) {
  await helm(); await h.ev(() => { __tw.boat.speed = 4; __tw.encounters.force('dolphins'); });
  await sequence('dolphin', '^encounter-dolphin$', 0, 2.4, [[6, 'riding 6 s'], [5, 'riding 12 s']]);
}
if (want('shark')) {
  const w = await deepSpot(4300, -300, -7, -12); await go(w.x, w.z, 'dive', -4, 0.6);
  await h.ev(() => { const S = __tw.sharks, a = S.debug.spawn('greyreef', 9, 0); S.debug.force(a, 'orbit', { esc: 0.3, rad: 8, interest: 1 }); __tw.advance(1); });
  await sequence('shark', '^shark-', -1, 1.8, [[1, 'orbit 2 s'], [3, 'orbit 6 s']]);
}
if (want('manta')) {
  const w = await deepSpot(-200, -300, -10, -30); await go(w.x, w.z, 'dive', -3, 0);
  await h.ev(() => { __tw.encounters.force('mantas'); });
  await sequence('manta', '^encounter-manta$', 0, 4.5, [[3, 'loop 3 s'], [4, 'loop 8 s']]);
}
if (want('whaleshark')) {
  const w = await deepSpot(-200, -300, -16, -40); await go(w.x, w.z, 'dive', -4, 0);
  await h.ev(() => { __tw.encounters.force('whaleshark'); });
  await sequence('whaleshark', '^encounter-whaleshark$', 0, 9, [[8, 'cruise 8 s']]);
}
if (want('turtle')) {
  const w = await deepSpot(-200, -300, -6, -20); await go(w.x, w.z, 'dive', -3, 0);
  await h.ev(() => { __tw.encounters.force('barnacle'); });
  await sequence('turtle', '^encounter-oldbarnacle$', 0, 2.7, [[4, 'swim 4 s'], [6, 'swim 11 s']]);
}
if (want('school')) {   // a bait ball beside a diver: the ripple band running round it
  const w = await deepSpot(-200, -300, -14, -40); await go(w.x, w.z, 'dive', -6, 0);
  await h.ev(() => { const P = __tw.player.position; __tw.schools.force({ x: P.x + 8, z: P.z, age: 60, preds: { tuna: 0, dolphin: 0, sailfish: 0 } }); __tw.advance(2); });
  const nm = await h.ev(() => __tw.schools.pools.bait.near.name);
  await sequence('school', '^' + nm + '$', 0, 2.4, [[1, 'bait ball']], 0.15);
  await h.ev(() => __tw.schools.force(null));
}
const errs = h.errors.filter((x) => !/favicon/.test(x)); console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no console errors');
await h.browser.close();
