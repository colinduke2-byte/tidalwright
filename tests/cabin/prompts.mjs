// Prompts on deck beside the companionway: the hatch, the sails station (crew.js, x 0.55), the smoker, the livewell and ice chest, the grill.
//   node --import ./tests/zone/on-index.mjs tests/cabin/prompts.mjs [tiers]
// Prints the prompt on a grid of deck positions and fails if a galley fitting's prompt hides the hatch or the crew stations.
import { open } from '../zone/harness.mjs';
const tiers = (process.argv[2] || '1,2,3').split(',').map(Number);
const h = await open('index.html', 'play=1', { width: 640, height: 360 });
let fails = 0; const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) { fails++; process.exitCode = 1; } };
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true;
  window.__fit = async (tier) => {
    const Y = await import('./shipyard.js');
    tw.state.g.yard = Y.cleanYard({ tier, owned: [0, 1, 2, 3], up: { bunk: 1, livewell: 1, icebox: 1 } }, true);
    tw.yard.preview(null); tw.advance(0.1);
    tw.weather.force('calm', { instant: true }); tw.state.g.time = 12 * 50; tw.player.setMode('helm');
    tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; if (tw.boat.setAnchor) tw.boat.setAnchor(true); tw.advance(1);
    tw.crew.standAt(0, -2); tw.advance(0.3);
  };
  window.__at = (x, z) => { tw.crew.standAt(x, z); tw.advance(0.3); return tw.player.prompt; };
});
for (const tier of tiers) {
  await h.ev((t) => window.__fit(t), tier);
  console.log('  smoker', JSON.stringify(await h.ev(() => window.__tw.cabins.debug.deckSpots().map((d) => [d.id, +d.x.toFixed(2), +d.z.toFixed(2), d.r]))));
  const rows = [];
  for (const z of [-1.6, -1.3, -1.05, -0.8, -0.5]) for (const x of [0, 0.3, 0.55, 0.8, 1.0]) rows.push([x, z, await h.ev(([x, z]) => window.__at(x, z), [x, z])]);
  console.log('tier', tier); for (const [x, z, p] of rows) console.log(`  x ${x} z ${z}: ${p}`);
  // crew.js offers the sails station at (0.55, -1.05) in co-op (E there is never a galley fitting's look, which is only offered
  // where E would otherwise jump overboard), and E at the companionway (x 0) goes below: the fittings stay clear of both
  const sails = await h.ev(() => window.__at(0.55, -1.05));
  ok(!/smoker|livewell|ice chest|grill/.test(sails || ''), `tier ${tier}: beside the companionway at the sails station no fitting's prompt (${sails})`);
  const hatch = await h.ev(() => window.__at(0, -0.9));
  ok(tier === 3 ? !/smoker|livewell|ice chest|grill/.test(hatch || '') : hatch === 'E go below', `tier ${tier}: at the hatch the prompt is ${tier === 3 ? 'not a fitting' : '"E go below"'} (${hatch})`);
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
console.log(fails ? `${fails} FAILED` : 'all passed');
await h.close();
