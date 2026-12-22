// The journal below is where you can reach it (Phase 9, Colin's call of 14 December 2026: the barque's journal was past her
// cabin walk). For every standing cabin, with and without the bunk: E is the journal on a fair share of the walkable sole by
// day, and still somewhere after dark, when the bunk's E takes its side (cabins.js spotNear()'s rule, sampled every 2 cm); the barque's lies to port by the ladder, beside a book (the
// quilt's, or her own on the settee's cushion); a bookshelf just ahead of the walk (the brigantine's) is reached from its end;
// and every cabin the fix does not touch is exactly as before (the hooks taken out and the cabin built again: the same spots
// and the same geometry). The same check with the boat's own furniture (ownership.js) is in tests/own/own-node.mjs. No browser.
//   node --import ./tests/zone/on-index.mjs tests/cabin/journal-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const CAB = await import('../../cabins.js');
const Y = await import('../../shipyard.js');
const { eShare } = await import('./e-share.mjs');

let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass || info === '' ? '' : `  [${typeof info === 'string' ? info : JSON.stringify(info)}]`}`); };
const BARQUE = Y.tierOf('barque');
const body = (g) => g.group.children.find((m) => m.name === 'cabin-body');
const partBox = (mesh, name) => {   // the box round a named part of the cabin's batch (ship.js makeBatch tag)
  const parts = mesh.userData.parts || [], i = parts.findIndex((p) => p[0] === name); if (i < 0) return null;
  const a = parts[i][1], b = i + 1 < parts.length ? parts[i + 1][1] : mesh.geometry.attributes.position.count, P = mesh.geometry.attributes.position, box = new THREE.Box3(), v = new THREE.Vector3();
  for (let k = a; k < b; k++) box.expandByPoint(v.fromBufferAttribute(P, k));
  return box;
};
const MIN_SHARE = 0.03;   // E is the journal on at least this share of the walkable sole by day (after dark: anywhere at all)

const built = {};
for (let t = 0; t < Y.TIERS.length; t++) {
  if (!CAB.hasCabinFor(t) || CAB.cabinSpec(t).sit) continue;
  for (const bunk of [0, 1]) {
    const g = CAB.buildInterior(t, { bunk }), plan = g.plan, j = plan.spots.find((s) => s.id === 'journal'), name = `tier ${t} (${Y.TIERS[t].id}), ${bunk ? 'bunk' : 'no bunk'}`;
    built[`${t}:${bunk}`] = { spots: JSON.stringify(plan.spots.map((s) => [s.id, s.x, s.z, s.r, s.zr])), verts: body(g).geometry.attributes.position.count };
    const day = eShare(plan, 'journal', false), night = eShare(plan, 'journal', true);
    ok(`${name}: E is the journal on ${(day * 100).toFixed(0)}% of the walk by day, ${(night * 100).toFixed(0)}% after dark`, !!j && day >= MIN_SHARE && night > 0, j);
    if (t === BARQUE) {
      const zWant = plan.za + 0.5 + CAB.JOURNAL_NEAR.dz;
      ok(`barque, ${bunk ? 'bunk' : 'no bunk'}: the journal lies to port by the ladder`, j.x > 0 && Math.abs(j.z - zWant) < 1e-9, j);
      const bk = partBox(body(g), 'cabin-journal');
      {   // (with her bunk too: the bunk is the forward 2.3 m of that side now, the settee abaft it keeps the book)
        const S = CAB.cabinSpec(t), c = bk && bk.getCenter(new THREE.Vector3());
        ok(`barque, ${bunk ? 'bunk' : 'no bunk'}: her journal lies on the settee cushion, outboard of the walk, at the spot`, !!bk && Math.abs(bk.min.y - S.seat) < 0.01 && bk.min.x > S.xs - 0.015 && Math.abs(c.z - j.z) < 0.01 && Math.hypot(c.x - j.x, c.z - j.z) < j.r + 0.25,
          bk && { min: bk.min.toArray().map((n) => +n.toFixed(3)), max: bk.max.toArray().map((n) => +n.toFixed(3)), seat: S.seat, xs: S.xs });
      }
    }
  }
}

// the hooks out: the barque's journal changes, and a journal only a little ahead of the walk comes back to its end; nothing else
const bookHook = CAB.CABIN_HOOKS.build.find((f) => f.name === 'journalBook'), spotHook = CAB.CABIN_HOOKS.plan.find((f) => f.name === 'journalSpot');
ok('the two hooks are registered', !!bookHook && !!spotHook);
CAB.CABIN_HOOKS.build.splice(CAB.CABIN_HOOKS.build.indexOf(bookHook), 1); CAB.CABIN_HOOKS.plan.splice(CAB.CABIN_HOOKS.plan.indexOf(spotHook), 1);
const same = [], diff = [], moved = [];
for (const key of Object.keys(built)) {
  const [t, bunk] = key.split(':').map(Number), g = CAB.buildInterior(t, { bunk }), name = `${Y.TIERS[t].id}, ${bunk ? 'bunk' : 'no bunk'}`;
  const now = { spots: JSON.stringify(g.plan.spots.map((s) => [s.id, s.x, s.z, s.r, s.zr])), verts: body(g).geometry.attributes.position.count };
  const a = JSON.parse(built[key].spots), b = JSON.parse(now.spots), jA = a.find((s) => s[0] === 'journal'), jB = b.find((s) => s[0] === 'journal');
  const rest = JSON.stringify(a.filter((s) => s[0] !== 'journal')) === JSON.stringify(b.filter((s) => s[0] !== 'journal'));
  const book = built[key].verts - now.verts;
  if (t === BARQUE) {
    ok(`${name}: only the journal changed (${book} vertices for the book)`, rest && book === 36, [built[key].verts, now.verts]);
    // (her saloon now walks forward to the bookshelves, so "never" became "only far forward of the ladder, where you land")
    ok(`${name}: without the fix E is the journal only far forward of the ladder (z ${jB[2].toFixed(2)}, the fix's ${jA[2].toFixed(2)})`, eShare(g.plan, 'journal', false) === 0 || jB[2] > jA[2] + 1.5);
  } else if (JSON.stringify(jA) !== JSON.stringify(jB)) {
    const P = g.plan, lim = P.walk.z1 + CAB.JOURNAL_NEAR.ahead * jB[3];   // (moved only from past lim, to the walk's end)
    ok(`${name}: the shelf ahead of the walk (z ${jB[2].toFixed(2)}) is reached from its end (z ${jA[2].toFixed(2)}), on the same side; nothing else changed`,
      rest && book === 0 && jA[1] === jB[1] && jB[2] > lim && Math.abs(jA[2] - P.walk.z1) < 1e-9, { was: jB, now: jA });
    moved.push(`${name} (E share before ${(eShare(P, 'journal', false) * 100).toFixed(0)}%)`);
  } else (now.spots === built[key].spots && book === 0 ? same : diff).push(key);
}
ok(`every other cabin is unchanged (${same.length} cabins; brought to the walk's end: ${moved.join(', ') || 'none'})`, diff.length === 0 && same.length > 0, diff);
CAB.CABIN_HOOKS.build.push(bookHook); CAB.CABIN_HOOKS.plan.push(spotHook);

console.log(fails ? `${fails} checks failed` : 'ALL PASS');
process.exit(fails ? 1 : 0);
