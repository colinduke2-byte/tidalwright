// Browser test (cooking.js): cook a dish on the deck grill at sea, sail to Gullhaven, sell it at the quay market.
//   node --import ./tests/zone/on-index.mjs tests/cook/grill-gullhaven.mjs
// Checks: E at the sloop's grill opens the cook panel; the dish cooks with the timing bar (the real button, real time);
// eating gives the buff (longer breath); the quay market stands by the cart at Gullhaven and E opens it; the dish sells
// for its price; a fish sells and its price drops after the sale; the register pays for a marlin record; the crater molly
// is let go and never sold; no console errors. Screenshots go to p6shots/cook/ (not committed).
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = new URL('../../p6shots/cook/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1100, height: 680 });
let fails = 0; const ok = (c, m, x) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${x !== undefined ? '  ' + JSON.stringify(x) : ''}`); if (!c) fails++; };
// screenshots are for looking at, not part of the verdict: a slow software renderer may miss one
const shot = async (n) => { try { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + n + '.png', timeout: 60000 }); } catch (e) { console.log(`    (screenshot ${n} skipped: ${e.message.split('\n')[0]})`); } };
const press = async (key) => { await h.page.keyboard.press(key); await h.ev(() => window.__tw.advance(0.15)); };

// ── at sea on the sloop, by the grill ──
const A = await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true;
  tw.state.newGame(); tw.state.g.money = 500;
  tw.weather.force('calm', { instant: true }); tw.state.g.time = 12 * 50;
  tw.player.setMode('helm'); tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; if (tw.boat.setAnchor) tw.boat.setAnchor(true); tw.advance(1);
  tw.crew.standAt(0, -2); tw.advance(0.3);
  const g = tw.cabins.debug.deckSpots().find((d) => d.id === 'grill');
  // beside the grill, clear of the tiller (where E takes the helm): the first spot on a small grid that offers the grill
  let spot = null;
  for (const dx of [0.4, -0.4, 0.5, -0.5]) for (const dz of [0, 0.2, -0.2]) { if (spot) break; tw.crew.standAt(g.x + dx, g.z + dz); tw.advance(0.3); if (tw.player.prompt === 'E cook at the grill') spot = [dx, dz]; }
  // a bluestripe snapper and a lime
  tw.state.addCatch({ speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.3, weight: 0.45, method: 'rod' }, { nearBoat: true });
  tw.cooking.addIngredient('lime', 1);
  return { prompt: tw.player.prompt, grill: g, spot, breath0: tw.state.stat('breathSeconds') };
});
ok(A.prompt === 'E cook at the grill', 'standing at the sloop\'s grill the prompt is "E cook at the grill"', A.prompt);
await press('KeyE');
const B = await h.ev(() => ({ open: window.__tw.cooking.isOpen, title: document.querySelector('.twc-panel .twm-head b')?.textContent, paused: window.__tw.state.paused,
  canCook: !!document.querySelector('[data-act=cook][data-id=bluestripelime]:not([disabled])') }));
ok(B.open && B.title === 'Deck grill' && B.paused, 'E opens the cook panel at the deck grill (the game pauses)', B);
ok(B.canCook, 'grilled bluestripe snapper with lime can be cooked');
await shot('1-grill-panel');
const clickT = (sel) => h.ev((q) => { const b = document.querySelector(q); if (b) b.click(); return !!b; }, sel);   // DOM clicks, as the other panel tests do
// watch the bar inside the page (no round trips) and press the button once the mark is in the gold band
const tookAt = await h.ev(() => new Promise((res) => {
  document.querySelector('[data-act=cook][data-id=bluestripelime]').click();   // the real Cook button, then the real bar
  const t0 = performance.now();
  const look = () => { const m = document.querySelector('.twc-mark'), x = m ? parseFloat(m.style.left) : NaN;
    if (!m) return res('gone after ' + Math.round(performance.now() - t0) + ' ms');
    if (x >= 66) { document.querySelector('[data-act=take]').click(); return res(x); }
    setTimeout(look, 15); };
  look();
}));
console.log('    taken off at', tookAt);
const C = await h.ev(() => { const c = window.__tw.state.g.cook; return { dishes: c.dishes.map((d) => ({ ...d })), bag: window.__tw.state.g.bag.length, note: document.querySelector('.twc-panel .twm-note')?.textContent, bait: window.__tw.state.g.tackle?.n?.['chum-strip'] ?? 0 }; });
ok(C.dishes.length === 1 && C.dishes[0].r === 'bluestripelime' && C.bag === 0, 'the snapper went into the dish', C.dishes);
ok(C.dishes[0] && C.dishes[0].q >= 0.9, 'taken off in time: the dish came out well', C.dishes[0]?.q);
console.log('   ', C.note);
await shot('3-dish');
await h.ev(() => window.__tw.cooking.close());

// ── a second dish to eat: the buff ──
const E = await h.ev(() => {
  const tw = window.__tw, c = tw.state.g.cook;
  c.dishes.push({ r: 'octopuscoconut', q: 1, v: 60, at: tw.state.g.day + tw.state.g.time / 1200 });
  tw.cooking.open('station', 'grill'); document.querySelector('[data-act=tab][data-tab=dishes]').click();
  const i = c.dishes.findIndex((d) => d.r === 'octopuscoconut'); document.querySelector(`[data-act=eat][data-i="${i}"]`).click();
  tw.cooking.close(); tw.advance(1.2);
  return { breath: tw.state.stat('breathSeconds'), chip: document.querySelector('.twc-chip')?.textContent, hidden: document.querySelector('.twc-chip')?.hidden };
});
ok(E.breath === A.breath0 + 18, 'eating octopus in coconut broth adds 18 s of breath', [A.breath0, E.breath]);
ok(!E.hidden && /Longer breath/.test(E.chip || ''), 'the buff shows in the corner', E.chip);

// ── luck: eat grilled goatfish, and uncommon fish bite more often (through fishing.js BITE_HOOKS, chained with events.js) ──
const LK = await h.ev(async () => {
  const tw = window.__tw, F = await import('./fishing.js'), sp = { id: 'wahoo', rarity: 'uncommon' }, com = { id: 'snapper', rarity: 'common' };
  const w0 = F.BITE_HOOKS.weight(sp, 160, -260, 20), c0 = F.BITE_HOOKS.weight(com, 160, -260, 20);
  const c = tw.state.g.cook; c.dishes.push({ r: 'goatfishsalt', q: 1, v: 20, at: tw.state.g.day + tw.state.g.time / 1200 });
  tw.cooking.open('station', 'grill'); document.querySelector('[data-act=tab][data-tab=dishes]').click();
  document.querySelector(`[data-act=eat][data-i="${c.dishes.findIndex((d) => d.r === 'goatfishsalt')}"]`).click(); tw.cooking.close(); tw.advance(1.2);
  return { ratio: F.BITE_HOOKS.weight(sp, 160, -260, 20) / w0, common: F.BITE_HOOKS.weight(com, 160, -260, 20) / c0, breath: tw.state.stat('breathSeconds') };
});
ok(Math.abs(LK.ratio - 1.15) < 1e-6 && Math.abs(LK.common - 1) < 1e-9, 'grilled goatfish: uncommon fish bite 15% more, common fish the same', LK);
ok(LK.breath === A.breath0 + 8 * 0.5, 'the octopus broth stays on as a small side buff at half strength', LK.breath);

// ── Gullhaven: the quay market by the cart ──
const G = await h.ev(async () => {
  const tw = window.__tw, T = tw.town; tw.freeze = true;
  const L = T.layout || T.computeLayout();
  __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 80 && !T.built; i++) tw.advance(0.5);
  for (let i = 0; i < 4; i++) tw.advance(0.25);
  const q = tw.cooking.quay; if (!q) return { built: T.built, quay: null };
  __twTeleport(q.x + 0.8, q.z + 0.8, 'walk'); tw.advance(0.5);
  const it = tw.state.nearestInteractable(tw.player.position.x, tw.player.position.z);
  return { built: T.built, quay: { x: q.x, z: q.z }, it: it && it.id, label: it && it.label, ground: tw.world.groundAt(q.x, q.z) };
});
ok(G.built && G.quay, 'Gullhaven is built and the quay market stands at the root of the quay', G);
ok(G.it === 'quay-market' && G.label === 'E open the quay market', 'beside the cart, E opens the quay market', G.label);
await h.ev(() => { window.__tw.camera.position.set(window.__tw.cooking.quay.x + 6, 4, window.__tw.cooking.quay.z + 6); });
await press('KeyE');
const H = await h.ev(() => ({ open: window.__tw.cooking.isOpen, title: document.querySelector('.twc-panel .twm-head b')?.textContent }));
ok(H.open && H.title === 'Quay market, Gullhaven', 'the quay market panel opens', H);
await clickT('[data-act=tab][data-tab=dishes]');
await shot('4-quay-dishes');
const S = await h.ev(() => {
  const tw = window.__tw, c = tw.state.g.cook, i = c.dishes.findIndex((d) => d.r === 'bluestripelime');
  const price = tw.cooking.dishPrice(c.dishes[i]), m0 = tw.state.g.money, rep0 = c.rep.gull;
  document.querySelector(`[data-act=sell-dish][data-i="${i}"]`).click();
  return { price, got: tw.state.g.money - m0, left: c.dishes.filter((d) => d.r === 'bluestripelime').length, note: document.querySelector('.twc-panel .twm-note')?.textContent, rep: c.rep.gull - rep0 };
});
ok(S.got === S.price && S.price > 0 && S.left === 0, 'the dish sells at Gullhaven for its price', S);
console.log('   ', S.note);

// ── fish at the quay: moving prices; the register; the molly ──
const F = await h.ev(() => {
  const tw = window.__tw, st = tw.state, add = (id, name, L, kg) => st.addCatch({ speciesId: id, name, length: L, weight: kg, method: 'rod' }, { nearBoat: false });
  st.g.bag = []; add('snapper', 'Red snapper', 0.5, 2); add('snapper', 'Red snapper', 0.5, 2);
  const p1 = tw.cooking.quayPrice(st.g.bag[0]), m0 = st.g.money;
  document.querySelector('[data-act=tab][data-tab=sell]').click();
  document.querySelector('[data-act=sell][data-line="snapper"]').click();
  const got = st.g.money - m0, p2 = tw.cooking.quayPrice(st.g.bag[0]);
  add('marlin', 'Atlantic blue marlin', 2.8, 160);
  add('sulphurmolly', 'Sulphur molly', 0.06, 0.02);
  return { p1, got, p2, pend: st.g.cook.reg.pend.map((p) => p.slice()) };
});
ok(F.got === F.p1 && F.p2 < F.p1, 'a snapper sells at its quay price, and the next one fetches less', F);
ok(F.pend.length === 2 && F.pend.some((p) => p[0] === 'marlin') && F.pend.some((p) => p[0] === 'sulphurmolly'), 'the marlin and the molly are written in the catch register', F.pend);

const R = await h.ev(() => {
  const tw = window.__tw, st = tw.state, m0 = st.g.money;
  const molly = st.g.bag.some((f) => f.speciesId === 'sulphurmolly'), sellRows = [...document.querySelectorAll('[data-act=sell]')].map((b) => b.dataset.line);
  document.querySelector('[data-act=tab][data-tab=register]').click();
  document.querySelector('[data-act=claim]').click();
  return { molly, sellRows, paid: st.g.money - m0, note: document.querySelector('.twc-panel .twm-note')?.textContent, homeSell: tw.market.groups().some((g) => g.id === 'sulphurmolly') };
});
ok(!R.molly && !R.homeSell, 'the sulphur molly was let go: it is not in the bag and no market lists it', R);
ok(R.paid > 0, 'handing in the records pays', R.paid);
await shot('5-register');
await h.ev(() => window.__tw.cooking.close());
const P = await h.ev(() => ({ paused: window.__tw.state.paused, open: window.__tw.cooking.isOpen }));
ok(!P.paused && !P.open, 'closing the panel unpauses the game');

console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
ok(!h.errors.length, 'no console errors');
console.log(fails ? `${fails} FAILED` : 'all passed');
await h.close();
process.exit(fails ? 1 : 0);
