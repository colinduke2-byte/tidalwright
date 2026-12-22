// Phase 6 fishing end to end on index.html (served from disk, no web server):
//   node --import ./tests/zone/on-index.mjs tests/fishing/phase6-main.mjs
// Cast, bite, fight and landing for a keeper, a release-only fish and a cuttlefish on a jig; hook timing on a fish that
// mouths the bait; a missed strike; the drag on the mouse wheel and a line break with the drag locked; wind drift and a
// loose cast; the cast net, the night dip net and the aquarium hand net. Release-only fish must never reach the bag.
import { open } from '../tackle/harness.mjs';
const h = await open('index.html', 'play=1&mode=walk&px=0.5&pz=-49.5&face=3.14&cam=3.14&tool=rod&t=5');
const out = await h.ev(async () => {
  const tw = __tw, f = tw.fishing, d = f.debug, el = tw.renderer.domElement, L = [];
  let pass = 0, fail = 0;
  const ok = (name, c, detail = '') => { if (c) pass++; else fail++; L.push(`${c ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); };
  tw.freeze = true; tw.noRender = true; tw.cam?.debug?.forceFallback?.(); tw.player.aim = null;
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  const up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  const adv = (s) => tw.advance(s), H = 1 / 30;
  const click = () => { down(); adv(H); up(); adv(H); };
  const reel = () => { tw.pressed.add('Escape'); adv(1.8); };
  const until = (fn, max, step = 0.1) => { let t = 0; while (!fn() && t < max) { adv(step); t += step; } return fn(); };
  const cast = (hold = 0.95) => { down(); adv(hold); up(); until(() => d.rawState === 'wait' || d.rawState === 'idle', 6); return d.rawState; };
  const g = () => tw.state.g, bagN = () => g().bag.length + g().hold.length;
  const evs = () => d.events.join(' ');
  /** Play a hooked fish like a careful angler: let it run and jump, hold hard to turn it from cover, slack when it is holed up. */
  const fight = (mode = 'good', max = 400) => {
    let t = 0, held = false;
    while ((d.rawState === 'fight' || d.rawState === 'gaff') && t < max) {
      if (d.rawState === 'gaff') { d.gaffNow(); adv(H); t += H; continue; }
      const F = d.fight;
      const want = mode === 'hold' ? true : F.inCover ? false : F.phase === 'run' && F.act === 'cover' ? F.T < 0.84 : (F.T < 0.62 && !d.fishRun);
      if (want && !held) { down(); held = true; } else if (!want && held) { up(); held = false; }
      adv(H); t += H;
    }
    if (held) up();
    adv(0.2);
    return t;
  };
  /** Cast, wait for the bite, strike `wait` seconds into it. Returns true when a fish is on. */
  const hookUp = (id, wait = 0.12, hold = 0.95) => {
    d.forceSpecies = id; d.fastBite = true;
    if (cast(hold) !== 'wait') return false;
    if (!until(() => d.rawState === 'bite' || d.rawState === 'fight', 90)) return false;
    if (d.rawState === 'bite') { adv(wait); click(); }
    return d.rawState === 'fight';
  };
  g().money = 9000; d.trueCast = true; d.safeHands = true; adv(0.2);

  // ---- 1. a keeper: cast, bite, fight, net, bag
  let bag0 = bagN(), tries = 0, end = '';
  do { tries++; if (hookUp('snapper')) { fight(); end = d.lastEnd; } else reel(); } while (end !== 'landed:snapper' && tries < 4);
  ok('snapper: cast, bite, fight and landing', end === 'landed:snapper' && bagN() === bag0 + 1, `end ${end} after ${tries} tries, bag ${bag0} -> ${bagN()}, tool ${d.landed.tool}, events ${d.events.slice(-8).join(' ')}`);
  adv(3.2);

  // ---- 2. a release-only fish is measured, photographed and let go: it never enters the bag
  bag0 = bagN(); tries = 0; end = ''; const rel0 = tw.log.released.length;
  do { tries++; if (hookUp('porcupinefish')) { fight(); end = d.lastEnd; } else reel(); } while (!end.startsWith('released:porcupinefish') && tries < 4);
  const card = document.querySelector('.fx-photo');
  ok('balloonfish (release only): photographed and let go', end === 'released:porcupinefish:photo' && bagN() === bag0 && tw.log.released.length === rel0 + 1 && card.style.display === 'block' && /cm/.test(card.textContent),
    `end ${end}, bag ${bag0} -> ${bagN()}, released list ${rel0} -> ${tw.log.released.length}, card "${card.textContent.slice(0, 70)}"`);
  const last = tw.log.released[tw.log.released.length - 1];
  ok('the release record says why and how', !!last && last.rule === 'release' && last.method === 'rod' && last.photo === true && last.length > 0, JSON.stringify(last));
  adv(3.6);

  // ---- 3. hook timing on a fish that mouths the bait: struck at once it is barely hooked, struck after a moment it is solid
  let q1 = -1, q2 = -1, style = '';
  if (hookUp('blackdrum', 0.05)) { q1 = d.hook; style = d.bite.bp.style; } reel(); adv(1);
  if (hookUp('blackdrum', 0.8)) q2 = d.hook; reel(); adv(1);
  ok('black drum mouths the bait: an early strike is poor, a patient one solid', style === 'mouth' && q1 > 0 && q1 < 0.5 && q2 === 1, `style ${style}, early ${q1}, patient ${q2}`);
  // ---- 4. no strike at all: it drops the bait and the line stays out
  d.forceSpecies = 'snapper'; d.fastBite = true; cast(); until(() => d.rawState === 'bite', 90); const sawBite = d.rawState === 'bite'; adv(1.2);
  ok('a bite left alone is missed', sawBite && d.rawState === 'wait' && d.events.includes('missed'), `state ${d.rawState}, events ${d.events.slice(-4).join(' ')}`);
  reel(); adv(1);

  // ---- 5. the drag: the wheel sets it; locked down and hauled on, a big fish breaks the line
  d.forceSpecies = 'tuna'; tries = 0; end = ''; let dragUp = false, wheelOk = false;
  do {
    tries++;
    if (hookUp('tuna')) {
      const d0 = d.drag; window.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); dragUp = d.drag > d0;
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); wheelOk = dragUp && Math.abs(d.drag - d0) < 1e-6;
      d.drag = 1.1; fight('hold', 200); end = d.lastEnd;
    } else reel();
  } while (!(end === 'snap' || end === 'cut') && tries < 3);
  ok('mouse wheel tightens and eases the drag', wheelOk, `drag now ${d.drag}`);
  ok('bluefin tuna on a locked drag, hauled on: the line breaks', end === 'snap' || end === 'cut', `end ${end} after ${tries} tries`);
  adv(2); d.drag = 0.8;

  // ---- 6. the cast: the wind carries a float; a feeble cast is loose
  d.trueCast = false; d.forceSpecies = null; d.noBite = true;
  const w = tw.ocean.wind, wx = Math.sin(w.dir), wz = Math.cos(w.dir);
  let along = 0, n = 0, drift = 0;
  for (let i = 0; i < 4; i++) { if (cast(0.95) === 'wait') { const a = d.aim, b = d.bobber; along += (b.x - a.x) * wx + (b.z - a.z) * wz; drift = d.cast.drift; n++; } reel(); adv(0.6); }
  ok('a float lands downwind of the aim point', n === 4 && (w.speed < 1 || along / n > 0.25 * drift), `wind ${w.speed.toFixed(1)} m/s, mean ${(along / Math.max(1, n)).toFixed(2)} m downwind, predicted drift ${drift.toFixed(2)} m`);
  const full = d.cast.clean; cast(0.3); const weak = d.cast.clean; reel(); adv(0.6);
  ok('a feeble cast is a loose one', full === 1 && weak < 0.6, `clean ${full} at full power, ${weak.toFixed(2)} at a third`);
  d.trueCast = true; d.noBite = false;

  // ---- 7. cuttlefish on a jig (it is in the species data but has no sea life behaviour)
  ok('buy a jig', f.tackle.buy('jig').ok || f.tackle.owns('jig')); d.changeTo('jig'); adv(0.2);
  d.forceSpecies = 'cuttlefish'; d.fastBite = true; tries = 0; end = '';
  do {
    tries++; cast(0.9);
    let t = 0; while (d.rawState === 'wait' && t < 120) { down(); adv(0.5); up(); adv(0.6); t += 1.1; }   // hop the jig
    if (d.rawState === 'bite') { adv(0.5); click(); }
    if (d.rawState === 'fight') { fight(); end = d.lastEnd; } else { reel(); adv(1); }
  } while (end !== 'landed:cuttlefish' && tries < 4);
  ok('cuttlefish on the jig', end === 'landed:cuttlefish', `end ${end} after ${tries} tries, events ${d.events.slice(-6).join(' ')}`);
  adv(3.2); d.changeTo('bait'); adv(0.2); d.forceSpecies = null;

  // ---- 8. the cast net: bait fish to the bait well, mullet to the bag
  const N = d.nets, nd = N.debug;
  ok('buy the nets', f.tackle.buyGear('cast-net').ok && f.tackle.buyGear('dip-net').ok && f.tackle.buyGear('hand-net').ok && f.tackle.ownsGear('cast-net'), JSON.stringify(d.tk().gear));
  d.changeTo('cast-net'); adv(0.2);
  ok('the cast net is in hand and the rod is put away', f.tackle.net === 'cast-net' && f.tackle.inHand === 'cast-net' && !tw.scene.getObjectByName('fishing-rod').visible);
  const well0 = f.tackle.count('live-sardine'); bag0 = bagN(); nd.force = 'sardine';
  down(); adv(1.0); up(); until(() => d.lastEnd.startsWith('net:castnet'), 9);
  ok('cast net over sardines: they go live into the bait well', d.lastEnd === 'net:castnet:0:3:0' && f.tackle.count('live-sardine') === well0 + 3 && bagN() === bag0, `end ${d.lastEnd}, well ${well0} -> ${f.tackle.count('live-sardine')}, bag ${bag0} -> ${bagN()}`);
  adv(3.2); nd.force = 'stripedmullet'; bag0 = bagN();
  down(); adv(1.0); up(); until(() => /net:castnet:\d:0:0/.test(d.lastEnd), 9);
  ok('cast net over mullet: keepers go to the bag', /net:castnet:[1-3]:0:0/.test(d.lastEnd) && bagN() > bag0, `end ${d.lastEnd}, bag ${bag0} -> ${bagN()}`);
  adv(3.2); nd.force = null; d.lastEnd;
  down(); adv(0.2); up(); adv(0.1); const feeble = nd.radius; reel(); adv(0.5);
  down(); adv(1.0); up(); adv(0.1); const wide = nd.radius; adv(5);
  ok('a feeble throw opens the net less', feeble < wide * 0.75, `radius ${feeble.toFixed(2)} m against ${wide.toFixed(2)} m`);
  adv(3);

  // ---- 9. the dip net and lamp: nothing by day; at night a flying fish comes to the light and is let go, a squid is kept
  d.changeTo('dip-net'); adv(0.2); nd.night = false;
  const hour = tw.state.hour ? tw.state.hour() : null, day = hour != null && hour >= 5 && hour < 19.5;
  click(); adv(0.2);
  ok('the lamp draws nothing by day', !day || (nd.state === 'idle' && d.events.includes('dip-day')), `hour ${hour}, state ${nd.state}`);
  nd.night = true; nd.fast = true; nd.force = 'flyingfish'; bag0 = bagN(); adv(3.2);
  click(); const lit = nd.state === 'wait'; until(() => !!nd.dip.sp && nd.dip.near, 12); click(); until(() => d.lastEnd.startsWith('net:dipnet'), 3);
  ok('dip net: a flying fish (release only) is dipped out, photographed and let go', lit && d.lastEnd === 'net:dipnet:0:0:1' && bagN() === bag0, `lit ${lit}, end ${d.lastEnd}, bag ${bag0} -> ${bagN()}`);
  adv(3.6); nd.force = 'reefsquid'; bag0 = bagN();
  if (nd.state !== 'wait') click();
  // (a squid can slip the hoop: about three dips in four take it, so up to six tries, as a player would)
  for (let k = 0; k < 6 && d.lastEnd !== 'net:dipnet:1:0:0'; k++) {
    if (nd.state !== 'wait') { click(); adv(0.2); }
    until(() => !!nd.dip.sp && nd.dip.near, 14); click(); until(() => /net:dipnet:[01]:0:0/.test(d.lastEnd), 3);
  }
  ok('dip net: a reef squid is kept', d.lastEnd === 'net:dipnet:1:0:0' && bagN() === bag0 + 1, `end ${d.lastEnd}, bag ${bag0} -> ${bagN()}, net state ${nd.state}, dip ${nd.dip.sp?.id} near ${nd.dip.near} next ${nd.dip.next?.toFixed?.(1)}, events ${d.events.slice(-8).join(' ')}`);
  adv(3.6); reel(); adv(0.5);

  // ---- 10. the hand net: too deep off the dock; in the shallows a clownfish is netted alive and never bagged
  d.changeTo('hand-net'); adv(0.2); nd.force = 'clownfish';
  click(); adv(0.2);
  ok('hand net refuses deep water', d.events.includes('hand-deep') || d.events.includes('sweep'), d.events.slice(-3).join(' '));
  adv(4);
  // walk to a beach: find a dry spot with wadeable water 4 m in front of it
  const P = tw.player, depth = (x, z) => -tw.world.groundAt(x, z); let spot = null;
  for (let z = -70; z <= 70 && !spot; z += 2) for (let x = -80; x <= 80 && !spot; x += 2) for (let k = 0; k < 8; k++) {
    const an = k * Math.PI / 4, a = depth(x, z), b = depth(x + Math.sin(an) * 4.2, z + Math.cos(an) * 4.2), m = depth(x + Math.sin(an) * 2, z + Math.cos(an) * 2);
    if (a < 0.1 && a > -1 && b > 0.9 && b < 2.6 && m > 0 && m < 2.6) { spot = [x, z, an]; break; }
  }
  if (spot) { P.position.set(spot[0], Math.max(0, tw.world.groundAt(spot[0], spot[1])), spot[1]); P.facing = spot[2]; adv(0.4); }
  bag0 = bagN(); const relN = tw.log.released.length;
  if (spot) { click(); until(() => d.lastEnd.startsWith('net:handnet'), 5); }
  const lastH = tw.log.released[tw.log.released.length - 1];
  ok('hand net: a clownfish is netted, measured and let go', !!spot && d.lastEnd === 'net:handnet:0:0:1' && bagN() === bag0 && tw.log.released.length === relN + 1 && lastH.rule === 'aquarium' && lastH.method === 'net',
    `spot ${spot}, at ${P.position.x.toFixed(1)} ${P.position.z.toFixed(1)} facing ${P.facing.toFixed(2)}, end ${d.lastEnd}, bag ${bag0} -> ${bagN()}, events ${d.events.slice(-4).join(' ')}`);
  adv(4);

  // ---- 11. T cycles through the nets and back to the rod; the save keeps the gear
  d.changeTo('bait'); adv(0.2);
  ok('back to the rod', f.tackle.net === null && f.tackle.inHand === 'bait' && f.state === 'idle');
  // the tackle box shows the nets; picking one there takes it in hand, and a tap on T goes on to the next thing
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' })); tw.pressed.add('KeyT'); adv(0.5);
  const opened = d.box.isOpen; let turns = 0;
  while (d.box.selected?.id !== 'cast-net' && turns < 40) { window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true })); turns++; }
  const picked = d.box.selected?.id;
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT' })); adv(0.3);
  ok('the tackle box holds the nets', opened && picked === 'cast-net' && f.tackle.net === 'cast-net', `opened ${opened}, picked ${picked} after ${turns} turns, in hand ${f.tackle.inHand}`);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' })); tw.pressed.add('KeyT'); adv(0.05); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT' })); adv(0.3);
  ok('a tap on T moves on from the net', f.tackle.inHand !== 'cast-net', `in hand ${f.tackle.inHand}`);
  d.changeTo('bait'); adv(0.2);
  tw.state.save(); const saved = JSON.parse(localStorage.getItem('tidewright.save.v1')).tackle;
  ok('the save keeps nets and landing gear', !!saved.gear && saved.gear['cast-net'] === true && saved.gear['dip-net'] === true && saved.gear['hand-net'] === true, JSON.stringify(saved.gear));
  // no protected, release-only or aquarium species anywhere in the bag or hold
  const bad = [...g().bag, ...g().hold].filter((it) => nd.rule(it.speciesId) !== 'keep').map((it) => it.speciesId);
  ok('nothing release-only reached the bag or the hold', bad.length === 0, bad.join(' ') || `${bagN()} fish checked`);
  const lean = +g().tips?.seen?.rodLean || 0;
  ok('leaning the rod is told in the first three fights and no more', lean >= 1 && lean <= 3, String(lean));
  return { L, pass, fail };
});
console.log(out.L.join('\n'));
const errs = h.errors.filter((e) => !/GPU stall|GL Driver/.test(e));
console.log(`${errs.length ? 'FAIL' : 'PASS'} zero console errors${errs.length ? ': ' + errs.slice(0, 5).join(' | ') : ''}`);
console.log(`\n${out.pass} passed, ${out.fail + (errs.length ? 1 : 0)} failed`);
await h.close();
process.exit(out.fail || errs.length ? 1 : 0);
