// The boats alone, from the standard angles, on the light viewer page (tests/review/boat-view.html): quick to run where the
// game's own page takes minutes per picture on a software renderer.
//   node --import ./tests/zone/on-index.mjs tests/review/boat-view.mjs [ids] [outDir, default p8shots/boatreview/view]
// Per boat, as built: bow (3/4 bow), side (broadside from leeward), stern (her quarter), top, seat (the helmsman close up, at
// anchor), under (from the water at the bow, the bottom and the keel), and full (3/4 stern, every part fitted, at anchor).
// Prints the helm seat rays (see boat-shots.mjs) and each view's triangles and draw calls (the boat and the sea, one pass).
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const want = (process.argv[2] || '').split(',').filter(Boolean);
const OUT = (process.argv[3] || ROOT + 'p8shots/boatreview/view').replace(/\/?$/, '/');
mkdirSync(OUT, { recursive: true });
const h = await open('tests/review/boat-view.html', '', { width: +(process.env.TW_W || 1280), height: +(process.env.TW_H || 720) });
const ids = await h.ev(() => window.__tw.Y.TIERS.map((t) => t.id));
const shot = async (name) => { const st = await h.ev(() => window.__tw.draw()); await h.page.screenshot({ path: OUT + name + '.png', timeout: 300000 }); console.log('shot', name, JSON.stringify(st)); };
for (const id of (want.length ? want : ids)) {
  const tier = ids.indexOf(id); if (tier < 0) continue;
  const g = await h.ev((tier) => { const tw = window.__tw, G = tw.RIG[tier]; tw.fit(tier, false); tw.sail(); return { L: G.L, bow: G.bow, kn: +(tw.boat.speed * 1.944).toFixed(1), heel: +((tw.boat.heel || tw.boat.group.rotation.z || 0) * 57.3).toFixed(1) }; }, tier);
  console.log(id, JSON.stringify(g));
  const L = g.L, mid = g.bow - L / 2, d = 4 + L * 1.55, ty = 1.2 + L * 0.22, A = [d, mid, ty, L];
  await h.ev(([d, mid, ty, L]) => window.__tw.look(d * 0.62, 2.2 + L * 0.12, mid + d * 0.72, 0, ty, mid), A); await shot(`${id}-bow`);
  await h.ev(([d, mid, ty, L]) => window.__tw.look(d * 1.0, 1.6 + L * 0.06, mid, 0, ty, mid), A); await shot(`${id}-side`);
  await h.ev(([d, mid, ty, L]) => window.__tw.look(d * 0.28, 2.0 + L * 0.1, mid - d * 0.85, 0, ty * 0.8, mid), A); await shot(`${id}-stern`);
  await h.ev(([d, mid, ty, L]) => window.__tw.look(L * 0.35, 5 + L * 1.15, mid - L * 0.75, 0, 0.5, mid + L * 0.05, 42), A); await shot(`${id}-top`);
  const seat = await h.ev(() => {
    const tw = window.__tw, THREE = tw.THREE, B = tw.boat; tw.anchor();
    let cap = B.debug?.model?.captain || null;
    if (!cap) B.group.traverse((o) => { if (!cap && o.isGroup && Math.abs(o.position.z + 2.15) < 1e-3 && o.children[0]?.userData?.rig) cap = o; });
    if (!cap) return { err: 'no captain group' };
    B.group.updateMatrixWorld(true); const w = cap.getWorldPosition(new THREE.Vector3()), f = new THREE.Vector3(Math.sin(B.heading), 0, Math.cos(B.heading));
    const under = (o) => { for (let p = o; p; p = p.parent) if (p === cap) return true; return false; }, shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const ray = new THREE.Raycaster(), drop = (from, y) => { ray.set(new THREE.Vector3(from.x, y + 0.25, from.z), new THREE.Vector3(0, -1, 0)); const hit = ray.intersectObject(B.group, true).filter((i) => i.object.isMesh && !under(i.object) && shown(i.object))[0]; return hit ? +(y - hit.point.y).toFixed(2) : null; };
    const r = (v) => +v.toFixed(2);
    return { local: [r(cap.position.x), r(cap.position.y), r(cap.position.z)], seatGap: drop(w, w.y + 0.30), feetGap: drop(w.clone().addScaledVector(f, 0.42), w.y - 0.07) };
  });
  console.log(id, 'helm seat', JSON.stringify(seat));
  await h.ev(() => window.__tw.look(-2.4, 1.45, -0.3, 0, 0.95, -2.3, 46)); await shot(`${id}-seat`);
  await h.ev(([d, mid, ty, L]) => window.__tw.look(d * 0.5, -0.9 - L * 0.03, mid + d * 0.6, 0, 0.2, mid, 44), A); await shot(`${id}-under`);
  await h.ev(([tier, d, mid, L]) => { const tw = window.__tw; tw.fit(tier, true); tw.anchor(3); tw.look(-d * 0.5, 2.4 + L * 0.1, mid - d * 0.6, 0, 1.0 + L * 0.12, mid); }, [tier, d, mid, L]); await shot(`${id}-full`);
}
await h.close();
