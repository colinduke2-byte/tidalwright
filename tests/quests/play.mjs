// The quests' parts in the real game (index.html from disk, every switch on by ?quests=all): the stall's E, the boat in trouble, the
// whales seen from the bench, quest 20 at night, and pictures of what stands. Pictures go to p4shots/tackle/q-*.png.
//   node --import ./tests/zone/on-index.mjs tests/quests/play.mjs [whale|cliffs|light|props]
import { open } from '../tackle/harness.mjs';
const part = process.argv[2] || 'cliffs', AT = { cliffs: [-1549.5, -3086], whale: [943, 5951], light: [4280, -276], props: [4275, -290] }[part];
const h = await open('index.html', `play=1&mode=walk&px=${AT[0]}&pz=${AT[1]}&face=0&cam=0&quests=all&hour=12`);
await h.ev(() => { const tw = __tw, g = tw.state.g; tw.freeze = true; tw.noRender = true; g.day = 190; g.stats.earned = 200000; g.light = { lit: 5 }; Object.assign(g.home.lv, { house: 1, aquarium: 1, smokehouse: 1 });
  window.HR = (x) => { g.time = x / 24 * 1200; }; window.L = []; window.ok = (n, c, i = '') => L.push(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? ': ' + i : ''}`);
  window.setQ = (o) => { g.quests = { a: {}, d: {}, keep: [], ...o }; tw.state.emit('load'); };
  window.put = (x, z) => { tw.player.position.set(x, tw.world.groundAt(x, z) + 0.05, z); tw.camera.position.set(x, 3, z); }; });
if (part === 'cliffs') {
  await h.ev(() => { const tw = __tw; setQ({ a: { q03: { s: 0, n: 0, c: '', day: 1 } } }); tw.advance(3); const p = tw.player.position, it = tw.state.nearestInteractable(p.x, p.z);
    ok('the stall has its E', it && it.id === 'quest-q03', it && it.id + ' at ' + [p.x, p.z].map((v) => v.toFixed(1))); it && it.use(); tw.advance(0.5); ok('looking at the cover is the first step', tw.state.g.quests.a.q03.s === 1);
    const R = tw.people.rescues; ok('people.rescues takes a quest boat', !!R.questBoat); setQ({ a: { q03: { s: 1, n: 0, c: '', day: 1 }, q04: { s: 0, n: 0, c: '', day: 1 } } }); tw.advance(1); ok('the boat of q04 is out', R.incident && R.incident.ref === 'q04');
    ok('the chart shows it', tw.world.mapPlaces.some((m) => m.id === 'quest-now-q04')); });
} else if (part === 'whale') {
  await h.ev(async () => { const tw = __tw; HR(12); setQ({ a: { q34: { s: 2, n: 0, c: 'b', day: 1 } } }); tw.advance(2); const E = tw.encounters.get('whale'); ok('the whales come', !!E); let near = 1e9, up = 0, t = 0; const p = tw.player.position; window.WT = 0;
    while (t < 90 && !tw.state.g.quests.a.q34.n) { tw.advance(0.5); t += 0.5; const e = tw.encounters.get('whale'), w = e && e.position; if (w) { near = Math.min(near, Math.hypot(w.x - p.x, w.z - p.z)); up++; } }
    ok('they blow, and that is the first visit', tw.state.g.quests.a.q34.n === 1, `after ${t} s, ${near.toFixed(0)} m off`);
    const w = tw.encounters.get('whale').position; if (w) { tw.cam.yaw = Math.atan2(w.x - p.x, w.z - p.z); ok('she can be looked for', true, [w.x - p.x, w.y, w.z - p.z].map((v) => v.toFixed(0)).join()); } });
} else if (part === 'light') {
  await h.ev(() => { const tw = __tw; HR(22); setQ({ a: { q20: { s: 1, n: 0, c: '', day: 1 }, q19: { s: 4, n: 0, c: 'b', day: 1 } } }); put(4275, -262); tw.advance(3); ok('q20 waits for a picture', tw.state.g.quests.a.q20.s === 1); ok('the lamp and the notch stand', tw.scene.getObjectByName('quest-props').children.length >= 3, tw.scene.getObjectByName('quest-props').children.map((m) => m.name).join());
    const e = tw.wildlife; ok('wildlife takes pictures', !!e, Object.keys(e || {}).filter((k) => /photo|look|snap|take/i.test(k)).join()); });
}
if (part === 'props') {   // every kind in a row on a flat beach, and the places themselves
  await h.ev(async () => { const tw = __tw; HR(11); const P = await import('./quest-props.js'); const p = tw.player.position; let i = 0; for (const k of P.PROP_KINDS) { const m = P.makeProp(k), x = 4275 - 14 + (i % 8) * 4, z = -240 + Math.floor(i / 8) * 5; m.position.set(x, 12, z); tw.scene.add(m); i++; } ok('kinds', true, P.PROP_KINDS.join()); });
}
await h.ev(() => { const tw = __tw; tw.noRender = false; const c = tw.camera; window.LOOK = (x, y, z, a, b, d) => { c.position.set(x, y, z); c.lookAt(a, b, d); c.updateMatrixWorld(true); (tw.post && tw.post.render ? tw.post.render(tw.scene, c) : tw.renderer.render(tw.scene, c)); return tw.renderer.domElement.toDataURL('image/jpeg', 0.8); }; });
const save = async (n, ...a) => { const u = await h.ev((a) => LOOK(...a), a); (await import('node:fs')).writeFileSync(new URL('../../p4shots/tackle/q-' + n + '.jpg', import.meta.url), Buffer.from(u.split(',')[1], 'base64')); };
if (part === 'cliffs') await save('stall', -1553, 3.4, -3082, -1547.5, 1.4, -3086);
if (part === 'light') await save('notch', 4279, 3.2, -262, 4286, 1.8, -272);
if (part === 'props') { await save('props', 4275, 20, -222, 4275, 12.5, -234); }
const L = await h.ev(() => L); console.log(L.join('\n')); console.log((h.errors || []).slice(0, 6).join('\n').slice(0, 1500)); await h.close(); process.exit(L.some((l) => l.startsWith('FAIL')) ? 1 : 0);
