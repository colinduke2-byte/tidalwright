// The slip (shipyard.js, ship.js refitBoatModelSteps hold): another boat, a part or a paint is built beside the boat over several
// frames and put on in one. node --import ./tests/zone/on-index.mjs tests/perf2/slip-node.mjs
// 1. While her parts are built nothing changes: the record, the coins, the fish aboard, the boat drawn (every mesh the same object).
// 2. She changes in one frame, and is then what the same purchase gives done at once: every still mesh, her walked deck, the climbs aboard.
// 3. The same button pressed twice meanwhile buys once; another press, or closing the panel, finishes the first one first.
// 4. A paint (nothing but her looks) follows the record at once and the hull a few frames later.
import { createHash } from 'node:crypto';
import { openPage } from '../hitch/page.mjs';
import { TIERS } from '../../shipyard.js';
const real = setTimeout, P = await openPage({ query: 'play=1&mute=1&hour=11' }), { tw } = P, Y = tw.yard, B = tw.boat, M = B.debug.model;
let fails = 0; const ok = (n, c, why = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : '  ' + why}`); };
const st = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => (ms === 3000 ? 0 : st(f, ms, ...a));   // (a slow machine: the frames decide here, not the clock)
const rest = async () => { await new Promise((r) => real(r, 0)); await new Promise((r) => setImmediate(r)); };
await new Promise((r) => real(r, 1500)); for (let i = 0; i < 200; i++) { P.frame(1000 / 60); await rest(); }
const home = B.position.clone(), frame = async () => { B.position.copy(home); B.speed = 0; P.frame(1000 / 60); await rest(); };
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12), num = (k, v) => (k === 'col' || typeof v === 'function' ? undefined : ArrayBuffer.isView(v) ? [...v] : typeof v === 'number' ? +v.toFixed(5) : v);
const mesh = () => sha(M.owned.map((c) => { const o = []; c.traverse((q) => { const g = q.geometry; if (g && !q.userData.sailK && g.attributes.color) o.push(sha(Buffer.from(g.attributes.position.array.buffer)), sha(Buffer.from(g.attributes.color.array.buffer))); }); return (c.name || c.type) + o.join(); }).join('|'));
const whole = () => ({ mesh: mesh(), deck: sha(JSON.stringify([B.deck, B.deckSolid, B.helmY, B.carries], num)), climb: sha(JSON.stringify(B.boarding, num)), tier: M.geom.tier, tris: JSON.stringify(M.triangles) });
const now = () => JSON.stringify([Y.record.tier, Y.record.owned, Y.record.up, Y.shown.tier, tw.state.g.money, tw.state.g.hold.length, M.geom.tier]) + M.owned.map((c) => c.id).join();
const until = async (what) => { let n = 0, same = true; const a = now(); while (Y.debug.held && n < 400) { if (now() !== a) same = false; await frame(); n++; } ok(`${what}: nothing changes while she is built (${n} frames)`, same && n > 3 && !Y.debug.held, `${n} frames, same ${same}`); };

tw.state.g.money = 1e7; Y.open(); await frame();
for (const id of ['schooner', 'catamaran', 'barque', 'skiff']) {
  const i = TIERS.findIndex((T) => T.id === id); if (TIERS[i].price >= 500) Y.debug.press('tier', { i });
  const m0 = tw.state.g.money; Y.debug.press('tier', { i }); Y.debug.press('tier', { i });
  ok(`${id}: the press waits for her`, Y.debug.held && Y.record.tier !== i && tw.state.g.money === m0);
  await until(id); await frame();
  ok(`${id}: bought once, sailed and drawn`, Y.record.tier === i && Y.shown.tier === i && M.geom.tier === i && tw.state.g.money === m0 - TIERS[i].price, `${Y.record.tier} ${M.geom.tier} ${m0 - tw.state.g.money}`);
  const a = whole(); Y.buyTier(0); await frame(); Y.buyTier(i); await frame(); const b = whole();
  for (const k of Object.keys(a)) ok(`${id}: ${k} as when it is done at once`, a[k] === b[k], `${a[k]} ${b[k]}`);
}
{ Y.buyTier(1).ok || Y.debug.press('tier', { i: 1 }); await frame(); const i = Y.record.tier, m0 = tw.state.g.money, lv = Y.record.up.lights | 0;
  Y.debug.press('up', { k: 'lights' }); if (!Y.debug.held && (Y.record.up.lights | 0) === lv) Y.debug.press('up', { k: 'lights' });
  ok('a part: the press waits', Y.debug.held && (Y.record.up.lights | 0) === lv); Y.close();
  ok('a part: closing the panel fits it first', !Y.isOpen && !Y.debug.held && (Y.record.up.lights | 0) === lv + 1 && tw.state.g.money < m0 && Y.record.tier === i); await frame();
  ok('a part: on the boat', JSON.stringify(Y.shown.up) === JSON.stringify(Y.record.up)); }
{ const h = M.hull, r = Y.setLook('hull', 2); let n = 0; while (M.hull === h && n < 400) { await frame(); n++; if (n === 1) ok('a paint: the record at once', r.ok && Y.shown === Y.record && Y.record.look.hull === 2 && M.hull === h); }
  ok(`a paint: on her after ${n} frames`, n > 3 && n < 400); const a = whole(); Y.buyTier(0); await frame(); Y.buyTier(1); await frame(); ok('a paint: as when it is done at once', JSON.stringify(a) === JSON.stringify(whole())); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
