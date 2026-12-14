// Difficulty helpers (assist.js), node only: node tests/assist/assist-node.mjs
// The saved choices, the four hooks, the breath wrapper, the title line, and the fight model with the easier-fights helper:
// off it plays bit for bit as before, on it lands more fish, sooner, with fewer lines broken and hooks thrown.
// Browser checks owed on Colin's PC (docs/BACKLOG.md "Difficulty helpers"): the Settings section and the title button, the
// spear lock ring with aim assist, the breath bar and depth gauge, auto-trim in a solo sail, and zero console errors.
import { readFileSync } from 'node:fs';
import { ASSIST, ASSIST_STORAGE, ASSIST_DEFAULTS, HELPERS, readAssist, applyAssist, assistSummary, createAssist } from '../../assist.js';
import * as M from '../../fight.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); if (!cond) fails++; };
const memStore = (init = null) => { const m = new Map(init ? [[ASSIST_STORAGE, init]] : []); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const ROOT = new URL('../../', import.meta.url).pathname;

// ---- saved choices
{
  ok('all four helpers are off by default', JSON.stringify(readAssist(memStore())) === JSON.stringify(ASSIST_DEFAULTS) && Object.values(ASSIST_DEFAULTS).every((v) => v === false));
  ok('a broken entry reads as all off', JSON.stringify(readAssist(memStore('{nope'))) === JSON.stringify(ASSIST_DEFAULTS));
  const r = readAssist(memStore(JSON.stringify({ aim: true, fight: 'yes', breath: 1, trim: true, extra: true })));
  ok('only true turns a helper on, unknown fields are dropped', r.aim === true && r.fight === false && r.breath === false && r.trim === true && !('extra' in r));
  ok('blocked storage reads as all off', JSON.stringify(readAssist({ getItem() { throw new Error('blocked'); } })) === JSON.stringify(ASSIST_DEFAULTS));
  ok('Settings lists the four helpers, each with a note', HELPERS.map((h) => h.id).join() === 'aim,fight,breath,trim' && HELPERS.every((h) => h.name && h.note));
}

// ---- the hooks
{
  const player = {}, boat = {}, ease = { line: 1, tire: 1, hook: 1, snap: 1 };
  let k = applyAssist(ASSIST_DEFAULTS, { player, boat, ease });
  ok('off: no aim assist, every fight factor 1, no auto-trim, breath x1', player.aimAssist === null && Object.values(ease).every((v) => v === 1) && boat.assistTrim === false && k === 1);
  k = applyAssist({ aim: true, fight: true, breath: true, trim: true }, { player, boat, ease });
  ok('on: the aim assist widens the lock', player.aimAssist && player.aimAssist.cone > 0.13 && player.aimAssist.ray > 0.9 && player.aimAssist.pad > 0);
  ok('on: the fight eases', ease.line > 1 && ease.tire < 1 && ease.hook < 1 && ease.snap > 1);
  ok('on: auto-trim and longer breath', boat.assistTrim === true && k === ASSIST.breath && k > 1);
  applyAssist(ASSIST_DEFAULTS, { player, boat, ease });
  ok('off again: back to the plain game', player.aimAssist === null && Object.values(ease).every((v) => v === 1) && boat.assistTrim === false);
  ok('the title line names what is on', assistSummary(ASSIST_DEFAULTS) === 'All off' && assistSummary({ aim: true }) === 'On: aim assist'
    && assistSummary({ aim: true, breath: true, trim: true }) === 'On: aim assist, longer breath and auto-trim', assistSummary({ aim: true, breath: true, trim: true }));
}

// ---- createAssist without a page: breath wrapper, saving, the menu extra
{
  const store = memStore(), refreshed = [];
  const player = { breathSeconds: () => 52.5 }, boat = { autoTrim: false };
  const menu = { extras: [], onTitle: true, view: 'title', refresh: () => refreshed.push(1), act: () => {} };
  const a = createAssist({ player, boat, menu, storage: store });
  ok('with every helper off the breath is exactly what the game works out', player.breathSeconds() === 52.5);
  ok('the title screen gets one extra button, shown on the title only', menu.extras.length === 1 && menu.extras[0].show('title') === true && menu.extras[0].show('pause') === false && menu.extras[0].sub === 'All off');
  a.set({ breath: true });
  ok('longer breath: the same breath times ' + ASSIST.breath, Math.abs(player.breathSeconds() - 52.5 * ASSIST.breath) < 1e-9, player.breathSeconds().toFixed(2) + ' s');
  ok('the choice is saved and read back', readAssist(store).breath === true && createAssist({ player: {}, storage: store }).options.breath === true);
  ok('the title button follows the choice', menu.extras[0].sub === 'On: longer breath' && refreshed.length > 0);
  menu.view = 'settings'; const n0 = refreshed.length; a.set({ fight: true }); a.set({ fight: false });
  ok('no menu redraw while Settings is open (it would take the focus off the panel)', refreshed.length === n0);
  menu.view = 'title';
  a.set({ trim: true, aim: true });
  ok('auto-trim and aim assist reach the boat and the player', boat.assistTrim === true && player.aimAssist === ASSIST.aim);
  a.reset();
  ok('turn all off', JSON.stringify(a.options) === JSON.stringify(ASSIST_DEFAULTS) && player.breathSeconds() === 52.5 && boat.assistTrim === false && player.aimAssist === null && M.EASE.tire === 1);
  const st = { stat: (n) => (n === 'breathSeconds' ? 40 : 1) }, p2 = {};
  createAssist({ player: p2, state: st, storage: memStore(JSON.stringify({ breath: true })) });
  ok('without the gear hook the breath comes from the game stat', Math.abs(p2.breathSeconds() - 40 * ASSIST.breath) < 1e-9);
  createAssist({ storage: memStore() });   // leaves the shared fight factors at 1 for the fight checks below
}

// ---- the hooks in the game's own files (the browser checks on Colin's PC cover them in play)
{
  const pl = readFileSync(ROOT + 'player.js', 'utf8'), yd = readFileSync(ROOT + 'shipyard.js', 'utf8'), ix = readFileSync(ROOT + 'index.html', 'utf8');
  ok('player.js locks with the helper\'s cone and ray, and pads the locked fish', /aRay = AA \? AA\.ray : ASSIST_RAY, aCone = AA \? AA\.cone : ASSIST_CONE/.test(pl) && /dRay < aRay \+ h\.radius \|\| ang < aCone/.test(pl) && /aimed && player\.aimAssist \? player\.aimAssist\.pad : 0/.test(pl));
  ok('shipyard.js: sailing alone, auto-trim comes from the best winch or the helper', /if \(m === 'solo'\) boat\.autoTrim = up\('winch'\) >= 2 \|\| !!boat\.assistTrim;/.test(yd));
  const iA = ix.indexOf('createAssist({'), iD = ix.indexOf('discoveries = createDiscoveries(');
  ok('index.html makes the helpers after discoveries.js set the breath', iA > 0 && iD > 0 && iA > iD);
}

// ---- the fight model
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const depthAt = () => 20;
function run(wt, d0) {
  const f = {}, env = { ox: 0, oz: 0, rnd, lineStrength: 1, reelSpeed: 1, depthAt, landR: 2.2 + Math.min(1.2, Math.cbrt(wt / 13) * 0.5), drag: M.TUNE.dragDefault };
  M.newFight(f, wt, 0, d0, 0, 0, rnd, null, { hook: 0.7, dep: 2 });
  const dt = 1 / 30; let t = 0, held = false; const q = [], trace = [];
  while (t < 300) {
    q.push([t + 0.3, true]);          // a beginner: holds the reel the whole fight
    while (q.length && q[0][0] <= t) held = q.shift()[1];
    const ev = M.stepFight(f, held, dt, env); t += dt; trace.push(f.T, f.stam, f.x, f.z);
    if (ev === 'land' || ev === 'snap' || ev === 'thrown' || ev === 'cut' || ev === 'pulled') return { ev, t, trace };
  }
  return { ev: 'timeout', t, trace };
}
function batch() {
  seed = 7; const out = [];
  for (const [wt, d0] of [[0.6, 18], [2.8, 20], [5, 24], [12, 24], [25, 24], [60, 24]]) for (let i = 0; i < 25; i++) out.push(run(wt, d0));
  return out;
}
const sum = (rs) => { const land = rs.filter((r) => r.ev === 'land'); return { land: land.length, lost: rs.length - land.length, mean: land.reduce((s, r) => s + r.t, 0) / Math.max(1, land.length) }; };
{
  const plain = batch(), plainAgain = batch();
  ok('the fight is repeatable with the helper off', plain.every((r, i) => r.ev === plainAgain[i].ev && r.trace.length === plainAgain[i].trace.length && r.trace.every((v, j) => v === plainAgain[i].trace[j])));
  const p = sum(plain);
  createAssist({ storage: memStore(JSON.stringify({ fight: true })) });
  const easy = batch(), e = sum(easy);
  createAssist({ storage: memStore() });
  const back = batch();
  ok('turning the helper on and off again leaves the fight bit for bit as it was', plain.every((r, i) => r.ev === back[i].ev && r.trace.length === back[i].trace.length && r.trace.every((v, j) => v === back[i].trace[j])));
  const cnt = (rs, ev) => rs.filter((r) => r.ev === ev).length;
  console.log(`  plain: landed ${p.land}/${plain.length}, mean ${p.mean.toFixed(1)} s, snap ${cnt(plain, 'snap')}, thrown ${cnt(plain, 'thrown')}, pulled ${cnt(plain, 'pulled')}, timeout ${cnt(plain, 'timeout')}`);
  console.log(`  easy:  landed ${e.land}/${easy.length}, mean ${e.mean.toFixed(1)} s, snap ${cnt(easy, 'snap')}, thrown ${cnt(easy, 'thrown')}, pulled ${cnt(easy, 'pulled')}, timeout ${cnt(easy, 'timeout')}`);
  ok('easier fights land more fish', e.land > p.land, `${e.land} against ${p.land}`);
  ok('easier fights break fewer lines and pull fewer hooks', cnt(easy, 'snap') + cnt(easy, 'pulled') + cnt(easy, 'cut') < cnt(plain, 'snap') + cnt(plain, 'pulled') + cnt(plain, 'cut'));
  const small = (rs) => sum(rs.slice(0, 75));   // 0.6, 2.8 and 5 kg: every one comes in either way
  ok('fish up to 5 kg come in sooner', small(easy).land === 75 && small(plain).land === 75 && small(easy).mean < small(plain).mean, `${small(easy).mean.toFixed(1)} s against ${small(plain).mean.toFixed(1)} s`);
  const heavy = (rs) => rs.slice(-25).filter((r) => r.ev === 'land').length;
  ok('a 60 kg fish is still a fight with the helper on (not every one comes in)', heavy(easy) < 25, `${heavy(easy)}/25 landed`);
  const mid = (rs) => rs.slice(-50, -25).filter((r) => r.ev === 'land').length;
  ok('a beginner who holds the reel lands a 25 kg fish with the helper, rarely without', mid(easy) >= 22 && mid(plain) <= 5, `${mid(easy)}/25 against ${mid(plain)}/25`);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exitCode = fails ? 1 : 0;
