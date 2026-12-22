// Phase 14, B2-02, B2-03, B2-14: walking round the parts on deck, and the catamaran's hull decks (node, about 30 s).
//   node --import ./tests/zone/on-index.mjs tests/deck/partboxes-node.mjs [--strict]
// Every boat built with the game's own code (refitBoatModel) and walked with crew.js's own constrain():
//   solo     each part that stands on deck, alone at each level, gets a walk box: a walker put at its middle is moved out of it,
//            and the box keeps the way (nothing dropped)
//   same     with every part fitted at once, each part's boxes are the ones it has alone (a box does not depend on the rest)
//   legal    every legal fit-out (parts within the boat's slots, every level at once: the union of a part's boxes over its
//            levels): the walker still reaches as far aft and forward as on the bare deck, nothing shut off; a fit-out whose
//            parts close both side decks loses a box (partboxes.js leaves it out rather than shut the way). The boats in WAIT
//            have such fit-outs from where parts2.js puts the parts on main (review B2-10, group A moves them); they are printed
//            and fail only with --strict. Any other boat that drops a box fails.
//   ketch    her own stores chests are boxes, and the side decks past them stay open
//   cat      her walked height is her hull deck's on each hull (measured from the model) and the bridge deck between; the hull
//            cabin trunks are walked round; the walker reaches her bows and her sterns
// Prints ALL PASS or exits 1.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const PB = await import('../../partboxes.js');
const CR = await import('../../crew.js');
const strict = process.argv.includes('--strict');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
const build = (tier, up) => { refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier, owned: [tier], up, look: {}, name: 'Sea Otter' }), 0)); return model.root; };
const deckOf = (tier) => (tier ? RIG[tier].deck : CR.SLOOP_DECK);
const BOXK = ['chair', 'storm', 'bait', 'casks', 'seaanchor', 'logline', 'chrono', 'hold', 'livewell', 'icebox'];
const levels = (k) => Y.UPGRADES[k].levels.filter((L) => !L.rare).length;
const WAIT = new Set();   // (was the sloop, the skiff and the lugger, 113 fit-outs: partboxes.js now draws a box in, never past its part's middle, before it leaves one out)
const WAIT_SOLO = new Set();
const mid = (b) => ({ x: b.cx, z: (b.z0 + b.z1) / 2 });
const inside = (p, b) => Math.abs(p.x - b.cx) < b.hx && p.z > b.z0 && p.z < b.z1;

