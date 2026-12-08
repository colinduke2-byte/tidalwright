// Townsfolk go indoors at dusk and come out in the morning (Gullhaven, agent town5). node --import ./tests/zone/on-index.mjs tests/town/night.mjs
// Checks: by day everyone is out; in the evening each person walks to their own door and only goes in at the threshold (the door opens
// first, they are never more than a stride from the door when they vanish, nobody moves faster than a walk); windows light up with them;
// the tavern's regulars stay at its door until late; in the morning each comes out through an open door and the lights go out.
import { open } from '../zone/harness.mjs';
const SHOTS = 'p4shots/town5/';
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index-town.html', 'play=1&hour=11');
await h.ev(async () => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  const L = T.town.computeLayout();
  __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 80 && !T.town.built; i++) T.advance(0.5);
  T.advance(1);
  __twTeleport(L.spots.quayEnd.x, L.spots.quayEnd.z, 'walk');   // off the street, so nobody is waiting for the player to move
  T.advance(1);
});
const setHour = (hr) => h.ev((hr) => { const T = window.__tw; T.state.g.time = hr / 24 * 1200; T.advance(0.2); }, hr);
// run n game-seconds, sampling every second: per folk { st, inside, vis, x, z, d (distance to the home door), open (that door) } and the lit window colour sum
const run = (secs) => h.ev((secs) => {
  const T = window.__tw, L = T.town.layout, out = [], prev = {};
  const home = (F) => L.doors[F.d.home] ?? L.doors.tavern;
  const lit = () => { const c = T.town.built && T.scene.getObjectByName('town-glass'); const a = c.geometry.attributes.color.array; let n = 0; for (let i = 0; i < a.length; i += 3) if (a[i] > 0.9 && a[i + 1] > 0.6) n++; return n; };
  for (let s = 0; s < secs; s++) {
    T.advance(1 / 3); const rec = { hour: +T.state.hour().toFixed(2), lit: 0, folk: {}, jump: 0 };
    for (let k = 0; k < 2; k++) T.advance(1 / 3);
    for (const F of T.town.folk) {
      const D = home(F), vis = F.rig.root.visible;
      rec.folk[F.d.id] = { st: F.st, inside: F.inside, vis, d: +Math.hypot(F.x - D.x, F.z - D.z).toFixed(2), open: +D.open.toFixed(2), x: F.x, z: F.z };
      if (prev[F.d.id] && vis && prev[F.d.id].vis) rec.jump = Math.max(rec.jump, Math.hypot(F.x - prev[F.d.id].x, F.z - prev[F.d.id].z));
      prev[F.d.id] = { x: F.x, z: F.z, vis };
    }
    rec.lit = lit(); out.push(rec);
  }
  return out;
}, secs);

// ---- by day: all seven out and about
await setHour(11); await h.ev(() => window.__tw.advance(2));
const day = await run(10);
const dayOut = Object.values(day[day.length - 1].folk).filter((f) => f.vis && !f.inside).length;
ok(dayOut === 14, 'by day all fourteen townsfolk are out', dayOut);

