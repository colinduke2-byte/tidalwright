// Browser test: build an outpost and fast-travel to it, through the travel panel, in the real game (index.html).
//   node --import ./tests/zone/on-index.mjs tests/travel/outpost-fast.mjs [shotDir]
// Also: sleeping aboard only at anchor (the clock and weather move on), a hired skipper on a sailed route, hiring a hand.
// Prints PASS / FAIL rows, the console errors, and ALL PASS (exit 1 on a failure). With shotDir, writes screenshots there.
import { open } from '../zone/harness.mjs';
const shotDir = process.argv[2] || '';
const h = await open('index.html', 'play=1');
const { page } = h;
await page.waitForTimeout(2500);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ': ' + extra : ''}`); if (!cond) fails++; };
const until = async (fn, ms = 90000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await h.ev(fn)) return true; await page.waitForTimeout(150); } return false; };
const shot = async (name) => { if (shotDir) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); try { await page.screenshot({ path: `${shotDir}/${name}.png`, timeout: 120000 }); } catch (e) { console.log(`(screenshot ${name} skipped: ${e.message.split('\n')[0]})`); } } };

const SITE = 'kelp-steps';
// Setup: coins and materials; put the boat at anchor off the site.
const setup = await h.ev((id) => {
  const W = window.__tw, s = W.outposts.byId[id];
  if (!s) return { err: 'no site ' + id };
  W.state.g.money = 20000; W.outposts.mats.add({ wood: 200, stone: 200, rope: 200 });
  W.boat.restoreRig({ anchor: 0 }); W.boat.position.set(s.berth.x, 0, s.berth.z); W.boat.heading = s.berth.heading; W.boat.speed = 0; W.boat.restoreRig({ anchor: 1 });
  W.player.setMode('helm'); W.cam.reset(W.boat.heading); W.advance(2);
  return { x: s.x, z: s.z, len: s.len, island: s.islandName, anch: W.boat.anchorState };
}, SITE);
ok('site placed and boat at anchor off it', !setup.err && setup.anch === 'set', JSON.stringify(setup));

// Build the jetty, then the hut and the beacon, through the panel.
const money0 = await h.ev(() => window.__tw.state.g.money);
for (const step of ['jetty', 'hut', 'beacon']) {
  await h.ev((id) => window.__tw.travel.open('here', id), SITE);
  const btn = await page.$(`.twv-btn[data-act="build"][data-step="${step}"]`);
  const enabled = btn && await btn.isEnabled();
  ok(`panel offers to build the ${step}`, !!enabled);
  if (!enabled) { console.log(await h.ev(() => document.querySelector('.twv-body')?.innerText.slice(0, 900))); break; }
  const t0 = await h.ev(() => window.__tw.state.g.day * 1200 + window.__tw.state.g.time);
  await btn.dispatchEvent('click');
  ok(`the ${step} card closes`, await until(() => !window.__tw.travel.busy && !document.querySelector('.twv-fade')));
  const r = await h.ev(([id, st]) => ({ built: window.__tw.outposts.built(id), t: window.__tw.state.g.day * 1200 + window.__tw.state.g.time }), [SITE, step]);
  ok(`${step} built and the work took game time`, r.built.includes(step) && r.t - t0 >= 100, `built ${r.built.join(',')}, ${(r.t - t0).toFixed(0)} game s`);
}
const after = await h.ev((id) => { const W = window.__tw; W.advance(1); const m = W.scene.getObjectByName('tw-outpost-' + id), mp = (W.world.mapPlaces || []).find((p) => p.id === 'op-' + id);
  return { money: W.state.g.money, mats: W.outposts.mats.get(), mesh: !!m, tris: m ? m.geometry.attributes.position.count / 3 : 0, map: mp && mp.kind, saved: !!JSON.parse(localStorage.getItem('tidewright.save.v1') || '{}').outposts }; }, SITE);
ok('coins and materials paid', money0 - after.money === 500 + 700 + 1500 && after.mats.wood === 200 - 20 - 24 - 10, `paid ${money0 - after.money}, timber left ${after.mats.wood}`);
// Phase 14 (structures group D): real huts, walls and a ridged thatch; still one merged mesh, cap raised from 3000 to 6000
ok('outpost drawn as one small mesh', after.mesh && after.tris > 50 && after.tris < 6000, `${after.tris} triangles`);
ok('outpost on the map, lit with a beacon', after.map === 'light-lit', after.map);
ok('outposts in the save', after.saved);
await h.ev(() => { const W = window.__tw; W.state.g.time = 21 / 24 * 1200; W.advance(3); });
await shot('outpost-night');
await h.ev(() => { const W = window.__tw; W.state.g.time = 10 / 24 * 1200; W.advance(2); });
await shot('outpost-day');

// Sleep aboard: refused while drifting, allowed at anchor; the clock goes to 06:00 and the weather is read at the new time.
const sl = await h.ev(() => {
  const W = window.__tw; W.state.g.time = 20 / 24 * 1200; W.boat.restoreRig({ anchor: 0 }); W.boat.position.x += 120; W.boat.speed = 0;   // well off the jetty (lying at it counts as tied up)
  const no = W.travel.sleepRule({}); W.boat.restoreRig({ anchor: 1 }); const yes = W.travel.sleepRule({});
  return { no, yes };
});
ok('sleep refused while she drifts', !sl.no.ok && /Drop the anchor/.test(sl.no.text), sl.no.text);
ok('sleep allowed at anchor', sl.yes.ok);
const day0 = await h.ev(() => window.__tw.state.g.day);
await h.ev(() => window.__tw.travel.sleep({}));
await until(() => !window.__tw.travel.busy);
const woke = await h.ev(() => ({ day: window.__tw.state.g.day, hour: window.__tw.state.hour(), wt: window.__tw.weather.time }));
ok('slept until morning (or a blow woke you), the weather clock moved on', (woke.day === day0 + 1 && (Math.abs(woke.hour - 6) < 0.01 || woke.hour < 6)) && woke.wt >= (woke.day - 1) * 1200, JSON.stringify(woke));

// Fast travel: from home to the outpost.
await h.ev(() => { const W = window.__tw, s = W.world.spawn; W.boat.restoreRig({ anchor: 0 }); W.boat.position.set(s.x, 0, s.z); W.boat.heading = s.heading; W.boat.speed = 0; W.boat.restoreRig({ anchor: 1 }); W.state.g.time = 9 / 24 * 1200; W.weather.force('calm', { instant: true }); W.advance(2); });
const pre = await h.ev((id) => ({ money: window.__tw.state.g.money, t: window.__tw.state.g.day * 1200 + window.__tw.state.g.time, q: window.__tw.travel.fastQuoteTo(id) }), SITE);
ok('fast travel quote from home', pre.q.ok, JSON.stringify(pre.q));
await h.ev(() => window.__tw.travel.open('fast'));
const go = await page.$(`.twv-btn[data-act="fast"][data-to="${SITE}"]`);
ok('panel offers fast travel to the outpost', !!go && await go.isEnabled());
if (go) await go.dispatchEvent('click');
await until(() => !window.__tw.travel.busy && !document.querySelector('.twv-fade'), 30000);
const post = await h.ev((id) => { const W = window.__tw, s = W.outposts.byId[id]; W.advance(1);
  return { d: Math.hypot(W.boat.position.x - s.berth.x, W.boat.position.z - s.berth.z), anch: W.boat.anchorState, mode: W.player.mode, money: W.state.g.money, t: W.state.g.day * 1200 + W.state.g.time, docked: W.travel.docked(), at: W.state.g.travel.at }; }, SITE);
ok('arrived at the outpost berth, at anchor, at the helm', post.d < 3 && post.anch === 'set' && post.mode === 'helm', JSON.stringify(post));
ok('price paid', pre.money - post.money === pre.q.price, `${pre.money - post.money} vs ${pre.q.price}`);
ok('the clock moved on by the voyage', Math.abs((post.t - pre.t) - pre.q.sec) < 60, `${(post.t - pre.t).toFixed(0)} s vs ${pre.q.sec.toFixed(0)} s`);
ok('lying at the jetty counts as docked', post.docked);
await shot('after-fast-travel');

// A skipper on a route sailed (the route is put in the save, as sailing it does) back home.
await h.ev(() => { const W = window.__tw; W.state.g.travel.routes['home~kelprock'] = { km: 4.8, sec: 1400, n: 1 }; W.advance(1.2); });
const sk = await h.ev(() => window.__tw.travel.skipperTo('home'));
ok('skipper takes you home along a route you sailed', sk.ok, sk.text);
await until(() => !window.__tw.travel.busy && !document.querySelector('.twv-fade'), 30000);
const home = await h.ev(() => { const W = window.__tw; return { d: Math.hypot(W.boat.position.x - W.world.spawn.x, W.boat.position.z - W.world.spawn.z), at: W.state.g.travel.at }; });
ok('home again', home.d < 3 && home.at === 'home', JSON.stringify(home));

// Hire a hand at home and put them on the sails.
await h.ev(() => window.__tw.travel.open('hands'));
const hire = await page.$('.twv-btn[data-act="hire"][data-type="quiet"]');
ok('panel offers a hand for hire', !!hire && await hire.isEnabled(), await h.ev(() => (document.querySelector('.twv-body') || {}).innerText?.slice(0, 400)));
if (hire) await hire.dispatchEvent('click');
console.log('  note:', await h.ev(() => document.querySelector('.twv-note')?.textContent));
const job = await page.$('.twv-btn[data-act="job"][data-id="hand-quiet"][data-job="sails"]');
if (job) await job.dispatchEvent('click');
const crew = await h.ev(() => { const W = window.__tw; W.travel.close(); W.boat.restoreRig({ anchor: 0 }); W.advance(3); return { list: W.roster.list().map((m) => `${m.name}:${m.station}`), hands: !!W.travel.hands.sails, paused: W.state.paused, mode: W.player.mode, mine: W.yard.shown === W.yard.record, freeze: !!W.freeze }; });
ok('a hand is hired and works the sails', crew.list.includes('The quiet hand:sails') && crew.hands, JSON.stringify(crew));

console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
if (h.errors.length) fails++;
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
