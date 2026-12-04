// In-game frame strips of island animals (the real game; a camera that stays beside one animal): hauled-out seals and turtles,
// ghost crabs, and the kelp-forest crabs. Each strip is six frames of one gait.
//   node --import ./tests/zone/on-index.mjs tests/anim/island.mjs [seal-haul|seal-swim|seal-rest|turtle|crab|kelp-crab ...]
//   -> p4shots/anim/island-seal.png, island-seal-swim.png, island-seal-rest.png, island-turtle.png, island-crab.png, kelp-crab.png
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/anim/'; mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n);
const W = 560, H = 360;
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: W, height: H });
await h.page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important; }' });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.sharks.debug.G.censusT = 1e9; });
const T0 = Date.now(); const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0) + 's', ...a);

// walk to an island and wait for its colony; returns the colony agents' summary
const arrive = (x, z, id) => h.ev(([x, z, id]) => {
  __twTeleport(x, z, 'walk', 3, 0, 0.1); __tw.islandLife.reset(); for (let i = 0; i < 60; i++) { __tw.advance(0.25); const C = __tw.islandLife._colonies.get(id); if (C && C.ready) break; }
  return !!__tw.islandLife._colonies.get(id)?.ready;
}, [x, z, id]);
// pick an agent by kit and (optionally) a state, make it fearless, keep it in window.__ag
const pick = (id, kit, which = 0, pred = 'true') => h.ev(([id, kit, which, pred]) => {
  const C = __tw.islandLife._colonies.get(id), f = eval('(a) => ' + pred), L = C.agents.filter((a) => a.kit.name === kit && f(a));
  const a = L[which]; if (!a) return null; window.__ag = a; a.P.shy = 0.0001; return { x: a.x, y: a.y, z: a.z, st: a.st, s: a.s, n: L.length };
}, [id, kit, which, pred]);
// one frame: the player (hence the culling camera) is beside the animal, then the shot camera looks at it from the side
const frame = (step, spec) => h.ev(([step, spec]) => {
  const T = __tw, a = window.__ag, P = T.player.position, c = T.camera;
  const place = () => {
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), L = spec.len * a.s;
    const ox = (cy * spec.side + sy * spec.back) * L, oz = (-sy * spec.side + cy * spec.back) * L;
    const px = a.x + ox, pz = a.z + oz, py = a.y + spec.up * L;
    c.position.set(px, py, pz); c.lookAt(a.x + sy * spec.look * L, a.y + spec.lookY * L, a.z + cy * spec.look * L); c.updateMatrixWorld();
  };
  c.near = 0.04; c.updateProjectionMatrix();   // the game's near plane is 0.5 m; a crab is a hand's width
  T.noRender = true; place(); P.set(c.position.x, a.y, c.position.z);
  if (spec.keep) spec.keep(a);
  T.advance(step); place(); T.noRender = false; return { st: a.st, x: a.x, z: a.z };
}, [step, spec]);
const toImg = () => h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))).then(() => h.page.screenshot()).then((b) => b.toString('base64'));
async function strip(name, spec, { from = 0.07, step = 0.3, force = null, frames = 6, pre = null } = {}) {
  const bufs = [], sts = [];
  if (pre) await h.ev(pre);
  if (force) await h.ev(force);
  await frame(0.1, spec);   // priming step: the game camera (which does the culling) is beside the animal from here on
  for (let f = 0; f < frames; f++) {
    const r = await frame(f === 0 ? from : step, spec); sts.push(r.st);
    bufs.push(await toImg()); await h.ev(() => { __tw.noRender = true; });
  }
  const p2 = await h.browser.newPage({ viewport: { width: W * 3, height: H * 2 } });
  await p2.setContent('<body style="margin:0;background:#000"><canvas id=c width=1680 height=720></canvas></body>');
  await p2.evaluate(async (b) => { const c = document.getElementById('c').getContext('2d'); for (let i = 0; i < b.length; i++) { const im = new Image(); im.src = 'data:image/png;base64,' + b[i]; await im.decode(); c.drawImage(im, (i % 3) * 560, Math.floor(i / 3) * 360); } }, bufs);
  await (await p2.$('#c')).screenshot({ path: OUT + name + '.png' });
  await p2.close(); log(name, 'ok', sts.join(','));
  return bufs;
}
const side = (len, o = {}) => ({ len, side: 1.4, back: 0, up: 0.35, look: 0, lookY: 0.25, ...o });
export { h, arrive, pick, frame, strip, side, want, log, toImg };
if (import.meta.url === new URL(process.argv[1], 'file:///').href || process.argv[1]?.endsWith('island.mjs')) {
  if (want('seal-haul') || want('seal-swim') || want('seal-rest')) {
    log('arrive kelprock', await arrive(-4300 + 150, -1900, 'kelprock'));
    log('seal', JSON.stringify(await pick('kelprock', 'seal', 0, "a.st === 'idle'")));
    if (want('seal-rest')) await strip('island-seal-rest', side(1.6, { side: 1.5, up: 0.35 }), { step: 0.9, force: () => { const a = window.__ag; a.act = 1; a.at = 0; a.rollTo = 1; a.ato = 0; } });
    if (want('seal-haul')) await strip('island-seal', side(1.6, { side: 1.5, up: 0.3 }), { step: 0.2, force: () => { window.__ag.a0 = 0; window.__ag.st = 'flee'; window.__ag.act = 0; } });
    if (want('seal-swim')) await strip('island-seal-swim', side(1.6, { side: 0.3, up: 2.4, back: 0, lookY: 0 }), { step: 0.3, force: () => { const a = window.__ag, S = a.P.swim; a.x = S.x + Math.sin(a.oa) * S.r; a.z = S.z + Math.cos(a.oa) * S.r; a.st = 'swim'; a.tm = 99; a.vis = true; a.dive = 0; a.roll2 = 0; a.dp = 1e9; } });
  }
  if (want('turtle')) {
    log('arrive atoll', await arrive(1900, -1300 + 330, 'atoll'));
    const t = await pick('atoll', 'turtle', 0, "a.P.beach");
    log('turtle', JSON.stringify(t));
    if (t) await strip('island-turtle', side(1.1, { side: 1.5, up: 0.5 }), { step: 0.35, force: () => { const a = window.__ag, B = a.P.beach, g = __tw.world.groundAt, dx = a.hx - B.x, dz = a.hz - B.z, l = Math.hypot(dx, dz) || 1; let d = 0; while (d < l && g(B.x + dx / l * d, B.z + dz / l * d) > 0.05) d += 0.25; d = Math.min(l, d + 0.6); a.x = B.x + dx / l * d; a.z = B.z + dz / l * d; a.yaw = Math.atan2(-dx, -dz); a.st = 'up'; a.fast = false; a.vis = true; } });
  }
  if (want('crab')) {
    log('arrive home', await arrive(40, 60, 'home'));
    const c = await pick('home', 'crab', 0, "a.st === 'idle' && a.vis && a.P.loco === 'side'");
    log('crab', JSON.stringify(c));
    if (c) await strip('island-crab', { len: 1, side: 1.8, back: 2.6, up: 1.6, look: 0, lookY: 0.3 }, { step: 0.12, force: () => { const a = window.__ag; a.P.speed = 0.35; a.sp = 1; a.P.hide = 'none'; a.tx = a.x + Math.cos(a.yaw) * 3; a.tz = a.z - Math.sin(a.yaw) * 3; a.side = 1; a.st = 'walk'; a.nt = 0; } });
  }
  if (want('kelp-crab')) {
    const o = await h.ev(() => __tw.kelp.otter.raft);
    await h.ev(([x, z]) => { __twTeleport(x, z, 'swim', -0.2, 1.57, 0); __tw.kelp.buildNow?.(x, z); __tw.advance(3); }, [o.x - 6, o.z]);
    const n = await h.ev(() => { const K = __tw.kelp, P = __tw.player.position; let best = null, bd = 1e9; K.crabs.forEach((c) => { if (!c.on) return; const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } }); window.__kc = best; return best ? bd : -1; });
    log('kelp crab nearest at', n);
    if (n >= 0) {
      const KB = [];
      const place = (step, look) => h.ev(([step, look]) => {
        const T = __tw, K = T.kelp, IM = K.crabMesh, c = window.__kc, cc = T.camera, P = T.player.position;
        const idx = () => { let i = 0; for (const q of K.crabs) { if (!q.on) continue; if (q === c) return i; i++; } return -1; };
        const at = () => { const m = IM.instanceMatrix.array, i = idx(), o = i * 16; const ox = m[o + 8], oy = m[o + 9], oz = m[o + 10], l = Math.hypot(ox, oy, oz); return { x: m[o + 12], y: m[o + 13], z: m[o + 14], ox: ox / l, oy: oy / l, oz: oz / l }; };
        cc.near = 0.04; cc.updateProjectionMatrix(); T.noRender = true; let a = at(); P.set(a.x + a.ox * 3.2, a.y, a.z + a.oz * 3.2);
        if (look.go) { c.go = true; c.bt = 9; c.flee = 0; } if (look.flee) c.flee = 2;
        T.advance(step); a = at();
        cc.position.set(a.x + a.ox * look.d, a.y + look.up, a.z + a.oz * look.d); cc.lookAt(a.x, a.y + look.up * 0.1, a.z); cc.updateMatrixWorld(); T.noRender = false;
        return { kh: c.kh, ph: c.ph, amp: c.amp, claw: c.claw, go: c.go };
      }, [step, look]);
      const bufs = [], info = [];
      for (let f = 0; f < 6; f++) { info.push(await place(f === 0 ? 0.07 : 0.2, { d: 0.5, up: 0.04, go: true })); bufs.push(await toImg()); await h.ev(() => { __tw.noRender = true; }); }
      KB.push(...bufs); log('kelp crab', JSON.stringify(info.map((i) => [i.ph.toFixed(1), i.amp.toFixed(2), i.go])));
      const p2 = await h.browser.newPage({ viewport: { width: W * 3, height: H * 2 } });
      await p2.setContent('<body style="margin:0;background:#000"><canvas id=c width=1680 height=720></canvas></body>');
      await p2.evaluate(async (b) => { const c = document.getElementById('c').getContext('2d'); for (let i = 0; i < b.length; i++) { const im = new Image(); im.src = 'data:image/png;base64,' + b[i]; await im.decode(); c.drawImage(im, (i % 3) * 560, Math.floor(i / 3) * 360); } }, bufs);
      await (await p2.$('#c')).screenshot({ path: OUT + 'kelp-crab.png' }); await p2.close();
    }
  }
  const errs = h.errors.filter((x) => !/favicon/.test(x)); console.log(errs.length ? 'ERRORS ' + errs.slice(0, 3).join(' | ') : 'no console errors');
  await h.browser.close();
}
