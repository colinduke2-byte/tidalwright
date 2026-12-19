// Phase 14, boats second pass (group A): parts2.js's parts on every boat, read from the built model in node (no browser).
//   node --import ./tests/zone/on-index.mjs tests/boats/parts2-node.mjs        (about a minute)
// - B2-01 the fighting chair stands on the cockpit sole on every boat that takes it (its lowest point within 5 cm of the sole under it)
// - B2-04 no deck part reaches outside the deck edge (the bulwark) on any decked boat
// - B2-05 every part that is sold for a boat draws something there at each level for sale, and each level differs from the one before
// - B2-06 on the brigantine and the barque the stores and gear are drawn PART_SIZE times their size on the ketch; a hand's own
//         things (the chair, the glass, the chronometer, the log) keep their size; the barque carries two cask racks
// - B2-10 on the cutter, the smack and the lugger every part fitted at once (each level's footprint, all together) leaves a way
//         along the side decks from the cockpit to the foremast as wide as the bare boat's, or 0.6 m where she has more
// - B2-11 the sloop's long-voyage hold stands on end on her coachroof (not lying); the boom over it is tests/ship/big-clip-node.mjs's
// Prints PASS / FAIL rows and exits 1 on any FAIL.
const M = await import('./partgeo.mjs');
const { Y, P2, RIG } = M;
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const P2KEYS = [...P2.P2_KEYS, ...P2.VP_KEYS];
const DECKED = Y.TIERS.map((T, i) => i).filter((t) => !RIG[t].small);   // the open boats' deck record is their floor strip (the outrigger's casks stand on her platform)
const builds = {};   // tier -> level -> build
const at = (t, lv) => ((builds[t] ||= {})[lv] ||= M.build(t, M.allAt(t, lv)));
const r2 = (v) => +v.toFixed(2);

// ── B2-01: the chair on the sole ──
{ const bad = [], seen = [];
  for (const t of DECKED) { const id = Y.TIERS[t].id; if (!P2.p2Fits(id, 'chair')) continue;
    for (const lv of [1, 3]) { const f = at(t, lv), a = f.tris.p2chair; if (!a) { bad.push(`${id} L${lv}: nothing drawn`); continue; }
      const q = M.boxOf(a), [x, z] = P2.PLACE[id].chair;
      const under = M.hitsAt(f.tris, x + 0.05, z + 0.05, (n) => /^p2/.test(n)).filter(([y]) => y < q.y0 + 0.3);   // the surface under the foot plate
      const sole = under.length ? under[0][0] : -9, gap = q.y0 - sole;
      if (lv === 3) seen.push(`${id} ${r2(gap)}`);
      if (Math.abs(gap) > 0.05) bad.push(`${id} L${lv}: chair foot ${r2(q.y0)}, sole ${r2(sole)} (${under.length ? under[0][1] : 'none'})`); } }
  ok(!bad.length, 'B2-01 the fighting chair stands on the cockpit sole on every boat (within 5 cm)', bad.length ? bad : seen.join(', ')); }

// ── B2-04: nothing through the bulwark ──
{ const bad = [], DECK_PARTS = ['chair', 'storm', 'bait', 'casks', 'seaanchor', 'hold'];
  for (const t of DECKED) { const id = Y.TIERS[t].id, D = RIG[t].deck;
    for (const lv of [1, 2, 3]) { const f = at(t, lv);
      for (const k of DECK_PARTS) { const a = f.tris['p2' + k]; if (!a) continue; let worst = 0;
        for (let i = 0; i < a.length; i += 3) { const z = Math.min(Math.max(a[i + 2], D.Z[0]), D.Z[D.Z.length - 1]); worst = Math.max(worst, Math.abs(a[i]) - M.deckW(D, z)); }
        if (worst > 0.02) bad.push(`${id} ${k} L${lv} ${r2(worst)} m outside`); } } }
  ok(!bad.length, 'B2-04 no deck part reaches outside the deck edge on any decked boat (2 cm leeway)', bad); }

// ── B2-05: every sold part draws something, and each level is drawn differently ──
{ const nothing = [], same = []; let n = 0;
  const sig = (a) => { if (!a) return ''; const q = M.boxOf(a); return `${a.length}|${[q.x0, q.x1, q.y0, q.y1, q.z0, q.z1].map((v) => v.toFixed(3)).join(',')}`; };
  for (let t = 0; t < Y.TIERS.length; t++) { const id = Y.TIERS[t].id;
    for (const k of P2KEYS) { if (!Y.partFits(t, k)) continue; const max = M.saleMax(k), seen = [];
      for (let lv = 1; lv <= max; lv++) { n++; const s = sig(at(t, lv).tris['p2' + k]);
        if (!s) nothing.push(`${id} ${k} L${lv}`); else if (seen.includes(s)) same.push(`${id} ${k} L${lv}`); seen.push(s); } } }
  ok(!nothing.length, `B2-05 every part sold for a boat draws something at every level for sale (${n} boat, part and level cases)`, nothing);
  ok(!same.length, 'B2-05 each level of each part is drawn differently from the levels below it', same);
  const s = at(Y.tierOf('sloop'), 3).tris.p2logline, c = at(Y.tierOf('yacht'), 3).tris.p2chrono;
  ok(!!s && !!c, 'B2-05 the sloop\'s log line and the yacht\'s chronometer are on the model', { sloopLog: s ? s.length / 9 : 0, yachtChrono: c ? c.length / 9 : 0 }); }

