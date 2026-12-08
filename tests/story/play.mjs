// Browser test (agent story, Phase 7): the found story played through in the real game, the light seen from the Key and from
// sea at night, and a side quest from the journal. node --import ./tests/zone/on-index.mjs tests/story/play.mjs [shots]
// Prints PASS / FAIL rows and the console errors; exits 1 on a failure. `shots` writes screenshots to p4shots/story/.
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = process.argv.includes('shots'), DIR = new URL('../../p4shots/story/', import.meta.url).pathname;
if (SHOTS) mkdirSync(DIR, { recursive: true });
const h = await open('index-story.html', 'play=1&hour=11');
let fail = 0;
const ok = (name, pass, info = '') => { console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!pass) fail++; };
const shot = async (name) => { if (SHOTS) { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: DIR + name + '.png', timeout: 90000 }).catch((e) => console.log(`(screenshot ${name} skipped: ${String(e.message).split('\n')[0]})`)); } };
const run = (fn, arg) => h.ev(fn, arg);

await run(() => {
  const tw = window.__tw; tw.state.newGame();
  window.__T = {
    adv: (n = 10) => { for (let i = 0; i < n; i++) tw.advance(1 / 30); },
    at: (p, mode = 'dive', yaw = 0) => { __twTeleport(p.x, p.z, mode, p.y, yaw, 0.1); tw.player.velocity.set(0, 0, 0); for (let i = 0; i < 6; i++) { tw.advance(1 / 30); if (mode === 'dive' && p.y != null) { tw.player.position.set(p.x, p.y, p.z); tw.player.velocity.set(0, 0, 0); } } },
    E: () => { tw.pressed.add('KeyE'); tw.advance(1 / 30); },
    setHours: (T) => { const st = tw.state; st.g.day = Math.floor(T / 24) + 1; st.g.time = (T % 24) / 24 * 1200; },
  };
});
// ---- Act 3: the chart room opens with the temple door
let r = await run(() => {
  const tw = window.__tw, T = window.__T, TV = tw.tavaren, p7 = tw.ruins.story.p7, ids = () => TV.interactions().map((i) => i.id);
  const before = ids().includes('c01');
  tw.state.g.found['temple-door'] = 1;
  const it = TV.interactions().find((i) => i.id === 'c01');
  T.at({ x: it.x, y: it.y, z: it.z }, 'dive'); T.adv(4);
  const near = TV.near, prompt = tw.player.prompt;
  T.E(); const read = p7.isRead('c01'), card = tw.ruins.story.cardOpen;
  T.E(); const closed = !tw.ruins.story.cardOpen;
  return { before, near, prompt, read, card, closed, toasts: TV.toasts.slice() };
});
ok('the chart room is shut until the temple door opens', !r.before);
ok('E reads the left wall carving in the shrine', r.near === 'c01' && r.read && r.card, r);
ok('the prompt names it', /left wall/.test(r.prompt || ''), r.prompt);
ok('E again puts the page away', r.closed);
ok('the chart room toast', r.toasts.includes('The chart room'), r.toasts);
await shot('chart-room');
r = await run(() => {
  const tw = window.__tw, T = window.__T, TV = tw.tavaren, p7 = tw.ruins.story.p7;
  for (const id of ['c02', 'c03', 'c04']) TV.use(id);
  tw.ruins.story.close();
  // the submarine's page: shown now the chart room is known
  for (let i = 0; i < 3; i++) tw.advance(1 / 30);
  const s = TV.sites.sub; T.at({ x: s.x + 1, y: s.y + 0.6, z: s.z }, 'dive'); T.adv(4);
  const subNear = TV.near; T.E(); tw.ruins.story.close();
  const w = TV.sites.wren; T.at({ x: w.stern.x, y: w.stern.y + 0.3, z: w.stern.z }, 'dive'); T.adv(4); const wrenNear = TV.near; T.E(); tw.ruins.story.close(); TV.use('c07'); tw.ruins.story.close();
  const map = (tw.world.mapPlaces || []).filter((m) => String(m.id).startsWith('t7-')).map((m) => m.id + ':' + m.kind);
  return { subNear, wrenNear, read: ['c02', 'c03', 'c04', 'c05', 'c06', 'c07'].filter(p7.isRead), map };
});
ok('Okafor\'s page by the submarine\'s hatch', r.subNear === 'c05', r);
ok('the Wren\'s log leaf in her stern', r.wrenNear === 'c06', r);
ok('Act 3 read in the world', r.read.length === 6, r.read);
ok('the gate on the map as a rumour, the Wren found', r.map.includes('t7-gate:ruin-rumour') && r.map.includes('t7-wren:landmark'), r.map);
await shot('wren');
// ---- Act 4: Ada's notes and flask, the sill, the fire
r = await run(() => {
  const tw = window.__tw, T = window.__T, TV = tw.tavaren, p7 = tw.ruins.story.p7;
  const j = TV.sites.ada.jug; T.at({ x: j.x + 0.8, y: j.y + 1, z: j.z }, 'walk'); T.adv(6);
  const jugNear = TV.near;
  TV.use('c08'); TV.use('c09'); tw.ruins.story.close(); TV.use('flask');
  const s = TV.sites.sill; T.at({ x: s.x - s.fx * 3, z: s.z - s.fz * 3 }, 'swim'); T.adv(6);
  const sillNear = TV.near;
  for (const id of ['c10', 'c11', 'c12']) TV.use(id); tw.ruins.story.close();
  // by day, with the light dark: no fire
  T.at({ x: s.x + 1, z: s.z }, 'swim'); T.adv(3);
  const n0 = TV.toasts.length; TV.use('fire'); const refused = TV.toasts.slice(n0);
  return { jugNear, flask: p7.hasFlask, sillNear, refused, fire: p7.fireAt };
});
ok('the oil jug note in the keeper\'s cottage is in reach on foot', r.jugNear === 'c09' || r.jugNear === 'flask', r);
ok('the flask is taken', r.flask);
ok('the sill at the head of the Tide Stair is in reach swimming', ['c10', 'c11', 'c12', 'fire'].includes(r.sillNear), r);
ok('no fire by day with the light dark', r.refused.includes('Not yet') && !r.fire, r);
r = await run(() => {
  const tw = window.__tw, T = window.__T, TV = tw.tavaren, p7 = tw.ruins.story.p7, st = tw.state;
  st.g.light = { p: { log: 2, lens: 2, weights: 2, lamp: 2, bell: 2, oil: 2 }, door: 1, lit: 1, paid: 1, heard: {} };
  // a window that opens at least an hour before dawn, so the gate is still shut when the test looks at it
  const now = (st.g.day - 1) * 24 + st.hour(); let W = p7.nextWindow(now);
  while (W != null && ((W % 24) + 24 - p7.P7.dawn) % 24 > 23) W = p7.nextWindow(W + 1.5);
  T.setHours(W + 0.05); T.adv(30);
  const s = TV.sites.sill; T.at({ x: s.x + 1, z: s.z }, 'swim'); T.adv(3);
  TV.use('fire'); for (let i = 0; i < 260; i++) tw.advance(1 / 30);
  const flame = tw.scene.getObjectByName('tav-fire');
  return { W, fire: p7.fireAt, flame: !!(flame && flame.visible), toasts: TV.toasts.slice(-3), lhOn: tw.lighthouse.isOn };
});
ok('the fire lights in the spring low water after dark, with the light burning', r.fire > 0 && r.lhOn, r);
ok('the flame burns on the sill', r.flame);
ok('the tremor follows the fire', r.toasts.includes('The ground moves'), r.toasts);
if (SHOTS) { await run(() => { const tw = window.__tw, s = tw.tavaren.sites.sill; __twTeleport(s.x - s.fx * 40, s.z - s.fz * 40, 'helm', null, Math.atan2(s.fx, s.fz) + Math.PI, 0.05); for (let i = 0; i < 20; i++) tw.advance(1 / 30); }); await shot('fire-night'); }
// ---- Act 5: dawn, the gate rises, beneath it, the tablet, the ending
r = await run(() => {
  const tw = window.__tw, T = window.__T, TV = tw.tavaren, p7 = tw.ruins.story.p7, st = tw.state, G = TV.sites.gate;
  // before dawn the gate is shut: a diver cannot pass it
  const solidShut = tw.cam.solidAt(G.x, G.floor + 3, G.z);
  const fire = p7.fireAt, dawn = Math.floor(fire / 24) * 24 + 5.5 + (fire % 24 >= 5.5 ? 24 : 0);
  T.setHours(dawn + 0.1); for (let i = 0; i < 30; i++) tw.advance(1 / 30);
  const open = p7.gateOpen;
  T.at({ x: G.x - G.fx * 20, y: G.floor + 4, z: G.z - G.fz * 20 }, 'dive'); for (let i = 0; i < 240; i++) tw.advance(1 / 30);
  const lift = TV.gateLift, solidOpen = tw.cam.solidAt(G.x, G.floor + 2, G.z);
  return { solidShut, open, lift, solidOpen, toasts: TV.toasts.slice(-4), found: !!st.g.found['t7site:gate'] };
});
ok('the gate is solid while shut', r.solidShut, r);
ok('at dawn the gate rises', r.open && r.lift > 0.99 && r.toasts.includes('The Long Gate'), r);
ok('the way under the gate is open', !r.solidOpen, r);
ok('the wall is found by diving to it', r.found);
await shot('gate-open');
r = await run(() => {
  const tw = window.__tw, T = window.__T, TV = tw.tavaren, p7 = tw.ruins.story.p7, G = TV.sites.gate, P = tw.player;
  // swim in under the gate, along the passage, into the fallen stone: the toast, and the seal holds
  const yaw = Math.atan2(G.fx, G.fz);
  T.at({ x: G.x - G.fx * 4, y: G.floor + 1.6, z: G.z - G.fz * 4 }, 'dive', yaw);
  tw.keys.add('KeyW'); let maxF = -1e9;
  for (let i = 0; i < 600; i++) { tw.advance(1 / 30); P.position.y = G.floor + 1.6; const f = (P.position.x - G.x) * G.fx + (P.position.z - G.z) * G.fz; maxF = Math.max(maxF, f); }
  tw.keys.delete('KeyW');
  const basin = p7.data().basin;
  // and through the look-through gap: still sealed
  T.at({ x: G.passage.x, y: G.floor + 8.7, z: G.passage.z }, 'dive', yaw); tw.keys.add('KeyW'); let maxF2 = -1e9;
  for (let i = 0; i < 300; i++) { tw.advance(1 / 30); P.position.y = G.floor + 8.7; const f = (P.position.x - G.x) * G.fx + (P.position.z - G.z) * G.fz; maxF2 = Math.max(maxF2, f); }
  tw.keys.delete('KeyW');
  return { maxF, maxF2, basin, toasts: TV.toasts.slice(-3), seal: TV.TAV.gate.thick + TV.TAV.gate.passage };
});
ok('the diver swims in beneath the gate', r.maxF > 6 && r.basin > 0 && r.toasts.includes('Beneath the gate'), r);
ok('fallen stone seals the way in (the capital waits for a later phase)', r.maxF < r.seal + 0.2 && r.maxF2 < r.seal + 0.2, r);
if (SHOTS) { await run(() => { const tw = window.__tw, G = tw.tavaren.sites.gate; window.__T.at({ x: G.passage.x + G.fx * 6, y: G.floor + 8.7, z: G.passage.z + G.fz * 6 }, 'dive', Math.atan2(G.fx, G.fz)); tw.dive && tw.dive.setLight && tw.dive.setLight(true); for (let i = 0; i < 20; i++) tw.advance(1 / 30); }); await shot('gate-view'); }
r = await run(() => {
  const tw = window.__tw, T = window.__T, TV = tw.tavaren, p7 = tw.ruins.story.p7, st = tw.state;
  const t = TV.sites.gate.tablet; T.at({ x: t.x, y: t.y + 0.4, z: t.z }, 'dive'); T.adv(4);
  const near = TV.near, m0 = st.g.money; T.E(); tw.ruins.story.close();
  for (let i = 0; i < 30; i++) tw.advance(1 / 30);
  const html = tw.ruins.story.journalHTML();
  // free play goes on: save, load, keep sailing
  st.save(); st.load(); for (let i = 0; i < 60; i++) tw.advance(1 / 30);
  return { near, ending: p7.ending, paid: st.g.money - m0, closing: html.includes('Tavaren stood farther out'), afterLoad: tw.ruins.story.p7.ending, mode: tw.player.mode, toasts: TV.toasts.slice(-2) };
});
ok('the tablet inside the gate', r.near === 'c13', r);
ok('the ending: the closing page and the reward', r.ending && r.closing && r.paid > 0, r);
ok('the ending survives a save and load, and play goes on', r.afterLoad, r);
// ---- the relit light as a landmark: from the Key's village at night and from 10 km out at sea
r = await run(() => {
  const tw = window.__tw, T = window.__T, L = tw.lighthouse, st = tw.state;
  T.setHours(23); tw.weather.force('calm', { instant: true }); __twTeleport(20, -40, 'walk', null, Math.atan2(4300, -300) , 0.05); for (let i = 0; i < 90; i++) tw.advance(1 / 30);
  const key = { on: L.isOn, vis: L.debug.visibility, dist: Math.round(L.debug.dist), seen: L.seenFromKey };
  __twTeleport(4300 - 10000, -300, 'helm', null, Math.PI / 2, 0.05); for (let i = 0; i < 60; i++) tw.advance(1 / 30);
  const sea = { on: L.isOn, vis: L.debug.visibility, dist: Math.round(L.debug.dist), beam: tw.scene.getObjectByName('lh-beam')?.visible };
  return { key, sea };
});
ok('from the Key at night the light burns and is seen (toast once)', r.key.on && r.key.vis > 0.6 && r.key.seen, r.key);
ok('from 10 km out at sea the beam still shows', r.sea.on && r.sea.beam && r.sea.vis > 0.4 && r.sea.dist > 9000, r.sea);
await shot('light-from-sea');
// ---- a side quest through the journal
r = await run(async () => {
  const tw = window.__tw, T = window.__T, Q = tw.quests, J = tw.journal;
  T.setHours(12 + 24 * 40); __twTeleport(-1600 + 150, -3300 + 120, 'walk', null, 0, 0.1); for (let i = 0; i < 30; i++) tw.advance(1 / 30);
  const offers = Q.offers();
  J.open('quests'); J.page = 'quests';
  const btn = J.root.querySelector('[data-q="q05"][data-act="take"]'); if (btn) btn.click();
  for (let i = 0; i < 10; i++) tw.advance(1 / 30);
  const act1 = Q.active();
  J.page = 'quests'; const c = J.root.querySelector('[data-q="q05"][data-act="a"]'); if (c) c.click();
  J.close();
  const m0 = tw.state.g.money;
  tw.state.emit('release', { speciesId: 'frenchgrunt', name: 'French grunt', length: 0.25, weight: 0.3 }, 'sea');
  for (let i = 0; i < 20; i++) tw.advance(1 / 30);
  return { offers, act1, take: !!btn, choose: !!c, done: Q.done(), paid: tw.state.g.money - m0 };
});
ok('quests are offered at Gullhaven', r.offers.includes('q05') && r.offers.includes('q06'), r.offers);
ok('Take it on and the choice work from the journal page', r.take && r.choose && r.act1.some((a) => a.id === 'q05'), r);
ok('a fish let go finishes the quest at Gullhaven, with its coins', r.done.some((d) => d.id === 'q05' && d.choice === 'a') && r.paid === 300, r);

const errs = h.errors.filter((e) => !/favicon/.test(e));
console.log(`console errors: ${errs.length}`); for (const e of errs.slice(0, 10)) console.log('  ' + e);
if (errs.length) fail++;
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
await h.close();
process.exit(fail ? 1 : 0);
