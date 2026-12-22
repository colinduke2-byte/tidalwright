// Walk-in cabins, what they do (no screenshots): E at the hatch goes below, you walk the sole and stay inside it,
// each spot's prompt and its real use (chart -> map, bookshelf -> journal, stove, sink, livewell and ice room -> a plain sentence, bunk after dark -> sleep and save), the hat
// comes off and goes back on, nothing from deck works below (going over the side, the spear, fishing), and E at the
// ladder brings you back on deck with the openings closed. For the cutter, the schooner, the classic three-master (her
// saloon is under the deckhouse; the doghouse has no way below), the sloop's cuddy, the pearl lugger's sitting cabin and
// the catamaran's saloon in her bridge-deck house; the open boats have no cabin.
//   node --import ./tests/zone/on-index.mjs tests/cabin/walk.mjs [parts, default all: 1,2,3,0,7,8,6,9,10,11,12,13,end]
// On a busy computer run it a part at a time, each in its own page: walk.mjs 1, walk.mjs 2 and so on; "end" is the checks after
// the boats (no bunk part, no way below from the doghouse, the open boat). Nothing is drawn while it runs.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1', { width: 640, height: 360 });
let fails = 0;
const T0 = Date.now(); const ok = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}` + (process.env.CAB_T ? ` [${((Date.now() - T0) / 1000).toFixed(0)} s]` : '')); if (!c) fails++; };
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;   // (no pictures here: it only steps the game)
  window.__fit = async (tier, bunk) => {
    // your own boat (the bunk sleeps only on your own boat): the save's yard record, then drawn as she is
    const Y = await import('./shipyard.js');
    tw.state.g.yard = Y.cleanYard({ tier, owned: [0, 1, 2, 3, tier], up: bunk ? { bunk: 1, livewell: 1, icebox: 1 } : {} }, true);
    tw.yard.preview(null); tw.advance(0.1);
    if ((tw.yard.shown.tier | 0) !== tier || !!(tw.yard.shown.up && tw.yard.shown.up.bunk) !== bunk) throw new Error('the yard did not take the test boat');
    tw.weather.force('calm', { instant: true }); tw.state.g.time = 12 * 50; tw.player.setMode('helm');
    tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; if (tw.boat.setAnchor) tw.boat.setAnchor(true); tw.advance(1);
    const { RIG } = await import('./ship.js'), G = RIG[tier], hs = G.houses[G.cabin || 0] || { z0: -0.45 };
    tw.crew.standAt(0, hs.z0 - 0.3); tw.advance(0.3);   // at the companionway, aft of her cabin house
  };
  window.__press = (code, sec = 0.12) => { tw.pressed.add(code); tw.keys.add && tw.keys.add(code); tw.advance(sec); tw.keys.delete && tw.keys.delete(code); };
  window.__st = () => { const c = tw.cabins, r = tw.player.model.userData.rig; return { below: c.below, busy: c.busy, mode: tw.player.mode, indoors: tw.player.indoors, prompt: tw.player.prompt, msg: tw.player.message, lx: c.local.x, lz: c.local.z, hat: r ? r.hat.visible : null, hour: tw.state.hour() }; };
});
const st = () => h.ev(() => window.__st());
const press = (code, sec) => h.ev(([c, s]) => window.__press(c, s), [code, sec]);

const PARTS = (process.argv[2] || '1,2,3,0,7,8,6,9,10,11,12,13,end').split(',');
for (const tier of PARTS.filter((p) => p !== 'end').map(Number)) {
  const T = { 0: 'sloop', 1: 'cutter', 2: 'schooner', 3: 'three-master', 6: 'smack', 7: 'pearl lugger', 8: 'catamaran', 9: 'ketch', 10: 'racing yacht', 11: 'junk', 12: 'brigantine', 13: 'barque' }[tier] ?? (process.argv[3] || `boat ${tier}`);   // (a boat added later: her name is the next argument, her galley fittings the one after)
  await h.ev((t) => window.__fit(t, true), tier);
  let s = await st();
  ok(s.prompt === 'E go below', `${T}: at the hatch the prompt is "E go below" (${s.prompt})`);
  await press('KeyE'); await h.ev(() => window.__tw.advance(3));
  s = await st();
  ok(s.below && s.indoors && s.mode === 'crew' && !s.busy, `${T}: E goes below (below ${s.below}, indoors ${s.indoors}, mode ${s.mode})`);
  ok(s.hat === false, `${T}: the hat is off below`);
  const P = await h.ev(() => { const p = window.__tw.cabins.plan; return { sit: p.sit, walk: p.walk, spots: p.spots.map((x) => ({ id: x.id, x: x.x, z: x.z, label: x.label })), sole: p.sole, deep: !!p.deep }; });
  const cut = await h.ev(async () => (await import('./ship.js')).SHIP_CUT.uCutOn.value);
  ok(cut === (P.deep ? 2 : 1), `${T}: the hull openings are on below (${cut})`);   // (2: a cabin deeper than her own bottom, the racing yacht's: ship.js uCutOn)
  // the body stands on the cabin sole (boat space)
  const yb = await h.ev(() => { const tw = window.__tw; tw.boat.group.updateMatrixWorld(); const v = tw.player.position.clone().applyMatrix4(tw.boat.group.matrixWorld.clone().invert()); return v.y; });
  ok(Math.abs(yb - P.sole) < 0.03, `${T}: standing on the sole (y ${yb.toFixed(3)} vs ${P.sole})`);
  // nothing from deck works below
  await press('Space', 0.3); s = await st();
  ok(s.below && s.mode === 'crew', `${T}: Space does not throw you over the side below (mode ${s.mode})`);
  const fishOn = await h.ev(() => !!(window.__tw.fishing && window.__tw.fishing.active));
  ok(!fishOn, `${T}: no fishing below`);
  if (!P.sit) {
    // walk forward for 3 s (longer in a long saloon, the barque's: its length at walking pace and a second more): you go
    // forward and never leave the walkable sole
    let maxOut = 0;
    await h.ev(() => window.__tw.cam.reset(window.__tw.boat.heading, 0.3));
    const steps = Math.max(12, Math.ceil(((P.walk.z1 - P.walk.z0) / 1.25 + 1) / 0.25));
    for (let i = 0; i < steps; i++) {
      await h.ev(() => { const tw = window.__tw; tw.keys.add('KeyW'); tw.advance(0.25); });
      const q = await st(); maxOut = Math.max(maxOut, Math.min(...(P.walk.zones || [{ x0: -P.walk.x, x1: P.walk.x, z0: P.walk.z0, z1: P.walk.z1 }]).map((w) => Math.max(w.x0 - q.lx, q.lx - w.x1, w.z0 - q.lz, q.lz - w.z1))));
    }
    await h.ev(() => window.__tw.keys.delete('KeyW'));
    s = await st();
    ok(s.lz > P.walk.z1 - 0.05, `${T}: W walks forward to the end of the cabin (z ${s.lz.toFixed(2)} of ${P.walk.z1.toFixed(2)})`);
    ok(maxOut < 1e-6, `${T}: never outside the walkable sole (worst ${maxOut.toFixed(4)} m)`);
    // sideways into the settee: stopped at the settee front
    await h.ev((w) => window.__tw.cabins.standAt(0, w.z0 + 0.1), P.walk);
    for (let i = 0; i < 6; i++) await h.ev(() => { const tw = window.__tw; tw.keys.add('KeyA'); tw.advance(0.25); });
    await h.ev(() => window.__tw.keys.delete('KeyA'));
    s = await st(); ok(Math.abs(s.lx) <= P.walk.x + 1e-6 && Math.abs(s.lx) > P.walk.x - 0.05, `${T}: A walks to the settee and stops there (x ${s.lx.toFixed(3)}, limit ${P.walk.x.toFixed(3)})`);
    // the chart: opens the map
    const chart = P.spots.find((x) => x.id === 'chart');
    await h.ev((c) => { window.__tw.cabins.standAt(c.x, c.z); window.__tw.cabins.lookAtSpot(c.id); window.__tw.advance(0.35); }, chart);
    s = await st(); ok(s.prompt === chart.label, `${T}: at the chart the prompt is "${chart.label}" (${s.prompt})`);
    await press('KeyE');
    const mapOpen = await h.ev(() => !!(window.__tw.map && window.__tw.map.isOpen));
    ok(mapOpen, `${T}: E at the chart opens the map`);
    await h.ev(() => { const tw = window.__tw; if (tw.map.close) tw.map.close(); tw.advance(0.1); });
    // the bookshelf: opens the journal
    const book = P.spots.find((x) => x.id === 'journal');
    ok(!!book, `${T}: the bookshelf has the journal`);
    if (book) {
      await h.ev((c) => { window.__tw.cabins.standAt(c.x, c.z); window.__tw.cabins.lookAtSpot(c.id); window.__tw.advance(0.35); }, book);
      s = await st(); ok(s.prompt === book.label, `${T}: at the bookshelf the prompt is "${book.label}" (${s.prompt})`);
      await press('KeyE');
      const jOpen = await h.ev(() => !!(window.__tw.journal && window.__tw.journal.isOpen));
      ok(jOpen, `${T}: E at the bookshelf opens the journal`);
      await h.ev(() => { const tw = window.__tw; if (tw.journal.close) tw.journal.close(); tw.advance(0.1); });
    }
    // the galley and fish-keeping fittings: each has its own prompt, and E says what it is for in a plain sentence
    const want = { 1: ['stove', 'sink'], 2: ['stove', 'sink', 'tank', 'ice'], 3: ['stove', 'sink', 'tank', 'ice'] }[tier] ?? (process.argv[4] || 'stove,sink,tank,ice').split(',');
    const say = { stove: /cold|cooking/i, sink: /sink/i, tank: /livewell/i, ice: /ice/i };
    for (const id of ['stove', 'sink', 'tank', 'ice']) {
      const sp = P.spots.find((x) => x.id === id);
      ok(!!sp === want.includes(id), `${T}: the ${id} spot ${want.includes(id) ? 'is' : 'is not'} fitted (${sp ? 'present' : 'absent'})`);
      if (!sp) continue;
      await h.ev((c) => { const tw = window.__tw; tw.player.message = ''; tw.cabins.standAt(c.x, c.z); tw.cabins.lookAtSpot(c.id); tw.advance(0.35); }, sp);   // (you look at a thing to use it)
      s = await st(); ok(s.prompt === sp.label, `${T}: at the ${id} the prompt is "${sp.label}" (${s.prompt})`);
      await press('KeyE');
      s = await st();
      if (id === 'stove') {   // cooking.js: E at the galley stove opens the cook panel (on purpose; it pauses the game), so close it like the player does
        const cp = await h.ev(() => { const c = window.__tw.cooking; const o = !!c.isOpen, p = !!window.__tw.state.paused; if (o) { c.close(); window.__tw.advance(0.1); } return { o, p, after: !!c.isOpen, paused: !!window.__tw.state.paused }; });
        ok(cp.o && cp.p && !cp.after && !cp.paused, `${T}: E at the stove opens the cook panel, and closing it unpauses (open ${cp.o}, paused ${cp.p}, after ${cp.after}/${cp.paused})`);
      } else ok(!!s.msg && say[id].test(s.msg), `${T}: E at the ${id} says what it is for ("${s.msg}")`);
    }
  }
  // the bunk: not at noon; after dark it sleeps you until morning (and saves), still below
  const bunk = P.spots.find((x) => x.id === 'bunk');
  ok(!!bunk, `${T}: the bunk part gives a bunk below`);
  if (bunk) {
    await h.ev((c) => { window.__tw.cabins.standAt(c.x, c.z); window.__tw.cabins.lookAtSpot(c.id); window.__tw.advance(0.35); }, bunk);
    s = await st(); ok(s.prompt !== bunk.label, `${T}: no "sleep" at noon (${s.prompt})`);
    await h.ev(() => { const tw = window.__tw; tw.state.g.time = 21 * 50; if (tw.cabins.plan.sit) tw.cam.reset(tw.boat.heading + 1.5, 0.4); tw.advance(0.35); });
    s = await st(); ok(s.prompt === bunk.label, `${T}: after dark at the bunk the prompt is "${bunk.label}" (${s.prompt})`);
    const day0 = await h.ev(() => window.__tw.state.g.day ?? null);
    await press('KeyE', 0.2);
    { const lying = await h.ev(() => { const tw = window.__tw; tw.advance(0.5); const L = tw.player.lie, l = tw.cabins.plan.bed && (!tw.cabins.plan.sit || tw.cabins.plan.roam); tw.advance(0.9); return { want: !!l, is: !!L }; }); ok(lying.want === lying.is, `${T}: he lies down on the bunk before he sleeps (${JSON.stringify(lying)})`); }
    // travel.sleep: the voyage card is a fade on real timers (about 4.8 s) and the game stays paused behind it, so the prompt only
    // refreshes once the card is gone. Wait for that, not a fixed time (a fixed 4.2 s left the card up and the old prompt showing).
    await h.page.waitForFunction(() => { const t = window.__tw; return !t.travel.busy && !t.state.paused; }, null, { timeout: 15000 });
    await h.ev(() => window.__tw.advance(0.3));
    s = await st();
    const day1 = await h.ev(() => window.__tw.state.g.day ?? null);
    ok(s.hour >= 5 && s.hour < 12, `${T}: E at the bunk sleeps until morning (hour ${s.hour.toFixed(1)}, day ${day0} -> ${day1}, "${s.msg}")`);
    ok(s.below, `${T}: you wake up below`);
    await h.ev(() => { window.__tw.state.g.time = 12 * 50; window.__tw.advance(0.2); });
  }
  // up the ladder
  const up = P.spots.find((x) => x.id === 'up');
  if (P.sit) await h.ev(() => { const tw = window.__tw; tw.state.g.time = 21 * 50; tw.cam.reset(tw.boat.heading + Math.PI, 0.4); tw.advance(0.35); });   // the cuddy: look aft to the hatch (after dark too)
  await h.ev((c) => { const tw = window.__tw; if (!tw.cabins.plan.sit) tw.state.g.time = 12 * 50; tw.cabins.standAt(c.x, c.z); tw.cabins.lookAtSpot(c.id); tw.advance(0.35); }, up);   // (at noon: the bunk prompt is for after dark)
  s = await st(); ok(s.prompt === 'E go up on deck', `${T}: at the ladder the prompt is "E go up on deck" (${s.prompt}, hour ${s.hour.toFixed(1)})`);
  await press('KeyE'); await h.ev(() => window.__tw.advance(2.5));
  s = await st();
  const cut2 = await h.ev(async () => (await import('./ship.js')).SHIP_CUT.uCutOn.value);
  const vis = await h.ev(() => window.__tw.cabins.group.visible);
  ok(!s.below && !s.indoors && s.mode === 'crew', `${T}: E at the ladder goes back on deck (below ${s.below}, mode ${s.mode})`);
  ok(s.hat === true && cut2 === 0 && !vis, `${T}: on deck the hat is back on, the openings closed and the cabin hidden (hat ${s.hat}, cut ${cut2}, shown ${vis})`);
}
if (PARTS.includes('end')) {
// without the bunk part there is no bunk below; the three-master's doghouse and the open boats have no way below
await h.ev((t) => window.__fit(t, false), 1);
await press('KeyE'); await h.ev(() => window.__tw.advance(3));
{ const ids = await h.ev(() => window.__tw.cabins.plan.spots.map((x) => x.id)); ok(!ids.includes('bunk'), `cutter without the bunk part: no bunk below (${ids.join(', ')})`); }
await h.ev(() => { window.__tw.cabins.goUp(); window.__tw.advance(2.5); });
await h.ev((t) => window.__fit(t, true), 3);
await h.ev(() => { window.__tw.crew.standAt(0, -0.75); window.__tw.advance(0.3); });
{ const s = await st(); ok(s.prompt !== 'E go below', `three-master: no "E go below" at the doghouse (${s.prompt})`); }
await h.ev((t) => window.__fit(t, false), 5);
{ const s = await st(); ok(s.prompt !== 'E go below', `flats skiff: no "E go below" (${s.prompt})`); }
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
ok(h.errors.length === 0, 'no console errors');
console.log(fails ? `${fails} FAILED` : 'all passed');
await h.close();
process.exit(fails ? 1 : 0);
