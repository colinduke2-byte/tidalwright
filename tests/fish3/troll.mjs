// Trolling end to end on index-fish.html: sail on a reach in open ocean, let a line out with the given lure, wait for a
// strike, fight with a tension bot (lets go when it runs or jumps; eases the sails when the boat drags the fish),
// gaff the fish beside the boat with F, and check where it went (hold, not the bag).
// node tests/fish3/troll.mjs [lure=plug] [x=800] [z=600] [bot=good|hold] [shots=0]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [lure = 'plug', X = '800', Z = '600', botKind = 'good', shots = '0', force = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await page.goto(`http://127.0.0.1:8787/index-fish.html?play=1&x=${X}&z=${Z}&tool=rod&t=5`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
const res = await page.evaluate(async ([lure, botKind, shots, force]) => {
  const tw = __tw, f = tw.fishing, el = tw.renderer.domElement; tw.freeze = true; if (!shots) tw.noRender = true;
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  const up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  tw.state.g.tackle = { own: ['bait', lure], cur: lure }; if (force) f.debug.forceSpecies = force;
  tw.cam.debug.forceCapture(true);   // as if the mouse were captured: clicks go to the game
  const camState = tw.cam.debug.state;
  tw.boat.heading = tw.ocean.wind.dir + 1.7; tw.keys.add('KeyW'); tw.advance(4); tw.keys.delete('KeyW'); tw.advance(4);
  const log = [];
  log.push(['sailing', +tw.boat.speed.toFixed(2), 'hint', document.getElementById('hint').textContent.slice(0, 80)]);
  down(); tw.advance(0.1); up(); tw.advance(1);
  log.push(['cam', camState.captured, camState.lockFailed]);
  log.push(['after click', f.debug.rawState, f.debug.trolling, f.debug.lure, f.debug.zone]);
  let t = 0; while (f.debug.rawState === 'wait' && t < 120) { tw.advance(0.5); t += 0.5; if (t === 6) log.push(['trolling', +f.debug.fishDist || 0, f.rodState.lineOut.toFixed(1), f.rodState.bend.toFixed(2), f.debug.table.mean.toFixed(1)]); }
  log.push(['strike after s', t, f.debug.rawState, f.debug.fish, f.debug.events.slice(-3)]);
  if (f.debug.rawState !== 'fight') return { log };
  // fight bot, 0.25 s reaction
  let held = false, tt = 0, q = [], jumps = 0, wasJ = false, maxT = 0, eased = 0, minSpeed = 9;
  while (f.debug.rawState === 'fight' && tt < 400) {
    const run = f.debug.fishRun, j = f.debug.jumping;
    if (j && !wasJ) jumps++; wasJ = j;
    const want = botKind === 'hold' ? true : (f.debug.tension < 0.62 && !run);
    q.push([tt + 0.25, want]); while (q.length && q[0][0] <= tt) { const w = q.shift()[1]; if (w && !held) { down(); held = true; } else if (!w && held) { up(); held = false; } }
    // ease the sails while the boat drags the fish
    if (botKind === 'good' && tw.boat.speed > 1.2) { tw.keys.add('KeyS'); eased += 1 / 30; } else tw.keys.delete('KeyS');
    if (Math.abs(tt % 1) < 0.02) log.push(['t', tt.toFixed(0), 'v', tw.boat.speed.toFixed(1), 'd', f.debug.fishDist.toFixed(0), 'T', f.debug.tension.toFixed(2), f.debug.phase, 'awayV', 0]);
    tw.advance(1 / 30); tt += 1 / 30; maxT = Math.max(maxT, f.debug.tension); minSpeed = Math.min(minSpeed, tw.boat.speed);
  }
  tw.keys.delete('KeyS'); if (held) up();
  log.push(['fight end', tt.toFixed(1), f.debug.rawState, f.debug.lastEnd, 'jumps', jumps, 'maxT', maxT.toFixed(2), 'eased s', eased.toFixed(1), 'boat speed', tw.boat.speed.toFixed(2)]);
  if (f.debug.rawState === 'gaff') {
    tw.advance(1);
    log.push(['beside the boat', f.debug.gaff, document.querySelector('.fx-status').textContent]);
    tw.pressed.add('KeyF'); tw.advance(1 / 30); tw.advance(2.5);
  } else tw.advance(3);
  log.push(['end', f.debug.lastEnd, 'bag', tw.state.g.bag.map((x) => x.name + ' ' + x.weight.toFixed(1)), 'hold', tw.state.g.hold.map((x) => x.name + ' ' + x.weight.toFixed(1)), f.debug.events.slice(-8).join(' ')]);
  return { log };
}, [lure, botKind, shots === '1', force]);
for (const l of res.log) console.log(JSON.stringify(l));
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();
