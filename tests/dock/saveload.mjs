// Docking, save and load (browser): a moored boat is saved, loaded and is moored again where she lay; a save from
// before docking loads unmoored; a new game is unmoored; a save made at the Gullhaven quay loads on a fresh page, where
// the town does not exist yet, and she is held until her berth is known.
//   node --import ./tests/zone/on-index.mjs tests/dock/saveload.mjs
import { open } from '../zone/harness.mjs';
const h = await open(process.env.PAGE || 'index.html', 'play=1', {});
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const KEY = 'tidewright.save.v1';
// moor(bid): bring the boat alongside berth bid and press E. Defined in the page so both page loads can use it.
const defs = () => {
  window.__moorAt = async (bid, tier = 0) => {
    const T = window.__tw, D = T.docking, DK = await import('./docking.js');
    if (tier) { T.yard.preview({ tier, owned: [0, tier] }); T.advance(0.1); }
    const B = D.berths().find((b) => b.id === bid), H = DK.hullFor(tier), st = T.boat.debug.st;
    let a = B.a1 - 1.5;
    const place = () => { const th = Math.atan2(B.ax, B.az) + 0.08, d = H.bmax + 1.2, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
      T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.5; st.lee = 0; st.yawRate = 0; };
    place(); T.player.setMode('helm'); T.advance(0.2);
    for (let k = 0; k < 40 && !D.candidate; k++) { a -= 0.5; place(); T.advance(0.2); }
    T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(20);
    return D.moored;
  };
  window.__snap = () => { const T = window.__tw, p = T.boat.position, I = T.docking.info(); return { moored: T.docking.moored, berth: I.berth, x: p.x, z: p.z, h: T.boat.heading, mode: T.player.mode, dock: T.state.g.dock, hoist: T.boat.hoist, lines: (I.lines || []).length, minGap: I.minGap, clear: T.docking.clearance(), status: T.boat.status }; };
};
await h.ev(defs);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// 1. the home jetty: moor, save, sail away, load
const A = await h.ev(async (KEY) => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  T.advance(0.5);
  const o = { before: T.state.g.dock };
  o.moored = await window.__moorAt('home:l'); o.s0 = window.__snap();
  o.saved = T.state.save(); o.raw = JSON.parse(localStorage.getItem(KEY));
  // cast off and go somewhere else, without saving
  T.docking.castOff(); T.advance(5); T.boat.position.set(o.s0.x - 80, 0, o.s0.z - 60); T.advance(1); o.away = window.__snap();
  // load, as the menu's Continue does
  o.loaded = T.state.load(); T.menu.onContinue(); T.advance(1 / 30); o.s1 = window.__snap(); T.advance(10); o.s2 = window.__snap();
  // an old save: no dock field at all
  const old = JSON.parse(localStorage.getItem(KEY)); delete old.dock; localStorage.setItem(KEY, JSON.stringify(old));
  T.state.load(); T.menu.onContinue(); T.advance(3); o.old = window.__snap();
  // a save whose berth does not exist any more, and one with rubbish in it
  for (const [k, d] of [['gone', { id: 'nowhere:l', side: 1, face: 1, a: 3 }], ['bad', { id: 7, side: 'x' }], ['far', { id: 'home:r', side: 1, face: 1, a: 25 }]]) {
    const s = JSON.parse(localStorage.getItem(KEY)); s.dock = d; if (k === 'far') { s.world.boat.x += 300; } localStorage.setItem(KEY, JSON.stringify(s));
    T.state.load(); T.menu.onContinue(); T.advance(k === 'gone' ? 45 : 3); o[k] = window.__snap(); o[k].kn = T.boat.speed;
  }
  // a new game
  await window.__moorAt('home:l'); o.again = T.docking.moored; T.state.newGame(); T.menu.onNewGame(); document.querySelector('.twk [data-act="done"]')?.click(); T.advance(2);   // the sailor maker (char-ui.js) pauses play until Set sail
  o.fresh = window.__snap();
  return o;
}, KEY);
ok('a game starts with state.g.dock = null', A.before === null);
ok('moored at the Driftwood Key jetty', A.moored && A.s0.berth === 'home:l' && A.s0.lines >= 3, JSON.stringify(A.s0.dock));
ok('the save holds the mooring and the boat', A.saved && A.raw.dock && A.raw.dock.id === 'home:l' && Number.isFinite(A.raw.dock.a) && Math.abs(A.raw.world.boat.x - A.s0.x) < 1e-6, JSON.stringify(A.raw.dock));
ok('cast off and sailed away without saving', !A.away.moored && A.away.dock === null && dist(A.away, A.s0) > 50);
ok('loaded: made fast again at once, where she lay', A.loaded && A.s2.moored && A.s2.berth === 'home:l' && dist(A.s1, A.s0) < 0.05 && dist(A.s2, A.s0) < 0.3 && Math.abs(A.s2.h - A.s0.h) < 0.05 && A.s2.clear > 0,
  `moved ${dist(A.s1, A.s0).toFixed(3)} m on the first step, ${dist(A.s2, A.s0).toFixed(3)} m after 10 s; clearance ${A.s2.clear.toFixed(3)} m; status "${A.s2.status}"`);
