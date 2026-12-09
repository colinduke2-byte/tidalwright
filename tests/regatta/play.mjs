// Regatta in the game (agent regatta): node --import ./tests/zone/on-index.mjs tests/regatta/play.mjs [--shots]
// The race board by the harbour office, a practice race on the Quay triangle sailed mark by mark (start, both marks, the
// finish, the result sheet, the best time and its ghost), a false start and recall, the regatta-day sequence and its
// flags, the pull's oars rule, the landing course's steward, the marks in water on the real home reef, the draw calls,
// and no console errors. Prints ok / FAIL rows and ALL PASS.
import { open } from '../zone/harness.mjs';
const SHOTS = process.argv.includes('--shots');
const T = await open('index-regatta.html', 'play=1');
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };
try {
  await T.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
  await T.page.waitForFunction(() => !!window.__tw.regatta, null, { timeout: 60000 });
  await T.ev(() => window.__tw.advance(1));
  // ── marks and lines in water on the real terrain (the home island's own reef included) ──
  const water = await T.ev(async () => {
    const RG = await import('./regatta.js'), W = __tw.world, out = [];
    for (const C of RG.COURSES) { const G = RG.courseGeo(C); for (const [nm, x, z] of [['start a', ...G.start.a], ['start b', ...G.start.b], ...G.marks.map((M) => [M.name, M.x, M.z, M.kind])]) out.push({ c: C.id, nm, d: -W.groundAt(x, z), land: nm === 'The marked beach' }); }
    return out;
  });
  const dry = water.filter((w) => !w.land && w.d < (w.c === 'pull' ? 3 : 5));
  ok(!dry.length, `every line end and mark lies in open water on the real terrain${dry.length ? ': ' + dry.map((w) => `${w.c} ${w.nm} ${w.d.toFixed(1)} m`).join(', ') : ` (shallowest ${Math.min(...water.filter((w) => !w.land).map((w) => w.d)).toFixed(1)} m)`}`);
  const beach = water.find((w) => w.land); ok(beach && -beach.d > 0.2 && -beach.d < 3, `the steward's beach is dry sand (${beach ? (-beach.d).toFixed(2) : '?'} m)`);

  // ── to Gullhaven: the board appears by the office ──
  await T.ev(() => { const x = -1365 - 0.436 * 260, z = -2814 - 0.9 * 260; __twTeleport(x, z, 'helm', null, 0); __tw.boat.position.set(x, 0, z); __tw.boat.heading = 0.45; });
  for (let i = 0; i < 40; i++) { await T.ev(() => window.__tw.advance(0.5)); if (await T.ev(() => !!__tw.regatta.boardSpot())) break; }
  const spot = await T.ev(() => __tw.regatta.boardSpot());
  ok(!!spot, `the race board stands by the harbour office${spot ? ` (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})` : ''}`);
  if (spot) {
    const lab = await T.ev((s) => { const it = __tw.state.nearestInteractable(s.x, s.z); return it ? it.label : null; }, spot);
    ok(lab && /race board/i.test(lab), `E at the board: "${lab}"`);
  }
  await T.ev(() => __tw.regatta.open());
  const board = await T.ev(() => ({ open: __tw.regatta.isOpen, paused: __tw.state.paused, text: document.querySelector('.twr-board')?.innerText || '' }));
  ok(board.open && board.paused && /Quay triangle/.test(board.text) && /Whalebone passage/.test(board.text) && /Practice run/.test(board.text), 'the board lists the five courses, pauses the game, offers practice runs');
  if (SHOTS) { await T.ev(() => { __tw.noRender = false; }); await T.shot('regatta-board'); await T.ev(() => { __tw.noRender = true; }); }
  await T.page.keyboard.press('Escape');
  const after = await T.ev(() => ({ open: __tw.regatta.isOpen, paused: __tw.state.paused, menu: !!__tw.menu.isOpen }));
  ok(!after.open && !after.paused && !after.menu, 'Escape closes the board without opening the pause menu');

  // ── a practice race on the Quay triangle ──
  const r = await T.ev(() => __tw.regatta.enter('triangle', { practice: true }));
  ok(r.ok, `entered: ${r.text}`);
  await T.ev(() => window.__tw.advance(0.5));
  let st = await T.ev(() => __tw.regatta.status());
  ok(st && st.phase !== 'waiting' && st.clock < 0 && st.clock > -61, `within ${400} m of the line the practice sequence runs (gun in ${st ? (-st.clock).toFixed(1) : '?'} s)`);
  const ghosts = st ? st.ghosts : [];
  ok(ghosts.length >= 3, `ghost boats line up: ${ghosts.join(', ')}`);
  const hud = await T.ev(() => document.querySelector('.twr-hud')?.innerText || '');
  ok(/Gun in/.test(hud) && /Quay triangle/.test(hud), `the race display: "${hud.replace(/\s+/g, ' ').slice(0, 90)}"`);
  // drive the boat mark by mark (the tracker reads the boat's position each frame)
  const lapPts = await T.ev(async () => {
    const RG = await import('./regatta.js'), G = RG.courseGeo(RG.COURSE_BY.triangle), P = [];
    P.push([G.start.mid[0] - G.start.n[0] * 40, G.start.mid[1] - G.start.n[1] * 40]);
    P.push([G.start.mid[0] + G.start.n[0] * 30, G.start.mid[1] + G.start.n[1] * 30]);
    for (const M of G.marks) { const sd = M.side === 'port' ? 1 : -1, ri = [-M.ui[1] * sd, M.ui[0] * sd], ro = [-M.uo[1] * sd, M.uo[0] * sd];
      P.push([M.x + ri[0] * 30 - M.ui[0] * 15, M.z + ri[1] * 30 - M.ui[1] * 15], [M.x + M.ray[0] * 30, M.z + M.ray[1] * 30], [M.x + ro[0] * 30 + M.uo[0] * 15, M.z + ro[1] * 30 + M.uo[1] * 15]); }
    P.push([G.finish.mid[0] - G.finish.n[0] * 40, G.finish.mid[1] - G.finish.n[1] * 40]);
    return P;
  });
  const drive = async (pts, step = 15) => T.ev(([pts, step]) => {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step)), h = Math.atan2(bx - ax, bz - az);
      for (let k = 1; k <= n; k++) { __tw.boat.position.set(ax + (bx - ax) * k / n, 0, az + (bz - az) * k / n); __tw.boat.heading = h; __tw.boat.speed = 0; __tw.advance(1 / 30); const s = __tw.regatta.status(); if (s) out.push(s.next + ':' + s.phase + ':' + (s.crossed ? 1 : 0)); }
    }
    return [...new Set(out)];
  }, [pts, step]);
  // wait behind the line for the gun
  await T.ev((p) => { __tw.boat.position.set(p[0], 0, p[1]); __tw.boat.speed = 0; }, lapPts[0]);
  for (let i = 0; i < 70 && (await T.ev(() => __tw.regatta.status().clock)) < 0.2; i++) await T.ev((p) => { __tw.boat.position.set(p[0], 0, p[1]); __tw.boat.speed = 0; __tw.advance(1); }, lapPts[0]);
  st = await T.ev(() => __tw.regatta.status());
  ok(st.phase === 'racing' && !st.ocs, `the gun: racing, a clean start (watch ${st.clock.toFixed(1)} s)`);
  const seen = await drive(lapPts);
  st = await T.ev(() => __tw.regatta.status());
  ok(st && st.phase === 'done', `sailed the lap: ${seen.join(' > ')}`);
  const res = await T.ev(() => ({ sheet: document.querySelector('.twr-sheet')?.innerText || '', best: __tw.regatta.data().best.triangle }));
  ok(/results/i.test(res.sheet) && /Denzil/.test(res.sheet) && /Corrected/.test(res.sheet), `the result sheet: ${res.sheet.replace(/\s+/g, ' ').slice(0, 160)}`);
  ok(res.best && res.best.t > 0 && res.best.track && res.best.track.d.length > 9, `best time saved with its track (${res.best ? res.best.t : '?'} s, ${res.best && res.best.track ? res.best.track.d.length / 3 : 0} points)`);
  if (SHOTS) { await T.ev(() => { __tw.noRender = false; }); await T.shot('regatta-sheet'); await T.ev(() => { __tw.noRender = true; }); }
  // the saved best sails as a ghost next time
  await T.ev(() => { __tw.regatta.retire(); });
  const r2 = await T.ev(() => { const r = __tw.regatta.enter('triangle', { practice: true }); return { r, g: __tw.regatta.race.ghosts.map((g) => g.name) }; });
  ok(r2.g.includes('Your best'), `your best run joins the ghosts: ${r2.g.join(', ')}`);

  // ── false start: over the line at the gun, X flag, go back, start ──
  await T.ev(() => { __tw.regatta.race.tr.clock = -0.5; });
  const ahead = await T.ev(async () => { const RG = await import('./regatta.js'), G = RG.courseGeo(RG.COURSE_BY.triangle); return [G.start.mid[0] + G.start.n[0] * 25, G.start.mid[1] + G.start.n[1] * 25]; });
  await T.ev((p) => { __tw.boat.position.set(p[0], 0, p[1]); __tw.boat.speed = 0; __tw.advance(1 / 30); __tw.boat.position.set(p[0], 0, p[1]); __tw.advance(1); }, ahead);
  st = await T.ev(() => __tw.regatta.status());
  const xflag = await T.ev(() => { const f = __tw.regatta.group.getObjectByName('regatta-flags'), m = new (__tw.scene.matrix.constructor)(); f.getMatrixAt(4, m); return m.elements[0] > 0.5; });
  ok(st.ocs && xflag, 'over the line at the gun: the X flag goes up on the committee boat');
  const back = await drive([ahead, lapPts[0], lapPts[1]]);
  st = await T.ev(() => __tw.regatta.status());
  ok(!st.ocs && st.crossed, `back behind the line and out again: started (${back.slice(-2).join(' > ')})`);
  await T.ev(() => __tw.regatta.retire());

  // ── regatta day: the full sequence and its flags ──
  await T.ev(() => { __tw.state.g.day = 13; __tw.state.g.time = 9.9 / 24 * 1200; });
  const rd = await T.ev(() => __tw.regatta.enter('triangle'));
  await T.ev((p) => { __tw.boat.position.set(p[0], 0, p[1]); __tw.advance(0.2); }, lapPts[0]);
  st = await T.ev(() => __tw.regatta.status());
  ok(rd.ok && !st.practice && (st.phase === 'waiting' || st.clock <= -299), `regatta day: entered for real (${rd.text}), waiting for ${'10:00'} or the five-minute gun`);
  await T.ev(() => { __tw.state.g.time = 10.01 / 24 * 1200; __tw.advance(0.5); });
  const flags = async () => T.ev(() => { const f = __tw.regatta.group.getObjectByName('regatta-flags'), m = new (__tw.scene.matrix.constructor)(), on = []; for (let i = 0; i < 6; i++) { f.getMatrixAt(i, m); on.push(m.elements[0] > 0.1 ? 1 : 0); } return on.join(''); });
  st = await T.ev(() => __tw.regatta.status());
  const f5 = await flags();
  ok(st.clock < -299 + 1 && f5.startsWith('11'), `5:00: class flag up (watch ${st.clock.toFixed(1)}, flags ${f5})`);
  await T.ev(() => { __tw.regatta.race.tr.clock = -200; __tw.advance(0.5); }); const f4 = await flags();
  await T.ev(() => { __tw.regatta.race.tr.clock = -30; __tw.advance(0.5); }); const f1 = await flags();
  ok(f4.startsWith('1111') && f1.startsWith('11') && f1[2] === '0', `4:00 P flag up (${f4}), 1:00 P flag down (${f1})`);
  await T.ev(() => __tw.regatta.retire());

  // ── the pull is rowed ──
  const pull = await T.ev(() => { const r = __tw.regatta.enter('pull', { practice: true }); return { r, has: !!__tw.boat.oars }; });
  ok(pull.r.ok === pull.has, `the pull needs oars: ${pull.r.text}`);
  await T.ev(() => __tw.regatta.retire());
  // ── the landing course: the steward and the coconut ──
  await T.ev(() => __tw.regatta.enter('coconut', { practice: true }));
  for (let i = 0; i < 20 && !(await T.ev(() => !!__tw.regatta.group.getObjectByName('regatta-steward'))); i++) await T.ev(() => __tw.advance(0.2));
  ok(await T.ev(() => !!__tw.regatta.group.getObjectByName('regatta-steward')), 'the beach steward stands on the landing for the Coconut landing');
  const coco = await T.ev(() => { const R = __tw.regatta.race; R.tr.crossed = true; R.tr.next = 1; const M = R.C._geo.marks[1]; __tw.advance(0.1); const it = __tw.state.nearestInteractable(M.x + 1, M.z); const before = (__tw.state.g.cook?.pantry?.coconut) | 0; if (it) it.use(); return { label: it && it.label, next: R.tr.next, got: ((__tw.state.g.cook?.pantry?.coconut) | 0) - before }; });
  ok(/coconut/.test(coco.label || '') && coco.next === 2 && coco.got === 1, `E by the steward: "${coco.label}", a coconut in the pantry, on to the finish`);
  // ── draw calls and triangles of the race set ──
  const draw = await T.ev(() => { let calls = 0, tris = 0; __tw.regatta.group.traverseVisible((o) => { if (o.isMesh) { calls++; const g = o.geometry, n = g.index ? g.index.count / 3 : g.attributes.position.count / 3; tris += n * (o.isInstancedMesh ? o.count : 1); } }); return { calls, tris }; });
  ok(draw.calls <= 16 && draw.tris < 40000, `the race set costs ${draw.calls} draw calls and ${draw.tris} triangles`);
  await T.ev(() => __tw.regatta.retire());
  ok(await T.ev(() => !__tw.regatta.group.visible), 'retiring takes the marks down');
  ok(T.errors.length === 0, T.errors.length ? 'console errors:\n' + T.errors.join('\n') : 'no console errors');
} finally { await T.close(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
