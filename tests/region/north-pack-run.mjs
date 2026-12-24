// The fjord boat pushed up the pack ice's lead to the Ice Wall (Phase 13 task 3.3), in the real page. One headless browser, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-pack-run.mjs [--sail]
// In still air (weather.force('calm')) she starts at the helm in open water 60 m below the field's edge on the lead's line, rows (O,
// then W held; with --sail and a fair breeze, weather.force('breezy'), she sails instead) and is
// steered with A and D only, the keys a player would use, at a point 35 m ahead on the lead's middle line. Passes when she comes to
// within 110 m of the Ice Wall's face inside the game time allowed, having been slowed by the ice (her speed in the lead well under
// her speed in open water before it) and without leaving the lead for the pack. Prints her time, speeds, the drag she met, her
// bumps against the floes, her hull wear, any sentences she was told, and console errors.
import { open } from '../dive/harness.mjs';
const ROW = !process.argv.includes('--sail');
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const { default: P } = await import('../../regions/north/region.js');
const S = P.sites;
const h = await open('index.html', `region=north&hour=10&mute=1&yard=fjordboat&x=${S.packIce.x.toFixed(1)}&z=${S.packIce.z.toFixed(1)}`, { width: 640, height: 360 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
await h.ev((row) => { const tw = window.__tw; tw.noRender = true; tw.weather.force(row ? 'calm' : 'breezy', { instant: true }); tw.advance(1); }, ROW);
const start = await h.ev(() => {
  const tw = window.__tw, I = tw.regionLoader.regions.get('north').sys.ice, K = I.pack.plan, s0 = K.edgeS(K.leadU(K.K.s)) - 60, F = K.F;
  const a = F.at(s0, K.leadU(s0)), b = F.at(s0 + 30, K.leadU(s0 + 30)), yaw = Math.atan2(b.x - a.x, b.z - a.z);
  __twTeleport(a.x, a.z, 'helm', null, yaw, 0.1); tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = yaw; tw.boat.speed = 0; tw.advance(0.5);
  tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = yaw; tw.boat.speed = 0;
  return { s0, x: a.x, z: a.z, yaw, tier: tw.boat.tune && tw.boat.tune.tier, mode: tw.player.mode, wind: tw.ocean.windAt ? +tw.ocean.windAt(0).speed.toFixed(1) : null };
});
console.log('start', JSON.stringify(start));
// which way A turns her
const turn = await h.ev(() => { const tw = window.__tw, h0 = tw.boat.heading; tw.boat.speed = 1.5; tw.keys.add('KeyA'); tw.advance(1.5); tw.keys.delete('KeyA'); const d = Math.atan2(Math.sin(tw.boat.heading - h0), Math.cos(tw.boat.heading - h0)); return d; });
console.log('A turns her by', turn.toFixed(3), 'rad');
if (ROW) {
  // Back to the start and stopped before O: oars cannot be shipped with way on, and left to herself after the turn probe she is
  // soon sailing too fast for it (she then sailed the whole lead with the run still calling it rowing).
  const oars = await h.ev((q) => { const tw = window.__tw, yaw = q.yaw;
    __twTeleport(q.x, q.z, 'helm', null, yaw, 0.1); tw.boat.position.set(q.x, 0, q.z); tw.boat.heading = yaw; tw.boat.speed = 0;
    tw.pressed.add('KeyO'); tw.advance(0.1); tw.pressed.delete('KeyO'); tw.advance(3); tw.keys.add('KeyW'); tw.advance(3);
    return { out: !!(tw.boat.oars && tw.boat.oars.out), kn: +(tw.boat.speed * 1.944).toFixed(2) }; }, start);
  ok('the oars went out and she is under way on them', oars.out && oars.kn > 0.5, JSON.stringify(oars));
}
const R = await h.ev(async ([turnSign, row]) => {
  const tw = window.__tw, I = tw.regionLoader.regions.get('north').sys.ice, K = I.pack.plan, F = K.F, b = tw.boat;
  const said = []; const say0 = tw.player.say; tw.player.say = function (t, ...a) { said.push(t); return say0.call(this, t, ...a); };
  const wear0 = tw.yard ? { ...tw.yard.wear(tw.yard.record.tier) } : null;
  const out = { steps: 0, t: 0, open: [], lead: [], pack: 0, maxGap: -1e9, maxDrag: 0, bumps: new Set(), done: false, track: [] };
  const clk = () => tw.state.g.day * 1200 + tw.state.g.time, c0 = clk();
  for (let i = 0; i < 18000; i++) {   // 0.25 s a step: up to 75 game minutes
    const t = (tw.state.g.day - 1) * 1200 + tw.state.g.time, fr = K.frame(b.position.x, b.position.z, t);
    if (fr.s > K.faceS(fr.u) - 110) { out.done = true; break; }
    const aim = F.at(fr.s + 35, K.leadU(fr.s + 35)), sw = K.sway(t), want = Math.atan2(aim.x + F.d.x * sw - b.position.x, aim.z + F.d.z * sw - b.position.z);
    const err = Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading));
    tw.keys.delete('KeyA'); tw.keys.delete('KeyD');
    if (Math.abs(err) > 0.04) tw.keys.add((err > 0) === (turnSign > 0) ? 'KeyA' : 'KeyD');
    tw.advance(0.25); out.steps++;
    const c = K.dragAt(b.position.x, b.position.z, t), g = K.leadGap(fr.s, fr.u);
    if (c === 0) out.open.push(Math.abs(b.speed)); else out.lead.push(Math.abs(b.speed));
    out.maxDrag = Math.max(out.maxDrag, c); if (c > 0) out.maxGap = Math.max(out.maxGap, g);
    if (c > 0.6) out.pack++;
    const lo = tw.damage && tw.damage.lastObstacle; if (lo && /^floe/.test(lo.id)) out.bumps.add(lo.id);
    if (i % 80 === 0) out.track.push([Math.round(fr.s), Math.round(fr.u - K.leadU(fr.s)), +(b.speed * 1.944).toFixed(1)]);
  }
  tw.keys.delete('KeyA'); tw.keys.delete('KeyD'); tw.keys.delete('KeyW');
  tw.player.say = say0;
  const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const wear1 = tw.yard ? tw.yard.wear(tw.yard.record.tier) : null;
  const fr = K.frame(b.position.x, b.position.z, (tw.state.g.day - 1) * 1200 + tw.state.g.time);
  return { done: out.done, oarsOut: !!(b.oars && b.oars.out), gameS: Math.round(clk() - c0), steps: out.steps, openKn: +(avg(out.open.slice(20)) * 1.944).toFixed(2), leadKn: +(avg(out.lead) * 1.944).toFixed(2), maxDrag: +out.maxDrag.toFixed(2), maxGap: +out.maxGap.toFixed(1),
    packSteps: out.pack, bumps: out.bumps.size, wear: wear0 && wear1 ? [wear0.hull, wear1.hull] : null, said, end: { s: Math.round(fr.s), face: Math.round(K.faceS(fr.u)) }, track: out.track, hasDamage: !!tw.damage };
}, [turn, ROW]);
console.log(JSON.stringify(R));
ok(`she came up the lead to ${R.end.face - R.end.s} m off the Ice Wall's face in ${R.gameS} s of game time (${ROW ? 'rowed' : 'sailed'})`, R.done);
ok(`the ice slowed her: ${R.openKn} knots in open water before the field, ${R.leadKn} in the lead (most ice met ${R.maxDrag})`, R.leadKn > 0.4 && R.leadKn < R.openKn * 0.85);
if (ROW) ok('she was rowed the whole way (the oars stayed out)', R.oarsOut);
ok(`she kept to the lead: never more than 6 m outside its edge in the field (${R.maxGap} m), ${R.packSteps} quarter-seconds in thick pack`, R.maxGap < 6 && R.packSteps < 20);
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
