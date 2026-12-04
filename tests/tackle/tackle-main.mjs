// Tackle end to end on index-tackle.html (served from disk, no web server): node tests/tackle/tackle-main.mjs
// Save/load of old and new tackle records, buying packs, casting every kind of item from the dock (float, bottom,
// cast, surface, jig, sabiki), retrieve style, bait used up per fish and stolen by nibblers, lures lost to a snapped
// line, a bite-off and a snag, the sabiki filling the bait well, chum, the teaser, the tackle box on T, and digging bait.
import { open } from './harness.mjs';
const h = await open('index-tackle.html', 'play=1&mode=walk&px=0.5&pz=-49.5&face=3.14&cam=3.14&tool=rod&t=5');
const out = await h.ev(async () => {
  const tw = __tw, f = tw.fishing, d = f.debug, el = tw.renderer.domElement, L = [];
  let pass = 0, fail = 0;
  const ok = (name, c, detail = '') => { if (c) pass++; else fail++; L.push(`${c ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); };
  tw.freeze = true; tw.noRender = true; tw.cam.debug.forceFallback?.(); tw.player.aim = null;
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  const up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  const adv = (s) => tw.advance(s);
  const reel = () => { tw.pressed.add('Escape'); adv(1.6); };
  const cast = (hold = 0.7) => { down(); adv(hold); up(); let t = 0; while (d.rawState !== 'wait' && t < 5) { adv(0.1); t += 0.1; } return d.rawState; };
  let g = tw.state.g;

  // ---- 1. saves: a Phase 3 record, a round trip through save and load, and junk
  g.tackle = { own: ['bait', 'spoon', 'popper', 'jig', 'plug'], cur: 'jig' }; adv(0.1);
  ok('Phase 3 save loads', f.tackle.current === 'jig' && ['spoon', 'popper', 'jig', 'plug'].every((id) => f.tackle.count(id) === 1), JSON.stringify(d.tk()));
  g.tackle = { own: ['bait', 'trolling-plug', 'nonsense', 7], cur: 'float' }; adv(0.1);
  ok('old or unknown ids map or drop', f.tackle.owns('plug') && !f.tackle.owns('nonsense') && f.tackle.current === 'bait', JSON.stringify(d.tk()));
  g.money = 5000;
  ok('buy a pack of live shrimp', f.tackle.buy('live-shrimp').ok && f.tackle.count('live-shrimp') === 8, `count ${f.tackle.count('live-shrimp')}, money ${g.money}`);
  ok('worms are not sold', !f.tackle.buy('sandworm').ok, f.tackle.buy('sandworm').reason);
  ok('buy lures and chum', ['spoon', 'popper', 'stickbait', 'jig', 'sabiki', 'fly', 'teaser', 'chum', 'chum', 'skirt', 'glow', 'fish-head'].every((id) => f.tackle.buy(id).ok), `money left ${g.money}`);
  tw.state.save(); const saved = JSON.parse(localStorage.getItem('tidewright.save.v1')).tackle;
  g.tackle = null; tw.state.load(); g = tw.state.g; adv(0.1);
  ok('save and load keep counts', f.tackle.count('live-shrimp') === 8 && f.tackle.count('chum') === 2 && f.tackle.count('fish-head') === 3 && f.tackle.count('spoon') === 1, `saved ${JSON.stringify(saved.n)}`);

  // ---- 2. every mode casts and fishes from the dock
  tw.cam.debug.forceFallback?.();
  const modes = {}; d.noBite = true;
  for (const id of ['bait', 'live-shrimp', 'fish-head', 'spoon', 'popper', 'jig', 'sabiki', 'fly']) {
    f.tackle.select(id); adv(0.2);
    const s = cast(0.7);
    let depth = 0, style = '';
    if (id === 'spoon') { down(); adv(1.2); style = d.style; up(); }
    if (id === 'popper') { for (let i = 0; i < 3; i++) { down(); adv(1 / 30); up(); adv(0.4); } style = d.style; }
    if (id === 'jig' || id === 'fish-head' || id === 'sabiki') { adv(4); depth = d.lureDepth; if (id === 'jig') { down(); adv(0.5); style = d.style; up(); } }
    if (id === 'fly') { down(); adv(1 / 30); up(); adv(0.2); style = d.style; }
    modes[id] = { state: s, item: d.lure, mode: d.item.mode, depth: +depth.toFixed(1), style, mesh: !!d.looks.meshes[id]?.visible, events: d.events.slice(-2).join(' ') };
    reel();
  }
  d.noBite = false; L.push('modes ' + JSON.stringify(modes));
  ok('every item reaches the water', Object.values(modes).every((m) => m.state === 'wait'), Object.entries(modes).map(([k, m]) => k + ':' + m.state).join(' '));
  ok('bottom bait and jigs sink', modes['fish-head'].depth > 1 && modes.jig.depth > 1, `fish head ${modes['fish-head'].depth} m, jig ${modes.jig.depth} m`);
  ok('retrieve styles read', modes.spoon.style === 'steady' && modes.popper.style === 'twitch' && modes.jig.style === 'jig' && modes.fly.style === 'twitch', `spoon ${modes.spoon.style}, popper ${modes.popper.style}, jig ${modes.jig.style}, fly ${modes.fly.style}`);
  ok('each lure shows its own model', ['spoon', 'popper', 'jig', 'sabiki', 'fly', 'fish-head'].every((id) => modes[id].mesh), Object.entries(modes).map(([k, m]) => k + ':' + m.mesh).join(' '));

  // ---- 3. the bite clock follows the retrieve: popper twitched vs held steady vs left still (same spot, same table)
  f.tackle.select('popper'); adv(0.2);
  const clock = {};
  for (const how of ['twitch', 'steady', 'still']) {
    cast(0.9); const t0 = d.events.length; let bt = 0;
    const b0 = performance.now();
    // measure bite.t growth over 3 s of each style via the table mean: use events instead, so read the internal clock through style
    let acc = 0;
    for (let i = 0; i < 30; i++) {
      if (how === 'twitch' && i % 6 === 0) { down(); adv(1 / 30); up(); adv(0.1 - 1 / 30); }
      else if (how === 'steady') { if (i === 0) down(); adv(0.1); }
      else adv(0.1);
      if (d.rawState !== 'wait') break;
      acc += { twitch: 1.4, steady: 0.6, still: 0.15 }[d.style] ?? 0;
    }
    if (how === 'steady') up();
    clock[how] = d.style; reel();
  }
  ok('popper styles detected', clock.twitch === 'twitch' && clock.steady === 'steady' && clock.still === 'still', JSON.stringify(clock));

  // ---- 4. bait is used up: one per fish landed, and a nibbler can steal it
  f.tackle.select('live-shrimp'); adv(0.2); d.fastBite = true; d.forceSpecies = 'snapper'; d.forceLen = 0.5;
  const before = f.tackle.count('live-shrimp');
  cast(0.7); let t = 0; while (d.rawState === 'wait' && t < 20) { adv(0.1); t += 0.1; }
  const bitState = d.rawState; down(); adv(0.1); up();
  t = 0; while (d.rawState === 'fight' && t < 60) { if (d.tension < 0.6 && !d.fishRun) down(); else up(); adv(0.1); t += 0.1; } up(); adv(3);
  ok('a fish on live shrimp uses one', f.tackle.count('live-shrimp') === before - 1, `${before} -> ${f.tackle.count('live-shrimp')} (bite ${bitState}, end ${d.lastEnd})`);
  d.forceSpecies = null;
  const R = Math.random; Math.random = () => 0.01;
  const b2 = f.tackle.count('live-shrimp'); cast(0.7); t = 0; while (!d.events.slice(-1)[0]?.startsWith('bite') && d.rawState === 'wait' && t < 20) { adv(1 / 30); t += 1 / 30; if (document.querySelector('.fx-status').textContent.startsWith('Something is nibbling')) break; }
  down(); adv(1 / 30); up(); adv(0.2); Math.random = R;
  ok('a nibbler steals the bait on an early strike', f.tackle.count('live-shrimp') === b2 - 1 && d.events.some((e) => e.startsWith('stolen:')), `${b2} -> ${f.tackle.count('live-shrimp')}, ${d.events.slice(-3).join(' ')}`);
  reel(); d.fastBite = false;

  // ---- 5. lures are lost: a snapped line, a bite-off, a snag
  f.tackle.select('stickbait'); adv(0.2); const sb = f.tackle.count('stickbait');
  d.fastBite = true; d.forceSpecies = 'tuna'; d.forceLen = 1;
  cast(0.9); t = 0; while (d.rawState === 'wait' && t < 30) { if (Math.floor(t * 10) % 8 === 0) { down(); adv(1 / 30); up(); } adv(0.1); t += 0.1; }
  if (d.rawState === 'bite') { down(); adv(0.05); up(); }
  d.tensionPin = 1.3; down(); t = 0; while (d.rawState === 'fight' && t < 10) { adv(0.1); t += 0.1; } up(); d.tensionPin = -1; adv(2);
  ok('a snapped line loses the lure', f.tackle.count('stickbait') === sb - 1 && d.lastEnd === 'snap', `stickbait ${sb} -> ${f.tackle.count('stickbait')}, end ${d.lastEnd}, ${d.events.slice(-3).join(' ')}`);
  f.tackle.buy('paddle-tail'); f.tackle.select('paddle-tail'); adv(0.2); const pt = f.tackle.count('paddle-tail');
  d.forceSpecies = 'barracuda'; d.biteOff = true;
  cast(0.9); t = 0; while (d.rawState === 'wait' && t < 30) { down(); adv(0.2); t += 0.2; } up();
  if (d.rawState === 'bite') { down(); adv(0.05); up(); }
  t = 0; while (d.rawState === 'fight' && t < 8) { adv(0.1); t += 0.1; } adv(2); d.biteOff = false;
  ok('a toothy fish bites off a soft plastic', d.lastEnd === 'biteoff' && f.tackle.count('paddle-tail') === pt - 1, `end ${d.lastEnd}, paddle tail ${pt} -> ${f.tackle.count('paddle-tail')}, ${d.events.slice(-5).join(' ')}`);
  d.fastBite = false; d.forceSpecies = null;
  f.tackle.select('jig'); adv(0.2); const jg = f.tackle.count('jig');
  d.noBite = true; cast(0.9); adv(4); d.snag = 'lose';
  let snagged = false; for (let i = 0; i < 6 && d.rawState === 'wait'; i++) { down(); adv(1.2); up(); adv(0.3); if (d.lastEnd === 'snag') { snagged = true; break; } }
  d.snag = null; d.noBite = false; adv(2); if (d.rawState !== 'idle') reel();
  ok('a jig hopped on the bottom can snag and break off', snagged && f.tackle.count('jig') === jg - 1, `jig ${jg} -> ${f.tackle.count('jig')}, end ${d.lastEnd}, zone ${d.zone}, ${d.events.slice(-4).join(' ')}`);

  // ---- 6. the sabiki: small fish go live into the bait well
  f.tackle.select('sabiki'); adv(0.2); d.fastBite = true; d.forceSpecies = 'sardine'; d.forceLen = 1;
  const ls = f.tackle.count('live-sardine'), bag0 = tw.state.g.bag.length;
  cast(0.7); t = 0; while (d.rawState === 'wait' && t < 20) { down(); adv(0.3); up(); adv(0.1); t += 0.4; }
  if (d.rawState === 'bite') { down(); adv(0.05); up(); }
  t = 0; while (d.rawState === 'fight' && t < 40) { if (d.tension < 0.6 && !d.fishRun) down(); else up(); adv(0.1); t += 0.1; } up(); adv(1);
  const wellText = document.querySelector('.fx-sub').textContent; adv(2);
  ok('a sardine on the sabiki goes to the bait well', f.tackle.count('live-sardine') === ls + 1 && tw.state.g.bag.length === bag0, `live sardines ${ls} -> ${f.tackle.count('live-sardine')}, bag ${bag0} -> ${tw.state.g.bag.length}; "${wellText}"`);
  d.fastBite = false; d.forceSpecies = null;

  // ---- 7. chum: thrown where the line is, it raises the bite weights there
  f.tackle.select('bait'); adv(0.2); cast(0.8);
  const w0 = d.table.W, c0 = f.tackle.count('chum'); d.throwChum(); adv(0.2);
  ok('chum draws fish', d.chum.active && d.table.W > w0 * 1.15 && f.tackle.count('chum') === c0 - 1, `W ${w0.toFixed(2)} -> ${d.table.W.toFixed(2)}, chum ${c0} -> ${f.tackle.count('chum')}`);
  reel();

  // ---- 8. the tackle box: hold T, wheel, let go
  f.tackle.select('bait'); adv(0.2);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' })); tw.pressed.add('KeyT'); adv(0.5);
  const opened = d.box.isOpen, first = d.box.selected?.id;
  window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true })); window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
  const chosen = d.box.selected?.id;
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT' })); adv(0.2);
  ok('hold T opens the tackle box; the wheel picks; letting go puts it on', opened && first === 'bait' && chosen !== 'bait' && (f.tackle.current === chosen || d.events.slice(-1)[0] === 'chum' || d.events.slice(-1)[0]?.startsWith('teaser')), `opened ${opened}, ${first} -> ${chosen}, now ${f.tackle.current}`);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' })); tw.pressed.add('KeyT'); adv(1 / 30); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT' })); adv(0.1);
  ok('tap T cycles', !d.box.isOpen, `now ${f.tackle.current}`);

  // ---- 9. digging bait on wet sand (E)
  let spot = null;
  for (let r = 20; r < 260 && !spot; r += 3) for (let a = 0; a < 6.283 && !spot; a += 0.05) {
    const x = Math.sin(a) * r, z = Math.cos(a) * r, gh = tw.world.groundAt(x, z);
    if (gh > -0.4 && gh < 0.2) spot = { x, z, gh };
  }
  let dug = 'no beach found';
  if (spot) {
    __twTeleport(spot.x, spot.z, 'walk'); adv(0.6);
    const w0 = f.tackle.count('sandworm') + f.tackle.count('hermit-crab');
    const can = tw.baitDig.spot(), prompt = tw.player.prompt;
    Math.random = () => 0.5; tw.pressed.add('KeyE'); adv(0.2); Math.random = R;
    dug = `at (${spot.x.toFixed(0)}, ${spot.z.toFixed(0)}) ground ${spot.gh.toFixed(2)}: spot ${can}, prompt "${prompt}", got ${tw.baitDig.G.last}`;
    ok('dig worms on wet sand', can && f.tackle.count('sandworm') + f.tackle.count('hermit-crab') > w0, dug);
    tw.pressed.add('KeyE'); adv(1.5); tw.pressed.add('KeyE'); adv(0.2);
    ok('a dug patch is empty until tomorrow', tw.baitDig.G.last === 'empty', tw.baitDig.G.last);
  } else ok('dig worms on wet sand', false, dug);
  L.push(`${pass} passed, ${fail} failed`);
  return L;
});
for (const l of out) console.log(l);
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
