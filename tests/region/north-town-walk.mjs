// Ravenhithe in the real page (Phase 13 task 2.4): one short headless browser walk, a few minutes on software GL. Run it alone:
//   flock <lock> node --import ./tests/zone/on-index.mjs tests/region/north-town-walk.mjs
// index.html?region=north with ?x=&z= puts the boat off the quay's head at mid morning. Then you walk ashore into the yard in front
// of the hall: Longfjord's near build stands there with the town in it, the region's systems have the town, its people are built
// and drawn round you, you can stand on the quay's head and walk in at the hall's door to the fire (the cold meter's fire warms
// you there), and talking to the stall keeper says her line. No console errors throughout. Pictures (p3shots/dive/): north-town.png
// (from the yard toward the hall), north-town-quay.png (the town from the quay's head), north-town-hall.png (inside, by the fire).
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const T = await import('../../regions/north/town.js');
const plan = T.ravenhithe(), Q = plan.quay;
const bx = Q.end.x + Q.dx * 10, bz = Q.end.z + Q.dz * 10;
const h = await open('index.html', `region=north&hour=10&mute=1&x=${bx.toFixed(1)}&z=${bz.toFixed(1)}`, { width: 800, height: 450 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 240000 }).catch(() => {});
await h.adv(1);
const g = plan.centre, Hc = plan.hall, yaw = Math.atan2(Hc.x - g.x, Hc.z - g.z);
await h.ev(([x, z, yaw]) => window.__twTeleport(x, z, 'walk', null, yaw, 0.12), [g.x, g.z, yaw]);
let A = null;
for (let k = 0; k < 60; k++) {
  await h.adv(0.5);
  A = await h.ev(() => {
    const tw = window.__tw, R = tw.regionLoader.regions.get('north'), town = R && R.sys && R.sys.parts && R.sys.parts.town;
    const rec = tw.world.islands.find((I) => I.id === 'north-longfjord');
    return { state: tw.regionLoader.state, loaded: !!(rec && rec.loaded), town: !!town, people: town ? town.people : [], mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.y, tw.player.position.z] };
  });
  if (A.loaded && A.people.length && A.people.every((q) => q.built)) break;
}
ok('in the cold north, Longfjord\'s near build loaded', A.state === 'north' && A.loaded, `${A.state} ${A.loaded}`);
ok('the region\'s systems have the town', A.town);
ok(`you stand ashore in the yard (${A.mode}, ground ${A.p[1].toFixed(1)} m)`, A.mode === 'walk' && Math.hypot(A.p[0] - g.x, A.p[2] - g.z) < 3 && A.p[1] > 1);
ok(`its people are built (${A.people.filter((q) => q.built).length} of ${A.people.length})`, A.people.length >= 12 && A.people.every((q) => q.built));
ok(`people are drawn round you at mid morning (${A.people.filter((q) => q.visible).length})`, A.people.filter((q) => q.visible).length >= 6);
const steps = await h.ev(() => window.__tw.regionLoader.regions.get('north').sys.parts.town.steps);
const worst = steps.reduce((m, s) => (s.ms > m.ms ? s : m), { ms: 0 });
console.log(`rig steps in the page: ${steps.length}, the longest ${worst.ms.toFixed(1)} ms (${worst.id} ${worst.step})`);
const W = await h.ev(([e]) => ({ quay: window.__tw.world.walkHeight(e.x, e.z), docks: window.__tw.world.islands.find((I) => I.id === 'north-longfjord').docks?.length ?? null }), [{ x: Q.end.x - Q.dx * 3, z: Q.end.z - Q.dz * 3 }]);
ok(`you can stand on the quay's head (${W.quay.toFixed(2)} m) and it is a dock (${W.docks})`, Math.abs(W.quay - Q.y) < 0.01 && W.docks >= 1);
const line = await h.ev((id) => window.__tw.regionLoader.regions.get('north').sys.parts.town.talk(id), 'brenna');
ok('talking to the stall keeper says her line', typeof line === 'string' && /cod, halibut and herring/.test(line), line);
await h.page.keyboard.press('Escape'); await h.adv(0.3);   // (she also opens her stall, trade.js: closed again, or nobody walks)
ok('Esc closes her stall', await h.ev(() => !window.__tw.trade?.isOpen));
await h.ev(([yaw]) => { window.__tw.cam.reset(yaw, 0.12); window.__tw.cam.settle(); }, [yaw]);
await h.adv(0.5);
await h.shot('north-town');
{ const e = { x: Q.end.x - Q.dx * 2, z: Q.end.z - Q.dz * 2 }, back = Math.atan2(g.x - e.x, g.z - e.z);
  await h.ev(([x, z, yaw]) => window.__twTeleport(x, z, 'walk', null, yaw, 0.05), [e.x, e.z, back]); await h.adv(1); await h.shot('north-town-quay'); }
// in at the hall's door: walk from the yard through the doorway to the fire (the player's own walking, so the walls are real)
const inside = await h.ev(async ([d, c]) => {
  const tw = window.__tw, yaw = Math.atan2(c.x - d.x, c.z - d.z);
  window.__twTeleport(d.x + Math.sin(yaw) * -2.5, d.z + Math.cos(yaw) * -2.5, 'walk', null, yaw, 0.1);
  return { cold: !!tw.cold };
}, [plan.hall.door, { x: plan.hall.x, z: plan.hall.z }]);
await h.page.keyboard.down('KeyW'); await h.adv(4); await h.page.keyboard.up('KeyW'); await h.adv(0.3);
const I = await h.ev(([c]) => { const p = window.__tw.player.position; return { d: Math.hypot(p.x - c.x, p.z - c.z), x: p.x, z: p.z }; }, [{ x: plan.hall.x, z: plan.hall.z }]);
ok(`you walk in at the hall's door to the fire (${I.d.toFixed(1)} m from the hearth)`, I.d < 4.5);
await h.shot('north-town-hall');
// and in at the doors of the houses you can enter (rooms.js): from 2.5 m outside, straight in
for (const id of ['h2', 'h4']) {
  const H = plan.houses.find((q) => q.id === id), c = Math.cos(H.ry), s = Math.sin(H.ry), P = (u, v) => ({ x: H.x + u * c + v * s, z: H.z - u * s + v * c }), a = P(H.doorU, H.dp / 2 + 2.5), b = P(H.doorU, 0);
  await h.ev(([a, yaw]) => window.__twTeleport(a.x, a.z, 'walk', null, yaw, 0.1), [a, Math.atan2(b.x - a.x, b.z - a.z)]); await h.adv(1);
  await h.page.keyboard.down('KeyW'); await h.adv(2.5); await h.page.keyboard.up('KeyW'); await h.adv(0.3);
  const q = await h.ev(() => { const p = window.__tw.player.position; return { x: p.x, y: p.y, z: p.z }; }), dx = q.x - H.x, dz = q.z - H.z, u = dx * c - dz * s, v = dx * s + dz * c;
  ok(`you walk in at the door of ${id} (${v.toFixed(1)} m from its middle, front wall at ${(H.dp / 2).toFixed(1)} m)`, Math.abs(u) < H.w / 2 && Math.abs(v) < H.dp / 2 - 0.3, JSON.stringify({ q, u, v }));
  await h.shot('north-town-' + id);
}
const errs = h.errors;
ok('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
