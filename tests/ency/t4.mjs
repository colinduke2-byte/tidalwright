// Numeric checks on 112 species: filters, search, sort, keyboard, speed, portraits. Data-agnostic (works with any species files).
import { open } from './h.mjs';
const W = +process.argv[2] || 1280, H = +process.argv[3] || 720, tag = process.argv[4] || '1280';
const h = await open('index-ency.html', 'play=1', { width: W, height: H, clones: true });
await h.page.waitForTimeout(1000);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });   // headless GL is slow: only the page is exercised
await h.page.waitForTimeout(1500);
let fails = 0;
const check = (name, ok, info) => { if (!ok) { fails++; process.exitCode = 1; } console.log((ok ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 200) : '')); };
const until = (fn, arg) => h.page.waitForFunction(fn, arg, { timeout: 400000, polling: 100 });
const press = async (k) => { await h.page.keyboard.press(k); await h.page.waitForTimeout(250); };
const setup = await h.ev(() => {
  const j = window.__tw.journal, st = window.__tw.state; j.open('creatures'); j.ency.filter({ q: '', zone: '', rarity: '', status: '', sort: 'habitat', desc: false });
  const ids = j.ency.shown(); j.close();
  ids.forEach((id, i) => {
    if (i < 60) { const it = { speciesId: id, name: id, length: 0.3, weight: 1.5 + i, method: 'rod', caughtDay: 5 + i }; st.g.stats.best[id] = it.weight; st.emit('catch', it, 'bag'); }
    else if (i < 90) j.noteSpecies(id, 'seen');
  });
  return { n: ids.length, known: j.known.length, ids };
});
check('at least 260 species listed, 90 found', setup.n >= 260 && setup.known === 90, [setup.n, setup.known]);
const t = await h.ev(async (ids) => {
  const j = window.__tw.journal, E = j.ency, out = {};
  const t0 = performance.now(); j.open('creatures'); out.openMs = performance.now() - t0;
  out.cards = document.querySelectorAll('.twj-sp').length;
  const t1 = performance.now(); for (let i = 0; i < 10; i++) E.filter({ rarity: i % 2 ? 'rare' : '' }); out.filterMs = (performance.now() - t1) / 10; E.filter({ rarity: '' });
  const S = window.__tw.journal; // names of known species for search
  out.caught = E.filter({ status: 'caught' }).length; out.seen = E.filter({ status: 'seen' }).length; out.unknown = E.filter({ status: 'unknown' }).length; E.filter({ status: '' });
  out.byRarity = ['common', 'uncommon', 'rare', 'legendary'].map((r) => E.filter({ rarity: r }).length); E.filter({ rarity: '' });
  out.zones = ['reef', 'kelp', 'wreck', 'flats', 'open', 'deep'].map((z) => E.filter({ zone: z }).length); E.filter({ zone: '' });
  out.unknownId = ids[200]; out.knownId = ids[3];
  return out;
}, setup.ids);
console.log(JSON.stringify(t));
check('open and render every species card fast', t.cards === setup.n && t.openMs < 400, { cards: t.cards, openMs: Math.round(t.openMs) });
check('filter re-render fast', t.filterMs < 60, Math.round(t.filterMs * 10) / 10 + ' ms');
check('status counts add up', t.caught === 60 && t.seen === 30 && t.unknown === setup.n - 90, [t.caught, t.seen, t.unknown]);
check('rarity counts add up to every species', t.byRarity.reduce((a, b) => a + b, 0) === setup.n, t.byRarity);
// search: a known species is found by name, an unknown one never
const s = await h.ev(({ kid, uid }) => {
  const E = window.__tw.journal.ency, nameOf = (id) => document.querySelector(`.twj-sp[data-id="${id}"] b`)?.textContent;
  E.filter({ q: '', status: '' });
  const kname = nameOf(kid).toLowerCase(), uname = (window.__tw.journal.ency.records(uid), uid);
  const hit = E.filter({ q: kname }); const miss = E.filter({ q: uid }); const miss2 = E.filter({ q: 'x199' });
  E.filter({ q: '' });
  return { kname, hit, missN: miss.length, miss2: miss2.length };
}, { kid: t.knownId, uid: t.unknownId });
check('search finds a known species by name', s.hit.includes(t.knownId), s);
check('search never finds unknown ones', s.missN === 0 && s.miss2 === 0, s);
const so = await h.ev(() => {
  const E = window.__tw.journal.ency, tx = (id) => id;
  const names = E.filter({ sort: 'name' }), r = E.filter({ sort: 'rarity' }), sz = E.filter({ sort: 'size' }), szd = E.filter({ sort: 'size', desc: true });
  E.filter({ sort: 'habitat', desc: false });
  return { nameFirst: names.slice(0, 3), sizeFirst: sz[0], sizeDescFirst: szd[0], sizeLast: sz[sz.length - 1] };
});
check('sort by size reverses', so.sizeDescFirst === so.sizeLast && so.sizeFirst !== so.sizeDescFirst, so);
// keyboard
await h.ev(() => window.__tw.journal.close());
await press('KeyJ'); await until(() => window.__tw.journal.isOpen);
check('J opens and pauses', await h.ev(() => window.__tw.journal.isOpen && window.__tw.state.paused));
await h.ev(() => window.__tw.journal.ency.filter({ q: '', zone: '', rarity: '', status: '', sort: 'habitat' }));
await press('Slash'); await h.page.keyboard.type('Sardine', { delay: 20 });
await until(() => window.__tw.journal.ency.shown().length < 5);
check('slash focuses the search box, letters (j, s) do not close', await h.ev(() => window.__tw.journal.isOpen && window.__tw.journal.ency.shown().includes('sardine')), await h.ev(() => window.__tw.journal.ency.shown()));
await press('Enter');
{ const a = await h.ev(() => document.activeElement.outerHTML.slice(0, 90) + ' | ' + window.__tw.journal.ency.ui.q); check('Enter in the search box moves to the first card', /data-id="sardine"/.test(a), a); }
await press('Enter');
await until(() => window.__tw.journal.ency.ui.sel === 'sardine');
check('Enter opens the species page', await h.ev(() => !document.querySelector('.twj-detwrap').hidden));
await press('Escape');
const k5 = await h.ev(() => ({ sel: window.__tw.journal.ency.ui.sel, open: window.__tw.journal.isOpen, focus: document.activeElement.dataset.id }));
check('Esc goes back, journal stays open, card focused', k5.sel === null && k5.open && k5.focus === 'sardine', k5);
await press('Escape');
check('Esc again closes and unpauses', await h.ev(() => !window.__tw.journal.isOpen && !window.__tw.state.paused));
await h.ev(() => { const E = window.__tw.journal.ency; window.__tw.journal.open('creatures'); E.filter({ q: '' }); });
await h.ev(() => document.querySelector('.twj-sp').focus());
const ids0 = await h.ev(() => window.__tw.journal.ency.shown());
await press('ArrowRight'); const a1 = await h.ev(() => document.activeElement.dataset.id);
await press('ArrowDown'); const a2 = await h.ev(() => document.activeElement.dataset.id);
await press('ArrowUp'); const a3 = await h.ev(() => document.activeElement.dataset.id);
check('arrows move through the grid', a1 === ids0[1] && a2 !== a1 && a2 && a3 === a1, [ids0[1], a1, a2, a3]);
await press('Enter'); await until(() => window.__tw.journal.ency.ui.sel);
const d1 = await h.ev(() => window.__tw.journal.ency.ui.sel);
await press('ArrowRight'); const d2 = await h.ev(() => window.__tw.journal.ency.ui.sel);
await press('ArrowLeft'); const d3 = await h.ev(() => window.__tw.journal.ency.ui.sel);
check('left and right step through species on a species page', d2 === ids0[ids0.indexOf(d1) + 1] && d3 === d1, [d1, d2, d3]);
await press('Escape');
await h.ev(() => document.querySelector('.twj-tab.on').focus());
await press('ArrowRight'); check('arrow on a tab turns the page', await h.ev(() => window.__tw.journal.page) === 'encounters');
await press('ArrowLeft'); check('and back', await h.ev(() => window.__tw.journal.page) === 'creatures');
// records
const rc = await h.ev(() => { const E = window.__tw.journal.ency; return E.records(E.filter({ status: 'caught', q: '' })[3]); });
check('record has caught, seen, first day, biggest g, cm, day', rc && rc.length === 6 && rc[0] === 1 && rc[3] === 4500 && rc[5] > 0, rc);
// portraits for everything found
const pt = await h.ev(async () => { const E = window.__tw.journal.ency; E.filter({ status: '', q: '' }); window.__t0 = performance.now(); window.__tw.journal.known.forEach((id) => E.wantPortrait(id)); return E.queued(); });
await until(() => window.__tw.journal.ency.queued() === 0);
const pt2 = await h.ev(() => ({ made: window.__tw.journal.ency.portraits(), failed: window.__tw.journal.ency.failed(), ms: Math.round(performance.now() - window.__t0), known: window.__tw.journal.known.length }));
check('a portrait for every found species, none failed', pt2.made === pt2.known && !pt2.failed.length, pt2);
await h.ev(() => { window.__tw.noRender = false; const j = window.__tw.journal; j.ency.filter({ sort: 'habitat', zone: '', status: '' }); document.querySelector('.twj-scroll').scrollTop = 0; });
await h.page.waitForTimeout(2500);
await h.shot('list112-' + tag);
await h.ev(() => { document.querySelector('.twj-scroll').scrollTop = 1800; }); await h.page.waitForTimeout(800); await h.shot('list112b-' + tag);
console.log(h.errors.join('\n') || 'no console errors');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
await h.close();