let nFits = 0, nDrop = 0;
const waitRows = [];
for (let tier = 0; tier < Y.TIERS.length; tier++) {
  const id = Y.TIERS[tier].id, D = deckOf(tier), R0 = PB.reach(D);
  const bare = PB.partBoxes(build(tier, {}), D);
  const parts = BOXK.filter((k) => Y.partFits(tier, k)), own = {}, union = {}, soloBad = [], offWalk = new Set();
  for (const k of parts) {
    union[k] = [];
    for (let lv = 1; lv <= levels(k); lv++) {
      const root = build(tier, { [k]: lv }), all = PB.partBoxes(root, D), mine = all.filter((b) => !bare.some((q) => q.part === b.part && Math.abs(q.cx - b.cx) < 0.01 && Math.abs(q.z0 - b.z0) < 0.01));
      const f = PB.fitBoxes(D, all);
      // Where the part is, measured on its own (as the review did): the middle of its bounds, its lowest point over the deck there
      const P = Object.values(PB.partPoints(root, new Set(PB.PART_TAGS.filter((t) => t === 'p2' + k || t === k)))).flat();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
      const c = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
      CR.setDeck(D); const q0 = CR.constrain({ ...c }); const onWalk = P.length && Math.hypot(q0.x - c.x, q0.z - c.z) < 0.01 && y0 - PB.deckAt(D, c.x, c.z) < PB.BOX.onDeck;
      CR.setDeck(f.deck); const q1 = CR.constrain({ ...c });
      const tag = WAIT_SOLO.has(id + ':' + k) && !strict ? 'WAIT ' : '';
      if (onWalk && Math.hypot(q1.x - c.x, q1.z - c.z) < 0.01) soloBad.push(`${tag}${k} L${lv}: a walker stands inside it at (${c.x.toFixed(2)}, ${c.z.toFixed(2)})`);
      else if (onWalk && !mine.length) soloBad.push(`${k} L${lv}: no box`);
      if (f.dropped.length) soloBad.push(`${tag}${k} L${lv}: dropped ${f.dropped.map((b) => b.part).join(',')}`);
      if (!onWalk) offWalk.add(k);
      if (lv === levels(k)) own[k] = mine;
      union[k].push(...mine);
    }
  }
  CR.setDeck(null);
  const hard = soloBad.filter((r) => !r.startsWith('WAIT '));
  ok(!hard.length, `${id}: each part on the walked deck, alone at every level, is walked round and keeps the way (${parts.length - offWalk.size} of ${parts.length} parts on it${offWalk.size ? '; off it: ' + [...offWalk].join(', ') : ''})`, hard.join('; '));
  for (const r of soloBad.filter((r) => r.startsWith('WAIT '))) waitRows.push(`WAIT ${id}: ${r.slice(5)}`);
  // the same boxes with everything fitted
  { const up = {}; for (const k of parts) up[k] = levels(k);
    const all = PB.partBoxes(build(tier, up), D).filter((b) => !bare.some((q) => q.part === b.part && Math.abs(q.cx - b.cx) < 0.01 && Math.abs(q.z0 - b.z0) < 0.01));
    const want = parts.flatMap((k) => own[k]);
    const same = all.length === want.length && want.every((b) => all.some((q) => q.part === b.part && Math.abs(q.cx - b.cx) < 0.01 && Math.abs(q.hx - b.hx) < 0.01 && Math.abs(q.z0 - b.z0) < 0.01 && Math.abs(q.z1 - b.z1) < 0.01));
    ok(same, `${id}: every part fitted at once has the boxes it has alone`, same ? '' : { all: all.length, want: want.length }); }
  // every legal fit-out
  const kinds = {}; for (const k of parts) (kinds[Y.KIND_OF[k]] ||= []).push(k);
  let sets = [[]];
  for (const [kind, ks] of Object.entries(kinds)) {
    const cap = Y.slotCap(tier, kind), next = [];
    for (const s of sets) for (let m = 0; m < 1 << ks.length; m++) { const pick = ks.filter((_, i) => m >> i & 1); if (pick.length <= cap) next.push(s.concat(pick)); }
    sets = next;
  }
  let lost = 0, dropFits = 0, thin = 0; const dropParts = new Map();
  for (const s of sets) {
    const f = PB.fitBoxes(D, bare.concat(s.flatMap((k) => union[k]))), R = PB.reach(f.deck);
    nFits++;
    if (R.zLo > R0.zLo + 0.11 || R.zHi < R0.zHi - 0.11) lost++;
    if (f.boxes.some((b) => { const q = bare.concat(s.flatMap((k) => union[k])).find((o) => o.part === b.part && b.z0 >= o.z0 - 1e-3 && b.z1 <= o.z1 + 1e-3 && Math.abs(o.cx - b.cx) <= o.hx); if (!q) return true; const rail = 2 * q.hx > q.w + 0.21, m = rail ? q.cx - Math.sign(q.cx) * (q.hx - 0.1 - q.w / 2) : q.cx; return !(Math.abs(m - b.cx) < b.hx && (q.z0 + q.z1) / 2 > b.z0 && (q.z0 + q.z1) / 2 < b.z1); })) thin++;
    if (f.dropped.length) { dropFits++; nDrop++; const key = s.join('+') + ' drops ' + [...new Set(f.dropped.map((b) => b.part))].join(','); if (!dropParts.has(key)) dropParts.set(key, 1); }
  }
  ok(!lost, `${id}: the walker reaches her stern and her bow in all ${sets.length} legal fit-outs (bare ${R0.zLo.toFixed(1)} to ${R0.zHi.toFixed(1)} m)`, lost ? `${lost} lose an end` : '');
  ok(!thin, `${id}: a box drawn in to keep the way still holds the middle of its part`, thin ? `${thin} fit-outs` : '');
  if (dropFits) {
    const eg = [...dropParts.keys()].sort((a, b) => a.length - b.length).slice(0, 3).join('; ');
    if (WAIT.has(id) && !strict) waitRows.push(`WAIT ${id}: ${dropFits} of ${sets.length} legal fit-outs leave a box out to keep the way, e.g. ${eg}`);
    else ok(false, `${id}: no legal fit-out leaves a box out`, `${dropFits} of ${sets.length}, e.g. ${eg}`);
  } else console.log(`PASS ${id}: no legal fit-out leaves a box out (${sets.length} fit-outs)`);
}
for (const r of waitRows) console.log(r);
console.log(`(${nFits} legal fit-outs walked; ${nDrop} keep the way by leaving a box out)`);

