// Numeric checks for the ruins (agent M). node tests/ruins/checks.mjs  -> prints PASS/FAIL rows and console errors.
// Collision (diver against walls, through a doorway), camera solids, the boat and the mooring posts, reading fragments
// with E (saved, survives a save and load), the story (rumours on the map, the star disc reveal, the closing page),
// loot to the bag with a market price, streaming (built over frames, disposed when far), the Star Ring's hill.
import { open } from '../zone/harness.mjs';
import { loadavg } from 'os';
console.log('load average', loadavg().map((v) => v.toFixed(1)).join(' '));
const REF_QUIET = 4.2;   // ms: the reference task's median in this headless browser with the machine at a load average of 3 to 10 (4 cores), 9 Dec 2026
const h = await open('index-ruins.html', 'play=1&hour=11');
const rows = await h.ev(async (REF_QUIET) => {
  const tw = window.__tw, R = tw.ruins, W = tw.world, P = tw.player, st = R.story; tw.freeze = true;
  const out = []; const ok = (name, pass, info = '') => out.push({ name, pass: !!pass, info: typeof info === 'string' ? info : JSON.stringify(info) });
  const A = { x: 1900, z: -1300 }, seren = R.defs.find((r) => r.d.id === 'seren');
  tw.state.newGame();
  const E = () => { tw.pressed.add('KeyE'); tw.advance(1 / 30); };
  const goTo = (x, y, z, yaw = 0) => { __twTeleport(x, z, 'dive', y, yaw, 0.2); P.position.set(x, y, z); P.velocity.set(0, 0, 0); tw.advance(0.25); P.position.set(x, y, z); P.velocity.set(0, 0, 0); };

  // --- streaming over frames: walk the focus to Seren with the normal update and count steps
  R.stats.maxStepMs = 0; R.stats.stepLog.length = 0;
  // A fixed reference task about as long as a build step, timed once a frame next to the build: on the shared machine other agents' work can hold this page
  // off the CPU for much of a step, which the wall clock counts as ours. Its median against REF_QUIET says how much slower
  // the machine runs just now, and the step limit is scaled by that (never below 12 ms).
  const refArr = new Float64Array(160000), refMs = [], ref = () => { const t0 = performance.now(); for (let i = 0; i < refArr.length; i++) refArr[i] = Math.sin(i * 0.001) * Math.sqrt(i + 1) + refArr[(i * 7) % refArr.length] * 0.5; refMs.push(performance.now() - t0); };
  for (let k = 0; k < 5; k++) ref();
  __twTeleport(A.x - 130, A.z + 36, 'swim'); let steps = 0;
  for (; steps < 900 && seren.state !== 'live'; steps++) { tw.advance(1 / 30); ref(); }
  for (let k = 0; k < 5; k++) ref();
  ok('seren streams in over frames', seren.state === 'live' && steps > 3, { steps, buildMs: R.stats.buildMs.seren, maxStepMs: +R.stats.maxStepMs.toFixed(1), at: R.stats.maxStepSite });
  { const L = R.stats.stepLog.slice().sort((a, b) => a - b), q = (f) => +L[Math.min(L.length - 1, Math.floor(L.length * f))].toFixed(1);
    // wall-clock in a shared, software-rendered headless browser: the median is the meaningful number (the clock budget is 4 ms)
    const R2 = refMs.slice().sort((a, b) => a - b), refMed = R2[R2.length >> 1], slow = Math.max(1, refMed / REF_QUIET), lim = 12 * slow;
    ok(`build steps are short (median <= 12 ms in this shared headless browser, times how much slower it runs now; budget 4 ms)`, q(0.5) <= lim,
      { n: L.length, p50: q(0.5), p90: q(0.9), max: q(1), refMs: +refMed.toFixed(2), slower: +slow.toFixed(2), limit: +lim.toFixed(1) }); }

  // --- solids: a wall block of a north-row house; camera and collide
  const sol = seren.res.solids, wallP = sol.p.find((q) => q.t === 0 && q.hy > 1 && q.hx < 0.7 && Math.abs(q.ry) < 0.1 && q.z < A.z + 38 && q.z > A.z + 36 && q.x < A.x - 175);
  ok('a house wall exists', !!wallP, wallP ? { x: +wallP.x.toFixed(1), z: +wallP.z.toFixed(1), top: +(wallP.y + wallP.hy).toFixed(1) } : 'none');
  const wy = wallP.y + wallP.hy - 0.6;
  ok('camera: solid inside the wall', R.solidAt(wallP.x, wy, wallP.z) && tw.cam.solidAt(wallP.x, wy, wallP.z));
  ok('camera: free in the street', !R.solidAt(wallP.x, wy, A.z + 40) && !tw.cam.solidAt(wallP.x, wy, A.z + 40));
  const p = new tw.player.position.constructor(wallP.x + 0.05, wy, wallP.z + 0.1); R.collide(p, 0.45);
  ok('collide pushes a diver out of the wall', Math.abs(p.z - wallP.z) >= wallP.hz + 0.4, { z: +p.z.toFixed(2), wallZ: +wallP.z.toFixed(2) });
  // swim north into a wall segment for 3 s: the diver must stay on the street side
  {
    const sx = wallP.x, sz = A.z + 40.5, y = wallP.y + wallP.hy - 0.9;
    goTo(sx, y, sz, Math.PI);
    tw.keys.add('KeyW'); let minZ = 1e9;
    for (let i = 0; i < 90; i++) { tw.advance(1 / 30); P.position.y = y; minZ = Math.min(minZ, P.position.z); }
    tw.keys.delete('KeyW');
    ok('diver cannot swim through a wall', minZ > wallP.z + wallP.hz + 0.2, { minZ: +minZ.toFixed(2), wallFace: +(wallP.z + wallP.hz).toFixed(2), mode: P.mode });
  }
  // doorways: every house front has a gap; find one by probing the front wall line and swim through it
  {
    let door = null;
    for (let u = -200; u < -130 && !door; u += 0.25) {
      const x = A.x + u, z = A.z + 37, g = W.groundAt(x, z);
      let free = true; for (let y = g + 0.6; y < g + 1.8; y += 0.3) if (sol.eval(x, y, z) < 0.5) free = false;
      let free2 = true; for (const dx of [-0.25, 0.25]) for (let y = g + 0.6; y < g + 1.8; y += 0.3) if (sol.eval(x + dx, y, z) < 0.45) free2 = false;
      if (free && free2 && sol.eval(x - 1.2, g + 1, z) < 0 ) door = { x, z, g };
    }
    ok('a doorway is open', !!door, door ? { x: +door.x.toFixed(1) } : 'none');
    if (door) {
      const y = door.g + 1.1; goTo(door.x, y, A.z + 41, Math.PI);
      tw.keys.add('KeyW'); let minZ = 1e9;
      for (let i = 0; i < 75; i++) { tw.advance(1 / 30); P.position.y = y; P.position.x = door.x; minZ = Math.min(minZ, P.position.z); }
      tw.keys.delete('KeyW');
      ok('diver swims through the doorway into the house', minZ < A.z + 36, { minZ: +(minZ - A.z).toFixed(2) });
    }
  }
  // --- the boat: mooring posts stand out of the water and are ground for the boat
  const post = seren.d.posts[0];
  ok('mooring post is ground for the boat', R.boatGround(post.x, post.z) > 0 && R.boatGround(post.x + 3, post.z + 3) == null, { top: R.boatGround(post.x, post.z) });
  ok('the temple column breaks the surface', seren.d.posts.some((q) => q.top > 0.3 && q.r >= 0.5));

  // --- reading a fragment with E: the well in the square
  const well = R.pickups('seren').find((q) => q.id === 'f04');
  goTo(well.x, well.y + 0.4, well.z, 0); tw.advance(0.2);
  ok('the well prompt shows', R.near && R.near.id === 'f04', R.near);
  E();
  ok('E reads the well: saved and the page is open', st.isRead('f04') && !!tw.state.g.found['ru:f04'] && st.cardOpen, { n: st.count() });
  ok('the site is found on first read or visit', st.isFoundSite('seren') && R.mapPlaces().some((m) => m.kind === 'ruin' && m.name === 'Seren'));
  ok('the map list has it (world.mapPlaces)', W.mapPlaces.some((m) => m.id === 'ruin-seren' && m.kind === 'ruin'), W.mapPlaces.map((m) => m.id));
  E(); ok('E again puts the page away', !st.cardOpen);
  st.open('f04'); document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  ok('Esc puts the page away without opening the pause menu', !st.cardOpen && !tw.menu.isOpen && !tw.state.paused, { menu: tw.menu.isOpen });
  // a fragment that points elsewhere: the tally on the mole -> the Tide Stair rumour on the map
  R.use('f01');
  ok('the tally points to the Tide Stair (rumour on the map)', R.mapPlaces().some((m) => m.kind === 'ruin-rumour' && /Tide Stair/.test(m.name)), R.mapPlaces().map((m) => m.name));
  st.close();
  // --- loot: the painted jar
  const bag0 = tw.state.g.bag.length; R.use('ru-l-jar');
  const it = tw.state.g.bag[tw.state.g.bag.length - 1];
  ok('the painted jar goes in the bag', tw.state.g.bag.length === bag0 + 1 && it.speciesId === 'loot-ru-jar', it);
  const { LOOT_PRICES } = await import('/catch.js'); const price = tw.market.price(it);
  ok('the market has a price for it', LOOT_PRICES['loot-ru-jar'] && price >= 60, { price });
  ok('loot does not come back', !R.pickups('seren').some((q) => q.id === 'ru-l-jar' && R.near && R.near.id === q.id) && !!tw.state.g.found['ru-l-jar']);

  // --- save and load keep it all
  tw.state.save(); tw.state.newGame();
  ok('a new game forgets', !st.isRead('f04'));
  tw.state.load();
  ok('loading the save brings the reads back', st.isRead('f04') && st.isRead('f01') && st.isFoundSite('seren'), { n: st.count() });

  // --- the Star Ring: on its hill, and the disc reveal
  ok('the Star Ring hill rises from the open floor', W.groundAt(-1300, 3000) > -18 && W.groundAt(-1300 + 400, 3000) < -45, { top: +W.groundAt(-1300, 3000).toFixed(1), off: +W.groundAt(-900, 3000).toFixed(1) });
  R.buildNow(-1300, 3000, 1);
  let rev = null; for (const id of ['f13', 'f14', 'f15']) { const r = (R.use(id), null); }
  ok('the three disc pieces make the disc whole', st.discWhole);
  ok('the Last Landing shows on the map as a rumour', R.mapPlaces().some((m) => m.kind === 'ruin-rumour' && /Last Landing/.test(m.name)));
  st.close();
  // --- the closing page: the farewell stone, the last tally and at least 14 read
  const landing = R.defs.find((r) => r.d.id === 'landing'); R.buildNow(landing.d.x, landing.d.z, 1);
  R.use('f19'); R.use('f20'); st.close();
  ok('not yet the closing page with 7 read', !st.epilogue, { n: st.count() });
  for (const r of R.defs) R.buildNow(r.d.x, r.d.z, 1);
  for (const f of ['f02', 'f03', 'f05', 'f06', 'f07', 'f08', 'f09']) R.use(f); st.close();
  ok('the closing page unlocks', st.epilogue && /What became of the Tavari/.test(st.journalHTML()), { n: st.count() });
  ok('journal page hook exists', typeof st.journalPage.html === 'function' && st.journalPage.count()[1] === 20);
  { const J = tw.journal; const opened = J.addPage ? J.open('lost') : false; const html = document.querySelector('.ru-j') ? document.querySelector('.ru-j').closest('div').innerHTML : '';
    const tab = [...document.querySelectorAll('.twj-tab')].find((b) => b.dataset.page === 'lost');
    ok('journal: a Lost people tab with the count, and the page', opened && J.page === 'lost' && tab && /Lost people/.test(tab.textContent) && /14 of 20/.test(tab.textContent) && /ru-j-frag/.test(html), { tab: tab && tab.textContent, page: J.page });
    J.close(); }

  // --- every fragment can be reached and read where it stands (pickups exist for all 20)
  const all = new Set(); for (const r of R.defs) for (const q of R.pickups(r.d.id)) if (q.kind === 'frag') all.add(q.id);
  ok('all 20 fragments are placed', all.size === 20, [...all].sort().join(' '));
  // every fragment's reading spot is reachable: not inside a solid
  const bad = []; for (const r of R.defs) for (const q of R.pickups(r.d.id)) { if (r.res.solids.eval(q.x, q.y, q.z) < 0.05 && r.res.solids.eval(q.x, q.y + 0.6, q.z) < 0.05) bad.push(q.id); if (q.y < W.groundAt(q.x, q.z) - 0.3) bad.push(q.id + '(under sand)'); }
  ok('every fragment and find is in open water', !bad.length, bad);

  // --- streaming out: far away everything is disposed
  const g0 = tw.renderer.info.memory.geometries;
  __twTeleport(-6000, -6000, 'swim'); for (let i = 0; i < 10; i++) tw.advance(0.2);
  ok('far away: every site disposed', R.defs.every((r) => r.state === 'far') && R.stats.live === 0, { live: R.stats.live, geomBefore: g0, geomAfter: tw.renderer.info.memory.geometries });
  ok('no site failed to build', !R.stats.failed.length, R.stats.failed);
  return out;
}, REF_QUIET);
let fails = 0; for (const r of rows) { if (!r.pass) { fails++; process.exitCode = 1; } console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.info ? '  ' + r.info : '')); }
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
console.log(fails ? `${fails} failed` : 'all passed');
await h.close();
