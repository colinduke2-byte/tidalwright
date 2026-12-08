// The customising panel on every boat: node --import ./tests/zone/on-index.mjs tests/yard/panel-all.mjs [--tiers=0,1,2,3,4,5,6] [--noshots]
// For each boat class (sloop, cutter, schooner, three-master):
//   - every part at basic, good and best: the model must change at each step (a signature of every mesh) and the panel's strip must show it
//   - the panel at each level and the Paint tab with every look changed: no text or button spills out of a card or the panel
//   - screenshots into p4shots/panel/ (git-ignored): t<boat>-up-L<n>-<top|end>.png, t<boat>-paint-<top|end>.png
// Then a save and a reload with the last boat fully fitted and painted: every part level and look must come back.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/panel', { recursive: true });
const args = process.argv.slice(2), NOSHOTS = args.includes('--noshots');
const tiers = ((args.find((a) => a.startsWith('--tiers=')) || '').slice(8) || '0,1,2,3,4,5,6').split(',').map(Number);
const rows = []; const ok = (name, pass, info = '') => (pass || (process.exitCode = 1), rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${typeof info === 'string' ? info : JSON.stringify(info)}`));
const h = await open(process.env.PAGE || 'index.html', 'play=1&mute=1&hour=11', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 900)));
const shot = async (name) => { if (NOSHOTS) return; await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: ROOT + 'p4shots/panel/' + name + '.png', timeout: 180000 }); };

await h.ev(async () => {
  const { state, yard, boat, world } = __tw; __tw.freeze = true; __tw.noRender = true;
  state.newGame(); __tw.advance(0.1); state.g.money = 1e7;
  boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); for (const t of [1, 2, 3, 4, 5, 0]) yard.buyTier(t);
});
// what the panel does not clip: every element whose text is wider or taller than its box while it hides the rest, and every card or button outside the panel
const fits = () => h.ev(async () => {
  const Y = await import('./shipyard.js');
  const q = (s) => [...document.querySelectorAll(s)], p = document.querySelector('.twy-panel').getBoundingClientRect(), body = document.querySelector('.twy-body'), bad = [];
  for (const e of q('.twy-panel *')) {
    const cs = getComputedStyle(e), r = e.getBoundingClientRect(); if (!r.width || cs.display === 'none') continue;
    const clip = cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || cs.textOverflow === 'ellipsis';
    if (e !== body && !e.classList.contains('twy-panel') && clip && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) && e.clientWidth) bad.push('clipped: ' + e.className + ' "' + e.textContent.slice(0, 40) + '"');
    if (e.closest('.twy-body') && (r.left < p.left - 1 || r.right > p.right + 1)) bad.push('outside: ' + e.tagName + '.' + e.className + ' "' + e.textContent.slice(0, 30) + '"');
  }
  return { bad: bad.slice(0, 6), n: bad.length, scrollX: body.scrollWidth - body.clientWidth, tiers: q('.twy-tiers').length, on: q('.twy-tiers span.on').length, expect: Y.UP_KEYS.filter((k) => Y.partFits(__tw.yard.record.tier, k) && Y.UPGRADES[k].levels.length > 1).length };
});
const scrollTo = (y) => h.ev((y) => { document.querySelector('.twy-body').scrollTop = y; return document.querySelector('.twy-body').scrollHeight; }, y);

for (const t of tiers) {
  const name = ['sloop', 'cutter', 'schooner', 'classic three-master', 'dinghy', 'flats skiff', 'fishing smack', 'pearl lugger', 'catamaran'][t];
  // ── the model changes at every step of every part ──
  const m = await h.ev(async (t) => {
    const { yard, boat, state, world } = __tw, Y = await import('./shipyard.js'), o = { steps: [], same: [] };
    __tw.freeze = true; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); const sw = yard.buyTier(t); __tw.advance(0.2); o.switched = sw.ok && yard.record.tier === t;
    const sig = () => { let n = 0, s = 0, c = 0; boat.debug.model.root.traverse((e) => { if (!e.isMesh || !e.geometry) return; const a = e.geometry.attributes.position; if (!a) return; n += a.count; for (let i = 0; i < a.count; i += 7) s += a.getX(i) * 1.3 + a.getY(i) * 2.9 + a.getZ(i) * 0.7; const k = e.geometry.attributes.color || e.geometry.attributes.aColor; if (k) for (let i = 0; i < k.count; i += 11) c += k.getX(i) + k.getY(i) * 2; if (e.material && e.material.color) c += e.material.color.r + e.material.color.g * 2; }); return n + '/' + s.toFixed(3) + '/' + c.toFixed(3); };
    yard.record.up = {}; __tw.advance(0.2); const bare = sig();
    for (const k of Y.UP_KEYS) {
      if (!Y.partFits(t, k)) continue;   // (a small boat is only offered the parts made for her)
      let prev = bare;
      for (let lv = 1; lv <= Y.UPGRADES[k].levels.length; lv++) {
        yard.record.up = { [k]: lv }; __tw.advance(0.2); const now = sig();
        if (now === prev) o.same.push(`${k} L${lv}`);
        prev = now;
      }
      o.steps.push(k + ':' + Y.UPGRADES[k].levels.length);
    }
    yard.record.up = {}; __tw.advance(0.2);
    // looks: each option of each look changes the model (or, for the ones that hide under another, the spec)
    o.lookSame = [];
    for (const k of Y.LOOK_KEYS) {
      const seen = new Set(); yard.record.look = {};  __tw.advance(0.2); seen.add(sig());
      for (let i = 1; i < Y.LOOKS[k].opts.length; i++) { yard.record.look = { [k]: i }; __tw.advance(0.2); const s = sig(); if (seen.has(s)) o.lookSame.push(`${k} ${i}`); seen.add(s); }
    }
    yard.record.look = {}; __tw.advance(0.2);
    // the water mirrors the hull mesh (LAYER.reflect): the parts that are big shapes live in it, so each better part must add to it, and the small deck details (ship-detail) are left out on purpose
    const { LAYER } = await import('./shared.js'), hullMesh = () => { let h = null, d = null; boat.debug.model.root.traverse((e) => { if (e.name === 'ship-hull') h = e; if (e.name === 'ship-detail') d = e; }); return { h, d }; };
    const tris = () => { const g = hullMesh().h.geometry; return (g.index ? g.index.count : g.attributes.position.count) / 3; };
    yard.record.up = {}; __tw.advance(0.2); const t0 = tris(); const full = {}; for (const k of Y.UP_KEYS) if (Y.partFits(t, k)) full[k] = Y.UPGRADES[k].levels.length; yard.record.up = full; __tw.advance(0.2);
    o.reflect = { onHull: hullMesh().h.layers.isEnabled(LAYER.reflect), grows: tris() > t0 * 1.02, tris: [t0, tris()] }; yard.record.up = {}; __tw.advance(0.2);
    return o;
  }, t);
  ok(`${name}: she is the boat being sailed`, m.switched, m.switched ? '' : 'buyTier refused');
  ok(`${name}: every tier of every part changes the model`, m.same.length === 0, m.same.length ? 'no change: ' + m.same.join(', ') : m.steps.join(' '));
  ok(`${name}: the hull mesh is in the water's mirror and carries the parts (full set adds triangles to it)`, m.reflect.onHull && m.reflect.grows, m.reflect);
  ok(`${name}: every paint, cloth and rope choice changes the model`, m.lookSame.length === 0, m.lookSame.length ? 'no change: ' + m.lookSame.join(', ') : 'all distinct');

  // ── fitting every part the real way (yard.buyUp: it refuses when no slot of the kind is free) never takes more than her slots ──
  const real = await h.ev(async () => {
    const { yard } = __tw, Y = await import('./shipyard.js'); yard.record.up = {}; __tw.advance(0.2);
    for (const k of Y.UP_KEYS) for (let i = 0; i < 3; i++) yard.buyUp(k);
    const su = Y.slotUse(yard.record), o = {}; for (const kd of Y.SLOT_KINDS) o[kd] = `${su[kd].used}/${su[kd].cap}`;
    const over = Y.SLOT_KINDS.filter((kd) => su[kd].used > su[kd].cap);
    yard.record.up = {}; __tw.advance(0.2); return { over, o };
  });
  ok(`${name}: buying every part the real way never fills a slot kind past its slots`, real.over.length === 0, real.o);

  // ── the panel at basic, good and best ──
  for (const lv of [1, 2, 3]) {
    await h.ev(async ([lv]) => {
      const { yard } = __tw, Y = await import('./shipyard.js'); __tw.freeze = false; __tw.noRender = true;
      // as many parts as her slots take (a part goes in a free slot of its kind: Y.slotCap), so the panel shows a state the game allows
      const up = {}, tk = __tw.yard.record.tier, taken = {};
      for (const k of Y.UP_KEYS) if (Y.partFits(tk, k) && (taken[Y.KIND_OF[k]] | 0) < Y.slotCap(tk, Y.KIND_OF[k])) { up[k] = Math.min(lv, Y.UPGRADES[k].levels.length); taken[Y.KIND_OF[k]] = (taken[Y.KIND_OF[k]] | 0) + 1; }
      yard.record.up = up;
      yard.close(); yard.open(); document.querySelector('[data-key="tab-upgrades"]').click();
    }, [lv]);
    // no slot may show more parts used than slots: read the words and the pips the player reads
    const sl = await h.ev(() => [...document.querySelectorAll('.twy-slot')].map((e) => { const m = /^(\w+): (\d+) of (\d+) used/.exec(e.getAttribute('aria-label') || ''); return m ? { kind: m[1], used: +m[2], cap: +m[3] } : { kind: 'unread', label: e.getAttribute('aria-label') }; }));
    ok(`${name}: upgrades tab at level ${lv}: no slot is used past its slots`, sl.length === 5 && sl.every((q) => q.used <= q.cap), sl.map((q) => q.label ? q.label : `${q.kind} ${q.used}/${q.cap}`).join(', '));
    const f = await fits(); const hh = await scrollTo(0); await shot(`t${t}-up-L${lv}-top`);
    const f2 = await (async () => { await scrollTo(1e5); return fits(); })(); await shot(`t${t}-up-L${lv}-end`);
    ok(`${name}: upgrades tab at level ${lv} fits the panel`, f.n === 0 && f2.n === 0 && f.scrollX <= 0 && f.tiers >= f.expect, { top: f.bad, end: f2.bad, scrollX: f.scrollX, strips: f.tiers, lit: f.on });
  }
  // ── the Paint tab with a look changed in every row ──
  await h.ev(async () => {
    const { yard } = __tw; yard.record.look = { finish: 2, hull: 3, stripe: 4, boot: 2, bottom: 3, cloth: 1, sail: 5, pattern: 2, rope: 3, flag: 2, figure: 2 };
    yard.close(); yard.open(); document.querySelector('[data-key="tab-paint"]').click();
  });
  const pf = await fits(); await scrollTo(0); await shot(`t${t}-paint-top`); const pf2 = await (async () => { await scrollTo(1e5); return fits(); })(); await shot(`t${t}-paint-end`);
  ok(`${name}: paint tab fits the panel`, pf.n === 0 && pf2.n === 0 && pf.scrollX <= 0, { top: pf.bad, end: pf2.bad, scrollX: pf.scrollX });
  await h.ev(() => { __tw.yard.record.look = {}; __tw.yard.record.up = {}; __tw.yard.close(); __tw.freeze = true; });
}

