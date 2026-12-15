// Brightwater in the real page (Phase 12 task 2.3): one short headless browser walk, about two minutes on software GL.
//   node --import ./tests/zone/on-index.mjs tests/region/coral-village-walk.mjs
// index.html?region=coral starts with the boat at anchor off the Gate (the package's first approach), so ?x=&z= put her in the
// lagoon off Brightwater's jetty instead. Then you walk ashore on the green at mid morning: Ringwater's near build stands there
// with the village in it, the region's systems have the village, its people are built and drawn round you, you can stand on the
// jetty and a stilt house's veranda, and talking to the stall keeper says her line. A picture from the green toward the meeting
// house (p3shots/dive/coral-village.png) and one of the shore from the jetty's end (coral-village-shore.png). No console errors throughout, but one: terrain.js's ground shader fails to link in the
// coral chain on main before this task (vTwShoreK and twWetK defined twice); it is printed as KNOWN, not counted, until it is fixed.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
// the jetty's end, from the plan (node side), so the boat starts beside it
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height);
const bx = plan.jetty.end.x + 9, bz = plan.jetty.end.z;
const h = await open('index.html', `region=coral&hour=10&mute=1&x=${bx.toFixed(1)}&z=${bz.toFixed(1)}`, { width: 800, height: 450 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'coral', null, { timeout: 90000 }).catch(() => {});
await h.adv(1);
const g = plan.centre, M = plan.meeting, yaw = Math.atan2(M.x - g.x, M.z - g.z);
await h.ev(([x, z, yaw]) => window.__twTeleport(x, z, 'walk', null, yaw, 0.12), [g.x, g.z, yaw]);
let A = null;
for (let k = 0; k < 40; k++) {
  await h.adv(0.5);
  A = await h.ev(() => {
    const tw = window.__tw, R = tw.regionLoader.regions.get('coral'), vil = R && R.sys && R.sys.parts && R.sys.parts.village;
    const rec = tw.world.islands.find((I) => I.id === 'coral-ringwater');
    return { state: tw.regionLoader.state, loaded: !!(rec && rec.loaded), vil: !!vil, people: vil ? vil.people : [], mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.y, tw.player.position.z] };
  });
  if (A.loaded && A.people.length && A.people.every((q) => q.built)) break;
}
ok('in the far coral chain, Ringwater\'s near build loaded', A.state === 'coral' && A.loaded, `${A.state} ${A.loaded}`);
ok('the region\'s systems have the village', A.vil);
ok(`you stand ashore on the green (${A.mode}, ground ${A.p[1].toFixed(1)} m)`, A.mode === 'walk' && Math.hypot(A.p[0] - g.x, A.p[2] - g.z) < 3 && A.p[1] > 0.5);
ok(`its people are built (${A.people.filter((q) => q.built).length} of ${A.people.length})`, A.people.length >= 10 && A.people.every((q) => q.built));
ok(`people are drawn round you at mid morning (${A.people.filter((q) => q.visible).length})`, A.people.filter((q) => q.visible).length >= 6);
const W = await h.ev(([j, st]) => {
  const tw = window.__tw;
  return { jetty: tw.world.walkHeight(j.x, j.z), stilt: tw.world.walkHeight(st.x, st.z), docks: tw.world.islands.find((I) => I.id === 'coral-ringwater').docks?.length ?? null };
}, [plan.jetty.end, plan.houses.find((q) => q.kind === 'stilt').door]);
ok(`you can stand on the jetty's end (${W.jetty.toFixed(2)} m) and on a stilt house's veranda (${W.stilt.toFixed(2)} m)`, Math.abs(W.jetty - plan.jettyWalk[1].y) < 0.01 && Math.abs(W.stilt - V.TUNE.deckY) < 0.01);
const line = await h.ev((id) => window.__tw.regionLoader.regions.get('coral').sys.parts.village.talk(id), 'akesin');
ok('talking to the stall keeper says her line', typeof line === 'string' && /salt, rope, iron/.test(line), line);
await h.ev(([yaw]) => { window.__tw.cam.reset(yaw, 0.12); window.__tw.cam.settle(); }, [yaw]);
await h.adv(0.5);
await h.shot('coral-village');
{ const e = plan.jetty.end, back = Math.atan2(g.x - e.x, g.z - e.z);   // and the shore from the jetty's end: stilt houses, the shed, the jetty
  await h.ev(([x, z, yaw]) => window.__twTeleport(x, z, 'walk', null, yaw, 0.05), [e.x, e.z, back]); await h.adv(1); await h.shot('coral-village-shore'); }
const known = h.errors.filter((e) => /vTwShoreK|twWetK/.test(e)), errs = h.errors.filter((e) => !known.includes(e));
if (known.length) console.log(`KNOWN  terrain.js's ground shader fails to link in the coral chain (on main before this task): ${known.length} error(s)`);
ok('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