ok('loaded: sails furled, and you are stood up on deck so E at the helm stays free for casting off', A.s2.hoist < 0.05 && A.s2.mode === 'crew', `hoist ${A.s2.hoist.toFixed(2)}, ${A.s2.mode}`);
ok('a save from before docking loads unmoored', !A.old.moored && A.old.dock === null && A.old.status !== 'Moored');
ok('a save whose berth is gone: the lines are let go after the wait', !A.gone.moored && A.gone.dock === null, `dock ${JSON.stringify(A.gone.dock)}`);
ok('a save with rubbish in the dock field loads unmoored', !A.bad.moored);
ok('a save whose boat is nowhere near its berth loads unmoored', !A.far.moored && A.far.dock === null);
ok('a new game is unmoored', A.again && !A.fresh.moored && A.fresh.dock === null && A.fresh.lines === 0);

// 2. the quay, on a fresh page: the town is not laid out when the save is loaded
const Bq = await h.ev(async () => {
  const T = window.__tw, L = T.town.layout || T.town.computeLayout(), q = L.quay;
  T.boat.position.set(q.moor.x + 12, 0, q.moor.z + 14); T.player.setMode('helm');
  for (let s = 0; s < 80 && !T.town.built; s += 0.5) T.advance(0.5);
  const o = { moored: await window.__moorAt('gull:r', 1) }; o.s0 = window.__snap();
  T.yard.preview(null); T.advance(0.2);                       // back to her own boat (the sloop) at the same berth
  o.sloop = window.__snap(); T.advance(15); o.sloop2 = window.__snap(); o.saved = T.state.save();
  return o;
});
ok('moored at the Gullhaven quay', Bq.moored && Bq.s0.berth === 'gull:r', JSON.stringify(Bq.s0.dock));
ok('another boat brought out at the berth gets her own lines and fenders', Bq.sloop2.moored && Bq.sloop2.clear > 0 && Bq.saved, `clearance ${Bq.sloop2.clear.toFixed(3)} m`);
// the page autosaves once a minute of play, and the harness page starts playing: keep the quay save and put it back
const kept = await h.ev((KEY) => localStorage.getItem(KEY), KEY);
await h.page.reload();
await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await h.ev(defs);
const C = await h.ev(async ([KEY, kept]) => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.setItem(KEY, kept);
  const o = { has: T.state.hasSave(), layout0: !!T.town.layout };
  o.loaded = T.state.load(); T.menu.onContinue(); T.advance(1 / 30); o.s0 = window.__snap(); o.pending = !!T.docking.debug.pending;
  const p0 = { x: T.boat.position.x, z: T.boat.position.z };
  let t = 0; for (; t < 60 && T.docking.info().phase !== 'fast'; t += 0.5) T.advance(0.5);   // (moored reads true while she is held: wait for her lines)
  o.wait = t; o.s1 = window.__snap(); o.drift = Math.hypot(o.s1.x - p0.x, o.s1.z - p0.z);
  T.advance(20); o.s2 = window.__snap(); o.drift2 = Math.hypot(o.s2.x - p0.x, o.s2.z - p0.z);
  return o;
}, [KEY, kept]);
ok('fresh page: the save is there and loads', C.has && C.loaded, `town laid out before the load: ${C.layout0}`);
ok('fresh page: she reads moored at her berth from the first frame after Continue', C.s0.moored && C.s0.berth === 'gull:r' && C.s0.status === 'Moored', JSON.stringify({ moored: C.s0.moored, berth: C.s0.berth, status: C.s0.status, pending: C.pending }));
ok('fresh page: she is held until her berth is known, then made fast', C.s1.moored && C.s1.berth === 'gull:r' && C.drift < 0.3, `waited ${C.wait} s, moved ${C.drift.toFixed(3)} m meanwhile`);
ok('fresh page: 20 s later she lies at her berth, clear of the quay', C.s2.moored && C.drift2 < 0.5 && C.s2.clear > 0 && C.s2.hoist < 0.05, `moved ${C.drift2.toFixed(3)} m, clearance ${C.s2.clear.toFixed(3)} m`);
console.log(`errors: ${h.errors.length}`); for (const e of h.errors.slice(0, 10)) console.log('   ' + e.slice(0, 400));
if (h.errors.length) fails++;
console.log(`${checks - fails} of ${checks} checks passed.`);
await h.close();
process.exit(fails ? 1 : 0);
