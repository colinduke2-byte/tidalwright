// Co-op in a seaway (no web server): a guest sees the host's boat ride the waves and heel in the cat's-paws of its own
// screen. node tests/ship/coop-seaway.mjs [port]
// The host forces a storm (the guest takes it from the host's weather), both pages step the same seconds, then on each page:
//   wave, gust   the sea state and cat's-paw strength the page runs (must match the host's)
//   gap          hull waterline minus the water drawn under it at bow, stern and amidships (m rms): she rides the water
//                that page shows
//   pose         rms of heave, pitch and roll (she moves with the waves on the guest too)
//   paws         the cat's-paw clock and the field at the same world points round her, host against guest at the same step
//                (the guest takes the host's paw clock, so it draws and feels the host's paws), and the paw each boat feels
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, port = process.argv[2] || '8823';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
await ctx.route(`http://127.0.0.1:${port}/**`, (route) => {
  const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&lag=80&jit=20&mute=1`, { timeout: 600000 });
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 600000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); } };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
console.log('host', h.ok, 'join', j.ok);
await B.evaluate(() => { __tw.clock.t += 137.3; });   // the guest's page started at another moment: its own clock differs from the host's
await adv(3);
// open water far from land, then a storm on a broad reach
await A.evaluate(async () => {
  const tw = __tw, { islandNear } = await import('./atlas.js'); let spot = null;
  for (let r = 2500; r <= 7000 && !spot; r += 500) for (let a = 0; a < 6.28 && !spot; a += 0.4) {
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (islandNear(x, z).dist > 1600 && tw.world.groundAt(x, z) < -40) spot = [x, z];
  }
  tw.boat.position.set(spot[0], 0, spot[1]); tw.boat.heading = tw.ocean.weather.windDir + 2.2; tw.boat.speed = 5;
  tw.weather.force('storm', { instant: true }); if ('autoRogues' in tw.weather) tw.weather.autoRogues = false;
});
await B.evaluate(() => __tw.net.request('seat', { seat: 'sails' })); await adv(2);   // the guest aboard: it reads the weather where she is
await A.evaluate(() => __tw.weather.force('storm', { instant: true }));   // again, now that the weather is read out at sea (no island shelter)
await adv(40);   // the guest takes the host's weather and paw clock
const sampler = (ring) => {
  const tw = __tw, B = tw.boat;
  const g = B.group; g.updateMatrixWorld(true);
  const L = B.debug.seaway.len, z0 = B.debug.seaway.z0, z1 = B.debug.seaway.z1;
  const pts = [[0, z1 - 0.08 * L], [0, z0 + 0.08 * L], [0, (z0 + z1) / 2]];   // bow, stern, amidships on the centreline
  const e = g.matrixWorld.elements, d = B.debug.st, lean = d.heel + d.kick - d.yawRate * B.speed * 0.02;
  let gap2 = 0;
  for (const [x, z] of pts) {
    const wx = e[0] * x + e[8] * z + e[12], wy = e[1] * x + e[9] * z + e[13], wz = e[2] * x + e[10] * z + e[14];
    const dy = wy - tw.ocean.heightAt(wx, wz, tw.clock.t); gap2 += dy * dy;
  }
  const field = ring.map(([x, z]) => tw.ocean.gustAt(x, z, tw.clock.t));
  return { seat: tw.crew.mySeat, t: tw.clock.t, gt: tw.ocean.gusts.uniforms.uGustT.value, field, wave: tw.ocean.weather.wave, gust: tw.ocean.gusts.strength, felt: B.gust, puppet: !!B.puppet,
    heave: B.position.y, pitch: g.rotation.x, roll: g.rotation.z - lean, gap: Math.sqrt(gap2 / pts.length), x: B.position.x, z: B.position.z };
};
const rows = { host: [], guest: [] };
// put her in a cat's-paw (the strongest point of the field within 400 m), so both screens have one to feel
console.log('moved into a paw:', JSON.stringify(await A.evaluate(() => {
  const tw = __tw, B = tw.boat, O = tw.ocean, t = tw.clock.t; let best = [0, 0, 0];
  for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) { const x = B.position.x + i * 20, z = B.position.z + j * 20, g = O.gustAt(x, z, t); if (g > best[0]) best = [g, x, z]; }
  if (best[0] > 0) { B.position.x = best[1]; B.position.z = best[2]; }
  return { field: +best[0].toFixed(3) };
})));
await adv(0.6);
const ring = await A.evaluate(() => { const p = __tw.boat.position, out = []; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) out.push([p.x + i * 60, p.z + j * 60]); return out; });
for (let k = 0; k < 200; k++) { await adv(0.2); rows.host.push(await A.evaluate(sampler, ring)); rows.guest.push(await B.evaluate(sampler, ring)); }
const rms = (a, f) => Math.sqrt(a.reduce((s, r) => s + f(r) ** 2, 0) / a.length), mean = (a, f) => a.reduce((s, r) => s + f(r), 0) / a.length;
let fails = 0; const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++; };
const sum = {};
for (const who of ['host', 'guest']) {
  const R = rows[who], mh = mean(R, (r) => r.heave);
  sum[who] = { wave: R.at(-1).wave, gust: R.at(-1).gust, puppet: R.at(-1).puppet, gap: rms(R, (r) => r.gap), heave: rms(R, (r) => r.heave - mh), pitch: rms(R, (r) => r.pitch), roll: rms(R, (r) => r.roll), feltMax: Math.max(...R.map((r) => r.felt)) };
  const s = sum[who];
  console.log(`${who}: seat ${R.at(-1).seat}, puppet ${s.puppet}, sea ${s.wave.toFixed(2)}, gust strength ${s.gust.toFixed(2)}, strongest paw felt +${(100 * s.feltMax).toFixed(0)}%; hull to drawn water rms ${s.gap.toFixed(3)} m; heave rms ${s.heave.toFixed(2)} m, pitch ${s.pitch.toFixed(3)} rad, roll ${s.roll.toFixed(3)} rad`);
}
const dx = Math.sqrt(mean(rows.host.map((r, i) => [r, rows.guest[i]]), ([a, b]) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2));
console.log(`guest's boat is ${dx.toFixed(2)} m rms from the host's (the guest draws it from the host's snapshots, about 0.1 s behind)`);
const pairs = rows.host.map((r, i) => [r, rows.guest[i]]).slice(40);   // after the guest has taken the host's paw clock
const dGt = mean(pairs, ([a, b]) => Math.abs(a.gt - b.gt));
let fd2 = 0, fn = 0, fh = 0; for (const [a, b] of pairs) for (let i = 0; i < a.field.length; i++) { fd2 += (a.field[i] - b.field[i]) ** 2; fn++; if (a.field[i] > 0) fh++; }
const dFelt = mean(pairs, ([a, b]) => Math.abs(a.felt - b.felt));
console.log(`paws: clocks host - guest ${dGt.toFixed(2)} s apart (the pages' own clocks ${Math.abs(pairs.at(-1)[0].t - pairs.at(-1)[1].t).toFixed(1)} s); field at ${ring.length} points round her, ${(100 * fh / fn).toFixed(0)}% under a paw, rms host - guest ${Math.sqrt(fd2 / fn).toFixed(4)}; paw felt aboard, mean |host - guest| ${dFelt.toFixed(3)}`);
check(sum.guest.puppet && !sum.host.puppet, 'the guest draws the host boat (puppet)');
check(dGt < 1, "the guest runs the host's paw clock (within 1 s)");
check(fh > 0 && Math.sqrt(fd2 / fn) < 0.02, "the guest's cat's-paws are where the host's are (field rms difference under 0.02)");
check(dFelt < 0.03, 'the boat feels the same paw on both screens (mean difference under 0.03)');
// (weather.js: a guest eases its sea toward the host's over about a minute, so right after a forced storm it is still building)
check(sum.host.wave > 2.5 && sum.guest.wave > 2.5 && sum.guest.wave <= sum.host.wave + 0.05, "the guest runs the host's storm sea (building toward it)");
check(Math.abs(sum.guest.gust - sum.host.gust) < 0.05, "the guest runs the host's cat's-paws");
check(sum.guest.gap < 0.3 && sum.host.gap < 0.3, 'on both screens the hull rides the water drawn under it (rms under 0.3 m)');
check(sum.guest.pitch > 0.5 * sum.host.pitch && sum.guest.roll > 0.5 * sum.host.roll && sum.guest.heave > 0.5 * sum.host.heave, 'the guest sees her pitch, roll and heave with the waves as much as the host does');
// What each screen shows: the same camera over her, upwind sea in view, on both pages (p4shots/seaway/coop-<who>.png).
const camAt = await A.evaluate(() => { const p = __tw.boat.position, w = __tw.ocean.weather.windDir; return [p.x, p.z, w]; });
for (const [who, P] of [['host', A], ['guest', B]]) {
  await P.setViewportSize({ width: 960, height: 540 });
  await P.evaluate(([x, z, w]) => { const tw = __tw, C = tw.camera; tw.noRender = false; tw.state.g.time = 600;
    C.position.set(x + Math.sin(w) * 40, 45, z + Math.cos(w) * 40); C.lookAt(x - Math.sin(w) * 160, 0, z - Math.cos(w) * 160); C.fov = 55; C.aspect = 16 / 9; C.updateProjectionMatrix(); }, camAt);
  await P.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await P.screenshot({ path: `${ROOT}p4shots/seaway/coop-${who}.png`, timeout: 300000 });
}
console.log('screens: p4shots/seaway/coop-host.png, coop-guest.png');
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
if (errs.length) fails++;
console.log(fails ? `${fails} check(s) FAILED` : 'all checks passed');
await browser.close();
process.exitCode = fails ? 1 : 0;
