// Screenshots for birds.js (agent S) into p4shots/birds/. Run: node tests/birds/shots.mjs
import { openBirds, shotFrom, goIsland, SHOTS } from './lib.mjs';

/** Camera `dist` m from the chosen agent, on the side toward the boat, `up` m higher; look at the agent (or a group centre). */
async function frame(h, pick, dist, up, look = 0) {
  return h.ev(([pick, dist, up, look]) => {
    const tw = window.__tw, T = tw.birds._test, f = new Function('tw', 'T', `return (${pick})`), t = f(tw, T);
    if (!t) return null;
    const bx = tw.boat.position.x, bz = tw.boat.position.z, dx = bx - t.x, dz = bz - t.z, l = Math.hypot(dx, dz) || 1;
    let ex = t.x + dx / l * dist, ez = t.z + dz / l * dist; const gy = Math.max(tw.world.groundAt(ex, ez), 0);
    return { eye: [ex, Math.max(gy + 1.6, t.y + up), ez], at: [t.x, t.y + look, t.z], id: t.id };
  }, [pick, dist, up, look]);
}
const agent = (island, ids) => `(() => { const c = [...T.islandCols].find((c) => c.I.id === '${island}'); if (!c) return null; const L = c.agents.filter((a) => ${JSON.stringify(ids)}.includes(a.B.id) && a.vis); if (!L.length) return null; const a = L[(L.length / 2) | 0]; return { x: a.x, y: a.y, z: a.z, id: a.B.id }; })()`;

const h = await openBirds('play=1&hour=10');
const shots = [];
async function take(name, f, fov = 40) { if (!f) { console.log('skip', name); return; } await shotFrom(h, name, f.eye, f.at, fov); shots.push(name + ' (' + f.id + ')'); }

const plan = [
  ['atoll', ['whitetern', 'tropicbird'], 14, 3, 'island-atoll-whiteterns'],
  ['volcano', ['amazon', 'macaw'], 16, 3, 'island-volcano-parrots'],
  ['volcano', ['swift'], 40, 6, 'island-volcano-swifts'],
  ['mangrove', ['spoonbill', 'ibis', 'egret', 'heron'], 9, 1.5, 'island-mangrove-waders'],
  ['cays', ['oystercatcher', 'noddy'], 9, 1.5, 'island-cays-shore'],
  ['kelprock', ['puffin', 'guillemot'], 8, 2, 'island-kelprock-puffins'],
  ['kelprock', ['cormorant'], 8, 2, 'island-kelprock-cormorants'],
  ['cliffs', ['kittiwake'], 16, 4, 'island-cliffs-kittiwakes'],
  ['whalebone', ['skua'], 12, 3, 'island-whalebone-skuas'],
];
let cur = null;
for (const [isl, ids, d, up, name] of plan) {
  if (cur !== isl) { console.log(isl, JSON.stringify(await goIsland(h, isl, 150))); cur = isl; }
  await take(name, await frame(h, agent(isl, ids), d, up, 0.3));
}
// the sooty tern colony on Lantern Cays (wide)
await goIsland(h, 'cays', 150);
await take('colony-cays-sooty', await frame(h, `(() => { const c = [...T.islandCols].find((c) => c.I.id === 'cays'); const o = c && c.colonyCentre; return o ? { x: o.x, y: o.y ?? tw.world.groundAt(o.x, o.z), z: o.z, id: 'sooty colony' } : null; })()`, 26, 9), 50);
// kittiwake ledges, wide
await goIsland(h, 'cliffs', 150);
await take('colony-cliffs-kittiwakes', await frame(h, agent('cliffs', ['kittiwake']), 45, 6), 50);
// albatross over the waves off Whalebone
await goIsland(h, 'whalebone', 150);
await h.ev(() => { const tw = window.__tw; for (let k = 0; k < 30; k++) tw.advance(1); });
await take('albatross-over-waves', await frame(h, agent('whalebone', ['albatross']), 18, 1.5), 45);
// birds working a bait ball, seen from the boat
const sea = await h.ev(async () => {
  const tw = window.__tw, T = tw.birds._test, { ISLANDS } = await import('/atlas.js');
  let x = 0, z = 0; for (let k = 0; k < 400; k++) { x = (Math.random() - 0.5) * 6000; z = (Math.random() - 0.5) * 6000; if (tw.world.groundAt(x, z) < -30 && ISLANDS.every((I) => Math.hypot(I.x - x, I.z - z) > I.r + 600)) break; }
  tw.boat.position.set(x, 0, z); tw.boat.heading = 0; tw.boat.speed = 0; tw.player.setMode('helm'); tw.advance(2);
  T.clearBalls(); const b = T.addBall(x, z + 110);
  for (let k = 0; k < 90; k++) { tw.boat.speed = 0; tw.boat.position.set(x, 0, z); tw.advance(0.5); }
  const G = T.groups.filter((g) => g.kind === 'work').sort((p, q) => Math.hypot(p.orbit.x - b.x, p.orbit.z - b.z) - Math.hypot(q.orbit.x - b.x, q.orbit.z - b.z))[0];
  return { eye: [x - 7, 3.4, z - 9], at: [G.orbit.x, 9, G.orbit.z], id: 'work group, ' + G.members.length + ' birds, ' + Math.hypot(G.orbit.x - x, G.orbit.z - z).toFixed(0) + ' m' };
});
await take('baitball-from-boat', sea, 50);
await take('baitball-far', { eye: [sea.eye[0], 3.2, sea.eye[2] - 600], at: [sea.at[0], 12, sea.at[2]], id: 'work group from 700 m' }, 30);
// journal page
await h.ev(() => { const tw = window.__tw; tw.journal.open('birds'); });
await h.page.waitForTimeout(400);
await h.page.screenshot({ path: SHOTS + 'journal-birds.png' }); shots.push('journal-birds');
const errDay = h.errors.slice();
await h.close();

// dusk: a line of birds heading home past the boat
const d = await openBirds('play=1&hour=18.5');
const f = await d.ev(async () => {
  const tw = window.__tw, T = tw.birds._test, { ISLANDS } = await import('/atlas.js');
  const I = ISLANDS.find((q) => q.id === 'kelprock'), x = I.x + I.r + 500, z = I.z;
  tw.boat.position.set(x, 0, z); tw.player.setMode('helm'); tw.advance(3);
  T.spawnCommute(true); const G = T.groups.filter((g) => g.kind === 'commute').pop();
  tw.advance(8);
  const hx = Math.sin(G.h), hz = Math.cos(G.h);   // behind and beside the line, island ahead
  return { eye: [G.x - hx * 45 + hz * 22, G.y - 4, G.z - hz * 45 - hx * 22], at: [G.x + hx * 30, G.y - 6, G.z + hz * 30], id: G.members[0].B.id + ' to ' + I.id };
});
await shotFrom(d, 'dusk-flight', f.eye, f.at, 45); shots.push('dusk-flight (' + f.id + ')');
const errors = [...errDay, ...d.errors];
await d.close();
console.log('shots', shots.join(', '));
console.log('errors', errors.length, errors.slice(0, 5).join('\n'));
