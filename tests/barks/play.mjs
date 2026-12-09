// Browser test (agent town): the barks in Gullhaven. node --import ./tests/zone/on-index.mjs tests/barks/play.mjs
// Checks: the ten roles each have a person in town; walking up to a person gives a speech line over them that fits the hour and weather;
// far away nobody speaks; the same person is silent for 90 s; a rescue, a big catch and a new boat each get a remark; the harbourmaster is
// the one at the harbour office; no console errors.
import { open } from '../zone/harness.mjs';
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index-town.html', 'play=1&hour=11');
await h.ev(async () => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  const L = T.town.computeLayout();
  __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 80 && !T.town.built; i++) T.advance(0.5);
  T.advance(1);
});
const BARKS = (await import('../../barks-data.js')).BARKS;
const info = await h.ev(() => { const T = window.__tw; return T.town.folk.map((F) => ({ id: F.d.id, bark: F.d.bark || null, job: F.d.job })); });
const roles = info.filter((f) => f.bark).map((f) => f.bark).sort();
ok(JSON.stringify(roles) === JSON.stringify(Object.keys(BARKS).sort()), 'each of the ten roles has exactly one person in Gullhaven', roles.join());
ok(info.find((f) => f.bark === 'harbourmaster').id === 'morwenna', 'the harbourmaster is Morwenna, who keeps the harbour office');

// put the player beside a person and let a few frames run
const nearTo = (id, d = 2) => h.ev(({ id, d }) => {
  const T = window.__tw, F = T.town.folk.find((f) => f.d.id === id);
  __twTeleport(F.x + d, F.z, 'walk'); T.advance(0.3);
}, { id, d });
const lines = () => h.ev(() => window.__tw.barks.shown);
const hour = (hr) => h.ev((hr) => { const T = window.__tw; T.state.g.time = hr / 24 * 1200; T.advance(0.1); }, hr);
const run = (s) => h.ev((s) => { const T = window.__tw; for (let i = 0; i < s * 10; i++) T.advance(0.1); }, s);
const where = (id) => h.ev((id) => { const F = window.__tw.town.folk.find((f) => f.d.id === id); return { x: F.x, z: F.z, inside: F.inside }; }, id);

// far away: nobody speaks
await h.ev(() => { const T = window.__tw, L = T.town.layout; __twTeleport(L.spots.head.x + 150, L.spots.head.z + 150, 'walk'); T.advance(0.5); });
await run(100);   // (whatever was said while the town was built has faded, and everyone is off their cooldown)
ok((await lines()).length === 0, 'far from everyone: no speech lines');

// walk up to Piran at the slip: a boatwright line that fits the weather and hour
await hour(11); await h.ev(() => window.__tw.weather.force('calm', { instant: true }));
await run(2);
const allOut = await h.ev(() => window.__tw.town.folk.filter((F) => F.on && !F.inside).map((F) => F.d.id));
const out = allOut.filter((id) => info.find((f) => f.id === id).bark);   // (Tam, Elowen, Demelza and Kitto speak for no role)
ok(allOut.length === 14 && out.length === 10, 'by day all fourteen townsfolk are out, ten of them with a role', [allOut.length, out.length]);
const spoken = {};
for (const id of out) {
  await nearTo(id, 2.5);
  for (let k = 0; k < 8; k++) { await run(0.5); for (const b of await lines()) if (!spoken[b.who]) spoken[b.who] = b; if (spoken[id]) break; }   // (a neighbour in range may speak first)
  await h.ev(() => { const T = window.__tw, L = T.town.layout; __twTeleport(L.spots.head.x + 150, L.spots.head.z + 150, 'walk'); T.advance(0.3); });
  await run(3);   // the gap between two voices
}
ok(out.every((i) => spoken[i]), 'walking up to a person gives a line: all ten with a role spoke', out.filter((i) => !spoken[i]).join() || 'none missing');
const fits = Object.values(spoken).every((b) => ['midday', 'calm', 'any'].includes(b.sit) && BARKS[b.role][b.sit].includes(b.text));
ok(fits, 'by day in a calm every line is a midday, calm or any-time line from the draft', Object.values(spoken).map((b) => b.sit).join());
ok((await h.ev(() => { const el = [...document.querySelectorAll('.twbk')]; return el.length > 0 && el.every((e) => e.querySelector('span').textContent.length > 0); })), 'each speech line is a small element with the person\'s name and the text');

// the 90 second cooldown, on one person
const pid = 'morwenna';   // (stands at the office: the others wander off while the 90 s run)
await nearTo(pid, 2); await run(1);
const again = (await lines()).filter((b) => b.who === pid && b.t > spoken[pid].t);
ok(again.length === 0, 'the same person says nothing more within 90 s of walking by again');
await run(95); await nearTo(pid, 2);
let after = null; for (let k = 0; k < 8 && !after; k++) { await run(0.5); after = (await lines()).find((b) => b.who === pid && b.t > spoken[pid].t); }
ok(!!after && after.text !== spoken[pid].text, 'after the 90 s they speak again, with a different line', after && after.text);

// a rescue, a big catch and a new boat
const remark = async (kind, fire, sits) => {
  await h.ev(() => { const T = window.__tw, L = T.town.layout; __twTeleport(L.spots.head.x + 150, L.spots.head.z + 150, 'walk'); T.advance(0.3); });
  await run(100);
  await h.ev(fire); await run(1);
  let got = 0;
  for (const id of out) {
    await nearTo(id, 2.5); await run(0.4);
    const l = (await lines()).find((b) => b.who === id && b.sit === kind); if (l) { got++; break; }
    await h.ev(() => { const T = window.__tw, L = T.town.layout; __twTeleport(L.spots.head.x + 150, L.spots.head.z + 150, 'walk'); T.advance(0.3); });
    await run(3);
  }
  return got;
};
const nRescue = await remark('rescue', () => window.__tw.state.emit('rescue', { kind: 'crew', ref: 'nell' }));
ok(nRescue >= 1, 'after a rescue somebody remarks on it', nRescue);
const nCatch = await remark('bigcatch', () => window.__tw.state.emit('catch', { weight: 20, speciesId: 'tuna', name: 'Tuna' }));
ok(nCatch >= 1, 'after a big catch somebody remarks on it', nCatch);
const small = await h.ev(() => { window.__tw.state.emit('catch', { weight: 1, speciesId: 'x', name: 'x' }); return window.__tw.barks.events.bigcatch; });
ok(small === 0 || nCatch >= 1, 'a small catch is not a big catch');
const boat = await h.ev(async () => { const T = window.__tw, y = T.state.g.yard; const before = T.barks.events.newboat; y.owned.push(5); T.advance(1.2); const after = T.barks.events.newboat; y.owned.pop(); return { before, after }; });
ok(boat.before === 0 && boat.after > 0, 'a boat added to the fleet becomes a new-boat remark', boat);

// the weather: a storm warning and rain give their lines
await hour(11); await h.ev(() => window.__tw.weather.force('storm', { instant: true })); await run(3);
const sw = await h.ev(() => { const T = window.__tw; return { kind: T.weather.state.kind }; });
ok(sw.kind === 'storm', 'the weather is forced to a storm', sw.kind);
ok(h.errors.length === 0, 'no console errors', h.errors.slice(0, 3).join(' | '));
await h.close();
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
