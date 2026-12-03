// Screenshots for p2shots/crew: three players, every seat, seen from each page.
import { launch, run, press, sample } from './lib.mjs';
const L = await launch();
const q = 'lag=150&jit=40&zoom=0.45&hour=10';
const A = await L.open(`fnet=host&peer=A&name=Ana&${q}&seed=11`, 'A');
const B = await L.open(`fnet=guest&peer=B&name=Ben&pal=coral&${q}&seed=22`, 'B');
const C = await L.open(`fnet=guest&peer=C&name=Cy&pal=moss&${q}&seed=33`, 'C');
const all = [A, B, C];
const shot = async (p, name) => { await p.bringToFront(); await p.evaluate(() => new Promise((r) => { window.__tw.noRender = false; requestAnimationFrame(() => requestAnimationFrame(() => r())); }));
  await p.screenshot({ path: `p2shots/crew/${name}.png` }); await p.evaluate(() => { window.__tw.noRender = true; }); console.log('shot', name, JSON.stringify((await sample(p)).seats)); };
const put = (p, x, z) => p.evaluate(([x, z]) => { const m = window.__tw.crew.debug.my; m.lx = x; m.lz = z; }, [x, z]);
await A.evaluate(() => { const tw = window.__tw, w = tw.ocean.wind; tw.boat.position.set(-60, 0, -260); tw.boat.heading = w.dir + Math.PI / 2; });
await run(all, 3);
await put(B, 0, -1.2); await run(all, 0.3); await press(B, 'KeyE');      // Ben to the sails
await put(C, 0.8, 0.9); await run(all, 8);
await shot(A, '01-host-helm-ben-sails-cy-deck');
await shot(B, '02-ben-at-sails-own-view');
await shot(C, '03-cy-on-deck-own-view');
await press(A, 'KeyE'); await run(all, 0.5); await put(A, 0, 2.5);        // Ana leaves the helm, goes forward
await press(B, 'KeyE'); await run(all, 1); await put(B, 0, -2.0); await run(all, 0.3); await press(B, 'KeyE');   // Ben takes the helm
await put(C, 0, -1.2); await run(all, 1); await press(C, 'KeyE');         // Cy to the sails
await run(all, 8);
await shot(A, '04-host-on-foredeck-ben-helm-cy-sails');
await shot(B, '05-ben-at-helm-own-view');
await shot(C, '06-cy-at-sails-own-view');
console.log('console errors:', L.errors.length, L.errors.slice(0, 5));
await L.browser.close();
