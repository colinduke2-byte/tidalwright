// Fish hiding behind coral heads: ducking, holding on the far side, following the diver round, peeking, blocked shots, bolting.
// node --import ./tests/zone/on-index.mjs tests/spear5/cover.mjs
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/spear5/', { recursive: true });
const shot = async (h, name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: ROOT + 'p4shots/spear5/' + name + '.png', timeout: 300000 }); };
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 640, height: 360 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -3, R.z - 6, 0, 0.2, 2);
await h.ev(() => { __tw.player.spearKit.rng = () => 0.5; __tw.player.tool = 'spear'; });
// a head with room round it, and a wary fish (bony, 0.45 to 1.1 m, not a schooler)
const setup = await h.ev(() => {
  const T = __tw, heads = T.world.reefAnchors.heads.filter((c) => c.r >= 1.2 && c.y < -2.5 && T.world.groundAt(c.x, c.z) < c.y - 0.5);
  for (const c of heads) {
    const hits = T.life.fishNear(c.x, c.y, c.z, 70).filter((f) => f.species.family === 'bony' && f.species.length >= 0.45 && f.species.length < 1.1 && f.species.beh.kind !== 'school' && !f.species.beh.leap);
    if (hits.length) {
      const f = hits[0], i = f.index, pop = f.pop;
      return { c: { x: c.x, y: c.y, z: c.z, r: c.r }, name: f.species.name, popName: pop.sp.id, index: i, heads: heads.length };
    }
  }
  return { heads: heads.length };
});
if (!setup.c) { ok('found a head and a wary fish', false, JSON.stringify(setup)); await h.close(); process.exit(1); }
ok('found a head and a wary fish', true, `${setup.name} at a head of r=${setup.c.r.toFixed(1)} (${setup.heads} heads)`);
const C = setup.c;
// state helpers, all inside the page; loops run in the page (one round trip each) in steps of 0.1 s
await h.ev(([C, popId, index]) => {
  const T = __tw, pop = T.life.fishNear(C.x, C.y, C.z, 90).find((f) => f.pop.sp.id === popId && f.index === index).pop;
  const W = window.__c = { C, pop, index, find: () => T.life.fishNear(C.x, C.y, C.z, 40).find((f) => f.pop === pop && f.index === index) };
  W.put = (x, y, z) => { const k = index * 3; pop.p[k] = x; pop.p[k + 1] = y; pop.p[k + 2] = z; pop.v[k] = pop.v[k + 1] = pop.v[k + 2] = 0; pop.fl[k] = pop.fl[k + 1] = pop.fl[k + 2] = 0; };
  W.step = (a, d, y) => { const C = W.C, x = C.x + Math.sin(a) * d, z = C.z - Math.cos(a) * d, P = T.player.position, x0 = P.x, y0 = P.y, z0 = P.z; const far = Math.hypot(x - x0, z - z0) > 2; void y0; for (let j = 1; j <= 3; j++) { const u = far ? 1 : j / 3; P.set(x0 + (x - x0) * u, y, z0 + (z - z0) * u); /* held at one depth: left alone the diver floats up, and a diver at the surface is not hunting */ T.player.velocity.set(0, 0, 0); T.player.facing = Math.atan2(C.x - x, C.z - z); T.advance(1 / 30); } };   // (three frames per 0.1 s, the diver moving smoothly between)
  W.state = () => {
    const f = W.find(); if (!f) return null; const P = T.player.position, C = W.C;
    const fx = f.x - C.x, fz = f.z - C.z, dx = P.x - C.x, dz = P.z - C.z;
    const R = T.player.spearKit.debug.K.hiders.find((q) => q.pop === pop && q.index === index);
    T.player.debug.spear.start.set(P.x, P.y, P.z);
    return { side: (fx * dx + fz * dz) / (Math.hypot(fx, fz) * Math.hypot(dx, dz) || 1), dist: Math.hypot(fx, fz), st: R ? R.state : null, cov: T.player.spearKit.debug.covered(f), hid: T.player.spearKit.debug.K.hiders.length };
  };
  // run n steps; fa(i) -> [angle, distance]; every `every` steps sample the state into W.log
  W.run = (n, fa, y, every = 5) => { W.log = []; for (let i = 0; i < n; i++) { const [a, d] = fa(i); W.step(a, d, y + 0.5); if (i % every === every - 1) W.log.push(W.state()); } return W.log; };
}, [C, setup.popName, setup.index]);
const run = (n, a0, a1, d0, d1, y, every = 5) => h.ev(([n, a0, a1, d0, d1, y, every]) => window.__c.run(n, (i) => [a0 + (a1 - a0) * i / n, d0 + (d1 - d0) * i / n], y, every), [n, a0, a1, d0, d1, y, every]);
const st = () => h.ev(() => window.__c.state());
const y0 = C.y - 1.2;
await h.ev(() => { __tw.noRender = true; });
// (the head the fish would really hide behind is the one nearest to it: use that one from here on)
const C2 = await h.ev(([C, y]) => { window.__c.put(C.x, y, C.z - C.r - 0.8); const c = __tw.player.spearKit.debug.coverFor(C.x, y, C.z - C.r - 0.8); return c ? { x: c.x, y: c.y, z: c.z, r: c.r } : null; }, [C, y0]);
ok('the fish has a head within reach', !!C2, JSON.stringify(C2));
Object.assign(C, C2);
await h.ev((C) => { window.__c.C = C; }, C);
const y1 = C.y - 1.2;
// 0. still diver: nothing new hides
await h.ev(([C, y]) => { window.__c.put(C.x, y, C.z - C.r - 0.8); }, [C, y1]);
await run(40, 0, 0, 8, 8, y1);   // let the teleport settle
const h0 = await h.ev(() => __tw.player.spearKit.debug.K.counts.hides);
await run(40, 0, 0, 8, 8, y1);
const h1 = await h.ev(() => __tw.player.spearKit.debug.K.counts.hides);
ok('a still diver does not make anything new hide', h1 === h0, `hides ${h0} -> ${h1}`);
// 1. swim at it at an easy pace (8 m to 4.2 m in 5 s), then hold at 4.2 m for 5 s
await h.ev(([C, y]) => { window.__c.put(C.x, y, C.z - C.r - 0.8); __tw.player.spearKit.debug.K.hiders.length = 0; }, [C, y1]);
let log = await run(50, 0, 0, 8, 4.2, y1, 10);
await h.ev(() => { __tw.noRender = false; }); await shot(h, 'cover-a-ducking'); await h.ev(() => { __tw.noRender = true; });
log = log.concat(await run(50, 0, 0, 4.2, 4.2, y1, 10));
let s = await st();
console.log('trace', log.map((q) => `${q.st}/${q.side.toFixed(2)}/${q.dist.toFixed(1)}/${q.cov ? 'C' : 'o'}`).join('  '));
ok('it ducked and settled: far side of the head, hugging it', ['hid', 'peek'].includes(s.st) && s.side < -0.55 && s.dist < C.r + 2.2, JSON.stringify(s));
ok('a shot through the head cannot reach it while it hides (and the line is open while it peeks)', log.some((q) => q.st === 'hid' && q.cov) && log.every((q) => q.st !== 'peek' || !q.cov), log.map((q) => q.st + '/' + (q.cov ? 'C' : 'o')).join(' '));
await h.ev(() => { __tw.noRender = false; }); await shot(h, 'cover-b-hidden'); await h.ev(() => { __tw.noRender = true; });
// 2. work round the head slowly: it follows
log = await run(100, 0, -1.75, 4.2, 4.2, y1, 10);
s = await st();
console.log('round', log.map((q) => `${q.st}/${q.side.toFixed(2)}/${q.cov ? 'C' : 'o'}`).join('  '));
ok('it followed the diver round the head', s.side < -0.3 && s.hid >= 1, JSON.stringify(s));
await h.ev(() => { __tw.noRender = false; }); await shot(h, 'cover-c-followed'); await h.ev(() => { __tw.noRender = true; });
// 3. stop and wait: it peeks out (in the open: not covered) and goes back
log = await run(200, -1.75, -1.75, 4.2, 4.2, y1, 4);
const states = new Set(log.map((q) => q.st)), cov = log.filter((q) => q.cov).length, open_ = log.filter((q) => q.st === 'peek' && !q.cov).length;
console.log('wait', log.map((q) => `${q.st}/${q.cov ? 'C' : 'o'}`).join(' '));
const counts = await h.ev(() => ({ ...__tw.player.spearKit.debug.K.counts }));
ok('it peeked out and went back', counts.peeks >= 1 && states.has('hid') && states.has('peek'), `states ${[...states].join(',')} peeks ${counts.peeks}`);
ok('covered while hiding, in the open while peeking', cov > 0 && open_ > 0, `covered samples ${cov}, open peeks ${open_}`);
// 4. a diver who rushes it: the hiding is dropped
await h.ev(([y]) => { window.__c.run(30, (i) => [-1.75, 4.2 - i * 0.12], y, 30); }, [y1]);
s = await st();
ok('a close, fast approach drops the hiding', s === null || s.st === null, JSON.stringify(s));
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
