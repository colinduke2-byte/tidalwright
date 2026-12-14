// node tests/shark/hammerhead-node.mjs : the scalloped hammerhead bites (Colin, 14 December 2026), the same way as the other
// nervous biter, the grey reef shark: a full warning first, bumps before the bite, broken off by a look or a spear jab. Only one
// of the school leaves the column to circle a diver unless there is blood in the water. Node only, no browser: sharks.js runs
// with a stand-in world (deep water everywhere), camera, player and danger module. Prints ok / FAIL lines, exit 1 on a failure.
import { load } from '../tackle/load.mjs';
const THREE = await load('vendor/three.module.js');
const SH = await load('sharks.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const { KINDS, SCHOOL_PEEL } = SH;
const errors = []; const ce = console.error; console.error = (...a) => { errors.push(a.join(' ')); ce(...a); };

// ---- the table: the hammerhead takes the shared nervous numbers, so it warns and bites like the reef shark
const NERV = ['displayT', 'needBumps', 'nerve', 'watchK', 'backEsc', 'afterBump', 'biteDmg'];
ok('the hammerhead is no longer marked harmless and has a bite', !KINDS.hammerhead.harmless && KINDS.hammerhead.biteDmg > 0, { biteDmg: KINDS.hammerhead.biteDmg });
ok('its warning and bite numbers are the grey reef shark\'s (one shared table)', NERV.every((k) => KINDS.hammerhead[k] === KINDS.greyreef[k]), Object.fromEntries(NERV.map((k) => [k, KINDS.hammerhead[k]])));
ok('the grey reef shark kept its tuned numbers', KINDS.greyreef.displayT === 3.4 && KINDS.greyreef.needBumps === 2 && KINDS.greyreef.biteDmg === 0.28 && KINDS.greyreef.watchK === -1.1);
ok('it is still a school over the trench (own speeds, depths and patience)', KINDS.hammerhead.school && KINDS.hammerhead.interestT === 40 && KINDS.hammerhead.escTime === 60 && KINDS.hammerhead.minWater === 8);

// ---- a small world: open water 60 m deep, a diver 6 m down
function world0() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  const player = { position: new THREE.Vector3(0, -6, 0), velocity: new THREE.Vector3(), mode: 'dive', animState: null, facing: 0, tool: null, said: [],
    say(text) { this.said.push(text); }, spearApi: null };
  const danger = { grace: 0, blackedOut: false, hurts: [], bumps: 0, hurt(a, c) { this.hurts.push([a, c?.by]); return true; }, bump() { this.bumps++; } };
  const sharks = SH.createSharks({ scene, world: { groundAt: () => -60 }, camera, player, danger, seed: 7 });
  sharks.debug.G.censusT = 1e9;   // no census: the test puts the sharks in itself
  let t = 0;
  const look = (x, y, z) => { camera.position.copy(player.position); camera.lookAt(x, y, z); camera.updateMatrixWorld(); };
  const lookDown = () => look(player.position.x, player.position.y - 10, player.position.z + 0.01);
  const run = (secs, each) => { for (let i = 0, n = Math.round(secs * 30); i < n; i++) { if (each && each(i / 30) === false) return; t += 1 / 30; sharks.update(1 / 30, t); } };
  const school = (s) => { const S = sharks.debug.G.school; S.x = s.x; S.z = s.z; S.y = -16; S.a = 0; S.has = true; };
  lookDown();
  return { sharks, player, danger, camera, run, look, lookDown, school };
}

// 1. ignored: the full escalation in order, two bumps, then the bite
{
  const W = world0(), S = W.sharks;
  const a = S.debug.spawn('hammerhead', 30, Math.PI); W.school(a); a.interest = 0.95;
  const seen = [], at = {};
  W.run(400, (t) => { W.lookDown(); if (seen.at(-1) !== a.state) { seen.push(a.state); at[a.state] ??= +t.toFixed(1); } if (S.counts.bites) return false; });
  const order = ['patrol', 'orbit', 'display', 'charge'].map((k) => at[k]);
  ok('ignored: patrol, circle, display, charge in that order, then the bite', order.every((v, i) => v != null && (i === 0 || v > order[i - 1])) && S.counts.bites === 1, { at, bites: S.counts.bites });
  ok('ignored: it bumps twice before it bites (the reef shark\'s rule)', S.counts.bumps >= KINDS.hammerhead.needBumps && W.danger.bumps >= 2, { bumps: S.counts.bumps });
  ok('ignored: at least 3 s of display before the first charge', at.charge - at.display >= 3, { display: at.display, charge: at.charge });
  ok('the bite takes the shared bite damage, named as a hammerhead', W.danger.hurts.length === 1 && W.danger.hurts[0][0] === KINDS.hammerhead.biteDmg && W.danger.hurts[0][1] === 'a hammerhead', W.danger.hurts);
  ok('the bite message names it', W.player.said.some((m) => /The hammerhead bit you/.test(m)), W.player.said.at(-1));
}

