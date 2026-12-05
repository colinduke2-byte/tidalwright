// A new game: the sloop leaves the home dock with no input for 40 s and must not be damaged by the sand flats of Driftwood Key.
//   node --import ./tests/zone/on-index.mjs tests/damage/start.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1', { width: 960, height: 540 });
const r = await h.ev(() => { const tw = __tw, msgs = []; tw.freeze = true; tw.noRender = true;
  for (let i = 0; i < 400; i++) { tw.advance(0.1); const m = tw.player.message; if (m && msgs[msgs.length - 1] !== m) msgs.push(m); }
  return { hull: tw.yard.wear(tw.yard.record.tier).hull, speed: +tw.boat.speed.toFixed(2), clear: tw.damage.clearance, msgs };
});
console.log(JSON.stringify(r));
const pass = r.hull === 0 && !r.msgs.some((m) => /touched the bottom/.test(m));
console.log(pass ? 'PASS  new game: no damage from the home sand flats' : 'FAIL  new game: no damage from the home sand flats');
console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
await h.close(); process.exit(pass && !h.errors.length ? 0 : 1);
