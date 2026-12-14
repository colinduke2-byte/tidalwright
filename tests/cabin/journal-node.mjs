// The journal below is where you can reach it (Phase 9, Colin's call of 14 December 2026: the barque's journal was past her
// cabin walk). For every standing cabin, with and without the bunk: the journal's E spot is within reach of the walkable
// sole; the barque's (and the brigantine's without a bunk) lies to port by the ladder, beside a book (the quilt's, or her own
// on the settee's cushion); and every other boat's cabin is exactly as before (the hooks taken out and the cabin built again: the same spots and the same
// geometry). No browser.
//   node --import ./tests/zone/on-index.mjs tests/cabin/journal-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const CAB = await import('../../cabins.js');
const Y = await import('../../shipyard.js');

let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass || info === '' ? '' : `  [${typeof info === 'string' ? info : JSON.stringify(info)}]`}`); };
const BARQUE = Y.tierOf('barque'), BRIG = Y.tierOf('brig');
const moved = (t, bunk) => t === BARQUE || (t === BRIG && !bunk);   // where the journal moves
const body = (g) => g.group.children.find((m) => m.name === 'cabin-body');
const partBox = (mesh, name) => {   // the box round a named part of the cabin's batch (ship.js makeBatch tag)
  const parts = mesh.userData.parts || [], i = parts.findIndex((p) => p[0] === name); if (i < 0) return null;
  const a = parts[i][1], b = i + 1 < parts.length ? parts[i + 1][1] : mesh.geometry.attributes.position.count, P = mesh.geometry.attributes.position, box = new THREE.Box3(), v = new THREE.Vector3();
  for (let k = a; k < b; k++) box.expandByPoint(v.fromBufferAttribute(P, k));
  return box;
};
const reach = (plan, sp) => sp.z <= plan.walk.z1 + sp.r + 1e-6 && sp.z >= plan.walk.z0 - sp.r - 1e-6 && Math.abs(sp.x) <= plan.walk.x + 1e-6;

const built = {};
for (let t = 0; t < Y.TIERS.length; t++) {
  if (!CAB.hasCabinFor(t) || CAB.cabinSpec(t).sit) continue;
  for (const bunk of [0, 1]) {
    const g = CAB.buildInterior(t, { bunk }), plan = g.plan, j = plan.spots.find((s) => s.id === 'journal');
    built[`${t}:${bunk}`] = { spots: JSON.stringify(plan.spots.map((s) => [s.id, s.x, s.z, s.r, s.zr])), verts: body(g).geometry.attributes.position.count };
    ok(`tier ${t} (${Y.TIERS[t].id}), ${bunk ? 'bunk' : 'no bunk'}: the journal is within reach of the walk (z ${j && j.z.toFixed(2)}, walk to ${plan.walk.z1.toFixed(2)})`, !!j && reach(plan, j), j);
    if (moved(t, bunk)) {
      const zWant = plan.za + 0.5 + CAB.JOURNAL_NEAR.dz;
      ok(`${Y.TIERS[t].id}, ${bunk ? 'bunk' : 'no bunk'}: the journal lies to port by the ladder`, j.x > 0 && Math.abs(j.z - zWant) < 1e-9, j);
      const bk = partBox(body(g), 'cabin-journal');
      if (bunk) ok(`${Y.TIERS[t].id}, bunk: no second book (the quilt has its own, by the same spot)`, !bk);
      else {
        const S = CAB.cabinSpec(t), c = bk && bk.getCenter(new THREE.Vector3());
        ok(`${Y.TIERS[t].id}, no bunk: her journal lies on the settee cushion, outboard of the walk, at the spot`, !!bk && Math.abs(bk.min.y - S.seat) < 0.01 && bk.min.x > S.xs - 0.015 && Math.abs(c.z - j.z) < 0.01 && Math.hypot(c.x - j.x, c.z - j.z) < j.r + 0.25,
          bk && { min: bk.min.toArray().map((n) => +n.toFixed(3)), max: bk.max.toArray().map((n) => +n.toFixed(3)), seat: S.seat, xs: S.xs });
      }
      // nothing nearer at that spot: E there is the journal (the fit-look and chart spots are further; the bunk only after dark, and further)
      const near = plan.spots.filter((s) => s.id !== 'journal' && s.id !== 'bunk').map((s) => [s.id, Math.hypot(j.x - s.x, s.zr ? Math.max(0, Math.abs(j.z - s.z) - s.zr) : j.z - s.z)]).filter(([, d]) => d < 0.05);
      ok(`${Y.TIERS[t].id}, ${bunk ? 'bunk' : 'no bunk'}: no other spot sits on the journal's`, near.length === 0, near);
    }
  }
}

// the hooks out: every other cabin is the same as with them; the barque's and the brig's without a bunk differ only by the journal
const bookHook = CAB.CABIN_HOOKS.build.find((f) => f.name === 'journalBook'), spotHook = CAB.CABIN_HOOKS.plan.find((f) => f.name === 'journalSpot');
ok('the two hooks are registered', !!bookHook && !!spotHook);
CAB.CABIN_HOOKS.build.splice(CAB.CABIN_HOOKS.build.indexOf(bookHook), 1); CAB.CABIN_HOOKS.plan.splice(CAB.CABIN_HOOKS.plan.indexOf(spotHook), 1);
const same = [], diff = [];
for (const key of Object.keys(built)) {
  const [t, bunk] = key.split(':').map(Number), g = CAB.buildInterior(t, { bunk });
  const now = { spots: JSON.stringify(g.plan.spots.map((s) => [s.id, s.x, s.z, s.r, s.zr])), verts: body(g).geometry.attributes.position.count };
  if (!moved(t, bunk)) (now.spots === built[key].spots && now.verts === built[key].verts ? same : diff).push(key);
  else {
    const a = JSON.parse(built[key].spots).filter((s) => s[0] !== 'journal'), b = JSON.parse(now.spots).filter((s) => s[0] !== 'journal');
    ok(`${Y.TIERS[t].id}, ${bunk ? 'bunk' : 'no bunk'}: only the journal changed (${built[key].verts - now.verts} vertices for the book)`, JSON.stringify(a) === JSON.stringify(b) && built[key].verts - now.verts === (bunk ? 0 : 36), [built[key].verts, now.verts]);
    const old = g.plan.spots.find((s) => s.id === 'journal');
    ok(`${Y.TIERS[t].id}, ${bunk ? 'bunk' : 'no bunk'}: without the hooks the journal was out of reach (z ${old.z.toFixed(2)})`, !reach(g.plan, old));
  }
}
ok(`every other cabin is unchanged (${same.length} cabins)`, diff.length === 0 && same.length > 0, diff);
CAB.CABIN_HOOKS.build.push(bookHook); CAB.CABIN_HOOKS.plan.push(spotHook);

console.log(fails ? `${fails} checks failed` : 'ALL PASS');
process.exit(fails ? 1 : 0);
