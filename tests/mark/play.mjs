// node tests/mark/play.mjs : finds, pickups, rumours (chart and note), map and journal entries, the whirlpool's pull,
// the blue hole's dark, saving, and that a reload keeps what was found.
import { open } from '../zone/harness.mjs';
const h = await open('index-mark.html', 'play=1&hour=11');
const ok = [], bad = [];
const check = (name, cond, info = '') => { (cond ? ok : bad).push(name); if (!cond) process.exitCode = 1; console.log(cond ? 'PASS' : 'FAIL', name, info); };
await h.ev(() => { __tw.freeze = true; __tw.state.newGame(); __tw.advance(0.5); });
// a chart marks rumours on the map
let r = await h.ev(() => { const s = __tw.state; s.addMoney(2000); const before = __tw.world.mapPlaces.filter((m) => String(m.id).startsWith('lm-')).length;
  s.g.charts = s.g.charts || []; s.g.charts.push('mangrove'); s.emit('chart', 'mangrove'); s.emit('change');
  const m = __tw.world.mapPlaces.filter((q) => String(q.id).startsWith('lm-')); return { before, after: m.map((q) => q.kind + ':' + q.name) }; });
check('buying a chart marks a rumour on the map', r.before === 0 && r.after.includes('landmark-rumour:The Crown?'), JSON.stringify(r));
// sail past a surface landmark: found, on the map, in the journal
r = await h.ev(() => { const p = __tw.landmarks.places.find((q) => q.id === 'needle'); __twTeleport(p.x + 150, p.z, 'helm', null, 0); __tw.boat.position.set(p.x + 150, 0, p.z); __tw.advance(2);
  return { found: p.found, map: __tw.world.mapPlaces.some((q) => q.id === 'lm-needle' && q.kind === 'landmark') }; });
check('sailing near the Needle finds it and marks the map', r.found && r.map, JSON.stringify(r));
// dive at the Crown: found, then take the black pearl
r = await h.ev(() => { const lm = __tw.landmarks, p = lm.places.find((q) => q.id === 'crown'); __twTeleport(p.x + 5, p.z + 5, 'dive', __tw.world.groundAt(p.x + 5, p.z + 5) + 3, 0); lm.buildNow(p.x, p.z, 10); __tw.advance(1.5);
  const rec = lm.recs.find((q) => q.L.id === 'crown'), pk = rec.res.pickups[0];
  __tw.player.position.set(pk.x, pk.y + 0.6, pk.z); __tw.player.velocity.set(0, 0, 0); __tw.advance(0.3);
  const near = lm.near; const bag0 = __tw.state.g.bag.length; __tw.player.onInteract(0); __tw.advance(0.2);
  return { found: p.found, near: near && near.id, took: __tw.state.g.bag.length - bag0, item: __tw.state.g.bag.at(-1)?.speciesId, gone: lm.isFound(pk.id) }; });
check('diving the Crown finds it', r.found, JSON.stringify(r));
check('E takes the black pearl into the bag', r.near === 'cr-pearl' && r.took === 1 && r.item === 'loot-blackpearl' && r.gone, JSON.stringify(r));
// the note in the Drifter's net rumours the clams
r = await h.ev(() => { const lm = __tw.landmarks, p = lm.places.find((q) => q.id === 'raft'); __twTeleport(p.x + 8, p.z + 8, 'swim', null, 0); lm.buildNow(p.x, p.z, 10); __tw.advance(1);
  const rec = lm.recs.find((q) => q.L.id === 'raft'), pk = rec.res.pickups[0];
  __tw.player.position.set(pk.x, pk.y - 0.3, pk.z); __tw.advance(0.3); const near = lm.near; __tw.player.onInteract(0); __tw.advance(0.2);
  return { near: near && near.id, rumoured: lm.isRumoured('clams'), map: __tw.world.mapPlaces.some((q) => q.id === 'lm-clams' && q.kind === 'landmark-rumour'), note: document.querySelector('.lm-note')?.style.display }; });
check('the bottle in the Drifter is a note that rumours the clams', r.near === 'lm-bottle' && r.rumoured && r.map && r.note === 'block', JSON.stringify(r));
// whirlpool pulls the boat round
r = await h.ev(() => { const p = __tw.landmarks.places.find((q) => q.id === 'whirlpool'); __twTeleport(p.x + 30, p.z, 'helm', null, 0); __tw.boat.position.set(p.x + 30, 0, p.z); __tw.boat.speed = 0;
  const x0 = __tw.boat.position.x, z0 = __tw.boat.position.z; __tw.advance(4); return { moved: +Math.hypot(__tw.boat.position.x - x0, __tw.boat.position.z - z0).toFixed(1), found: p.found }; });
check('the Turning pulls a drifting boat round', r.moved > 2, JSON.stringify(r));
// the blue hole goes dark below the ledge
r = await h.ev(() => { const p = __tw.landmarks.places.find((q) => q.id === 'bluehole'); __twTeleport(p.x, p.z, 'dive', -50, 0); __tw.landmarks.buildNow(p.x, p.z, 10); __tw.player.position.set(p.x, -50, p.z); __tw.advance(0.6);
  return { dark: +__tw.landmarks.darkness.toFixed(2), found: p.found, y: +__tw.player.position.y.toFixed(1) }; });
check('the blue hole is dark below the ledge', r.dark > 0.5 && r.found, JSON.stringify(r));
// journal shows the section
r = await h.ev(() => { const j = __tw.journal; const html = document.body.innerHTML; j.open && j.open('places'); const t = document.body.innerText; j.close && j.close(); return { has: t.includes('Sea landmarks'), crown: t.includes('The Crown') }; });
check('the journal lists sea landmarks', r.has && r.crown, JSON.stringify(r));
// collisions: the Needle is solid to a swimmer
r = await h.ev(() => { const lm = __tw.landmarks, p = lm.places.find((q) => q.id === 'needle'); lm.buildNow(p.x, p.z, 10); const q = { x: p.x, y: -2, z: p.z }; const moved = lm.collide(q, 0.45); return { moved, d: +Math.hypot(q.x - p.x, q.z - p.z).toFixed(1), solid: lm.solidAt(p.x, -2, p.z) }; });
check('the Needle pushes a swimmer out and blocks the camera', r.moved && r.d > 3 && r.solid, JSON.stringify(r));
// save and reload keep finds
const saved = await h.ev(() => { __tw.state.save(); return Object.keys(__tw.state.g.found).filter((k) => k.startsWith('lm:') || k.startsWith('cr-')).sort(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.landmarks, null, { timeout: 180000 });
r = await h.ev(() => { __tw.freeze = true; __tw.state.load(); __tw.advance(0.3); return { found: __tw.landmarks.places.filter((p) => p.found).map((p) => p.id), map: __tw.world.mapPlaces.filter((q) => String(q.id).startsWith('lm-')).length }; });
check('a reload keeps the finds', saved.includes('lm:crown') && r.found.includes('crown') && r.map >= 4, JSON.stringify({ saved, ...r }));
console.log(`${ok.length} passed, ${bad.length} failed`);
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
