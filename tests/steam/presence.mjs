// Rich presence (node only): node --import ./tests/zone/on-index.mjs tests/steam/presence.mjs
// The friends-list line is a plain sentence built from the game, sent at most every 5 s of game time and only when it changes.
import { presenceText, createPresence, PRESENCE_EVERY_S } from '../../steam-presence.js';
import { ISLANDS } from '../../atlas.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const flush = () => new Promise((r) => setTimeout(r, 0));
const isle = (id) => ISLANDS.find((i) => i.id === id);
const gull = isle('cliffs'), atoll = isle('atoll'), home = isle('home');
const offGull = { x: gull.x, z: gull.z + gull.r + 150 };

ok('sailing near Gullhaven', presenceText({ mode: 'helm', boatName: 'Brigantine', ...offGull }) === 'Sailing the brigantine off Gullhaven');
ok('diving at Palm Ring', presenceText({ mode: 'dive', x: atoll.x, z: atoll.z + 100 }) === 'Diving at Palm Ring');
ok('swimming', presenceText({ mode: 'swim', boatName: 'Sloop', ...offGull }) === 'Swimming off Gullhaven');
ok('moored', presenceText({ mode: 'helm', boatName: 'Sloop', moored: true, ...offGull }) === 'Moored at Gullhaven');
ok('ashore on an island', presenceText({ mode: 'walk', x: home.x, z: home.z + 10, boatName: 'Sloop' }) === 'Ashore at ' + home.name);
ok('on deck', presenceText({ mode: 'crew', boatName: 'Classic three-master', ...offGull }) === 'Aboard the classic three-master off Gullhaven');
ok('photo mode', presenceText({ mode: 'walk', photo: true, ...offGull }) === 'Taking photos off Gullhaven');
ok('far from every island it is open water', presenceText({ mode: 'helm', boatName: 'Sloop', x: 7900, z: 7900 }) === 'Sailing the sloop in open water');
ok('diving in open water', presenceText({ mode: 'dive', x: 7900, z: 7900 }) === 'Diving in open water');
ok('co-op adds a plain suffix', presenceText({ mode: 'helm', boatName: 'Sloop', coop: 'host', ...offGull }) === 'Sailing the sloop off Gullhaven, in co-op' && presenceText({ mode: 'helm', boatName: 'Sloop', coop: 'guest', ...offGull }).endsWith(', in co-op'));
ok('the title screen', presenceText({ onTitle: true, mode: 'helm' }) === 'In the main menu' && presenceText(null) === 'In the main menu');
ok('a missing boat name or position still gives a sentence', presenceText({ mode: 'helm' }) === 'Sailing the boat in open water');
const samples = [{ mode: 'helm', boatName: 'Fishing smack', ...offGull }, { mode: 'dive', x: atoll.x, z: atoll.z }, { mode: 'walk', x: home.x, z: home.z }, { onTitle: true }];
ok('plain sentence case: a capital first, no full stop, no control characters, short', samples.every((s) => { const t = presenceText(s); return /^[A-Z]/.test(t) && !/[.!]$/.test(t) && !/[\u0000-\u001f]/.test(t) && t.length <= 80; }));

// ---- timing and change-only sending ----
const sent = []; let snap = { mode: 'helm', boatName: 'Sloop', ...offGull }; let asked = 0;
const bridge = { status: async () => ({ available: true }), setPresence: async (t) => { sent.push(t); return true; } };
const p = createPresence({ bridge, read: () => { asked++; return snap; } });
p.update(1); p.update(1);
ok('nothing is sent before Steam has answered', sent.length === 0 && asked === 0);
await p.start();
p.update(0.016); await flush();
ok('the first update after that sends at once', sent.length === 1 && sent[0] === 'Sailing the sloop off Gullhaven');
snap = { mode: 'dive', x: atoll.x, z: atoll.z };
for (let i = 0; i < 4; i++) p.update(1);
ok('a change is not sent before 5 seconds have passed', sent.length === 1 && asked === 1);
p.update(1.1); await flush();
ok('after 5 seconds it is sent', sent.length === 2 && sent[1] === 'Diving at Palm Ring' && PRESENCE_EVERY_S === 5);
for (let i = 0; i < 40; i++) { p.update(1); await flush(); }
ok('the same text is never sent twice (8 more looks, no change)', sent.length === 2 && asked >= 9);
for (let i = 0; i < 12; i++) { snap = { mode: 'dive', x: atoll.x, z: atoll.z + (i % 2) * 50 }; p.update(0.5); await flush(); }
ok('sent at most once in any 5 seconds', sent.length === 2);
p.update(NaN); p.update(-3); p.update(undefined);
ok('a bad dt is ignored', sent.length === 2);
{
  // only a true answer counts as sent
  let answer = false; const got = []; const r = createPresence({ bridge: { status: async () => ({ available: true }), setPresence: async (t) => { got.push(t); return answer; } }, read: () => ({ onTitle: true }) });
  await r.start(); r.update(6); await new Promise((x) => setTimeout(x, 0)); r.update(6); await new Promise((x) => setTimeout(x, 0));
  ok('a refused line (false) is tried again at the next look', got.length === 2 && r.last === null);
  answer = true; r.update(6); await new Promise((x) => setTimeout(x, 0)); r.update(6); await new Promise((x) => setTimeout(x, 0));
  ok('a line Steam took is not sent again', got.length === 3 && r.last === 'In the main menu');
}
{
  // Steam off, no bridge, a throwing bridge or a throwing reader
  const off = []; const q = createPresence({ bridge: { status: async () => ({ available: false }), setPresence: async (t) => { off.push(t); return true; } }, read: () => snap });
  await q.start(); q.update(10);
  const web = createPresence({ bridge: null, read: () => snap }); const webOn = await web.start(); web.update(10);
  const bad = createPresence({ bridge: { status: async () => ({ available: true }), setPresence: () => { throw new Error('x'); } }, read: () => snap }); await bad.start();
  const bad2 = createPresence({ bridge: { status: async () => ({ available: true }), setPresence: async () => true }, read: () => { throw new Error('y'); } }); await bad2.start();
  let threw = null; try { bad.update(10); bad2.update(10); } catch (e) { threw = e; }
  ok('Steam off sends nothing; the web link does nothing; errors never reach the game', off.length === 0 && !webOn && !threw);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
