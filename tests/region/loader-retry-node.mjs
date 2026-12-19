// A region package that fails to load is tried again (Phase 14; regions/loader.js). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/loader-retry-node.mjs
// The real loader with a stand-in world and a stand-in region whose import fails a set number of times:
// 1. In reach on the open sea, the failed fetch is not tried every frame (one fetch), and the region is not ready.
// 2. The next approach: out beyond FETCH_AT and back in, it is fetched again; here it loads and the boat arrives inside its ring.
// 3. Still in reach, a failed region is tried again after RETRY_AFTER seconds.
// 4. A loaded save in a failed region: ready() is false, so index.html applyWorld prefetches, and prefetch fetches it again.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const Rg = await import('../../region.js');
const O = await import('../../origin.js');
const { createRegionLoader, FETCH_AT, RETRY_AFTER, RING_MARGIN } = await import('../../regions/loader.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: OPEN } = await import('../../regions/open/region.js');

let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${!ok && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };
const tick = () => new Promise((r) => setTimeout(r, 0));
const origWarn = console.warn; const warned = []; console.warn = (s) => warned.push(String(s));

const AT = { x: 49 * 4096, z: 0 };
const PKG = { id: 'flaky', name: 'The flaky isles', version: 1, at: AT, half: 4096, atlas: { islands: [{ id: 'f1', x: 0, z: 0, r: 500 }], zones: [], climate: OPEN.atlas.climate, wrecks: [] }, kinds: {}, warm: () => [] };
function flaky(id, failN) {
  const K = { id, at: AT, tries: 0, load: async () => { K.tries++; if (K.tries <= failN) throw new Error('the connection dropped'); return PKG; } };
  return K;
}
const world = { disposer: { pending: 0, push() {}, run() {} }, setRegion(pkg) { Rg.setRegion(pkg); }, _islands: null };
const homeK = { id: 'home', at: HOME.at, load: async () => HOME };

// focus is local metres: global minus the origin
const focusAt = (gx, gz) => ({ x: gx - O.ORIGIN.x, z: gz - O.ORIGIN.z });
async function run(L, gx, gz, secs = 0.5, dt = 0.25) { for (let t = 0; t < secs; t += dt) { L.update(dt, focusAt(gx, gz)); await tick(); } }

// ── 1 and 2: the next approach ──
{
  Rg.setRegion(OPEN); O.shiftTo(39 * 4096, 0);
  const K = flaky('flaky', 1), L = createRegionLoader({ world, known: [homeK, K] });
  const R = L.regions.get('flaky');
  await run(L, AT.x - FETCH_AT + 2000, 0, 2);
  check(R.status === 'failed' && K.tries === 1, `in reach, the first fetch fails (${R.status}, ${K.tries} tries)`);
  check(warned.some((w) => /flaky region could not be loaded/.test(w)), 'and the console says so');
  await run(L, AT.x - FETCH_AT + 2000, 0, 5);
  check(K.tries === 1, `it is not fetched again every frame (${K.tries} tries in 5 s)`);
  check(!L.ready('flaky'), 'a failed region is not ready (a load fetches it again)');
  await run(L, AT.x - FETCH_AT - 3000, 0, 0.5);
  check(R.status === 'far', `out of reach it is marked far again (${R.status})`);
  await run(L, AT.x - FETCH_AT + 2000, 0, 1);
  check(K.tries === 2 && R.status === 'ready', `the next approach fetches it again and it loads (${K.tries} tries, ${R.status})`);
  O.shiftTo(AT.x - 4096, 0);
  await run(L, AT.x - 600, 0, 0.5);
  check(Rg.REGION.id === 'flaky' && L.state === 'flaky', `inside its ring the boat arrives (${Rg.REGION.id}, ${L.state})`);
  check(RING_MARGIN > 600, '(the ring is wider than the test distance)');
}
// ── 3: a while later, still in reach ──
{
  Rg.setRegion(OPEN); O.shiftTo(39 * 4096, 0);
  const K = flaky('flaky', 1), L = createRegionLoader({ world, known: [homeK, K] });
  const R = L.regions.get('flaky');
  await run(L, AT.x - FETCH_AT + 2000, 0, 1);
  check(R.status === 'failed', 'fails once');
  await run(L, AT.x - FETCH_AT + 2000, 0, RETRY_AFTER + 1, 0.5);
  check(K.tries === 2 && R.status === 'ready', `still in reach, it is tried again after ${RETRY_AFTER} s and loads (${K.tries} tries, ${R.status})`);
}
// ── 4: a loaded save in a failed region ──
{
  Rg.setRegion(OPEN); O.shiftTo(39 * 4096, 0);
  const K = flaky('flaky', 1), L = createRegionLoader({ world, known: [homeK, K] });
  await run(L, AT.x - FETCH_AT + 2000, 0, 1);
  check(!L.ready('flaky'), 'failed: not ready');
  await L.prefetch('flaky');
  check(K.tries === 2 && L.ready('flaky'), `prefetch (a load) fetches it again (${K.tries} tries)`);
  check(L.enter('flaky', 0, 0) === null && Rg.REGION.id === 'flaky', 'and the save enters it');
  const K2 = flaky('flaky', 99), L2 = createRegionLoader({ world, known: [homeK, K2] });
  Rg.setRegion(OPEN);
  await L2.prefetch('flaky');
  const text = L2.enter('flaky', 4096 * 40, 0);
  check(/could not be loaded/.test(text || '') && Rg.REGION.id === 'open', `a region that keeps failing: the open sea, and the player is told ("${text}")`);
  check(L.ready('home') && L.ready('nowhere'), 'home and an unknown region are ready as before');
}
console.warn = origWarn;
Rg.setRegion(HOME); O.shiftTo(0, 0);
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
