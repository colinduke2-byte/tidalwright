// Screenshots for the spear work (agent Y) -> p4shots/spear/. node tests/spear/shots.mjs
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/spear/'; mkdirSync(OUT, { recursive: true });
const h = await open('index-spear.html', 'play=1&hour=11&mute=1');
await h.ev(() => { __tw.cam.debug.forceFallback(); __tw.cam.debug.forceCapture(true); __tw.player.spearKit.rng = () => 0.3; try { localStorage.clear(); } catch (e) {} });
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -3, R.z - 6, 0, 0.2, 3);
const shot = async (name) => { await h.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + name + '.png' }); console.log('shot', name, JSON.stringify(await h.ev(() => { const P = __tw.player, k = P.spearKit; return { state: P.debug.spear.state, hud: k.debug.hud.textContent, msg: P.message, gear: k.gear.id, bands: k.bands, stringer: P.stringer, calls: __tw.renderer.info.render.calls }; }))); };
// set up a throw at a fish `dist` away; returns after the button is down and the aim has settled
const setup = (lvl, dist, kg, opts = {}) => h.ev(([lvl, dist, kg, opts]) => {
  const T = __tw, P = T.player, kit = P.spearKit, el = T.renderer.domElement;
  T.state.g.upgrades.spear = lvl; const d = kit.data(); d.float = opts.float ? 1 : 0; d.tips[opts.tip ?? 'flopper'] = 1; d.tip = opts.tip ?? 'flopper'; d.pressure = {}; kit.craft = false;
  if (!T.life._fn) { T.life._fn = T.life.fishNear; T.life.fishNear = (...a) => { const r = T.life._fn(...a); if (T.life._kg) for (const q of r) q.weight = T.life._kg; return r; }; }
  T.life._kg = 0;
  const pick = () => { const p = P.position; return T.life.fishNear(p.x, p.y, p.z, 70).filter((f) => f.species.family === 'bony' && f.y < -2.5 && f.species.beh.kind !== 'school' && !f.species.protect && f.length > 0.25); };
  const fs = pick(); const f0 = fs[opts.seed ?? 0]; window._key = (f) => f.pop === f0.pop && f.index === f0.index; window._pick = pick;
  P.breath = 1; P.setMode('dive', { x: f0.x, z: f0.z - dist, y: Math.max(f0.y + 0.4, T.world.groundAt(f0.x, f0.z - dist) + 0.9), facing: 0 }); P.velocity.set(0, 0, 0); T.cam.reset(0, 0.2); T.cam.settle(); T.advance(lvl >= 2 ? 3 : 0.8); T.life._kg = kg;
  window._centre = () => { for (let k = 0; k < 6; k++) { const f = pick().find(window._key); if (!f) return; const v = T.camera.position.clone().set(f.x, f.y, f.z).project(T.camera); T.cam.turn(v.x * 640 * 0.0011, -v.y * 360 * 0.0011); T.advance(1 / 30); } };
  window._centre(); el.dispatchEvent(new PointerEvent('pointerdown', { button: 0 })); T.advance(0.3); window._centre(); T.advance(0.5); window._centre();
  return f0.species.name;
}, [lvl, dist, kg, opts]);
const release = () => h.ev(() => window.dispatchEvent(new PointerEvent('pointerup', { button: 0 })));
const until = (st, max = 300) => h.ev(([st, max]) => { for (let i = 0; i < max; i++) { __tw.advance(1 / 30); __tw.player.breath = 1; if (st.includes(__tw.player.debug.spear.state)) return true; } return false; }, [st, max]);
// 1 aim: pole spear drawn on a fish
console.log(await setup(0, 4.5, 0)); await shot('1-aim');
// 2 flight and 3 hit: the sling at a far fish
await release(); await h.ev(() => __tw.advance(1 / 30)); await h.ev(() => { __tw.life._kg = 0; });
await setup(1, 8, 0, { seed: 1 }); await release(); await h.ev(() => { __tw.advance(2 / 30); }); await shot('2-flight');
await until(['hitstop', 'stop']); await shot('3-hit'); await until(['hand']); await h.adv(0.4);
// 4 stringer: three speared fish at the hip
await h.ev(() => { const T = __tw; T.life._kg = 0; T.state.g.upgrades.spear = 0; T.state.g.bag.length = 0; const fs = window._pick().slice(0, 3); for (const f of fs) T.state.addCatch({ speciesId: f.species.id, name: f.species.name, length: f.length, weight: f.weight, method: 'spear' }); T.cam.reset(1.9, 0.15); T.cam.settle(); T.advance(0.5); });
await shot('4-stringer');
await h.ev(() => { __tw.keys.add('KeyW'); __tw.advance(1.2); }); await shot('4b-stringer-swimming'); await h.ev(() => { __tw.keys.delete('KeyW'); __tw.state.g.bag.length = 0; __tw.advance(0.3); });
// 5 speargun: one band back on after a shot
await setup(2, 6, 0, { seed: 2 }); await release(); await until(['hand']); await h.ev(() => { __tw.advance(0.3 + 0.75); __tw.cam.reset(2.2, 0.1); __tw.cam.settle(); __tw.advance(1 / 30); }); await shot('5-speargun-reload');
// 6 a big fish on the float line
await h.adv(3); await setup(2, 5, 22, { float: true, tip: 'slip', seed: 0 }); await release(); const f = await until(['fight'], 60);
if (f) { await h.ev(() => { for (let i = 0; i < 75; i++) { __tw.player.breath = 1; __tw.advance(1 / 30); } const T = __tw, S = T.player.debug.spear, P = T.player.position; T.cam.reset(Math.atan2(S.pos.x - P.x, S.pos.z - P.z), -0.25); T.cam.settle(); T.advance(1 / 30); }); await shot('6-big-fish-float-line'); await until(['hand', 'lost'], 900); await shot('6b-after-the-fight'); }
else console.log('no fight this time', await h.ev(() => JSON.stringify(__tw.player.debug.spear.shot)));
// 7 the market tab
await h.ev(() => { const T = __tw; T.life._kg = 0; T.state.g.money = 400; T.market.unlockAll?.(); T.market.open?.(); document.querySelector('.twm-groups [data-group="diving"]')?.click(); });   // Phase 14 (SH-03): Spear gear is in the Diving group
const tab = await h.page.$('[data-tab="spear"]'); if (tab) { await tab.click(); await shot('7-market-spear-gear'); } else console.log('market tab not found (market.open missing?)');
await h.close();
