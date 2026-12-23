// node --import ./tests/zone/on-index.mjs tests/shore/tide.mjs [tag]
// Wet sand and rock pools follow the tide (terrain.js WET, shore.js POOL, tide-pools.js). Checks the tide-to-shader numbers,
// that the pools and the beach are there, that the player can still stand and walk on the wet band, and saves screenshots to
// p4shots/tide/<tag>-<tide>-<noon|dusk>-<beach|pool>.png (high and low tide, noon and dusk).
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
import { wetAt, poolFill, poolTide } from '../../tide-wet.js';
import { TIDE_SEA } from '../../sealevel.js';
const tag = process.argv[2] || 'now', ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/tide/';
mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
// the wetness model: the sand dries from the top as the tide falls, and the band right at the sea stays damp
{
  const R = 1.0, hs = [0.15, 0.5, 0.9, 1.3];
  const rowAt = (p) => hs.map((x) => wetAt(x, R, p));
  const high = rowAt(0.5), mid = rowAt(0.7), late = rowAt(0.85), low = rowAt(0.0);
  console.log('wet at h=' + hs.join(',') + '  high', high.map((v) => v.toFixed(2)).join(' '), ' falling', mid.map((v) => v.toFixed(2)).join(' '), ' late', late.map((v) => v.toFixed(2)).join(' '), ' low', low.map((v) => v.toFixed(2)).join(' '));
  // (p14 I-07: the wet line climbs only part of the tide now, so the band is about half a metre at R = 1, not a metre)
  ok(high[0] > 0.95 && high[1] > 0.95, 'at high water the beach up to about half a metre is wet');
  ok(high[2] < 0.05, 'at high water the sand above the wet line (0.9 m) stays dry');
  ok([0.51, 0.6, 0.75, 0.9].every((p) => [1.0, 0.6].every((a) => wetAt(10, a, p) === 0)), 'ground the tide never reaches (10 m) is never wet, just after high water or later');
  ok((TIDE_SEA.on ? wetAt(0.15 - R * TIDE_SEA.share, R, 0) : low[0]) > 0.9, 'at low water the band at the sea is still wet and shiny');
  ok(low[3] < 0.15, 'at low water the top of the beach (1.3 m) is dry');
  for (let i = 1; i < hs.length; i++) ok(late[i] <= late[i - 1] + 1e-9 && low[i] <= low[i - 1] + 1e-9, `the sand dries upward at h=${hs[i]} (never wetter than the sand below it)`);
  for (let i = 0; i < hs.length; i++) ok(high[i] >= mid[i] - 1e-9 && mid[i] >= late[i] - 1e-9, `it only dries as the tide falls at h=${hs[i]}`);
  ok(poolFill(-1) > 0.99 && poolFill(1) < 0.01 && poolFill(0.5) < poolFill(0), 'pools fill at low water and drain at high water');
  ok(poolTide(0.5) > 0.99 && poolTide(0) < 0.85 && [0, 0.1, 0.2, 0.6, 0.8].every((p) => poolTide(p) > 0.6), 'with the moving sea: topped up at high water, never dry');
}
const h = await open('index.html', 'play=1&mute=1');
await h.page.waitForTimeout(2500);
const spots = await h.ev(() => {
  const T = __tw, g = T.world.groundAt, pools = [];
  T.scene.traverse((o) => { if (o.isInstancedMesh && o.name === 'isle-pool') { const m = new o.matrixWorld.constructor(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const x = m.elements[12], y = m.elements[13], z = m.elements[14], r = Math.hypot(m.elements[0], m.elements[2]); let lo = 9, hi = -9; for (let k = 0; k < 8; k++) { const hh = g(x + Math.sin(k * 0.785) * r, z + Math.cos(k * 0.785) * r); lo = Math.min(lo, hh); hi = Math.max(hi, hh); } pools.push({ x, y, z, r, range: hi - lo, lo, hi, centre: g(x, z) }); } } });
  // beaches: walk outward from the island centre; a gentle crossing from 1.6 m down to 0 m, wider than 9 m
  const beaches = [];
  for (let a = 0; a < 360; a += 5) {
    const sx = Math.sin(a * Math.PI / 180), sz = Math.cos(a * Math.PI / 180); let up = null, dn = null;
    for (let d = 20; d < 700; d += 0.5) { const hh = g(sx * d, sz * d); if (up == null && hh < 1.6) up = d; if (up != null && dn == null && hh < 0) { dn = d; break; } }
    if (up != null && dn != null && dn - up > 9) beaches.push({ a, up, dn, x: sx * up, z: sz * up, sx, sz, w: dn - up });
  }
  return { pools, beaches };
});
console.log('pools', spots.pools.length, 'beaches', spots.beaches.length);
ok(spots.pools.length >= 3, 'rock pools exist on the home island');
for (const p of spots.pools) console.log(`pool at ${p.x.toFixed(0)},${p.z.toFixed(0)} water y ${p.y.toFixed(2)} r ${p.r.toFixed(2)} rim ${p.lo.toFixed(2)}..${p.hi.toFixed(2)} centre ${p.centre.toFixed(2)}`);
ok(spots.pools.filter((p) => p.range < 0.4).length >= Math.ceil(spots.pools.length / 2), 'most pools sit on a level bench (rim spread under 0.4 m)');
ok(spots.pools.every((p) => p.y >= p.lo - 0.15 && p.y <= p.hi + 0.15), 'every pool water plane lies within the ground range of its rim');
ok(spots.beaches.length >= 1, 'a gentle beach exists');
// Drive the tide through the real game state (day and hour), let the HUD update, and read its text back.
const setClock = (day, hour) => h.ev(([d, hr]) => { const g = __tw.state.g; g.day = d; g.time = hr / 24 * 1200; __tw.advance(1.5); }, [day, hour]);
const hudText = () => h.ev(() => (document.querySelector('.tw-tide') || {}).textContent || '');
const CASES = [['low', 'noon', 12, 12], ['high', 'noon', 4, 12], ['low', 'dusk', 5, 18.5], ['high', 'dusk', 12, 18.5]];
// standing spots, fixed once: the most level pool, and a beach with a 6..14 m wide band between 1.6 m and the sea
const P = spots.pools.slice().sort((p, q) => p.range - q.range)[0];
const dock = await h.ev(() => ({ x: __tw.world.dock.x, z: __tw.world.dock.zroot }));
const cand = spots.beaches.filter((b) => b.w >= 7 && Math.hypot(b.x - dock.x, b.z - dock.z) > 40).sort((p, q) => q.w - p.w);
const bch = cand[Math.min(cand.length - 1, +(process.env.BEACH || 0))] || spots.beaches[0];
console.log('beach', JSON.stringify(bch));
// camera 1.6 m above the ground, 2.3 m from the pool (about 35 degrees down at it), on the downhill-most side
const poolCam = await h.ev(([p]) => { const g = __tw.world.groundAt; let best = null;
  for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, x = p.x + Math.sin(a) * 2.6, z = p.z + Math.cos(a) * 2.6, y = g(x, z), score = Math.abs(y - p.y) + (g(p.x + Math.sin(a) * 1.3, p.z + Math.cos(a) * 1.3) - p.y) * 0.5;
    if (!best || score < best.score) best = { x, z, y, score }; }
  return { x: best.x, y: best.y + 1.6, z: best.z }; }, [P]);
