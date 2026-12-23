// The quests' parts in the real game (index.html from disk, every switch on by ?quests=all): the stall's E, the boat in trouble, the
// whales seen from the bench, quest 20 at night, and pictures of what stands. Pictures go to p4shots/tackle/q-*.png.
//   node --import ./tests/zone/on-index.mjs tests/quests/play.mjs [whale,cliffs,light,props]   (all of them without a word)
import { open } from '../tackle/harness.mjs';
const PARTS = (process.argv[2] && process.argv[2] !== 'props' ? process.argv[2] : 'props,light,cliffs,whale').split(','), AT = { cliffs: [-1549.5, -3086], whale: [943, 5951], light: [4280, -276], props: [4275, -290] };
const h = await open('index.html', `play=1&mode=walk&px=${AT[PARTS[0]][0]}&pz=${AT[PARTS[0]][1]}&face=0&cam=0&quests=all&hour=12`);
await h.ev(() => { const tw = __tw, g = tw.state.g; tw.freeze = true; tw.noRender = true; g.day = 190; g.stats.earned = 200000; g.light = { lit: 5 }; Object.assign(g.home.lv, { house: 1, aquarium: 1, smokehouse: 1 });
  window.HR = (x) => { g.time = x / 24 * 1200; }; window.L = []; window.ok = (n, c, i = '') => L.push(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? ': ' + i : ''}`);
  window.setQ = (o) => { g.quests = { a: {}, d: {}, keep: [], ...o }; tw.state.emit('load'); };
  window.put = (x, z) => { for (let i = 0; i < 400; i++) tw.world.update(i * 0.016, { x, y: 2, z });  tw.player.position.set(x, tw.world.groundAt(x, z) + 0.05, z); tw.camera.position.set(x, 3, z); }; });
await h.ev(() => { const tw = __tw; const c = tw.camera; window.LOOK = (x, y, z, a, b, d) => { c.position.set(x, y, z); c.lookAt(a, b, d); c.updateMatrixWorld(true); (tw.post && tw.post.render ? tw.post.render(tw.scene, c) : tw.renderer.render(tw.scene, c)); return tw.renderer.domElement.toDataURL('image/jpeg', 0.8); }; });
const save = async (n, ...a) => { const u = await h.ev((a) => LOOK(...a), a); (await import('node:fs')).writeFileSync(new URL('../../p4shots/tackle/q-' + n + '.jpg', import.meta.url), Buffer.from(u.split(',')[1], 'base64')); };
let bad = 0;
const settle = async () => { await h.page.waitForTimeout(1500); await h.ev(() => __tw.advance(0.6)); };   // (quest-props.js is fetched when the first is needed)
for (const part of PARTS) {
await h.ev(([x, z]) => put(x, z), AT[part]);
if (part === 'cliffs') {
  await h.ev(() => { const tw = __tw; setQ({ a: { q03: { s: 0, n: 0, c: '', day: 1 } } }); tw.advance(3); const p = tw.player.position, it = tw.state.nearestInteractable(p.x, p.z);
    ok('the stall has its E', it && it.id === 'quest-q03', it && it.id + ' at ' + [p.x, p.z].map((v) => v.toFixed(1))); it && it.use(); tw.advance(0.5); ok('looking at the cover is the first step', tw.state.g.quests.a.q03.s === 1);
    const R = tw.people.rescues; ok('people.rescues takes a quest boat', !!R.questBoat); setQ({ a: { q03: { s: 1, n: 0, c: '', day: 1 }, q04: { s: 0, n: 0, c: '', day: 1 } } }); tw.advance(1); ok('the boat of q04 is out', R.incident && R.incident.ref === 'q04');
    ok('the chart shows it', tw.world.mapPlaces.some((m) => m.id === 'quest-now-q04')); });
} else if (part === 'whale') {
  await h.ev(async () => { const tw = __tw; HR(12); setQ({ a: { q34: { s: 2, n: 0, c: 'b', day: 1 } } }); tw.advance(2); const E = tw.encounters.get('whale'); ok('the whales come', !!E); let near = 1e9, up = 0, t = 0; const p = tw.player.position; window.WT = 0;
    while (t < 90 && !tw.state.g.quests.a.q34.n) { tw.advance(0.5); t += 0.5; const e = tw.encounters.get('whale'), w = e && e.position; if (w) { near = Math.min(near, Math.hypot(w.x - p.x, w.z - p.z)); up++; } }
    ok('they blow, and that is the first visit', tw.state.g.quests.a.q34?.n === 1, `after ${t} s, ${near.toFixed(0)} m off`);
    const w = tw.encounters.get('whale').position; ok('she has a place to look for', !!w); if (w) { tw.cam.yaw = Math.atan2(w.x - p.x, w.z - p.z); L.push('note  she lies at ' + [w.x - p.x, w.y, w.z - p.z].map((v) => v.toFixed(0)).join()); } });
} else if (part === 'light') {
  await h.ev(() => { const tw = __tw; HR(22); setQ({ a: { q20: { s: 1, n: 0, c: '', day: 1 }, q19: { s: 4, n: 0, c: 'b', day: 1 } } }); put(4275, -262); tw.advance(3); ok('q20 waits for a picture', tw.state.g.quests.a.q20.s === 1);
    const e = tw.wildlife; ok('wildlife takes pictures', !!e, Object.keys(e || {}).filter((k) => /photo|look|snap|take/i.test(k)).join()); });
}
if (part === 'props') {   // every kind in a row on a flat beach, and the places themselves
  await h.ev(async () => { const tw = __tw; HR(11); const P = await import('./quest-props.js'); const p = tw.player.position; let i = 0, bare = []; for (const k of P.PROP_KINDS) { const m = P.makeProp(k), x = 4275 - 14 + (i % 8) * 4, z = -240 + Math.floor(i / 8) * 5; m.position.set(x, 12, z); tw.scene.add(m); i++; let n = 0; m.traverse((o) => { if (o.isMesh) n++; }); if (!n) bare.push(k); } ok('every kind of prop has something to draw', P.PROP_KINDS.length > 10 && !bare.length, bare.join() || P.PROP_KINDS.join()); });
}
await settle();
if (part === 'light') await h.ev(() => { const q = __tw.scene.getObjectByName('quest-props'), n = q ? q.children.map((m) => m.name) : []; ok('the lamp and the notch stand', n.includes('quest-notch') && n.some((k) => /lamp/.test(k)), n.join()); });
if (part === 'cliffs') await h.ev(() => { const q = __tw.scene.getObjectByName('quest-props'); ok('the stall stands', !!q && q.children.some((m) => m.name === 'quest-stall' && m.visible)); });
if (part === 'cliffs') await save('stall', -1551.5, 3.2, -3081, -1547.5, 1.3, -3086);
if (part === 'light') await save('notch', 4279, 3.2, -262, 4286, 1.8, -272);
if (part === 'props') { await save('props', 4275, 20, -222, 4275, 12.5, -234); }
console.log(part + '\n' + (await h.ev(() => L.splice(0))).map((l) => (l.startsWith('FAIL') && (bad = 1), '  ' + l)).join('\n'));
}
console.log((h.errors || []).slice(0, 6).join('\n').slice(0, 1500)); await h.close(); process.exit(bad);
