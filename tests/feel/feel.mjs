// Feel (Phase 14): input to response and feedback, measured in the real game. One page, one browser.
//   node --import ./tests/zone/on-index.mjs tests/feel/feel.mjs [section ...]
// Sections (default: all): hint swim helmcam nudge sounds anchor
//   hint   the key strip names a prompt within two frames of the prompt coming into reach (it was refreshed 5 times a second),
//          and the cast-off fill grows in at least 6 steps over the 0.6 s hold (it showed 3 or 4)
//   swim   swimming beside the boat (and by the jetty), the strip names the E prompt (it named none while swimming)
//   helmcam in a hard turn the helm view trails her heading by at most 14 degrees (it was 18 to 22); a tap of the helm and
//          the slow swing back behind her after sitting down at the helm are as before
//   nudge  a hull striking rock jolts the helm view (a harder one more), dies away within half a second and leaves the view
//          where it was; nothing in the water (the hit is not yours to feel there)
//   sounds the game's own purse and journal reach feel.js: money in and out clink, a journal toast chimes as it shows
//   anchor X at the helm in shallow water: the drop's own line, then a line as the anchor bites
// Prints ok / FAIL per check, the numbers behind each, and exits 1 on a failure or a console error.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const want = process.argv.slice(2); const on = (s) => !want.length || want.includes(s);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const p = await ctx.newPage(); const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0;
const ok = (name, cond, detail = '') => { if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const J = (o) => JSON.stringify(o, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
await p.goto('http://127.0.0.1:8742/index.html?play=1&mute=1');
await p.waitForFunction(() => window.__tw && window.__tw.fishing && window.__tw.docking, null, { timeout: 180000 });
// a flat piece of the home island near the start, to stand on
await p.evaluate(() => {
  const T = __tw; T.noRender = true; T.freeze = true; T.advance(2);
  const W = T.world, b = T.boat.position, flat = (x, z) => [[8, 0], [-8, 0], [0, 8], [0, -8]].every(([dx, dz]) => W.groundAt(x + dx, z + dz) > 0.8);
  let best = null;
  for (let r = 20; r < 1500 && !best; r += 10) for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r; if (W.groundAt(x, z) > 1 && flat(x, z)) { best = { x, z }; break; } }
  window.__feelLand = best;
});

if (on('hint')) {
  // real frames: a stand-in for "something to use" comes into reach; when does the strip name it?
  const r = await p.evaluate(async () => {
    const T = __tw, P = T.player, L = window.__feelLand; P.setMode('walk', { x: L.x, z: L.z }); T.freeze = false;
    let fake = false; const orig = T.state.nearestInteractable; T.state.nearestInteractable = (x, z) => (fake ? { label: 'E feel probe', id: 'feelprobe' } : orig(x, z));
    const out = [];
    for (let k = 0; k < 8; k++) {
      await new Promise((r) => setTimeout(r, 300 + k * 41)); fake = true;
      const t0 = performance.now(); let fr = 0, tp = -1, th = -1;
      await new Promise((res) => { const f = () => { fr++; const now = performance.now() - t0; if (tp < 0 && P.prompt === 'E feel probe') tp = now; if (th < 0 && document.getElementById('hint').textContent.includes('feel probe')) th = now; if ((tp >= 0 && th >= 0) || fr > 300) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
      out.push({ prompt: tp, hint: th, frame: (performance.now() - t0) / fr }); fake = false; await new Promise((r) => setTimeout(r, 300));
    }
    T.state.nearestInteractable = orig; T.freeze = true; return out;
  });
  const lag = r.map((x) => (x.hint < 0 || x.prompt < 0 ? 1e9 : x.hint - x.prompt)), fr = Math.max(...r.map((x) => x.frame));
  const mean = Math.round(r.reduce((a, x) => a + x.hint, 0) / r.length);
  ok('hint: the strip names a prompt within two frames of it coming into reach', Math.max(...lag) <= 2 * fr + 10,
    `prompt to strip ${lag.map((x) => Math.round(x)).join(' ')} ms (frame ${fr.toFixed(1)} ms); reach to strip mean ${mean} ms`);
  // the cast-off fill: moored alongside the home jetty, at the helm, E held
  const f = await p.evaluate(async () => {
    const T = __tw, DK = await import('./docking.js'), Bh = T.docking.berths().find((b) => b.id === 'home:l'), H = DK.hullFor(0), st = T.boat.debug.st;
    const th = Math.atan2(Bh.ax, Bh.az) + 0.08, a = Bh.a1 - 6, d = H.bmax + 1.2, cx = Bh.ox + Bh.ax * a + Bh.nx * d, cz = Bh.oz + Bh.az * a + Bh.nz * d;
    T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.5; st.lee = 0; st.yawRate = 0;
    T.player.setMode('helm'); T.advance(0.2); T.pressed.add('KeyE'); T.advance(12);
    const moored = T.docking.moored; T.player.setMode('helm'); T.advance(0.5);
    T.freeze = false; await new Promise((r) => setTimeout(r, 500));
    const seen = []; let last = null; T.keys.add('KeyE'); T.pressed.add('KeyE'); const t0 = performance.now();
    await new Promise((res) => { const f = () => { const m = document.getElementById('hint').innerHTML.match(/width:(\d+)%/), v = m ? +m[1] : -1; if (v !== last) { if (v > 0) seen.push(v); last = v; } if (!T.docking.moored || performance.now() - t0 > 3000) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    T.keys.delete('KeyE'); T.freeze = true;
    return { moored, seen, castOff: !T.docking.moored };
  });
  ok('hint: moored, a held E casts off', f.moored && f.castOff, J(f));
  ok('hint: the cast-off fill grows in at least 6 steps', f.seen.length >= 6, `fill steps seen: ${f.seen.join(' ')} %`);
}

if (on('swim')) {
  const r = await p.evaluate(async () => {
    const T = __tw, P = T.player, B = T.boat, out = [];
    for (const [x, z] of [[B.position.x + 2.4, B.position.z], [B.position.x - 2.4, B.position.z]]) {
      P.setMode('swim', { x, z }); T.advance(0.5);
      const prompt = P.prompt; T.freeze = false; await new Promise((r) => setTimeout(r, 400)); T.freeze = true;
      const hint = document.getElementById('hint').textContent;
      out.push({ mode: P.mode, prompt, shown: !!prompt && hint.includes(prompt.replace(/^E /, '')), hint: hint.slice(0, 140) });
    }
    return out;
  });
  for (const x of r) ok('swim: the strip names the E prompt beside the boat', x.mode === 'swim' && x.prompt === 'E board the boat' && x.shown, J(x));
}

if (on('helmcam')) {
  const r = await p.evaluate(() => {
    const T = __tw, P = T.player, B = T.boat, d = (a) => Math.atan2(Math.sin(a), Math.cos(a)) * 180 / Math.PI, out = {};
    P.setMode('helm'); B.position.set(0, 0, -400); B.heading = 0; T.advance(0.5);
    for (const v of [2.5, 4]) {
      B.speed = v; T.advance(3); T.keys.add('KeyA'); let mx = 0, rate = 0;
      for (let i = 1; i <= 90; i++) { const h0 = B.heading; T.advance(1 / 30); rate = Math.max(rate, Math.abs(d(B.heading - h0)) * 30); mx = Math.max(mx, Math.abs(d(T.cam.yaw - B.heading))); }
      T.keys.delete('KeyA'); T.advance(4); out['hard' + v] = { lagDeg: mx, turnDps: rate };
    }
    B.speed = 2.5; T.advance(3); T.keys.add('KeyA'); T.advance(0.25); T.keys.delete('KeyA'); let g = 0;
    for (let i = 0; i < 60; i++) { T.advance(1 / 30); g = Math.max(g, Math.abs(d(T.cam.yaw - B.heading))); }
    out.tapLagDeg = g;
    // sitting down at the helm with the view 90 degrees off her heading: the slow swing back behind her
    B.speed = 0; T.advance(2); P.setMode('crew'); T.advance(1); T.cam.reset(B.heading + Math.PI / 2, 0.3); T.advance(1 / 30); P.setMode('helm');
    T.advance(0.5); out.sitSwingDeg = Math.abs(d(T.cam.yaw - B.heading));
    return out;
  });
  ok('helmcam: a hard turn at 2.5 m/s trails by at most 14 degrees', r['hard2.5'].lagDeg <= 14, J(r['hard2.5']));
  ok('helmcam: a hard turn at 4 m/s trails by at most 14 degrees', r.hard4.lagDeg <= 14, J(r.hard4));
  ok('helmcam: a tap of the helm trails as before (3.5 to 6 degrees)', r.tapLagDeg >= 3.5 && r.tapLagDeg <= 6, `${r.tapLagDeg.toFixed(1)} deg (3.7 on main)`);
  ok('helmcam: sitting down, the view still swings back slowly (over 30 degrees left after 0.5 s)', r.sitSwingDeg > 30, `${r.sitSwingDeg.toFixed(1)} deg`);
}

if (on('nudge')) {
  const r = await p.evaluate(async () => {
    const T = __tw, P = T.player, B = T.boat, R = await import('./damage-rules.js'), out = {}, deg = (a) => a * 180 / Math.PI;
    const strike = (v) => { T.damage.debug.reset?.(); T.advance(7); const n = T.feel.count.nudge; T.damage.hit(R.groundHit(v, 'rock'), 'rock'); T.advance(1 / 30); return { n: T.feel.count.nudge - n, deg: deg(T.cam.jolt) }; };
    P.setMode('helm'); B.position.set(0, 0, -400); B.speed = 0; T.advance(2);
    out.soft = strike(2.2); T.advance(0.8); out.softLeft = deg(T.cam.jolt);
    out.hard = strike(6); T.advance(0.8); out.hardLeft = deg(T.cam.jolt);
    P.setMode('swim', { x: B.position.x + 8, z: B.position.z }); T.advance(1); out.swim = strike(4);
    return out;
  });
  ok('nudge: a hull strike jolts the helm view', r.soft.n === 1 && r.soft.deg > 0.2, J(r));
  ok('nudge: a harder strike jolts it more, under 1.5 degrees', r.hard.n === 1 && r.hard.deg > r.soft.deg && r.hard.deg < 1.5, `soft ${r.soft.deg.toFixed(2)} deg, hard ${r.hard.deg.toFixed(2)} deg`);
  ok('nudge: gone within 0.8 s', r.softLeft === 0 && r.hardLeft === 0, `${r.softLeft} ${r.hardLeft}`);
  ok('nudge: none while swimming', r.swim.n === 0, J(r.swim));
}

if (on('sounds')) {
  const r = await p.evaluate(async () => {
    const T = __tw, C = T.feel.count, out = {}; T.advance(1);
    const c0 = { ...C }; T.state.addMoney(25); T.advance(0.5); T.state.addMoney(-10); T.advance(0.5);
    out.coinsIn = C.coinsIn - c0.coinsIn; out.coinsOut = C.coinsOut - c0.coinsOut;
    T.freeze = false; const el = document.querySelector('.twj-toast');
    for (let i = 0; i < 100 && el.classList.contains('on'); i++) await new Promise((r) => setTimeout(r, 200));   // a toast from the start of the game ends first
    await new Promise((r) => setTimeout(r, 800)); const ch = C.chime;
    T.journal.toast('Feel test: a journal line.', 1); await new Promise((r) => setTimeout(r, 600)); T.freeze = true;
    out.chime = C.chime - ch; out.toastOn = document.querySelector('.twj-toast')?.classList.contains('on');
    return out;
  });
  ok('sounds: money in and out each clink once', r.coinsIn === 1 && r.coinsOut === 1, J(r));
  ok('sounds: a journal toast chimes as it shows', r.toastOn && r.chime === 1, J(r));
}

if (on('anchor')) {
  const r = await p.evaluate(() => {
    const T = __tw, P = T.player, B = T.boat, out = {};
    if (B.anchorState !== 'up') { B.setAnchor(false); T.advance(30); }
    P.setMode('helm'); B.speed = 0; T.advance(1); const n0 = T.feel.count.anchor;
    T.pressed.add('KeyX'); T.advance(1 / 30); out.drop = P.message; out.state0 = B.anchorState;
    let s = 0; while (B.anchorState === 'dropping' && s < 40) { T.advance(0.25); s++; }
    T.advance(0.1); out.state = B.anchorState; out.after = P.message; out.lines = T.feel.count.anchor - n0; out.secs = s * 0.25;
    return out;
  });
  ok('anchor: the drop is said, then the bite', r.state0 === 'dropping' && r.state === 'set' && r.lines === 1 && r.after === 'The anchor is holding.', J(r));
}

console.log(`console errors: ${errs.length}${errs.length ? '  ' + errs.slice(0, 3).join(' / ') : ''}`);
if (errs.length) fails++;
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exitCode = fails ? 1 : 0;
