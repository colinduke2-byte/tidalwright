// The quests that keep or free small fish, played with the real net and rod; two rewards at once; the tips' watch: on index.html (from disk)
//   node --import ./tests/zone/on-index.mjs tests/progress/play.mjs
import { open } from '../tackle/harness.mjs';
const h = await open('index.html', 'play=1&mode=walk&px=0.5&pz=-49.5&face=3.14&cam=3.14&tool=rod&t=5');
const out = await h.ev(async () => {
  const tw = __tw, f = tw.fishing, d = f.debug, el = tw.renderer.domElement, L = [], g = tw.state.g;
  const ok = (n, c, i = '') => L.push(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? ': ' + i : ''}`);
  tw.freeze = true; tw.noRender = true; tw.cam?.debug?.forceFallback?.(); tw.player.aim = null; g.money = 5000;
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })), up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  const adv = (s) => tw.advance(s), H = 1 / 30, until = (fn, max) => { let t = 0; while (!fn() && t < max) { adv(0.1); t += 0.1; } return fn(); };
  const at = (id, c) => { g.quests = { a: { [id]: { s: 2, c, n: 0, day: 1 } }, d: {}, keep: [] }; }, step = (id) => g.quests.a[id]?.s ?? 'done';
  const N = d.nets.debug; f.tackle.buyGear('cast-net'); d.changeTo('cast-net'); adv(0.2);
  const throwNet = (sp) => { N.force = sp; until(() => d.rawState === 'idle' && d.nets.debug.state === 'idle', 15); adv(0.6); d.events.length = 0; down(); adv(1); up(); until(() => d.events.some((e) => /^net:castnet/.test(e)), 9); return d.events.find((e) => /^net:castnet/.test(e)); };
  let bag = g.bag.length;
  at('q23', 'b'); let e = throwNet('sardine'); ok('let the school go: every sardine back, none in the well', e === 'net:castnet:0:0:3' && step('q23') === 3, `${e} step ${step('q23')}`);
  at('q23', 'a'); e = throwNet('sardine'); ok('keep a few: into the well, and it counts', e === 'net:castnet:0:3:0' && step('q23') === 3, `${e} step ${step('q23')}`);
  at('q06', 'b'); e = throwNet('stripedmullet'); ok('let the mullet go', /:0:0:3$/.test(e) && step('q06') === 3 && g.bag.length === bag, `${e} step ${step('q06')}`);
  g.quests = { a: {}, d: {}, keep: [] }; e = throwNet('stripedmullet'); ok('with no quest a mullet is kept, as before', /:3:0:0$/.test(e), e);
  // the rod: a French grunt let go
  d.changeTo('bait'); adv(0.3); at('q05', 'a'); bag = g.bag.length; d.forceSpecies = 'frenchgrunt'; d.force('fight'); let t = 0, held = false;
  while (d.rawState === 'fight' && t < 120) { const F = d.fight, want = F.T < 0.62 && !d.fishRun; if (want && !held) { down(); held = true; } else if (!want && held) { up(); held = false; } adv(H); t += H; }
  if (held) up(); ok('a small grunt on the rod goes back', step('q05') === 3 && g.bag.length === bag, `end ${d.lastEnd} step ${step('q05')}`);
  adv(0.2); L.push('INFO screen says: ' + [...document.querySelectorAll('body *')].filter((x) => !x.children.length && /let go/i.test(x.textContent) && !/script|style/i.test(x.tagName)).map((x) => x.textContent).slice(0, 3).join(' | '));
  // two jobs finished by one act: one notice after the other
  tw.missions.toast('one'); tw.missions.toast('two'); const T = () => document.querySelector('.twb-toast').textContent; const a = T(); await new Promise((r) => setTimeout(r, 6200)); ok('two notices, one after the other', a === 'one' && T() === 'two', `${a} ${T()}`);
  // the board, the tips' watch and the achievements' part in the live game
  ok('the boards have work', tw.missions._generate('gull', g.day).length >= 3); adv(1); ok('nothing taught that was not needed', !g.tips.seen.tack && !g.tips.seen.dock, JSON.stringify(g.tips.seen));
  return L;
});
console.log(out.join('\n')); console.log((h.errors || []).slice(0, 5).join('\n')); await h.close?.(); process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
