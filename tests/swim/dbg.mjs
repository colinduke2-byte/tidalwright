// debug: which pose channel moves most in the frame where a joint pops. node tests/swim/dbg.mjs <scenario>
import { open, ROOT } from './harness.mjs';
const h = await open('index.html', 'play=1&hour=11&mute=1');
await h.page.addScriptTag({ path: ROOT + 'tests/swim/lib.js' });
await h.page.addScriptTag({ path: ROOT + 'tests/swim/bodylib.js' });
await h.ev(() => { __tw.noRender = true; __tw.freeze = true; });
const out = await h.ev((which) => {
  const { place, keys, press, step, deep } = SW, D = deep(12), T = __tw, P = T.player, res = [];
  const b = T.world.dockDeck.segments[1];
  let j = 0, each = null;
  if (which === 'jump') { place('walk', (b.x0 + b.x1) / 2, b.z0 + 2.2, null, Math.PI); step(20); keys(['KeyW', 'ShiftLeft']); each = () => { if (!j && P.position.z < b.z0 + 0.45) { press('Space'); j = 1; } }; }
  if (which === 'jump2') { const a = T.world.dockDeck.segments[0]; place('swim', a.x1 + 1.2, -44, null, -Math.PI / 2); step(40); press('KeyE'); step(180); place('walk', (b.x0 + b.x1) / 2, b.z0 + 2.2, null, Math.PI); step(20); keys(['KeyW', 'ShiftLeft']); each = () => { if (!j && P.position.z < b.z0 + 0.45) { press('Space'); j = 1; } }; }
  if (which === 'walkoff') { place('walk', (b.x0 + b.x1) / 2, b.z0 + 2.2, null, Math.PI); step(20); keys(['KeyW']); }
  if (which === 'over') { place('swim', D.x, D.z, null, 0); T.boat.position.set(D.x + 30, 0, D.z); T.boat.speed = 0; step(30); P.setMode('helm'); step(30); const oi = P.onInteract; P.onInteract = null; press('KeyE'); step(1); P.onInteract = oi; }
  if (which === 'duck') { place('swim', D.x, D.z, null, 0); step(120); keys(['KeyC']); }
  let prev = null, prevS = null;
  for (let i = 0; i < 150; i++) {
    if (each) each(); T.advance(1 / 60, 1 / 60); const s = BODY.snap(), c = { ...P.debug.cur };
    if (prev) {
      let m = 0, mj = ''; for (const jn of BODY.JOINTS) { if (jn === 'pelvis') continue; const a = s.loc[jn], q = prevS.loc[jn], pa = s.loc.pelvis, pb = prevS.loc.pelvis, d = Math.hypot(a[0] - pa[0] - q[0] + pb[0], a[1] - pa[1] - q[1] + pb[1], a[2] - pa[2] - q[2] + pb[2]); if (d > m) { m = d; mj = jn; } }
      if (m > 0.2) { const ch = Object.keys(c).map((k) => [k, +(c[k] - prev[k]).toFixed(3)]).filter((x) => Math.abs(x[1]) > 0.05); res.push({ t: +(i / 60).toFixed(2), pop: +m.toFixed(3), joint: mj, mode: s.mode, clip: s.clip, y: +s.y.toFixed(2), sea: +s.seaY.toFixed(2), vy: +P.debug.st.vy.toFixed(2), wR: +P.debug.anim.st.wR.toFixed(2), aimR: +P.debug.anim.st.aimR.toFixed(2), tr: s.transit, grounded: P.debug.st.grounded, ch }); }
    }
    prev = c; prevS = s;
  }
  keys(); return res;
}, process.argv[2] || 'jump');
for (const o of out) console.log(JSON.stringify(o));
await h.close();
