// Host at the dock: leave the helm, step ashore from the deck, hop back aboard from the dock (helm free -> helm; helm held -> deck).
import { launch, run, press, sample, f, aboard } from './lib.mjs';
const L = await launch();
const A = await L.open('fnet=host&peer=A&name=Ana&seed=11', 'A');
const B = await L.open('fnet=guest&peer=B&name=Ben&pal=coral&seed=22', 'B');
const st = async (p, tag) => { const s = await sample(p); console.log(tag, '| mode', s.mode, 'seat', s.seat, '| prompt', JSON.stringify(s.prompt), '| seats', JSON.stringify(Object.fromEntries(Object.entries(s.seats).filter(([, v]) => v))), '| near', JSON.stringify(await p.evaluate(() => { const n = window.__tw.player.near; return { boat: n.boat, shore: n.shore }; }))); return s; };
let fails = 0; const ok = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };

await run([A, B], 1);
const park = () => A.evaluate(() => { const tw = window.__tw, d = tw.world.dock; tw.boat.position.x = d.x + 5.0; tw.boat.position.z = d.zend + 1.5; tw.boat.heading = 0; tw.boat.speed = 0; return [d.x, d.zroot, d.zend, tw.world.groundAt(d.x + 5, d.zend + 1.5)]; });
console.log('dock x, zroot, zend, seabed under the boat:', (await park()).map((v) => +v.toFixed(2)));
await run([A, B], 0.3); await park(); await run([A, B], 0.2);
await st(A, 'host at the helm by the dock (co-op)');
await press(A, 'KeyE'); await run([A, B], 0.5); await park(); await st(A, 'host E: left the helm');
await A.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = -0.8; m.lz = 0.9; }); await run([A, B], 0.4); await park(); await run([A, B], 0.2);
{ const q = await st(A, 'host on the side deck'); ok('with pots aboard and the dock in reach E is to step ashore', q.prompt === 'E step ashore' && await A.evaluate(() => window.__tw.activities.potsAvailable()) > 0); }
await press(A, 'KeyE'); await run([A, B], 1.5); const s = await st(A, 'host E: ashore'); ok('the host steps ashore from the deck', s.mode === 'walk');
console.log('  host height', f(s.py, 2), '| guest still aboard:', (await sample(B)).mode, (await sample(B)).seat);
// guest takes the helm; host hops back aboard from the dock -> deck
await B.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0; m.lz = -2.0; }); await run([A, B], 0.3); await press(B, 'KeyE'); await run([A, B], 1);
await st(A, 'host on the dock, guest at the helm');
await press(A, 'KeyE'); await aboard(A, [A, B]);
{ const q = await st(A, 'host E: back aboard'); ok('back aboard on deck, the guest keeps the helm', q.mode === 'crew' && /^deck/.test(q.seat) && q.seats.helm === 'B'); }
console.log('  host place in boat space', (await A.evaluate(() => window.__tw.local())).map((v) => f(v, 2)));
console.log('console errors:', L.errors.length, L.errors.slice(0, 5));
ok('no console errors', !L.errors.length); console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await L.browser.close(); process.exit(fails ? 1 : 0);
