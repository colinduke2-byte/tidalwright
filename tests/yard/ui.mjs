// Shipyard UI and buying: node tests/yard/ui.mjs   (screenshots into p4shots/yard/, checks printed as rows)
import { open, ROOT } from '../zone/harness.mjs';
const rows = []; const ok = (name, pass, info = '') => (pass || (process.exitCode = 1), rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`));
const shot = async (h, name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: ROOT + 'p4shots/yard/' + name + '.png', timeout: 180000 }); };
let h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 900)));
const r = await h.ev(async () => {
  const { yard, state, boat, player, world } = __tw, o = {};
  o.bench = yard.bench; o.dock = { x: world.dock.x, zroot: world.dock.zroot, zend: world.dock.zend };
  o.boatAtStart = [boat.position.x, boat.position.z].map((v) => +v.toFixed(1)); o.mode = player.mode;
  o.hold0 = state.stat('holdKg');
  o.poor = yard.buyTier(1);
  state.g.money = 100000;
  o.skip = yard.buyTier(2);
  o.buy1 = yard.buyTier(1); o.hold1 = state.stat('holdKg'); o.money1 = state.g.money;
  o.up = yard.buyUp('keel'); o.up2 = yard.buyUp('keel'); o.up3 = yard.buyUp('keel'); o.up4 = yard.buyUp('keel');
  o.look = yard.setLook('hull', 2); o.lookAgain = yard.setLook('hull', 0); o.lookBack = yard.setLook('hull', 2); o.money2 = state.g.money;
  o.name = yard.rename('  Sea <b>Otter</b>!! ');
  __tw.advance(0.1);
  o.shownTier = yard.shown.tier; o.tune = boat.tune.hull; o.wire = yard.wire();
  o.saved = JSON.parse(JSON.stringify(state.g.yard));
  // away from the dock nothing can be bought
  const bp = boat.position.clone(); boat.position.set(bp.x + 500, 0, bp.z - 500);
  o.away = yard.buyUp('rudder'); boat.position.copy(bp);
  state.save();
  return o;
});
ok('bench stands on the dock', !!r.bench, JSON.stringify(r.bench) + ' dock ' + JSON.stringify(r.dock));
ok('too poor: refused with the cause', !r.poor.ok && /Not enough money/.test(r.poor.reason), r.poor.reason);
ok('a boat can be bought out of order (the schooner before the cutter)', r.skip.ok, r.skip.text || r.skip.reason);   // was 'cannot skip a tier': docs/BOATS.md section 4
ok('buy the cutter', r.buy1.ok && r.money1 === 100000 - 13500 - 4000, r.buy1.text);
ok('hold grows with the hull', r.hold1 > r.hold0, `${r.hold0} -> ${r.hold1} kg`);
ok('upgrade levels: basic, good, best, and no fourth', r.up.ok && r.up2.ok && r.up3.ok && !r.up4.ok, `${r.up.text} / ${r.up2.text} / ${r.up3.text} / ${r.up4.reason}`);
ok('paint is paid once', r.look.ok && r.lookAgain.ok && r.lookBack.ok && r.money2 === r.money1 - 600 - 1800 - 5400 - 200, `money ${r.money2}`);
ok('name is cleaned', r.name.ok && r.saved.name === 'Sea bOtterb', r.saved.name);
ok('the boat that is drawn is the cutter', r.shownTier === 1 && r.tune > 1, `tune.hull ${r.tune}, wire "${r.wire}"`);
ok('away from the dock: refused', !r.away.ok, r.away.reason);
// the panel
await h.ev(() => { __tw.yard.open(); });
await shot(h, 'ui-boats');
await h.page.keyboard.press('Digit2'); await shot(h, 'ui-upgrades');
await h.page.keyboard.press('Digit3'); await shot(h, 'ui-fitting');
await h.page.keyboard.press('Digit4'); await shot(h, 'ui-paint');
await h.page.keyboard.press('ArrowDown'); await h.page.keyboard.press('ArrowDown');
const focus = await h.ev(() => document.activeElement?.dataset?.key || '');
ok('arrow keys move the focus', !!focus, focus);
await h.page.keyboard.press('Escape');
ok('Esc closes, and the pause menu stays shut', await h.ev(() => !__tw.yard.isOpen && !__tw.menu.isOpen));
// the bench: walk up and press E
const e = await h.ev(async () => {
  const { yard, player, state, cam } = __tw;
  player.setMode('walk', { x: yard.bench.x + 0.9, z: yard.bench.z, facing: 0 });
  __tw.freeze = true; __tw.advance(0.3);
  const near = player.nearby || null;
  __tw.pressed.add('KeyE'); __tw.advance(0.05);
  const r = { open: yard.isOpen, prompt: document.querySelector('.hint')?.textContent?.slice(0, 80) };
  yard.close(); __tw.freeze = false; return r;
});
ok('E at the bench opens the shipyard', e.open, JSON.stringify(e));
await h.ev(() => { const { yard, player, camera } = __tw; __tw.freeze = true; player.setMode('walk', { x: yard.bench.x + 2.4, z: yard.bench.z + 2.2, facing: Math.PI }); __tw.cam.reset(Math.PI * 0.75, 0.25); __tw.cam.zoom = 0.5; __tw.freeze = false; });
await h.page.waitForTimeout(4000); await shot(h, 'bench-on-dock');
const errs1 = h.errors.slice();
// reload: the save brings her back
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.yard, null, { timeout: 120000 });
const again = await h.ev(() => { const { yard, state, boat } = __tw; state.load(); __tw.advance(0.1); return { rec: state.g.yard, shown: yard.shown.tier, hull: boat.tune.hull, hold: state.stat('holdKg') }; });
ok('saved boat comes back after a reload', again.rec.tier === 1 && again.shown === 1 && again.rec.up.keel === 3 && again.rec.look.hull === 2 && again.rec.name === 'Sea bOtterb', JSON.stringify(again));
// an old save without a shipyard record: the sloop with what you had
const old = await h.ev(() => {
  const key = __tw.state.saveKey;   // (not the first key with upgrades: the rolling backups and before-update copies have them too, and editing one of those leaves the real save alone)
  if (!localStorage[key]) return { key: null };
  return { key }; });
if (old.key) {
  await h.ev((key) => { const g = JSON.parse(localStorage[key]); delete g.yard; g.upgrades.sails = 2; localStorage[key] = JSON.stringify(g); }, old.key);
  await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.yard, null, { timeout: 120000 });
  const o2 = await h.ev(() => { const { state, yard, boat } = __tw; state.load(); __tw.advance(0.1); return { rec: state.g.yard, shown: yard.shown.tier, sails: state.upgradeLevel('sails'), hull: boat.tune.hull, plan: !!boat.sailPlan }; });
  ok('old save loads into the sloop with its upgrades', o2.rec.tier === 0 && o2.shown === 0 && o2.sails === 2 && o2.hull === 1 && !o2.plan, JSON.stringify(o2));
} else ok('old save test: found the save key', false);
const errs = errs1.concat(h.errors);
await h.close();
for (const l of rows) console.log(l); rows.length = 0;
// 4K
h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width: 3840, height: 2160 });
await h.ev(() => { __tw.state.g.money = 20000; __tw.yard.open(); });
await h.page.waitForTimeout(3000); await h.ev(() => { __tw.noRender = true; __tw.freeze = true; });   // one drawn frame behind the panel is enough at this size
await h.page.screenshot({ path: ROOT + 'p4shots/yard/ui-boats-4k.png', timeout: 240000 });
const px = await h.ev(() => ({ font: getComputedStyle(document.querySelector('.twy-root')).fontSize, small: Math.min(...[...document.querySelectorAll('.twy-panel *')].filter((e) => e.childElementCount === 0 && e.textContent.trim()).map((e) => parseFloat(getComputedStyle(e).fontSize))) }));
ok('4K: text is large enough', px.small >= 20, JSON.stringify(px));
errs.push(...h.errors); await h.close();
for (const l of rows) console.log(l);
console.log('console errors:', errs.length); for (const e of errs.slice(0, 10)) console.log('  ', e.slice(0, 300));
