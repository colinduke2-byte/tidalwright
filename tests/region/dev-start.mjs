// The ?region=<id> dev start in the real page (Phase 12, task 1.3). One headless browser, about a minute on software GL:
//   node --import ./tests/zone/on-index.mjs tests/region/dev-start.mjs
// index.html?region=test skips the title, the loader jumps to the proving ground, and the boat lies at anchor at Tern Cay's
// anchorage, bow toward the cay; the region's systems are installed. Then your camera there: with Tern Cay in the middle of the
// frame, a picture is a landscape of Tern Cay (photocam.js's places follow the region; wildlife.js's camera runs away from home).
// Under water the fog follows dive.js waterVis (the proving ground keeps home's 105 m). No console errors throughout.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const h = await open('index.html', 'region=test&hour=12&mute=1', { width: 640, height: 360 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'test', null, { timeout: 60000 }).catch(() => {});
await h.adv(1);
const A = await h.ev(async () => {
  const tw = window.__tw, Rg = await import('./region.js'), O = await import('./origin.js');
  const R = tw.regionLoader.regions.get('test'), ap = R.pkg.approaches[0], b = tw.boat.position;
  return { state: tw.regionLoader.state, region: Rg.REGION.id, origin: [O.ORIGIN.x, O.ORIGIN.z], at: [R.pkg.at.x, R.pkg.at.z], sys: !!R.sys,
    boat: [b.x, b.z], ap: [ap.x, ap.z], anchored: !!tw.boat.anchored, mode: tw.player.mode, menuOpen: tw.menu.isOpen, heading: tw.boat.heading,
    toCay: Math.atan2(R.pkg.atlas.islands[0].x - ap.x, R.pkg.atlas.islands[0].z - ap.z) };
});
ok('the loader is in the proving ground', A.state === 'test' && A.region === 'test', `${A.state} ${A.region}`);
ok('the origin stands on its at', A.origin[0] === A.at[0] && A.origin[1] === A.at[1], A.origin.join(','));
ok('its systems are installed', A.sys);
ok('the title is skipped and you are at the helm', !A.menuOpen && A.mode === 'helm', `${A.menuOpen} ${A.mode}`);
ok('the boat lies at anchor at Tern Cay anchorage', A.anchored && Math.hypot(A.boat[0] - A.ap[0], A.boat[1] - A.ap[1]) < 15, A.boat.map((v) => v.toFixed(1)).join(','));
ok('her bow points at the cay', Math.abs(Math.atan2(Math.sin(A.heading - A.toCay), Math.cos(A.heading - A.toCay))) < 0.05, `${A.heading.toFixed(3)} vs ${A.toCay.toFixed(3)}`);

// your camera at Tern Cay
const P = await h.ev(async () => {
  const tw = window.__tw, W = tw.wildlife.camera;
  tw.wildlife.data().cam = 1;
  tw.player.tool = 'camera';
  const raised = tw.photo.raise();
  tw.advance(0.5);
  tw.photo.look(tw.boat.heading, 0.02);
  tw.advance(1.2);   // past the raise cooldown (wildlife.js camera.tick runs away from home)
  const look = tw.photo.sceneLook(), shot = W.shoot();
  tw.photo.lower(); tw.advance(0.2);
  return { raised, places: tw.photo.places.map((q) => q.id), look: { key: look.key, name: look.name, place: look.place }, shot: shot && { key: shot.key, name: shot.name, scene: !!shot.scene },
    album: !!tw.wildlife.data().ph[shot && shot.key] };
});
ok('the camera\'s places are the proving ground\'s', P.places.length === 3 && P.places.every((id) => id.startsWith('test.')), P.places.join(' '));
ok('the camera rises at the helm away from home', P.raised === true);
ok('Tern Cay is what the viewfinder sees', P.look.place === 'test.isle-test-cay' && P.look.name === 'Tern Cay', JSON.stringify(P.look));
ok('the picture is a landscape of Tern Cay, kept in the album', P.shot && P.shot.scene && P.shot.key === 'scene:test.isle-test-cay' && P.album, JSON.stringify(P.shot));

// under water: the fog density follows dive.js waterVis (no look.water here: 105 m, as at home)
const D = await h.ev(async () => {
  const tw = window.__tw, { SHARED } = await import('./shared.js'), { waterVis } = await import('./dive.js'), Rg = await import('./region.js');
  const ap = tw.regionLoader.regions.get('test').pkg.approaches[0];
  window.__twTeleport(ap.x + 20, ap.z, 'dive', -4, 0, 0.2); tw.advance(1.5);
  return { under: tw.dive.under, dens: SHARED.uw.value.y, vis: waterVis(Rg.look()), clarity: SHARED.clarity.value, depth: tw.dive.depth };
});
ok('under water at the cay, the fog density is set from vis 105 m', D.under && D.vis === 105 && D.dens > 0 && D.dens < 3 / (105 * 0.25) * 1.5 + 1e-9, JSON.stringify(D));

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