// ── a save and a reload ──
const canon = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((q) => [q, v[q]])) : v));   // (key order is not part of the save)
const want = await h.ev(async () => {
  const { yard, state, boat, world } = __tw, Y = await import('./shipyard.js'); __tw.freeze = true;
  boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); yard.buyTier(3); __tw.advance(0.2);
  state.g.money = 1e7; const bought = [];
  for (const k of Y.UP_KEYS) for (let i = 0; i < 3; i++) { const r = yard.buyUp(k); if (r.ok) bought.push(k); }
  const looks = { finish: 2, hull: 3, stripe: 4, boot: 2, bottom: 3, cloth: 2, sail: 5, pattern: 2, rope: 3, flag: 2, figure: 2 };
  for (const [k, i] of Object.entries(looks)) yard.setLook(k, i);
  yard.rename('Heron'); __tw.advance(0.2); state.save();
  const sig = JSON.stringify({ up: yard.record.up, look: yard.record.look, name: yard.record.name, tier: yard.record.tier, paid: yard.record.paid, spec: yard.spec().look, wire: yard.wire() });
  return { sig, fitted: Object.keys(yard.record.up).length, up: yard.record.up };
});
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.yard, null, { timeout: 180000 });
const got = await h.ev(async () => { const { yard, state } = __tw; state.load(); __tw.advance(0.2);
  return { sig: JSON.stringify({ up: yard.record.up, look: yard.record.look, name: yard.record.name, tier: yard.record.tier, paid: yard.record.paid, spec: yard.spec().look, wire: yard.wire() }), shown: yard.shown.tier }; });
const A = canon(JSON.parse(want.sig)), B = canon(JSON.parse(got.sig));
ok('every part level, look, name and what was paid for come back after a save and a reload', A === B && got.shown === 3, A === B ? `${want.fitted} parts fitted, all back` : (() => { const a = JSON.parse(want.sig), b = JSON.parse(got.sig); return Object.keys(a).filter((k) => canon(a[k]) !== canon(b[k])).map((k) => k + ': ' + JSON.stringify(a[k]).slice(0, 160) + ' -> ' + JSON.stringify(b[k]).slice(0, 160)).join(' | '); })());
const errs = h.errors.filter((e) => !/favicon|404/.test(String(e)));
ok('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
for (const l of rows) console.log(l.slice(0, 520));
console.log(rows.some((l) => l.startsWith('FAIL')) ? 'SOME FAILED' : 'ALL PASS');
await h.close();
