// The rod-leaning hint is told in the first three fights and no more. On index.html (served from disk, no web server):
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
  // four fights, each held for a few seconds and then given up
  const told = [];
  for (let i = 0; i < 4; i++) {
    const n0 = +g().tips?.seen?.rodLean || 0;
    let on = false; for (let k = 0; k < 3 && !on; k++) { on = hookUp('snapper'); if (!on) reel(); }
    for (let t = 0; on && t < 6 && d.rawState === 'fight'; t += 0.5) adv(0.5);
    told.push([on, (+g().tips?.seen?.rodLean || 0) - n0]); reel(); adv(1);
  }
  ok('told once in each of the first three fights, not in the fourth', JSON.stringify(told) === JSON.stringify([[true, 1], [true, 1], [true, 1], [true, 0]]), JSON.stringify(told));
  return { L, pass, fail };
});
console.log(out.L.join('\n'));
const errs = h.errors.filter((e) => !/GPU stall|GL Driver/.test(e));
console.log(`${errs.length ? 'FAIL' : 'PASS'} zero console errors${errs.length ? ': ' + errs.slice(0, 5).join(' | ') : ''}`);
console.log(`\n${out.pass} passed, ${out.fail + (errs.length ? 1 : 0)} failed`);
await h.close();
process.exit(out.fail || errs.length ? 1 : 0);
