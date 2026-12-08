// Phase 6 fishing from the boat on index.html (served from disk, no web server):
//   node --import ./tests/zone/on-index.mjs tests/fishing/phase6-boat.mjs
// A big keeper is gaffed into the hold; a release-only giant is brought to the leader, measured, photographed and let
// go; a keeper can be let go at the boat with Y; a great white is cut loose at once. Nothing release-only is ever held.
import { open } from '../tackle/harness.mjs';
const h = await open('index.html', 'play=1&x=40&z=-175&h=1.2&tool=rod&t=5');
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
  const g = () => tw.state.g, bagN = () => g().bag.length + g().hold.length;
  if (tw.player.mode === 'helm') { tw.boat.heading = tw.ocean.wind.dir + Math.PI; adv(10); }   // head to wind: she stops, as a player would
  ok('at the helm, stopped', tw.player.mode === 'helm' && Math.abs(tw.boat.speed) < 1.2, `mode ${tw.player.mode}, speed ${tw.boat.speed.toFixed(2)}`);
  d.trueCast = true; d.safeHands = true; d.fastBite = true;
  /** Cast, hook and play the fish to the boat. at: what to do beside the boat ('F' gaff or leader, 'Y' let go, '' nothing). */
  const play = (id, len, at = 'F', max = 900) => {
    d.forceSpecies = id; d.forceLen = len; d.drag = 0.8;
    down(); adv(0.95); up(); until(() => d.rawState === 'wait' || d.rawState === 'idle', 6);
    if (!until(() => d.rawState === 'bite' || d.rawState === 'fight', 120)) return 'nobite';
    if (d.rawState === 'bite') { adv(0.2); click(); }
    if (d.rawState !== 'fight') return 'nohook';
    let t = 0, held = false, sawGaff = false;
    while ((d.rawState === 'fight' || d.rawState === 'gaff') && t < max) {
      if (d.rawState === 'gaff') {
        if (held) { up(); held = false; }
        if (!sawGaff) { sawGaff = true; adv(0.3); if (at === 'F') d.gaffNow(); else if (at === 'Y') d.releaseNow(); }
        adv(H); t += H; continue;
      }
      const F = d.fight, want = F.inCover ? false : F.phase === 'run' && F.act === 'cover' ? F.T < 0.84 : (F.T < 0.62 && !d.fishRun);
      if (want && !held) { down(); held = true; } else if (!want && held) { up(); held = false; }
      adv(H); t += H;
    }
    if (held) up();
    adv(0.3);
    return d.lastEnd;
  };
  const tryFor = (want, id, len, at) => { let end = '', n = 0; do { n++; end = play(id, len, at); adv(4); if (d.rawState !== 'idle') reel(); } while (!want(end) && n < 3); return end; };

  // ---- 1. a big keeper: tired out, brought alongside and gaffed into the hold
  let n0 = bagN();
  let end = tryFor((e) => e.startsWith('gaffed:tuna'), 'tuna', 0.75, 'F');
  ok('bluefin tuna: brought alongside and gaffed', end.startsWith('gaffed:tuna') && d.landing.tool === 'gaff', `end ${end}, fish ${JSON.stringify(d.fish)}, tool ${d.landing.tool}, bag and hold ${n0} -> ${bagN()}`);
  // ---- 2. a keeper let go at the boat with Y
  n0 = bagN(); let r0 = tw.log.released.length;
  end = tryFor((e) => e === 'released:tuna:photo', 'tuna', 0.75, 'Y');
  ok('Y at the boat lets a keeper go', end === 'released:tuna:photo' && bagN() === n0 && tw.log.released.length === r0 + 1, `end ${end}, bag and hold ${n0} -> ${bagN()}`);
  // ---- 3. a release-only giant: leader in hand, measured alongside, photographed, let go
  n0 = bagN(); r0 = tw.log.released.length;
  end = tryFor((e) => e === 'released:goliath:photo', 'goliath', 0.8, 'F');
  const rec = tw.log.released[tw.log.released.length - 1];
  ok('goliath grouper (release only): leadered, photographed and let go', end === 'released:goliath:photo' && d.landing.tool === 'leader' && bagN() === n0 && tw.log.released.length === r0 + 1 && rec.how === 'leader' && rec.rule === 'release',
    `end ${end}, tool ${d.landing.tool}, bag and hold ${n0} -> ${bagN()}, record ${JSON.stringify(rec)}`);
  // ---- 4. a great white is never fought: cut loose within seconds
  n0 = bagN();
  end = tryFor((e) => e === 'released:greatwhite:cut', 'greatwhite', 0.8, '');
  ok('great white: cut loose at once', end === 'released:greatwhite:cut' && bagN() === n0, `end ${end}`);
  const bad = [...g().bag, ...g().hold].filter((it) => d.nets.debug.rule(it.speciesId) !== 'keep').map((it) => it.speciesId);
  ok('nothing release-only reached the bag or the hold', bad.length === 0, bad.join(' ') || `${bagN()} fish checked`);
  return { L, pass, fail };
});
console.log(out.L.join('\n'));
const errs = h.errors.filter((e) => !/GPU stall|GL Driver/.test(e));
console.log(`${errs.length ? 'FAIL' : 'PASS'} zero console errors${errs.length ? ': ' + errs.slice(0, 5).join(' | ') : ''}`);
console.log(`\n${out.pass} passed, ${out.fail + (errs.length ? 1 : 0)} failed`);
await h.close();
process.exit(out.fail || errs.length ? 1 : 0);
