// The named places in the open water, in the running game: sail up to one, its line shows once, and it is on the map and in the journal.
//   node --import ./tests/zone/on-index.mjs tests/oneworld/named-finds.mjs [picture.png]   (browser)
import { open } from '../zone/harness.mjs';
let fails = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  ' + d : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&mute=1&x=-3600&z=-4000', { width: 1280, height: 720 });
const names = () => h.ev(() => (__tw.world.mapPlaces || []).filter((p) => p.id.startsWith('lm-os-')).map((p) => p.name));
const go = (x, z) => h.ev(([x, z]) => { const T = __tw; T.boat.position.set(x, 0, z); T.boat.speed = 0; for (let i = 0; i < 30; i++) { T.boat.position.x = x; T.boat.position.z = z; T.advance(0.1); } return document.body.innerText; }, [x, z]);
await h.ev(() => { __tw.noRender = true; __tw.freeze = true; });
ok('nothing is named before it is found', !(await names()).length && !(await h.ev(() => __tw.landmarks.places.some((p) => p.id.startsWith('os-')))));
const a = await go(-3600 + 110, -4350);
ok('the steeple says its line', /You found the drowned steeple/.test(a) && /A church tower, and no town for miles\./.test(a));
if (process.argv[2]) { await h.ev(() => { __tw.noRender = false; __tw.advance(0.05); }); await h.page.screenshot({ path: process.argv[2] }); await h.ev(() => { __tw.noRender = true; }); }
const b = await go(2500 + 110, -4900);
ok('the masts say nothing', !/You found (the )?three masts/i.test(b));
ok('both are on the map', (await names()).sort().join() === 'The drowned steeple,Three masts', JSON.stringify(await names()));
ok('both are in the journal', (await h.ev(() => __tw.landmarks.places.filter((p) => p.id.startsWith('os-') && p.found).length)) === 2);
ok('no console errors', !h.errors.filter((e) => !/404/.test(e)).length, h.errors.slice(0, 2).join(' | '));
await h.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
