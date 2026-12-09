// The night-fishing lamp (nightfish.js) and the dive lamps (divelights.js) together, at night, at anchor: the hung lamp is drawn
// (its lantern and pool), it takes no shared lamp slot; the hand lamp shapes the dive light's cone under water and the diver's
// slot (SHARED.lampPos[4]) is sky.js's there; the head lamp takes that slot above water only, and gives it back. Neither one
// changes the other's light. Zero console errors. Screenshots: under water with both, and on deck with both.
//   node --import ./tests/zone/on-index.mjs tests/nights/lamps-together.mjs [shots dir]
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = (process.argv[2] || new URL('../../p7shots/nights/', import.meta.url).pathname).replace(/\/?$/, '/');
mkdirSync(SHOTS, { recursive: true });
const h = await open('index.html', 'play=1&hour=22', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const shot = async (name) => { await h.ev(() => { const tw = window.__tw; tw.noRender = false; tw.advance(0.05); tw.renderer.render(tw.scene, tw.camera); tw.noRender = true; }); await h.page.screenshot({ path: SHOTS + name + '.png', timeout: 120000 }); console.log('shot', SHOTS + name + '.png'); };
await h.page.waitForFunction(() => window.__tw.lamps && window.__tw.nightfish, null, { timeout: 120000 });   // (divelights.js loads after the page)
await h.ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(1); });
const R = await h.ev(async () => {
  const tw = window.__tw, NF = tw.nightfish, DL = tw.lamps, B = tw.boat, P = tw.player, st = tw.state, { SHARED } = await import('/shared.js');
  const snap = () => ({ slots: SHARED.lampPos.value.map((p, i) => [+p.w.toFixed(2), +SHARED.lampCol.value[i].x.toFixed(2), !!(SHARED.lampHold && SHARED.lampHold[i])]),
    spot: [+SHARED.spotPos.value.w.toFixed(1), +SHARED.spotDir.value.w.toFixed(3), +SHARED.spotCol.value.z.toFixed(2), +SHARED.spotFl.value.toFixed(2)], hung: NF.hung, root: tw.scene.getObjectByName('nightfish')?.visible, mode: P.mode });
  st.g.tackle = st.g.tackle || {}; st.g.tackle.gear = st.g.tackle.gear || {}; st.g.tackle.gear['dip-net'] = true;
  st.g.upgrades.diveLight = 1; st.g.money = 20000;
  for (const id of ['blue', 'head']) DL.buy(id); DL.carry('blue');
  B.position.set(150, 0, -260); B.heading = 0; B.speed = 0; P.setMode('helm'); tw.advance(0.5);
  B.setAnchor(true); for (let k = 0; k < 60 && B.anchorState !== 'set'; k++) tw.advance(0.5);
  NF.debug.dbg.wind = 3; NF.debug.dbg.rain = 0; NF.debug.dbg.night = true;
  P.setMode('crew'); tw.advance(1.5); tw.crew.standAt(-1.0, 2.0); tw.advance(0.5); P.tool = 'rod';
  P.prompt = ''; P.onNear(); P.onInteract(tw.clock.t); tw.advance(2);
  const hungOnly = snap();
  // the head lamp on deck, with the lamp hung
  DL.toggleHead(); tw.advance(1); const deck = snap(); const headK = DL.headK;
  // over the side and down: the lamp stays hung (she is at anchor, you are beside her)
  DL.toggleHead(); tw.advance(0.6);
  const lx = NF.debug.L.px, lz = NF.debug.L.pz;
  P.setMode('dive', { x: lx + 1.5, z: lz + 1.5, y: -3, facing: 0 }); P.velocity.set(0, 0, 0); tw.advance(0.5);   // (not __twTeleport: it moves the boat)
  if (!tw.dive.light.on) tw.dive.light.toggle(); tw.advance(1.5);
  const under = snap(); under.cur = DL.cur; under.k = +tw.dive.light.k.toFixed(2);
  return { hungOnly, deck, headK: +headK.toFixed(2), under };
});
console.log(JSON.stringify(R));
const S4 = (s) => s.slots[4];
ok('hung lamp: drawn, and no shared lamp slot taken for it', R.hungOnly.hung && R.hungOnly.root && R.hungOnly.slots.every((q) => !q[2]) && S4(R.hungOnly)[0] === 0, JSON.stringify(R.hungOnly.slots));
ok('deck: the head lamp lights its slot (4) with the lamp hung, and the hung lamp stays', R.deck.hung && R.deck.root && S4(R.deck)[2] && S4(R.deck)[0] > 0 && R.headK > 0.9, JSON.stringify(R.deck));
ok('under water: the blue lamp shapes the dive light (its cone and its glow), the lamp above still hung', R.under.mode === 'dive' && R.under.hung && R.under.root && R.under.cur === 'blue' && R.under.spot[0] === 13 && R.under.spot[3] > 0.5, JSON.stringify(R.under));
ok('under water: the diver slot is sky.js\'s (not held by the head lamp), lit round the diver', !S4(R.under)[2] && S4(R.under)[0] > 0, JSON.stringify(R.under.slots));
await h.ev(() => { const tw = window.__tw, P = tw.player, c = tw.camera, L = tw.nightfish.debug.L; c.position.set(P.position.x - 3, P.position.y + 0.6, P.position.z - 3); c.lookAt(L.px, -1.5, L.pz); c.updateMatrixWorld(); });
await shot('lamps-together-under');
// back on board: the head lamp again, the dive light shaped back
const U = await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, P = tw.player, DL = tw.lamps, NF = tw.nightfish, { SHARED } = await import('/shared.js');
  P.setMode('crew'); tw.advance(1.5); tw.crew.standAt(-1.0, 2.0); tw.advance(0.5);
  DL.toggleHead(); tw.advance(1);
  const c = tw.camera; c.position.set(B.position.x + 7, 3.5, B.position.z - 6); c.lookAt(NF.debug.L.px, 0.5, NF.debug.L.pz); c.updateMatrixWorld();
  return { hung: NF.hung, mode: P.mode, slot4: [+SHARED.lampPos.value[4].w.toFixed(2), !!SHARED.lampHold[4]], spotFl: SHARED.spotFl.value };
});
ok('on deck again: the head lamp has slot 4, the hung lamp is still lit, no fluorescence above water', U.hung && U.slot4[0] > 0 && U.slot4[1] && U.spotFl === 0, JSON.stringify(U));
await shot('lamps-together-deck');
ok('no console errors', h.errors.length === 0, h.errors.join(' | '));
await h.close();
console.log(fails ? fails + ' FAILED' : 'lamps together: all checks passed');
process.exitCode = fails ? 1 : 0;
