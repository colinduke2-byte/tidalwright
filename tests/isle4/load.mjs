// Agent T: loads index-isle4.html and prints the island places' state and any console errors.
import { open } from '../zone/harness.mjs';
const T = await open('index-isle4.html', 'play=1');
await T.page.waitForTimeout(3000);
const r = await T.ev(() => {
  const I = __tw.isle, E = I.ember, G = I.gull;
  return { plan: !!E.plan, trail: E.plan && E.plan.trail.pts.length, pools: E.plan && E.plan.pools.length, picks: E.picks.length,
    gull: !!G, arches: G && G.plan.arches.map((a) => a.id), tide: I.tides.text(), places: I.places.map((p) => p.id) };
});
console.log(JSON.stringify(r));
console.log('errors', T.errors.length, T.errors.slice(0, 8));
await T.close();
