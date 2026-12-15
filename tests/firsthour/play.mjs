// node --import ./tests/zone/on-index.mjs tests/firsthour/play.mjs [shots-dir]        (browser; one run takes 10 to 20 minutes here)
// A scripted play-through of the guided first hour, from New game to the first sale, played the way a player would:
// real clicks on New game, Set sail and "Show me the ropes", then only the keys and the mouse, chosen from what a player can
// see on screen (the wind arrow, the sail hint, the float, the prompt line). The game runs in its own fixed steps through
// window.__tw.advance with the drawing off, so a slow software renderer does not decide the timings; the drawing is turned on
// for one picture at the start of every step.
//   Two places are driven by aiming rather than by the keys alone: walking on land turns the camera toward where the player
//   is going (as a player does with the mouse), and coming alongside the jetty steers with the keys toward a point off the
//   berth (a simple helmsman, not a placement). If the helmsman cannot bring her in within DOCK_S game seconds, the run
//   says so (FAIL) and places her as tests/firsthour/steps.mjs does, so the sale can still be checked.
// Prints one line per step: what it asks for, game seconds and wall seconds it took, and writes record.json and a picture
// of every step (deviceScaleFactor 1) to the shots directory (default p3shots/firsthour/). TW_NO_SHOTS=1 skips the pictures;
// TW_REAL_BITE=1 waits for a real bite (see the rod step).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

const OUT = process.argv[2] || join(ROOT, 'p3shots/firsthour');
mkdirSync(OUT, { recursive: true });
const STEP_GAME_S = 600;   // game seconds a step may take before the run calls it stalled
const DOCK_S = 900;        // game seconds the helmsman has to bring her alongside the jetty
const h = await open('index.html', 'mute=1', { width: 1280, height: 720 });
const { page } = h, ev = h.ev;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; return cond; };
const waitFor = (fn, ms) => page.waitForFunction(fn, null, { timeout: ms, polling: 200 }).then(() => true, () => false);
const realClick = async (sel) => {
  const at = await ev((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)) }; }, sel);
  if (!at || !at.hit) return false;
  await page.mouse.click(at.x, at.y); return true;
};

// ---- what the player sees, and the game's clock ----
const look = () => ev(() => {
  const T = window.__tw, b = T.boat, f = T.firstHour, p = T.player;
  return { t: T.clock.t, step: f.step, hint: f.hint, msg: p.message, twa: b.twa, kn: Math.abs(b.speed) * 1.943844, pos: b.pointOfSail, trim: b.trimHint,
    heading: b.heading, x: b.position.x, z: b.position.z, anc: b.anchorState, mode: p.mode, tool: p.tool, fish: T.fishing?.state ?? null,
    prompt: p.prompt || '', depth: -T.world.groundAt(b.position.x, b.position.z), moored: !!T.docking.moored, paused: T.state.paused };
});
const tick = (s = 0.25) => ev((s) => { window.__tw.advance(s); }, s);
/** Runs the game until what a player watches changes (the fishing state, a run or jump in the fight), at most maxS seconds.
 *  It runs in short pieces so the page is never blocked for long (a page blocked for minutes here grew by gigabytes). */
async function watch(maxS) {
  let was = null;
  for (let done = 0; done < maxS; done += 0.3) {
    const r = await ev(({ was }) => {
      const T = window.__tw, F = T.fishing, look = () => (F ? F.state + (F.debug.fishRun ? ':run' : '') + (F.debug.tension > 0.85 ? ':hot' : '') : '');
      const w = was ?? look(), h = w.startsWith('fight') ? 1 / 30 : 0.1;   // a tenth of a second is quick enough to see the float go under
      for (let t = 0; t < 0.3 - 1e-6; t += h) { T.advance(h); if (look() !== w) return { was: w, changed: true }; }
      return { was: w, changed: false };
    }, { was });
    was = r.was;
    if (r.changed) return;
  }
}
const held = new Set();
async function keys(want) {   // hold exactly these keys
  for (const k of [...held]) if (!want.includes(k)) { await page.keyboard.up(k); held.delete(k); }
  for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
}
const press = async (k) => { await keys([]); await page.keyboard.press(k); await tick(0.1); };
/** Left button down on the game. A click that only captures the mouse (camera.js: it is not passed on) leaves the game's
 *  button up, so a player clicks again; here: up to three times. */
