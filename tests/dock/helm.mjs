// E at the helm of a moored boat (browser): a tap stands you up and she stays made fast; a short hold is still a tap; holding E
// for 0.6 s casts off, with the fill on the prompt part full on the way. One sloop at the Driftwood Key jetty; tests/dock/dock.mjs
// and coop.mjs cover every hull and the guest. Kept out of dock.mjs so its two minutes at each berth are not moved on the swell.
//   node --import ./tests/zone/on-index.mjs tests/dock/helm.mjs
import { open } from '../zone/harness.mjs';
const h = await open(process.env.PAGE || 'index.html', 'play=1', {});
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const r = await h.ev(async () => {
  const T = window.__tw, D = T.docking, DK = await import('./docking.js'), out = {};
  T.freeze = true; T.noRender = true; localStorage.clear();
  T.boat.position.set(0, 0, 0); T.player.setMode('helm');
  for (let s = 0; s < 80 && !T.town.built; s += 0.5) T.advance(0.5);
  T.advance(1);
  const B = D.berths().find((b) => b.id === 'home:l'), H = DK.hullFor(0), st = T.boat.debug.st;
  const place = (a) => { const th = Math.atan2(B.ax, B.az) + 0.1, d = H.bmax + 1.4, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
    T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.7; st.lee = 0; st.yawRate = 0; };
  let a = B.a1 - 1.5; place(a); T.advance(0.2);
  for (let k = 0; k < 40 && !D.candidate; k++) { a -= 0.5; place(a); T.advance(0.2); }
  T.pressed.add('KeyE'); T.advance(1 / 30); out.moored = D.moored; out.afterMoor = T.player.mode;
  const sit = () => { T.advance(0.2); T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(0.6); T.advance(0.2); };
  sit(); out.sat = T.player.mode; out.prompt = T.player.prompt;
  T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(0.3); out.tapMode = T.player.mode; out.tapFast = D.moored;
  sit(); out.sat2 = T.player.mode;
  T.pressed.add('KeyE'); T.keys.add('KeyE'); T.advance(0.3); T.keys.delete('KeyE'); T.advance(0.3); out.shortMode = T.player.mode; out.shortFast = D.moored;
  sit(); out.sat3 = T.player.mode;
  T.pressed.add('KeyE'); T.keys.add('KeyE'); T.advance(0.4); out.midFast = D.moored; out.midFrac = D.holdFrac; out.midMode = T.player.mode;
  T.advance(0.4); T.keys.delete('KeyE'); T.advance(0.1);
  out.castFast = D.moored; out.castMode = T.player.mode; out.saved = JSON.stringify(T.state.g.dock); out.fracAfter = D.holdFrac;
  return out;
});
ok('moored with E, which stands her helmsman up', r.moored && r.afterMoor === 'crew');
ok('back at the helm the prompt names both: tap to stand up, hold to cast off', r.sat === 'helm' && r.prompt === 'E stand up · hold E cast off', `"${r.prompt}"`);
ok('a tap of E stands you up and she stays made fast', r.tapMode === 'crew' && r.tapFast, `${r.tapMode}`);
ok('a 0.3 s hold is still a tap', r.sat2 === 'helm' && r.shortMode === 'crew' && r.shortFast, `${r.shortMode}`);
ok('held 0.4 s: still fast, still at the helm, the fill part full', r.sat3 === 'helm' && r.midFast && r.midMode === 'helm' && r.midFrac > 0.4 && r.midFrac < 1, `fill ${r.midFrac.toFixed(2)}`);
ok('held past 0.6 s: she is cast off, you stay at the helm, the mooring is not saved, the fill is gone', !r.castFast && r.castMode === 'helm' && r.saved === 'null' && r.fracAfter === 0, `${r.saved}`);
console.log(`errors: ${h.errors.length}`); for (const e of h.errors.slice(0, 10)) console.log('   ' + e.slice(0, 400));
if (h.errors.length) fails++;
console.log(`${checks - fails} of ${checks} checks passed.`);
await h.close();
process.exit(fails ? 1 : 0);
