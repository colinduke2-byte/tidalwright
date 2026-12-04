// Undersize fish: the release prompt, the key, the price rule, the journal row, the swim-off.
// node --import ./tests/zone/on-index.mjs tests/spear5/release.mjs
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/spear5/', { recursive: true });
const shot = async (h, name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: ROOT + 'p4shots/spear5/' + name + '.png', timeout: 300000 }); };
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 640, height: 360 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { __tw.noRender = true; });
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -3, R.z - 6, 0, 0.2, 2);
const info = await h.ev(async () => {
  const C = await import('./catch.js'), sp = __tw.life.fishNear(__tw.player.position.x, -3, __tw.player.position.z, 80).find((f) => C.legalCm(f.species.id) > 0 && f.species.catch?.spear);
  const id = sp.species.id, name = sp.species.name, min = C.legalCm(id);
  return { id, name, min, undersize: C.isUndersize({ speciesId: id, length: (min - 3) / 100 }), keeper: C.isUndersize({ speciesId: id, length: (min + 3) / 100 }),
    loot: C.isUndersize({ speciesId: 'loot-pearl', length: 0.01, loot: true }), unknown: C.legalCm('nope') };
});
ok('fair minimum from species data', info.min > 0, `${info.name}: ${info.min} cm`);
ok('3 cm under is undersize, 3 cm over is not, loot and unknown never', info.undersize && !info.keeper && !info.loot && info.unknown === 0);

// catching an undersize fish raises the prompt and names the reason
const add = (len, kg) => h.ev(([id, name, len, kg]) => { const w = __tw.log.add({ speciesId: id, name, length: len, weight: kg, method: 'spear' }); const b = __tw.state.g.bag; return { where: w, id: b[b.length - 1].id, prompt: document.querySelector('.tw-release').textContent, shown: document.querySelector('.tw-release').classList.contains('show'), toast: document.querySelector('.tw-toast').textContent, pending: !!__tw.log.pending }; }, [info.id, info.name, len, kg]);
const small = await add((info.min - 3) / 100, 1.0);
ok('undersize catch: prompt shown with the key and the reason', small.shown && /Y/.test(small.prompt) && small.pending && /fair size of \d+ cm/.test(small.toast), small.prompt + ' | ' + small.toast);
const price = (id) => h.ev((id) => { const it = [...__tw.state.g.bag, ...__tw.state.g.hold].find((f) => f.id === id); return it ? __tw.market.price(it) : null; }, id);
const keeper = await add((info.min + 3) / 100, 1.0);
ok('a keeper clears the prompt', !keeper.shown && !keeper.pending && !/fair size/.test(keeper.toast));
const pS = await price(small.id), pK = await price(keeper.id);
ok('market pays about 65% for the undersize fish', pS < pK && Math.abs(pS / pK - 0.65) < 0.08, `undersize ${pS} vs keeper ${pK}`);

// release with the key
const small2 = await add((info.min - 2) / 100, 0.8);
const before = await h.ev(() => ({ bag: __tw.state.g.bag.length, rel: __tw.state.g.stats.released | 0, n: __tw.player.spearKit.debug.K.counts.released }));
await h.ev(() => { __tw.player.setMode('dive', { x: __tw.player.position.x, z: __tw.player.position.z, y: -2, facing: 0 }); __tw.advance(0.3); });
await h.page.keyboard.press('KeyY');
await h.adv(0.4);
const after = await h.ev((id) => ({ bag: __tw.state.g.bag.length, has: __tw.state.g.bag.some((f) => f.id === id), rel: __tw.state.g.stats.released | 0, pending: !!__tw.log.pending, shown: document.querySelector('.tw-release').classList.contains('show'),
  toast: document.querySelector('.tw-toast').textContent, swim: __tw.player.spearKit.debug.swim().list.length, n: __tw.player.spearKit.debug.K.counts.released }), small2.id);
ok('Y releases it: out of the bag, counted, prompt gone', !after.has && after.bag === before.bag - 1 && after.rel === before.rel + 1 && !after.pending && !after.shown, JSON.stringify(after));
ok('toast says why and praises', /Released a/.test(after.toast) && /fair size/.test(after.toast), after.toast);
ok('it swims off from the diver', after.swim === 1 && after.n === before.n + 1);
const row = await h.ev(async (id) => { return __tw.journal.ency.records(id); }, info.id);
ok('journal keeps the count on the species page', row && row[6] >= 1, JSON.stringify(row));
// the swimmer is drawn, moves away, and is gone after about two seconds
const sw = await h.ev(() => { const s = __tw.player.spearKit.debug.swim(); const f = s.list[0]; return f ? { x: f.x, z: f.z, vis: [...s.meshes.values()].some((m) => m.visible && m.count > 0) } : null; });
ok('swimmer visible', sw && sw.vis, JSON.stringify(sw));
await h.ev(() => { __tw.noRender = false; }); await shot(h, 'release-swim'); await h.ev(() => { __tw.noRender = true; });
await h.adv(2.6);
const gone = await h.ev(() => ({ n: __tw.player.spearKit.debug.swim().list.length, vis: [...__tw.player.spearKit.debug.swim().meshes.values()].some((m) => m.visible) }));
ok('swimmer gone afterwards, no mesh left visible', gone.n === 0 && !gone.vis);
// pressing Y with nothing pending does nothing
const idle = await h.ev(() => { const n = __tw.state.g.bag.length; return n; });
await h.page.keyboard.press('KeyY'); await h.adv(0.2);
ok('Y with nothing to release does nothing', (await h.ev(() => __tw.state.g.bag.length)) === idle);
// already sold: no ghost release
const small3 = await add((info.min - 2) / 100, 0.8);
await h.ev((id) => __tw.state.removeFish([id]), small3.id); await h.page.keyboard.press('KeyY'); await h.adv(0.2);
ok('a fish sold before the key is pressed is not counted', (await h.ev(() => __tw.state.g.stats.released | 0)) === after.rel);
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