// ── B2-06: size with the ship ──
{ const ref = Y.tierOf('ketch'), dims = (t, k) => { const a = at(t, 3).tris['p2' + k]; if (!a) return null; const q = M.boxOf(a); return { w: q.x1 - q.x0, h: q.y1 - q.y0, l: q.z1 - q.z0 }; };
  const GROW = ['storm', 'bait', 'seaanchor'], KEEP = ['chair', 'chrono', 'chart'], rows = [], bad = [];
  for (const id of ['brig', 'barque']) { const t = Y.tierOf(id), k = P2.PART_SIZE[id];
    ok(k > 1, `B2-06 ${id}: her stores are drawn bigger than a yacht's`, k);
    for (const p of [...GROW, ...KEEP]) { const a = dims(ref, p), b = dims(t, p); if (!a || !b) { bad.push(`${id} ${p} missing`); continue; }
      const want = GROW.includes(p) ? k : 1, got = b.w / a.w;   // across: a ship's gear lies with her sheer, so its height and length tilt rows.push(`${id} ${p} x${r2(got)}`);
      if (Math.abs(got - want) > 0.04 * want) bad.push(`${id} ${p}: x${r2(got)} across, want x${want}`); } }
  ok(!bad.length, 'B2-06 storm sails, bait tank and sea anchor scale with the ship; the chair, glass and chronometer keep a hand\'s size', bad.length ? bad : rows.join(', '));
  ok(P2.PART_SIZE.barque > P2.PART_SIZE.brig, 'B2-06 the barque\'s gear is bigger than the brigantine\'s', P2.PART_SIZE);
  const ck = dims(Y.tierOf('barque'), 'casks'), cc = dims(ref, 'casks'), hb = dims(Y.tierOf('barque'), 'hold'), hc = dims(Y.tierOf('classic'), 'hold');
  ok(ck && ck.w > 2 * P2.PART_SIZE.barque * cc.w * 0.95, 'B2-06 the barque carries two cask racks, each at her size (the ketch\'s rack for scale)', ck && { barqueAcross: r2(ck.w), ketchRack: r2(cc.w) });
  ok(hb && Math.abs(hb.h / hc.h - P2.PART_SIZE.barque) < 0.08, 'B2-06 the barque\'s hold is drawn at her size (the classic\'s rack for scale)', hb && r2(hb.h / hc.h));
  const L = (id) => Y.TIERS[Y.tierOf(id)].lengthM;
  ok(L('barque') > L('brig') && L('brig') > L('cutter'), 'B2-06 (the size order follows hull length: cutter, brigantine, barque)', [L('cutter'), L('brig'), L('barque')]); }

// ── B2-10: a clear way along a side deck ──
{ for (const id of ['cutter', 'smack', 'lugger']) { const t = Y.tierOf(id), bare = M.build(t, {}), bt = new Set(Object.keys(bare.tris));
    const c0 = M.clearWidth(bare.G, M.blockedGrid(bare.G, bare.tris, []));
    const fs = [1, 2, 3].map((lv) => at(t, lv));
    const keys = [...new Set(fs.flatMap((f) => Object.keys(f.tris).filter((k) => !bt.has(k) || /^p2/.test(k))))];   // every part's tag (ship.js's and this file's)
    const grid = fs.map((f) => M.blockedGrid(f.G, f.tris, keys)).reduce((a, b) => M.andGrid(a, b));
    const c = M.clearWidth(bare.G, grid), need = Math.min(0.6, c0);
    ok(c >= need - 0.02, `B2-10 ${id}: every part fitted leaves a way along a side deck from the cockpit to the foremast at least ${need.toFixed(2)} m wide`, { bare: c0, withParts: c }); } }

// ── B2-11: the sloop's hold stands on her coachroof ──
{ const t = Y.tierOf('sloop');
  for (const lv of [1, 2, 3]) { const f = at(t, lv), q = M.boxOf(f.tris.p2hold), cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
    const under = M.hitsAt(f.tris, cx, cz, (n) => /^p2/.test(n)).filter(([y]) => y < q.y0 + 0.1), across = Math.min(q.x1 - q.x0, q.z1 - q.z0);
    ok(under.length && under[0][1] === 'house0' && under[0][0] - q.y0 >= 0 && under[0][0] - q.y0 < 0.06 && q.y1 - q.y0 > 0.35 && across < 0.32,
      `B2-11 sloop L${lv}: the casks stand on end on the coachroof (their chock bedded in its camber, under 6 cm)`, { tall: r2(q.y1 - q.y0), across: r2(across), on: under.length ? `${under[0][1]}@${r2(under[0][0])}` : 'none', foot: r2(q.y0) }); } }

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
