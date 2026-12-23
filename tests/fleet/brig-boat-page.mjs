// The ship's boat in the real page (shipsboat.js with the shipyard, rowing, the prompts and the save):
//   node --import ./tests/zone/on-index.mjs tests/fleet/brig-boat-page.mjs [shots dir]
// A new game; the brigantine is bought and anchored off; the boat is lowered with E on deck by it; the shipyard draws the
// dinghy and will do no work on the ship while it is out; the boat is rowed away with W; the game is saved from the pause
// menu, the page reloaded and Continue pressed: the boat is still out where it was and the ship at her anchor where she lay.
// Rowed back alongside, E hoists it: she is the brigantine again, at anchor, with her boat on its chocks. With a shots dir,
// pictures: the boat on its chocks, in the water alongside, and rowing away from her.
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = process.argv[2] || '';
if (out) mkdirSync(out, { recursive: true });
let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${!ok && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };
const h = await open('index.html', 'mute=1', { width: 1280, height: 720 });
h.page.setDefaultTimeout(300000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); if (!b) return false; b.click(); return true; }, act);
check(await click('new'), 'title: New game');
await q(() => document.querySelector('.twk [data-act="done"]')?.click());
const shot = async (name, view) => {
  if (!out) return;
  await q((view) => {
    const tw = window.__tw, s = document.getElementById('tw-hide-ui') || Object.assign(document.createElement('style'), { id: 'tw-hide-ui' });
    s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
    tw.noRender = false; tw.freeze = true; tw.advance(0.05);
    const S = tw.shipsBoat.debug.ship, r = S ? S.rec : { x: tw.boat.position.x, z: tw.boat.position.z, h: tw.boat.heading };
    const f = { x: Math.sin(r.h), z: Math.cos(r.h) }, px = f.z, pz = -f.x, at = (fw, sd, y) => [r.x + f.x * fw + px * sd, y, r.z + f.z * fw + pz * sd];
    const look = (p, q) => { tw.camera.position.set(...p); tw.camera.lookAt(...q); tw.camera.updateMatrixWorld(); };
    if (view === 'chocks') look(at(-2.5, 4.5, 4.2), at(3.6, 0, 1.8));
    else if (view === 'alongside') look(at(-6, 16, 5), at(4, 1.5, 1.5));
    else if (view === 'away') look(at(-14, 30, 9), at(6, 6, 1.5));
  }, view);
  await h.shot('../../' + out + '/' + name);
  await q(() => { window.__tw.noRender = true; document.getElementById('tw-hide-ui').textContent = ''; });
};
// the brigantine, bought and anchored off in daylight and calm
const set = await q(async () => {
  const tw = window.__tw, Y = await import('/shipyard.js'), tier = Y.tierOf('brig');
  for (let i = 0; i < 100 && !(tw.people && tw.fly && tw.fishing); i++) await new Promise((r) => setTimeout(r, 100));
  tw.state.g.money = 1e6; tw.yard.open({ x: 0, z: 0, r: 1e9, name: 'the test harbour' }); tw.yard.close();
  const b = tw.yard.buyTier(tier); tw.advance(0.8);
  tw.weather.force('calm', { instant: true }); tw.state.g.time = 11 * 50;
  tw.player.setMode('helm'); tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; tw.advance(1);
  const a = tw.boat.restoreRig({ anchor: 1 }); tw.advance(1);
  const hintHelm = document.getElementById('hint').textContent;
  tw.player.setMode('crew'); tw.crew.standAt(0.9, -4.0); tw.advance(0.4);
  const hintDeck = document.getElementById('hint').textContent;
  tw.player.setMode('helm'); tw.advance(0.2);
  return { bought: b.ok || b.reason, tier, shown: tw.yard.shown.tier, anchored: a.anchored, state: tw.boat.anchorState, hasBoat: !!tw.boat.debug.model.root.getObjectByName('ship-boat'), hintHelm, hintDeck };
});
console.log(JSON.stringify(set));
check(set.shown === set.tier && set.anchored && set.hasBoat, 'the brigantine, at anchor, her boat on its chocks');
check(/leave the helm, then E by it on deck lowers it/.test(set.hintHelm), 'at her helm at anchor the hint-line says how to lower the boat', set.hintHelm);
check(/E by the boat on deck lowers the ship's boat/.test(set.hintDeck), 'on deck away from it too', set.hintDeck);
await shot('boat-chocks', 'chocks');
// on deck by the boat: E lowers it
const low = await q(() => {
  const tw = window.__tw, B = tw.boat;
  tw.player.setMode('crew'); tw.crew.standAt(0.9, 3.0); tw.advance(0.4);
  const prompt = tw.player.prompt;
  const ship = { x: B.position.x, z: B.position.z, h: B.heading };
  tw.pressed.add('KeyE'); tw.advance(0.1); tw.pressed.delete('KeyE'); tw.advance(1.8);   // (over the rail and down on to the thwart: 1.2 s)
  return { prompt, ship, out: tw.shipsBoat.out, shown: tw.yard.shown.tier, rec: tw.yard.record.tier, oars: tw.rowing.out, mode: tw.player.mode, block: tw.yard.buyUp ? (tw.yard.buyUp('winch') || {}).reason : '',
    travel: (tw.travel.fastQuoteTo('home') || {}).reason || '', shipDrawn: !!tw.shipsBoat.ship && tw.shipsBoat.ship.parent === tw.scene, off: tw.shipsBoat.offSide().d, said: (document.body.innerText.match(/ship's boat is in the water[^\n]*/) || [''])[0] };
});
console.log(JSON.stringify(low));
check(low.prompt === "E lower the ship's boat", `on deck by the boat the prompt is "${low.prompt}"`);
check(low.out && low.shown === 4 && low.rec !== 4, 'E lowers it: the dinghy is drawn and sailed, the ship is still the boat owned');
check(low.oars && low.mode === 'helm', 'in the boat with the oars out');
check(low.shipDrawn && low.off > 0.4 && low.off < 3, `the ship at anchor beside it (${low.off.toFixed(2)} m off her side)`);
check(/ship's boat/.test(low.block || ''), `the shipyard waits for the boat ("${low.block}")`);
check(/in the water/.test(low.said), 'the message says what to do');
check(/ship's boat/.test(low.travel), `fast travel waits for it too ("${low.travel}")`);
await shot('boat-alongside', 'alongside');
// row away with W for 15 s
const away = await q(() => { const tw = window.__tw; tw.keys.clear(); tw.keys.add('KeyD'); tw.advance(3); tw.keys.clear(); tw.keys.add('KeyW'); tw.advance(15); tw.keys.clear(); tw.advance(1);
  return { d: tw.shipsBoat.offSide().d, x: tw.boat.position.x, z: tw.boat.position.z, h: tw.boat.heading, hoist: tw.shipsBoat.canHoist().text }; });
console.log(JSON.stringify(away));
check(away.d > 8, `rowed ${away.d.toFixed(1)} m off her`);
check(/alongside/.test(away.hoist), 'out there it will not hoist');
await shot('boat-away', 'away');
// save, reload, continue
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.3));
check(await click('save'), 'pause menu: Save game');
await q(() => window.__tw.advance(0.3));
const saved = await q(() => { const g = JSON.parse(localStorage.getItem('tidewright.save.v1') || '{}'), w = g.world || (g.g && g.g.world) || null; return JSON.stringify(g).match(/"boat":\{"x":(-?[\d.e-]+),"z":(-?[\d.e-]+)/)?.slice(1).map(Number) || null; });
console.log('saved boat', JSON.stringify(saved));
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
await click('continue'); await q(() => { const T = window.__tw; for (let i = 0; i < 4; i++) T.advance(0.1); });
const back = await q(() => { const tw = window.__tw, S = tw.shipsBoat; return { out: S.out, shown: tw.yard.shown.tier, rec: tw.yard.record.tier, x: tw.boat.position.x, z: tw.boat.position.z,
  ship: S.debug.ship ? { x: S.debug.ship.rec.x, z: S.debug.ship.rec.z, h: S.debug.ship.rec.h, drawn: S.ship.parent === tw.scene, boatHidden: !S.ship.getObjectByName('ship-boat').visible } : null }; });
console.log(JSON.stringify(back));
check(back.out && back.shown === 4 && back.rec === set.tier, 'after the reload the boat is still out and the ship still the one owned');
check(saved && Math.hypot(back.x - saved[0], back.z - saved[1]) < 1, 'the boat where it was saved', { saved, back: [back.x, back.z] });
check(back.ship && back.ship.drawn && Math.hypot(back.ship.x - low.ship.x, back.ship.z - low.ship.z) < 0.5 && back.ship.boatHidden, 'the ship at her anchor where she lay, without her boat');
// back alongside (put there), E hoists it
const up = await q(() => {
  const tw = window.__tw, S = tw.shipsBoat, r = S.debug.ship.rec, f = { x: Math.sin(r.h), z: Math.cos(r.h) }, off = S.debug.ship.prof.beam(3) + 2.0;
  tw.player.setMode('helm'); tw.boat.position.x = r.x + f.x * 4.5 + f.z * off; tw.boat.position.z = r.z + f.z * 4.5 - f.x * off; tw.boat.heading = r.h; tw.boat.speed = 0; tw.advance(0.5);
  const prompt = tw.player.prompt;
  tw.pressed.add('KeyE'); tw.advance(0.1); tw.pressed.delete('KeyE'); tw.advance(1);
  return { prompt, out: S.out, shown: tw.yard.shown.tier, x: tw.boat.position.x, z: tw.boat.position.z, rx: r.x, rz: r.z, anchor: tw.boat.anchorState, oars: tw.rowing.out,
    onChocks: !!tw.boat.debug.model.root.getObjectByName('ship-boat')?.visible, gone: !S.ship };
});
console.log(JSON.stringify(up));
check(up.prompt === "E hoist the ship's boat aboard", `alongside the prompt is "${up.prompt}"`);
check(!up.out && up.shown === set.tier && up.gone, 'E hoists it: she is the brigantine again');
check(Math.hypot(up.x - up.rx, up.z - up.rz) < 1 && up.anchor === 'set', 'where she lay, at anchor');
check(up.onChocks && !up.oars, 'the boat on its chocks, the oars in');
const errs = h.errors.filter((e) => !/favicon|net::|Failed to load resource/.test(e));
check(!errs.length, 'no errors in the page', errs.slice(0, 5));
await h.close();
console.log(fails ? `${fails} FAILED` : "all ship's boat page checks pass");
process.exit(fails ? 1 : 0);