// 2. looking at it while it displays: it breaks off and never charges
{
  const W = world0(), S = W.sharks;
  const a = S.debug.spawn('hammerhead', 7, Math.PI); W.school(a); S.debug.force(a, 'display', { esc: 1, rad: 5.5, interest: 1 });
  W.run(60, (t) => { if (t > 1) W.look(a.x, a.y, a.z); else W.lookDown(); });
  ok('watched during the display: faced down, no charge, bump or bite for a minute', S.counts.charges === 0 && S.counts.bumps === 0 && S.counts.bites === 0 && S.counts.facedDown >= 1, { facedDown: S.counts.facedDown, state: a.state });
}

// 3. a spear jab during the charge turns it, even when it would have bitten
{
  const W = world0(), S = W.sharks;
  let jab = false; W.player.tool = 'spear';
  W.player.spearApi = { spear: { state: 'hand', pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), hit: null }, stringer: { count: 0 }, get jabbed() { const j = jab; jab = false; return j; }, jabHit() {} };
  const a = S.debug.spawn('hammerhead', 9, 0); W.school(a); a.bumps = 5; S.debug.force(a, 'charge', { esc: 1, interest: 1 });
  let done = false;
  W.run(4, () => { W.look(a.x, a.y, a.z); W.player.facing = Math.atan2(a.x - W.player.position.x, a.z - W.player.position.z); if (!done && a.dist < 3.4 + a.K.L * 0.3) { done = true; jab = true; } });
  W.run(1.5);
  ok('a jab during the charge turns it (it would have bitten)', S.counts.jabs === 1 && S.counts.bites === 0 && W.danger.hurts.length === 0, { jabs: S.counts.jabs, state: a.state, wary: +a.wary.toFixed(0) });
}

// 4. the school: one at a time leaves the column for a diver; with blood in the water more come
function schoolRun(blood) {
  const W = world0(), S = W.sharks, G = S.debug.G;
  const first = S.debug.spawn('hammerhead', 26, 0); W.school(first);
  for (let k = 1; k < 7; k++) S.debug.spawn('hammerhead', 22 + k, k * 0.5);
  for (const s of S.list) s.interest = 0.9;
  let most = 0, mostBefore = 0;
  W.run(240, () => { W.lookDown(); if (blood) { G.blood = 1; G.bx = W.player.position.x; G.bz = W.player.position.z; }
    let n = 0; for (const s of S.list) if (s.state !== 'patrol') n++; most = Math.max(most, n); if (!S.counts.bites) mostBefore = Math.max(mostBefore, n); });
  return { n: S.list.length, most, mostBefore, curious: S.counts.curious, bites: S.counts.bites };
}
const calm = schoolRun(false), bloody = schoolRun(true);
ok('no blood: one hammerhead at a time leaves the column (the rest keep wheeling)', calm.n === 7 && calm.curious >= 1 && calm.mostBefore <= SCHOOL_PEEL, calm);
ok('no blood: an ignored diver is still bitten in the end', calm.bites >= 1, calm);
ok('blood in the water: more than one comes in, as before', bloody.mostBefore > 1, bloody);

// 4b. a diver who watches the one that comes out: it is stared down, and the school takes the hint before the next one comes
{
  const W = world0(), S = W.sharks;
  const first = S.debug.spawn('hammerhead', 26, 0); W.school(first);
  for (let k = 1; k < 7; k++) S.debug.spawn('hammerhead', 22 + k, k * 0.5);
  for (const s of S.list) s.interest = 0.9;
  const peels = [], downs = []; let c = 0, f = 0, tt = 0;
  W.run(300, (t) => { tt = t; const out = S.list.find((s) => s.state !== 'patrol'); if (out) W.look(out.x, out.y, out.z); else W.lookDown();
    if (S.counts.curious > c) { c = S.counts.curious; peels.push(+t.toFixed(1)); } if (S.counts.facedDown > f) { f = S.counts.facedDown; downs.push(+t.toFixed(1)); } });
  const gaps = downs.map((d) => (peels.find((p) => p > d) ?? 1e9) - d);
  ok('watched: no charge or bite in 5 minutes', S.counts.charges === 0 && S.counts.bites === 0, { charges: S.counts.charges, bites: S.counts.bites });
  ok('watched: after one is stared down the next waits at least 25 s (its wary time, not a steady stream)', downs.length >= 1 && gaps.every((g) => g >= 25) && peels.length <= 9, { peels, downs });
}

// 5. the timid home visitor (a grey reef shark) stays harmless, even with blood in the water
{
  const W = world0(), S = W.sharks, G = S.debug.G;
  const a = S.debug.spawn('greyreef', 14, Math.PI); a.timid = true; a.interest = 1;
  W.run(150, () => { W.lookDown(); G.blood = 1; G.bx = W.player.position.x; G.bz = W.player.position.z; });
  ok('the home visitor never displays, charges or bites (150 s ignored, blood in the water)', S.counts.displays === 0 && S.counts.charges === 0 && S.counts.bites === 0, { curious: S.counts.curious });
}

ok('no console errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exitCode = fails ? 1 : 0;
