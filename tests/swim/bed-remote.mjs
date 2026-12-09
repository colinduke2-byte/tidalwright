// A remote diver lies on the bottom the way the local one does: the receiving client works the settle out from the synced
// position and its own seabed (nothing extra is sent). Host and guest over the local transport; the guest dives, the host measures the
// guest's body joint by joint against the ground.
// node --import ./tests/zone/on-index.mjs tests/swim/bed-remote.mjs        (prints PASS / FAIL rows and ALL PASS)
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const port = '8741';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&hour=11&mute=1`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.addScriptTag({ path: ROOT + 'tests/swim/lib.js' }); await p.addScriptTag({ path: ROOT + 'tests/swim/bodylib.js' });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); } };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) { fails++; process.exitCode = 1; } };
ok('host and join', h.ok && j.ok, JSON.stringify([h.ok, j.ok]));
await adv(3);
// sites (the same in both clients: the world is the same)
const S = await A.evaluate(() => {
  const w = __tw.world, g = (x, z) => w.groundAt(x, z), out = {};
  const grad = (x, z) => { const e = 1.2; return [(g(x + e, z) - g(x - e, z)) / (2 * e), (g(x, z + e) - g(x, z - e)) / (2 * e)]; };
  for (let r = 40; r < 700; r += 8) for (let a = 0; a < 6.28; a += 0.07) {
    const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), d = g(x, z); if (d > -3.5 || d < -9) continue;
    const [gx, gz] = grad(x, z), m = Math.hypot(gx, gz);
    if (!out.flat && m < 0.05 && [[4, 0], [-4, 0], [0, 4], [0, -4]].every(([dx, dz]) => Math.hypot(...grad(x + dx, z + dz)) < 0.07)) out.flat = { x, z, yaw: 0.6 };
    if (!out.slope && m > 0.3 && m < 0.6 && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([dx, dz]) => Math.hypot(...grad(x + dx, z + dz)) > 0.25)) out.slope = { x, z, yaw: Math.atan2(gx, gz) };
  }
  const heads = w.reefAnchors?.heads ?? []; if (heads.length) { const hd = heads.slice().sort((a, b) => b.r - a.r)[0]; out.head = { x: hd.x, z: hd.z, yaw: 1.2 }; }
  return out;
});
console.log('sites', JSON.stringify(S));
// the host looks at the guest: lowest clearance of any joint, torso height, over a window of steps
const look = (secs) => A.evaluate(async (secs) => {
  const T = __tw, id = T.net.peers().find((q) => !q.isMe).peer; let lowest = 9, torsoHi = -9, torsoLo = 9, joint = '', mode = null;
  for (let i = 0; i < secs * 30; i++) {
    T.advance(1 / 30); const e = T.remote.debug.get(id); if (!e) continue; mode = e.mode;
    const c = BODY.bed(null, e.rig.root); for (const k in c) if (c[k] < lowest) { lowest = c[k]; joint = k; }
    torsoLo = Math.min(torsoLo, c.chest, c.pelvis); torsoHi = Math.max(torsoHi, c.chest, c.pelvis);
  }
  const f = (x) => +x.toFixed(3); return { lowest: f(lowest), joint, torsoLo: f(torsoLo), torsoHi: f(torsoHi), mode };
}, secs);
const stepBoth = async (secs) => { for (let k = 0; k < secs / 0.1; k++) { await B.evaluate(() => __tw.advance(0.1)); await A.evaluate(() => __tw.advance(0.1)); } };
const res = {};
for (const [site, yawOff] of [['flat', 0], ['slope', 0], ['slope', Math.PI / 2], ['slope', Math.PI], ['head', 0]]) {
  const o = S[site]; if (!o) { ok(`site ${site}`, false, 'none'); continue; }
  const name = `${site} ${yawOff.toFixed(1)}`;
  await B.evaluate((o) => { const T = __tw; SW.place('dive', o.x, o.z, T.world.groundAt(o.x, o.z) + 1.5, o.yaw, 0.3); T.player.tool = 'spear'; SW.step(30); SW.keys(['KeyC']); }, { ...o, yaw: o.yaw + yawOff });
  await stepBoth(site === 'head' ? 14 : 7);
  await B.evaluate(() => SW.keys([])); await stepBoth(2);
  res[name] = await look(2);
  // and the guest's own body, for comparison
  res[name].own = await B.evaluate(() => { const c = BODY.bed(); return { lowest: +Math.min(...Object.values(c)).toFixed(3), torso: +Math.min(c.chest, c.pelvis).toFixed(3) }; });
  console.log(name.padEnd(12), JSON.stringify(res[name]));
}
for (const [k, v] of Object.entries(res)) {
  ok(`remote diver lying on the bottom, ${k}: no joint in the ground (1 cm clear or more), torso within 15 cm of it, still a diver`, v.lowest >= 0.01 && v.torsoHi <= 0.15 && v.mode === 2, JSON.stringify(v));
}
// moving along the bottom: nothing in the ground either
await B.evaluate((o) => { const T = __tw; SW.place('dive', o.x, o.z, T.world.groundAt(o.x, o.z) + 0.6, o.yaw, 0.6); SW.step(30); SW.keys(['KeyW']); }, S.slope ? { ...S.slope } : S.flat);
await stepBoth(1.5);
const mv = await look(2.5); await B.evaluate(() => SW.keys([]));
ok('remote diver swimming along a slope: no joint in the ground', mv.lowest >= -0.02, JSON.stringify(mv));
ok('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
