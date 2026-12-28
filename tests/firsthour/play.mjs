// node --import ./tests/zone/on-index.mjs tests/firsthour/play.mjs [shots-dir]        (browser; one run takes 10 to 20 minutes here)
// A scripted play-through of the guided first hour, from New game to the first sale, played the way a player would:
// real clicks on New game, Set sail and "Show me the ropes", then only the keys and the mouse, chosen from what a player can
// see on screen (the wind arrow, the sail hint, the float, the prompt line). The game runs in its own fixed steps through
// window.__tw.advance with the drawing off, so a slow software renderer does not decide the timings; the drawing is turned on
// for one picture at the start of every step.
//   Two places are driven by aiming rather than by the keys alone: walking on land turns the camera toward where the player
//   is going (as a player does with the mouse), and coming alongside the jetty steers with the keys by the jetty's face
//   (a simple helmsman, not a placement: run in along the face, round up through the wind to stop beside it). If the helmsman cannot bring her in within DOCK_S game seconds, the run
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
const EVENT_WORDS = /in trouble|Fishing spot|contest|Talk on the dock|waterspout|big wave|steep crest|surface is boiling|frenzy/i;
let lastToast = ''; const toastLog = [];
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
    const tq = await ev(() => window.__tw.journal.pendingToasts().join(' | '));   // toasts (a boat in trouble, a fishing spot, a contest) as well as the line at the top
    if (tq && tq !== lastToast) { lastToast = tq; console.log(`  toast: ${tq.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120)}`); toastLog.push(tq); }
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
  // 8 dive (added to the guide after this run was written): stand up from the tiller, jump over the side, dive. The guide's own
  // words for each place are followed: a prompt that asks for a key that does nothing where the player is fails here.
  const words = async (re, what) => { await tick(0.1); const h2 = (await look()).hint; ok(`the guide says what works ${what}`, re.test(h2), h2); };
  if ((await look()).tool === 'rod') await press('Digit1');
  await playStep('dive', async (L) => {
    if (L.mode === 'helm') { await words(/stand up/, 'at the tiller'); await press('KeyE'); await tick(1); return []; }
    if (L.mode === 'crew') { await words(/over the side/, 'on deck'); await press('Space'); await tick(2.5); return []; }
    if (L.mode === 'swim') await words(/KeyC|C to dive/, 'in the water');
    return ['KeyC'];
  }, 60);
  // 9 weigh: back aboard first (the anchor is worked from the helm)
  const toBoat = () => ev(() => { const T = window.__tw, c = T.cam, b = T.boat.position, p = T.player.position, y = Math.atan2(b.x - p.x, b.z - p.z); c.turn(Math.atan2(Math.sin(c.yaw - y), Math.cos(c.yaw - y)), 0); });
  await playStep('weigh', async (L) => {
    if (L.mode === 'dive') { if (!cur.w) { cur.w = 1; await words(/climb aboard/, 'under water'); } return ['Space']; }
    if (L.mode === 'swim') { if (/board/i.test(L.prompt)) { await press('KeyE'); await tick(2); return []; } await toBoat(); return ['KeyW']; }
    if (L.mode === 'crew') { if (/take the helm/i.test(L.prompt)) { await press('KeyE'); await tick(1); return []; } await words(/tiller/, 'back on deck'); await toBoat(); return ['KeyS']; }
    if (L.anc === 'set' || L.anc === 'dropping') await press('KeyX');
    return [];
  }, 120);

  // 9 dock, as the guide now says (firsthour.js): sail close, take the sail off her and row in. Under sail in the new game's
  // wind (onshore at the home jetty's west face) a let-out sail still drives her at 4 to 7 knots and she bumped (until
  // wip/p10-firsthour2), so the helmsman sails to a point 20 m off the face, rounds up head to wind with the sail eased until
  // she is slow enough to ship the oars (O), rows in square to the face, turns along it 7 m off and comes alongside at under
  // a knot and a half, then presses E as soon as the prompt offers to throw the lines. The face is the longest one of the
  // home jetty; the place along it is where it stands in about 3 m of water.
  const berth = await ev(() => { const W = window.__tw.world; let best = null;
    for (const b of window.__tw.docking.berths().filter((x) => x.id.startsWith('home:'))) {
      const at = (a, off) => -W.groundAt(b.ox + b.ax * a + b.nx * off, b.oz + b.az * a + b.nz * off);
      const out = at(b.a1 + 25, 6) >= at(b.a0 - 25, 6) ? 1 : -1, len = b.a1 - b.a0;   // out: the way along the face to open water
      if (!best || len > best.len) best = { id: b.id, ox: b.ox, oz: b.oz, ax: b.ax, az: b.az, nx: b.nx, nz: b.nz, out, end: out > 0 ? b.a1 : b.a0, len };
    }
    return best; });
  if (berth) console.log(`  dock: aiming for ${berth.id}, a face of ${berth.len.toFixed(1)} m`);
  let docked = false;
  const dockPolicy = (() => {
    const B = berth, out = B.out, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), hOf = (vx, vz) => Math.atan2(vx, vz);
    const P = (a, off) => ({ x: B.ox + B.ax * a + B.nx * off, z: B.oz + B.az * a + B.nz * off });   // a along the face, off out from it
    const along = (L) => (L.x - B.ox) * B.ax + (L.z - B.oz) * B.az, offOf = (L) => (L.x - B.ox) * B.nx + (L.z - B.oz) * B.nz;
    const aIn = B.end - out * 5;                                  // where along the face she comes in (5 m in from the seaward end)
    const hIn = hOf(-B.nx, -B.nz), hHome = hOf(-B.ax * out, -B.az * out);   // square to the face; along it toward the shore
    const toFace = Math.sign(Math.sin(hIn - hHome)) || 1;
    const windFrom = (L) => wrap(L.twa + L.heading);              // ocean.js: twa = wind.dir + PI - heading, wind.dir the way it blows
    const steer = (L, want, dead = 0.08) => { const d = wrap(want - L.heading); return Math.abs(d) > dead ? [turnKey(Math.sign(d))] : []; };
    const trim = (L) => (L.trim > 0 ? ['KeyW'] : L.trim < 0 ? ['KeyS'] : []);
    let tack = 0;
    const toward = (L, p) => {   // the heading for a point; too close to the wind, as close as she sails on the better tack
      let want = hOf(p.x - L.x, p.z - L.z); const off = wrap(want - windFrom(L));
      if (Math.abs(off) < 1.0) { if (!tack || Math.abs(off) > 0.6) tack = Math.sign(off) || 1; want = windFrom(L) + tack; } else tack = 0;
      return want;
    };
    let ph = 'sail', tO = -99;
    return async (L) => {
      if (/throw the lines/i.test(L.prompt)) { await press('KeyE'); return []; }
      const o = offOf(L), oars = await ev(() => !!(window.__tw.boat.oars && window.__tw.boat.oars.out));
      if (oars && ph !== 'row' && ph !== 'along') ph = 'row';
      if (ph === 'sail') {   // under sail to 20 m off the face
        const p = P(aIn, 20);
        if (Math.hypot(p.x - L.x, p.z - L.z) < 8) ph = 'slow';
        return [...steer(L, toward(L, p)), ...trim(L)];
      }
      if (ph === 'slow') {   // head to wind, the sail eased, until she is slow enough for the oars; then O
        if (L.kn < 3.5 && L.t - tO > 3) { tO = L.t; await press('KeyO'); return []; }
        return [...steer(L, windFrom(L), 0.15), 'KeyS'];
      }
      if (ph === 'row') {   // square to the face; turn in place first, then row
        if (o < 7) ph = 'along';
        const k = steer(L, hIn, 0.15);
        if (!k.length && L.kn < 2) k.push('KeyW');
        return k;
      }
      // along the face toward the shore, closing to 2.6 m off it, slowly
      const lat = Math.max(-0.35, Math.min(0.35, 0.3 * (o - 2.6)));
      const k = steer(L, hHome + toFace * lat, 0.15);
      if (L.kn < 1.2 && Math.abs(wrap(hHome + toFace * lat - L.heading)) < 0.6) k.push('KeyW');
      if ((along(L) - aIn) * out < -14) note('rowed past the berth without the prompt');
      return k;
    };
  })();
  await playStep('dock', async (L) => (berth ? dockPolicy(L) : 'stop'), DOCK_S);
  docked = (await look()).step !== 'dock';
  { const r = rec.find((x) => x.id === 'dock'), bumps = (r ? r.notes : []).filter((n) => /hit the|ran aground|keel touched|scraped/i.test(n));
    ok('dock: alongside with no bump (no "hit the dock", no grounding)', docked && bumps.length === 0, bumps.join(' | ')); }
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

  // 10 sell: step ashore, walk to the stall (the camera turned toward where she is going, with the mouse's own camera.turn), E,
  // then sell. Ashore she walks up the east half of the jetty, past the crates and the red barrel along its west edge
  // (world.js addDock; until wip/p10-firsthour2 they closed the walkway), then up the beach to the stall. Stuck for 1.5 s,
  // she sidesteps for a moment, as a player walks round a thing in the way.
  const stall = await ev(() => { const it = window.__tw.state.interactables.find((i) => i.id === 'market'); return it && { x: it.x, z: it.z }; });
  const D = await ev(() => window.__tw.world.dock);
  const path = [{ x: D.x + 0.45, z: D.zroot - 6 }, { x: D.x + 0.45, z: D.zroot + 1.5 }, stall];
  let below = false, opened = false, seated = false, saw = null, wp = 0, mark = null, side = 0, sideT = 0;
  const face = (y) => ev((y) => { const c = window.__tw.cam; c.turn(Math.atan2(Math.sin(c.yaw - y), Math.cos(c.yaw - y)), 0); }, y);
  await playStep('sell', async (L) => {
    const P = await ev(() => { const T = window.__tw; return { x: T.player.position.x, z: T.player.position.z, mode: T.player.mode, prompt: T.player.prompt || '', open: !!T.market.isOpen, yaw: T.cam.yaw }; });
    if (P.mode + ' ' + P.prompt !== saw) { saw = P.mode + ' ' + P.prompt; console.log(`  sell: ${(L.t - cur.t0).toFixed(1)} s ${P.mode}, prompt "${P.prompt}" at (${P.x.toFixed(1)}, ${P.z.toFixed(1)})`); }
    if (P.open) {
      if (!opened) { opened = true; await picture(String(cur.n).padStart(2, '0') + '-sell-market'); }
      await keys([]);
      if (!(await realClick('[data-act="confirm-all"]'))) await realClick('[data-act="sell-all"]') || await realClick('[data-act="sell-one"]');
      return [];
    }
    // As a player reading the prompt would: E only when it offers what we want. Beside the tiller E takes the helm, and E at
    // the helm of a moored boat casts her off (docking.js), so aboard we walk toward the stall until it reads "step ashore".
    if (P.mode === 'helm') { if (!seated) { seated = true; note(`at the helm after mooring, prompt "${P.prompt}"`); } return 'stop'; }
    if (await ev(() => window.__tw.player.indoors)) {   // E caught the companionway: the guide says how to get out again
      if (!below) { below = true; note('went below by mistake'); await words(/go up on deck/, 'below deck'); }
      if (/go up on deck/.test(P.prompt)) { await press('KeyE'); await tick(2); return []; }
      return ['KeyS'];
    }
    if (/step ashore|market|stall|sell/i.test(P.prompt)) { await keys([]); await press('KeyE'); await tick(1.5); return []; }
    if (P.mode !== 'walk') { await face(Math.atan2(stall.x - P.x, stall.z - P.z)); return ['KeyW']; }   // aboard: toward the shore
    while (wp < path.length - 1 && Math.hypot(path[wp].x - P.x, path[wp].z - P.z) < 0.9) wp++;
    if (!mark || L.t - mark.t > 1.5) {
      if (mark && Math.hypot(P.x - mark.x, P.z - mark.z) < 0.3) { side = side >= 0 ? -1 : 1; sideT = L.t + 1.2; note('walked round something in the way'); }
      mark = { t: L.t, x: P.x, z: P.z };
    }
    await face(Math.atan2(path[wp].x - P.x, path[wp].z - P.z) + (L.t < sideT ? side * Math.PI / 2 : 0));   // camera.js: forward is (sin yaw, cos yaw)
    return ['KeyW'];
  });
  ok('sell: the first sale is recorded', await ev(() => (window.__tw.state.g.stats.sold | 0) > 0));
  await picture(String(rec.length + 1).padStart(2, '0') + '-after-sale');
  const HELD = await ev(async () => { const m = await import('./hour-flag.js'); return { held: { ...m.held }, rescue: window.__tw.people?.rescues?.incident?.ref ?? null }; });
  console.log(`held while guided: ${JSON.stringify(HELD.held)}`);
  ok('no boat in trouble, encounter, event announcement or contest during the guided hour', !HELD.rescue && !toastLog.some((t) => EVENT_WORDS.test(t)) && !rec.some((r) => r.notes.some((x) => EVENT_WORDS.test(x))), `${HELD.rescue || ''} ${toastLog.filter((t) => /in trouble|Fishing spot|contest|waterspout/i.test(t)).slice(0, 2).join(' | ')}`);
  ok('the shallow-water warning came at most once per step', rec.every((r) => r.notes.filter((x) => /The water is shallow/.test(x)).length <= 1), rec.filter((r) => r.notes.filter((x) => /The water is shallow/.test(x)).length > 1).map((r) => r.id).join());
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