async function leftDown() {
  for (let i = 0; i < 3; i++) {
    await page.mouse.down();
    if (await ev(() => window.__tw.player.mouse.held)) return true;
    await page.mouse.up();
  }
  return false;
}

// ---- the record of every step ----
const rec = [];
let cur = null;
async function picture(name) {   // a picture is a record, not a check: on the shared machine a drawn frame can take minutes
  if (process.env.TW_NO_SHOTS) return;   // TW_NO_SHOTS=1: the timings only, much faster here
  await ev(() => { window.__tw.noRender = false; });
  try {
    await ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await page.screenshot({ path: join(OUT, name + '.png'), timeout: 300000 });
  } catch (e) { console.log(`  (no picture for ${name}: ${e.message.split('\n')[0]})`); if (cur) note('no picture: the frame took too long here'); }
  await ev(() => { window.__tw.noRender = true; });
}
async function enter(id) {
  const L = await look();
  cur = { n: rec.length + 1, id, hint: L.hint, said: L.msg, t0: L.t, w0: Date.now(), notes: [] };
  rec.push(cur);
  await picture(String(cur.n).padStart(2, '0') + '-' + id);
}
async function leave(L) { cur.gameS = +(L.t - cur.t0).toFixed(1); cur.wallS = +((Date.now() - cur.w0) / 1000).toFixed(1); cur.next = L.step; }
const note = (s) => { if (cur && !cur.notes.includes(s)) cur.notes.push(s); };
/** Plays until the guide leaves step `id`: policy(L) returns the keys to hold this tick (and may act). */
async function playStep(id, policy, maxS = STEP_GAME_S) {
  let L = await look();
  if (L.step !== id) { ok(`${id}: the guide is on this step`, false, `it is on ${L.step}`); return false; }
  await enter(id);
  let lastLog = L.t;
  while (L.step === id && L.t - cur.t0 < maxS) {
    const want = await policy(L);
    if (want === 'stop') break;
    if (want !== 'ran') { await keys(want || []); await tick(0.25); }   // 'ran': the policy ran the game itself
    L = await look();
    if (L.t - lastLog >= 60) { lastLog = L.t; console.log(`  ${id}: ${(L.t - cur.t0).toFixed(0)} game s, fishing ${L.fish}, ${L.kn.toFixed(1)} kn, wind ${L.twa.toFixed(2)}, (${L.x.toFixed(0)}, ${L.z.toFixed(0)})`); }
    if (L.msg && L.msg !== cur.said && !/^[A-Z][a-z]+( [A-Z][a-z]+)?: "/.test(L.msg)) note('game said: ' + L.msg);
  }
  await keys([]);
  await leave(L);
  return ok(`${id}: done in ${cur.gameS} game s (${cur.wallS} s here)`, L.step !== id, L.step === id ? `stalled; hint "${L.hint}"` : '');
}

// ---- a helmsman: which key turns her which way, found the way a player finds it (try it, watch the bow) ----
let LEFT_TURNS = null;   // the sign of the heading change while the left key is held
async function learnHelm() {
  const a = await look(); await keys(['KeyA']); await tick(1.0); const b = await look(); await keys([]);
  const d = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
  LEFT_TURNS = Math.sign(d) || 1;
}
/** The steering key that changes the heading by sign s. */
const turnKey = (s) => (s * LEFT_TURNS > 0 ? 'KeyA' : 'KeyD');
/** Keys that bring the wind to |twa| = target (rad) on the side it is on now, and trim the sail by the sail hint. */
function sailKeys(L, target, slack = 0.15) {
  const out = [], a = Math.abs(L.twa), side = Math.sign(L.twa) || 1;
  // bearing away moves the wind aft on the same side: heading change in the direction that grows |twa|
  if (a < target - slack) out.push(awayKey(side)); else if (a > target + slack) out.push(upKey(side));
  if (L.trim > 0) out.push('KeyW'); else if (L.trim < 0) out.push('KeyS');
  return out;
}
let AWAY = null;   // per side: the heading sign that grows |twa| (learned once from the first turn)
const awayKey = (side) => turnKey(AWAY * side);
const upKey = (side) => turnKey(-AWAY * side);
async function learnWind() {   // which way of turning brings the wind aft, read off the wind arrow while turning
  const a = await look(); await keys([turnKey(1)]); await tick(1.0); const b = await look(); await keys([]);
  const grow = Math.abs(b.twa) > Math.abs(a.twa);
  AWAY = (grow ? 1 : -1) * (Math.sign(a.twa) || 1);
}

try {
  // ---- New game ----
  await ev(() => { window.__tw.noRender = true; });   // the menus work without drawing; a software frame takes seconds here
  // No pointer lock in this run, as in a browser that refuses it (camera.js then turns at the screen edge). Locked, headless
  // Chromium sends a move with no button down after every press, and player.js rightly reads that as the button let go, so
  // no hold (the reel, the wind-up of a cast) would ever reach the game.
  await ev(() => { Element.prototype.requestPointerLock = function () { return Promise.reject(new Error('no pointer lock in this run')); }; });
  ok('New game takes a real click', await realClick('[data-act="new"]'));
  ok('the character maker opens', await waitFor(() => !!window.__tw.charLooks?.isOpen, 20000));
  await picture('00-character');
  ok('Set sail takes a real click', await realClick('.twk-panel [data-act="done"]'));
  ok('the guide is offered', await waitFor(() => window.__tw.firstHour.offering, 30000));
  await ev(() => { window.__tw.freeze = true; });   // from here the game runs only through advance()
  await picture('00-offer');
  ok('"Show me the ropes" takes a real click', await realClick('.twfh-offer [data-fh="guided"]'));
  await tick(0.5);
  const start = await look();
  console.log(`start: wind ${start.twa.toFixed(2)} rad off the bow, ${start.depth.toFixed(0)} m of water, at (${start.x.toFixed(0)}, ${start.z.toFixed(0)})`);

  // 1 steer: first find which key turns her which way and which way brings the wind aft (as a player tries the keys),
  // then bring the wind onto her side (a beam reach), the sail trimmed by the hint
  await playStep('steer', async (L) => { if (AWAY === null) { await learnHelm(); await learnWind(); return []; } return sailKeys(L, 1.6); });
  // 2 trim: hold the reach and trim by the hint until she makes 3 knots for 4 s
  await playStep('trim', (L) => sailKeys(L, 1.6));
  // 3 tack: speed on a reach first, then turn up steadily through the wind and settle on the other side
  let tackFrom = 0, turning = false;
  await playStep('tack', (L) => {
    const side = Math.sign(L.twa) || 1;
    if (!turning && L.kn >= 3) { turning = true; tackFrom = side; }
    if (!turning) return sailKeys(L, 1.6);
    if (side === tackFrom || Math.abs(L.twa) < 0.9) return [upKey(tackFrom)];
    return sailKeys(L, 1.6);
  });
  // 4 anchor: a player presses the key; if the game says it is too deep or too fast, the player acts on that
  let tries = 0;
  await playStep('anchor', async (L) => {
    if (L.anc !== 'up') return [];
    if (/too deep/i.test(L.msg || '')) note('too deep where the tack ended: sailed back toward the shallows');
    if (L.depth > 38) {   // a player heads for the pale water: steer toward the spawn (the beach of the Key)
      const want = Math.atan2(start.x - L.x, start.z - L.z), d = Math.atan2(Math.sin(want - L.heading), Math.cos(want - L.heading));
      return [...sailKeys(L, Math.abs(L.twa)).filter((k) => k === 'KeyW' || k === 'KeyS'), ...(Math.abs(d) > 0.15 ? [turnKey(Math.sign(d))] : [])];
    }
    if ((tries++ % 8) === 0) await press('KeyX');
    return [];
  });
  // The wait for a bite is shortened to 2.6 s with the fishing module's own test switch (fishing.debug.fastBite), because a
  // simulated second with the float out costs many seconds on the shared machine; a real bite comes after 2.6 to 60 s.
  // TW_REAL_BITE=1 waits for a real one. The striking and the fight are not changed.
  const fastBite = !process.env.TW_REAL_BITE;
  if (fastBite) await ev(() => { window.__tw.fishing.debug.fastBite = true; });
  // 5 rod
  await playStep('rod', async () => { await press('Digit2'); return []; });
  // 6 cast: hold the mouse and let go
  await playStep('cast', async () => { await page.mouse.move(640, 300); await leftDown(); await tick(0.7); await page.mouse.up(); return []; });
  // 7 catch: wait for the float to go under, strike, then hold to reel and let go while the fish runs, jumps or the line
  // is in the red; cast again if the line comes in empty
  let down = false, lastFish = '';
  const mouse = async (on) => { if (on !== down) { if (on) await leftDown(); else await page.mouse.up(); down = on; } };
  await playStep('catch', async (L) => {
    const F = await ev(() => { const f = window.__tw.fishing; return f ? { s: f.state, run: f.debug.fishRun, T: f.debug.tension, ev: (f.debug.events || []).slice(-1)[0] } : null; });
    if (!F) return [];
    if (F.s !== lastFish) { lastFish = F.s; console.log(`  catch: ${(L.t - cur.t0).toFixed(1)} s ${F.s}${F.ev ? ' (' + JSON.stringify(F.ev).slice(0, 80) + ')' : ''}`); }
    if (F.s === 'idle') { await mouse(false); await mouse(true); await tick(0.7); await mouse(false); return 'ran'; }
    if (F.s === 'bite') { await mouse(false); await mouse(true); await tick(0.1); return 'ran'; }   // a fresh click strikes
    if (F.s === 'fight') { await mouse(!(F.run || F.T > 0.85)); await watch(1.5); return 'ran'; }
    await mouse(false); await watch(15); return 'ran';
  }, 900);
  await mouse(false);
  if (fastBite) { rec[rec.length - 1].notes.push('the wait for a bite was shortened to 2.6 s (fastBite)'); await ev(() => { window.__tw.fishing.debug.fastBite = false; }); }
  // 8 weigh
  await playStep('weigh', async (L) => { if (L.tool === 'rod') await press('Digit2'); if (L.anc === 'set' || L.anc === 'dropping') await press('KeyX'); return []; });

  // 9 dock: sail to a point off the jetty's seaward end, then in along its face, slow, and E when the prompt shows
  // The home jetty's face with the deepest water at its outer end; we aim 4 m in from that end, 3.5 m off the face.
  const berth = await ev(() => { const W = window.__tw.world; let best = null;
    for (const b of window.__tw.docking.berths().filter((x) => x.id.startsWith('home:'))) {
      const at = (a, off) => -W.groundAt(b.ox + b.ax * a + b.nx * off, b.oz + b.az * a + b.nz * off);
      const out = at(b.a1 + 25, 6) >= at(b.a0 - 25, 6) ? 1 : -1, end = out > 0 ? b.a1 : b.a0, d = at(end - out * 4, 3.5);
      if (!best || d > best.d) best = { id: b.id, ox: b.ox, oz: b.oz, ax: b.ax, az: b.az, nx: b.nx, nz: b.nz, d, sea: end + out * 25, inner: end - out * 4 };
    }
    return best; });
  if (berth) console.log(`  dock: aiming for ${berth.id}, ${berth.d.toFixed(1)} m of water there`);
  let docked = false, phase = 0, mark = null, away = null;
  await playStep('dock', async (L) => {
    if (!berth) return 'stop';
    if (L.prompt && /throw the lines|moor/i.test(L.prompt)) { await press('KeyE'); return []; }
    // Stuck (under 3 m in 30 s, as on the sand off the beach): head 40 m toward the deepest water round her for 40 s, then try again.
    if (!mark || L.t - mark.t > 30) {
      if (mark && !away && Math.hypot(L.x - mark.x, L.z - mark.z) < 3) {
        const a = await ev(({ x, z }) => { const W = window.__tw.world; let best = 0, bd = -1e9;
          for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, d = -W.groundAt(x + Math.sin(a) * 25, z + Math.cos(a) * 25); if (d > bd) { bd = d; best = a; } }
          return best; }, { x: L.x, z: L.z });
        away = { x: L.x + Math.sin(a) * 40, z: L.z + Math.cos(a) * 40, until: L.t + 40 };
        note('stuck in the shallows: sailed off into deeper water');
      }
      mark = { t: L.t, x: L.x, z: L.z };
    }
    if (away && L.t > away.until) away = null;
    // First to a point 6 m off the face and 25 m past its seaward end, then in along the face.
    const a = phase === 0 ? berth.sea : berth.inner, off = phase === 0 ? 6 : 3.5;
    const tx = away ? away.x : berth.ox + berth.ax * a + berth.nx * off, tz = away ? away.z : berth.oz + berth.az * a + berth.nz * off;
    const dist = Math.hypot(tx - L.x, tz - L.z);
    if (!away && phase === 0 && dist < 10) phase = 1;
    const want = Math.atan2(tx - L.x, tz - L.z), d = Math.atan2(Math.sin(want - L.heading), Math.cos(want - L.heading));
    const out = Math.abs(d) > 0.12 ? [turnKey(Math.sign(d))] : [];
    if (Math.abs(L.twa) < 0.7) { note('the jetty lay upwind: beat toward it'); }
    const slow = !away && phase === 1 && dist < 25;
    if (slow) out.push(L.kn > 1.8 ? 'KeyS' : L.trim > 0 ? 'KeyW' : '');
    else if (L.trim > 0) out.push('KeyW'); else if (L.trim < 0) out.push('KeyS');
    return out.filter(Boolean);
  }, DOCK_S);
  docked = (await look()).step !== 'dock';
  if (!docked) {
    console.log('  the helmsman did not bring her in; placing her alongside as steps.mjs does, to go on to the sale');
    note('placed alongside by the test after the helmsman failed');
    await ev(async () => {
      const T = window.__tw, D = T.docking, DK = await import('./docking.js'), B = D.berths().find((b) => b.id === 'home:l');
      const H = DK.hullFor(T.state.g.yard ? T.state.g.yard.tier | 0 : 0), st = T.boat.debug.st;
      const place = (a) => { const th = Math.atan2(B.ax, B.az) + 0.1, d = H.bmax + 1.4, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
        T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.7; st.lee = 0; st.yawRate = 0; };
      let a = B.a1 - 1.5; place(a); T.advance(0.2);
      for (let k = 0; k < 40 && !D.candidate; k++) { a -= 0.5; place(a); T.advance(0.2); }
    });
    await press('KeyE'); await tick(1);
    const L = await look(); await leave(L);
    ok('dock: E moors her once she is alongside', L.step !== 'dock', L.hint);
  }

  // 10 sell: step ashore, walk to the stall (the camera turned toward it), E, then sell
  const stall = await ev(() => { const it = window.__tw.state.interactables.find((i) => i.id === 'market'); return it && { x: it.x, z: it.z }; });
  let opened = false, seated = false;
  await playStep('sell', async (L) => {
    const P = await ev(() => { const T = window.__tw; return { x: T.player.position.x, z: T.player.position.z, mode: T.player.mode, prompt: T.player.prompt || '', open: !!T.market.isOpen, yaw: T.cam.yaw }; });
    if (P.open) {
      if (!opened) { opened = true; await picture(String(cur.n).padStart(2, '0') + '-sell-market'); }
      await keys([]);
      if (!(await realClick('[data-act="confirm-all"]'))) await realClick('[data-act="sell-all"]') || await realClick('[data-act="sell-one"]');
      return [];
    }
    // As a player reading the prompt would: E only when it offers what we want. Beside the tiller E takes the helm, and E at
    // the helm of a moored boat casts her off (docking.js), so aboard we walk toward the stall until it reads "step ashore".
    if (P.mode === 'helm') { if (!seated) { seated = true; note(`at the helm after mooring, prompt "${P.prompt}"`); } return 'stop'; }
    if (/step ashore|market|stall|sell/i.test(P.prompt)) { await keys([]); await press('KeyE'); await tick(1.5); return []; }
    const dx = stall.x - P.x, dz = stall.z - P.z;
    await ev((y) => { window.__tw.cam.yaw = y; }, Math.atan2(dx, dz));   // player.js: forward is (sin yaw, cos yaw)
    return ['KeyW'];
  });
  ok('sell: the first sale is recorded', await ev(() => (window.__tw.state.g.stats.sold | 0) > 0));
  await picture(String(rec.length + 1).padStart(2, '0') + '-after-sale');
  ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
} catch (e) { ok('the run finished without an exception', false, e.message); }
finally {
  await keys([]).catch(() => {});
  await h.browser.close();
  writeFileSync(join(OUT, 'record.json'), JSON.stringify(rec, null, 1));
  console.log('\nstep      game s  wall s  asks for');
  for (const r of rec) console.log(`${String(r.n).padStart(2)} ${r.id.padEnd(7)} ${String(r.gameS ?? '-').padStart(6)}  ${String(r.wallS ?? '-').padStart(6)}  ${r.hint}${r.notes.length ? '   [' + r.notes.join('; ') + ']' : ''}`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