// B2-14: the ketch's own chests
{ const t = Y.tierOf('ketch'), D = deckOf(t), f = PB.fitDeck(D, build(t, {}));
  const chests = f.boxes.filter((b) => b.part === 'ketchcasks');
  ok(chests.length === 2 && !f.dropped.length, 'ketch: her stores chests on both side decks are walk boxes', chests.map((b) => [b.cx, b.z0, b.z1]));
  CR.setDeck(f.deck);
  const p = CR.constrain({ x: 1.17, z: 4.2 }); ok(Math.hypot(p.x - 1.17, p.z - 4.2) > 0.05, 'ketch: a walker put on a chest is moved off it', p);
  const R = PB.reach(f.deck), R0 = PB.reach(D); ok(R.zHi >= R0.zHi - 0.11 && R.zLo <= R0.zLo + 0.11, 'ketch: the walk still reaches her bow and stern past the chests', [R.zLo, R.zHi]);
  const side = (sx) => { for (let z = 3.4; z <= 4.75; z += 0.05) { const q = CR.constrain({ x: sx * 1.6, z }); if (Math.abs(q.x - sx * 1.6) > 0.01 || Math.abs(q.z - z) > 0.01) return false; } return true; };
  ok(side(1) && side(-1), 'ketch: both side decks outboard of the chests are clear to walk (x 1.6 m)');
  CR.setDeck(null); }

// B2-07 follow-up: the ships' standing wheel (helmseats.js) is walked round, not through: its rim, its standard and the barrel
// box at its foot. The helm and the spot E stands you up at stay where they are, and both sides past the wheel stay open.
for (const id of ['brig', 'barque']) {
  const t = Y.tierOf(id), D = deckOf(t), f = PB.fitDeck(D, build(t, {})), w = f.boxes.filter((b) => b.part === 'helmwheel');
  ok(w.length === 1 && !f.dropped.length && w[0].z0 < -1.8 && w[0].z1 > -1.35 && w[0].hx > 0.7, `${id}: her wheel and its standard are one walk box`, w.map((b) => [b.cx, b.hx, b.z0, b.z1]));
  CR.setDeck(f.deck);
  const moved = (x, z) => { const q = CR.constrain({ x, z }); return Math.hypot(q.x - x, q.z - z) > 0.05; };
  ok(moved(0, -1.62) && moved(0.3, -1.75) && moved(-0.4, -1.5), `${id}: a walker put at the standard, on the rim or at the barrel is moved off them`);
  ok(!moved(0, -2.15) && !moved(0.45, -1.95), `${id}: the helm and the spot beside it are not moved`);
  const b = w[0] || { hx: 0.8, z0: -1.9, z1: -1.2 }; let open = true;
  const bareFree = (x, z) => { CR.setDeck(D); const q = CR.constrain({ x, z }); CR.setDeck(f.deck); return Math.hypot(q.x - x, q.z - z) < 0.01; };   // (the barque's binnacle stands there already)
  for (let z = b.z0; z <= b.z1; z += 0.05) for (const sx of [1, -1]) if (bareFree(sx * (b.hx + 0.15), z) && moved(sx * (b.hx + 0.15), z)) open = false;
  ok(open, `${id}: the deck either side of the wheel stays open to walk (x ${(b.hx + 0.15).toFixed(2)} m)`);
  const R = PB.reach(f.deck), R0 = PB.reach(D); ok(R.zLo <= R0.zLo + 0.11 && R.zHi >= R0.zHi - 0.11, `${id}: the walk still reaches her stern and bow past the wheel`, [R.zLo, R.zHi]);
  CR.setDeck(null);
}
{ const bad = []; for (let t = 0; t < Y.TIERS.length; t++) { const id = Y.TIERS[t].id; if (id === 'brig' || id === 'barque' || id === 'catamaran') continue; if (PB.partBoxes(build(t, {}), deckOf(t)).some((b) => b.part === 'helmwheel')) bad.push(id); }
  ok(!bad.length, 'no boat steered by a tiller has a wheel box', bad.join(', ')); }