console.log('pool camera', JSON.stringify(poolCam), 'pitch', (Math.atan2(poolCam.y - P.y, Math.hypot(poolCam.x - P.x, poolCam.z - P.z)) * 57.3).toFixed(0));
const look = (cam, tx, ty, tz) => h.ev(([c0, t]) => { const T = __tw, c = T.camera; T.noRender = true; T.player.position.set(c0.x, T.world.groundAt(c0.x, c0.z), c0.z);
  c.position.set(c0.x, c0.y, c0.z); c.lookAt(t[0], t[1], t[2]); c.updateMatrixWorld(); T.noRender = false; }, [cam, [tx, ty, tz]]);
const snap = async (name) => { await h.page.waitForTimeout(700); await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ timeout: 180000, path: `${OUT}${tag}-${name}.png` }); await h.ev(() => { __tw.noRender = true; }); };
const fillSeen = {};
for (const [tide, when, day, hr] of CASES) {
  await setClock(day, hr);
  const s = await h.ev(async () => { const m = await import('/terrain.js'), sh = await import('/shore.js'); return { wet: m.WET.value.toArray(), fill: sh.POOL.fill.value }; });
  const hud = await hudText();
  console.log(tide, when, JSON.stringify(s), 'HUD:', hud);
  fillSeen[tide + when] = s.fill;
  // (with the sea itself moving, the flood tops a pool up and it sinks a little until the next)
  if (TIDE_SEA.on) ok(tide === 'low' ? s.fill > 0.62 && s.fill < 0.9 : s.fill > 0.95, `${tide} ${when}: pools are ${tide === 'low' ? 'partly drained' : 'topped up'} (${s.fill.toFixed(2)})`);
  else ok(tide === 'low' ? s.fill > 0.95 : s.fill < 0.1, `${tide} ${when}: pools are ${tide === 'low' ? 'full' : 'drained'} (${s.fill.toFixed(2)})`);
  ok(s.wet[2] === 1, 'wet sand strength is on');
  ok(hud.toLowerCase().includes(tide) || hud.includes('turning'), `${tide} ${when}: the HUD agrees ("${hud}")`);
  // pool: from 2.3 m away, about 35 degrees down at the water
  await look(poolCam, P.x, P.y, P.z); await snap(`${tide}-${when}-pool`);
  // beach: stand 2 m inland of the 1.6 m line, 1.6 m up, and look down the beach at the sea (dry sand, then the band the tide wets)
  const bc = await h.ev(([b]) => { const g = __tw.world.groundAt, x = b.sx * (b.up - 2), z = b.sz * (b.up - 2); return { x, z, y: g(x, z) + 1.6 }; }, [bch]);
  await look(bc, bch.sx * (bch.dn - 1), 0.1, bch.sz * (bch.dn - 1)); await snap(`${tide}-${when}-beach`);
}
console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close(); process.exit(fails ? 1 : 0);