// ---- the evening: 18.0 to 24.5 (about 5.5 minutes of game time at 20 min a day)
await setHour(18.0);
await h.ev(() => { const T = window.__tw; T.advance(1); });
const eve = await run(330);
const byHour = (hr) => eve.find((r) => r.hour >= hr) ?? eve[eve.length - 1];
const names = Object.keys(eve[0].folk);
const when = {};   // first second each person was indoors
for (const n of names) { const r = eve.find((r) => r.folk[n].inside); when[n] = r ? r.hour : null; }
console.log('  went indoors at (game hour):', JSON.stringify(when));
const BED = { morwenna: 19.4, tam: 23.3, jory: 20.2, elowen: 19.7, piran: 20.5, demelza: 23.8, lamp: 22.5, tegan: 20.0, loveday: 19.8, pasco: 20.4, cador: 20.8, treve: 21.5, nance: 19.6, quayle: 21.8 };
ok(names.every((n) => when[n] != null), 'everybody is indoors by the end of the evening');
ok(names.every((n) => Math.abs(when[n] - BED[n]) < 0.5), 'each goes in about their own bedtime', Object.fromEntries(names.map((n) => [n, +(when[n] - BED[n]).toFixed(2)])));
ok(['morwenna', 'elowen', 'jory', 'piran'].every((n) => when[n] < 21.5), 'most are home by the end of dusk (21:00)', when);
// nobody pops: at the moment each goes in, they stand within a stride of the door (and the door is open); nobody moves faster than a walk
let worst = 0, worstOpen = 1;
for (const n of names) { const i = eve.findIndex((r) => r.folk[n].inside); if (i > 0) { const p = eve[i - 1].folk[n]; worst = Math.max(worst, p.d); worstOpen = Math.min(worstOpen, Math.max(p.open, eve[i].folk[n].open)); } }
ok(worst < 1.6, 'each is at the door (within 1.6 m of it) the second before they vanish', worst);
ok(worstOpen > 0.5, 'the door is open as they go in', worstOpen);
ok(Math.max(...eve.map((r) => r.jump)) < 1.6, 'nobody moves faster than a walk (no popping)', Math.max(...eve.map((r) => r.jump)).toFixed(2));
const outAt = (hr) => Object.values(byHour(hr).folk).filter((f) => f.vis && !f.inside).length;
ok(outAt(18.0) >= 6, 'at 18:00 nearly everyone is still about', outAt(18.0));
ok(outAt(22.0) === 3 || outAt(22.0) === 2, 'at 22:00 only the tavern regulars (and the lamplighter) are out', outAt(22.0));
const tavernPos = await h.ev(() => { const L = window.__tw.town.layout; return L.spots.tavern; });
const reg = byHour(22.0).folk; const nearTav = ['tam', 'demelza'].map((n) => Math.hypot(reg[n].x - tavernPos.x, reg[n].z - tavernPos.z));
ok(nearTav.every((d) => d < 8 && reg.tam.vis && reg.demelza.vis), 'Tam and Demelza stand about at the tavern door at 22:00', nearTav.map((d) => +d.toFixed(1)));
ok(outAt(24.0) <= 1, 'after midnight the street is empty', outAt(24.0));
const litOf = (hr) => byHour(hr).lit;
console.log('  lit window vertices at 18:30 / 20:00 / 21:30 / 23:00 / 24:00:', [18.5, 20, 21.5, 23, 24].map(litOf).join(' / '));
ok(litOf(21.5) > litOf(18.5) + 10, 'windows light up in the evening', [litOf(18.5), litOf(21.5)]);
await h.ev(() => window.__tw.advance(0.5));

// ---- the morning: 4.8 to 8.3
await setHour(4.8);
const morn = await run(180);
const out = {}; for (const n of names) { const r = morn.find((r) => !r.folk[n].inside && r.folk[n].vis); out[n] = r ? r.hour : null; }
console.log('  came out at (game hour):', JSON.stringify(out));
const RISE = { morwenna: 6.3, tam: 7.4, jory: 6.8, elowen: 6.0, piran: 6.5, demelza: 7.8, lamp: 5.3, tegan: 5.8, loveday: 6.2, pasco: 5.9, cador: 6.4, treve: 7.2, nance: 7.0, quayle: 6.6 };
ok(names.every((n) => out[n] != null && Math.abs(out[n] - RISE[n]) < 0.5), 'each comes out at their own hour', out);
let openAtExit = 1;
for (const n of names) { const i = morn.findIndex((r) => !r.folk[n].inside && r.folk[n].vis); if (i >= 0) openAtExit = Math.min(openAtExit, morn[i].folk[n].open); }
ok(openAtExit > 0.8, 'the door is open when they come out', openAtExit);
ok(Math.max(...morn.map((r) => r.jump)) < 1.6, 'nobody moves faster than a walk in the morning either', Math.max(...morn.map((r) => r.jump)).toFixed(2));
ok(morn[morn.length - 1].lit < eve.find((r) => r.hour >= 21.5).lit, 'the windows are dark again by day', [morn[morn.length - 1].lit]);
const day2 = await run(5);
ok(Object.values(day2[day2.length - 1].folk).filter((f) => f.vis && !f.inside).length === 14, 'everyone is out again by 8:30');
ok(h.errors.length === 0, 'no console errors', h.errors);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close(); process.exit(fails ? 1 : 0);