// B2-03: the catamaran
{ const t = Y.tierOf('catamaran'), D = deckOf(t);
  ok(!!D.hulls && D.hulls.X.length === D.Z.length, 'catamaran: her deck record has her hull decks', D.hulls);
  const root = build(t, {});
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4(), tris = [];
  root.traverse((o) => { const ps = o.isMesh && o.userData.parts; if (!ps) return; M.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position, v = new THREE.Vector3();
    ps.forEach(([n, s], i) => { if (!['deck', 'hull', 'cockpit', 'catspine', 'catnet', 'housetrunk'].includes(n)) return; const e = i + 1 < ps.length ? ps[i + 1][1] : P.count; for (let k = s; k + 2 < e; k += 3) { const a = []; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(P, k + j).applyMatrix4(M); a.push(v.x, v.y, v.z); } tris.push(a); } }); });
  const top = (x, z) => {   // the highest deck or hull surface on the vertical line through (x, z)
    let best = -Infinity;
    for (const a of tris) {
      const [x0, y0, z0, x1, y1, z1, x2, y2, z2] = a, d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(d) < 1e-9) continue;
      const u = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / d, w = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / d, r = 1 - u - w;
      if (u < -1e-6 || w < -1e-6 || r < -1e-6) continue;
      const y = u * y0 + w * y1 + r * y2; if (y > best && y < 2.5) best = y;
    }
    return best;
  };
  CR.setDeck(D);
  const rows = [], bad = [];
  for (const z of [-2.2, -1, 0.5, 2, 3, 5, 6.5]) for (const sx of [1, -1]) {
    const xh = sx * (PB.deckAt({ Z: D.Z, Y: D.hulls.X }, 0, z) + 0.12), xp = 0.1;   // on the hull deck just in from its inner edge; on the platform or the catwalk
    for (const x of [xh, xp]) {
      const p = CR.constrain({ x, z }); if (Math.abs(p.x - x) > 0.01 || Math.abs(p.z - z) > 0.01) continue;   // (a box: not walked there)
      const s = top(x, z), y = CR.deckY(z, x); rows.push(`${x.toFixed(2)},${z}: ${y.toFixed(2)}/${s.toFixed(2)}`);
      if (!(Math.abs(y - s) < 0.05)) bad.push(`(${x.toFixed(2)}, ${z}) walked at ${y.toFixed(2)}, surface ${s.toFixed(2)}`);
    }
  }
  ok(rows.length >= 20 && !bad.length, `catamaran: the walker's feet are on the surface under them, hull decks and bridge deck (${rows.length} points)`, bad.join('; ') || rows.slice(0, 6).join('  '));
  ok(Math.abs(CR.deckY(3) - CR.deckY(3, 0)) < 1e-9, 'catamaran: deckY without x is her bridge deck, as before (pets, old callers)');
  // (v61: the player asked to walk on the hull cabin trunks; before, a walker was moved off them)
  const trunk = [0.2, 1.5, 2.5, 3.5].flatMap((z) => [1, -1].map((sx) => { const x = sx * 2.35, p = CR.constrain({ x, z }), y = CR.deckY(z, x), s = top(x, z); return Math.hypot(p.x - x, p.z - z) < 0.01 && Math.abs(y - s) < 0.05 ? '' : `(${x}, ${z}) at ${y.toFixed(2)}, surface ${s.toFixed(2)}`; })).filter(Boolean);
  ok(!trunk.length, 'catamaran: a walker goes up onto either hull cabin trunk, feet on its top', trunk.join('; '));
  const R = PB.reach(D);
  const hullFwd = (sx) => { for (let z = 4.6; z <= 7.4; z += 0.05) { const q = CR.constrain({ x: sx * 2.3, z }); if (Math.hypot(q.x - sx * 2.3, q.z - z) < 0.01) return true; } return false; };
  ok(R.zLo <= D.zmin + 0.11 && R.zHi >= 7.4 && hullFwd(1) && hullFwd(-1), 'catamaran: the walk reaches her sterns and her bows, and each hull\'s foredeck', [R.zLo, R.zHi]);
  CR.setDeck(null); }

// The deck is the same record when nothing stands on it (no churn for crew.js, the pets and the camera)
{ const t = Y.tierOf('cutter'), D = deckOf(t), f = PB.fitDeck(D, build(t, {}));
  const n = f.deck.rise ? { ...f.deck } : f.deck; delete n.rise;
  ok((f.deck === D || JSON.stringify(n) === JSON.stringify(D)) && f.deck.boxes === D.boxes && !f.boxes.length, 'a bare boat walks her own deck record (and the drawn floor over it: deck.rise)'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
