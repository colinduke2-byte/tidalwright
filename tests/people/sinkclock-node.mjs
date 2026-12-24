// The clock of a sinking boat (rescues.js): it starts when you sight her, does not stand still while you are far off and she is not drawn, and a boat
// that a quest has marked waits until you are there to see her.   node --import ./tests/zone/on-index.mjs tests/people/sinkclock-node.mjs
import { rig } from '../quests/rig.mjs';
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${i}`); if (!c) fails++; };
const R = rig({ list: [] }), S = R.rescues, off = (d) => { const i = S.incident; R.at(i.x + d, i.z, 'boat'); }, run = (s) => { R.tick(Math.round(s / 0.25)); };
S.questBoat = () => {};   // (no quest calls here: nothing clears the boat)
S.force('maud'); off(6000); run(20); ok('6 km off she is not sighted: her clock has not started', S.incident && !S.incident.seen && S.incident.sink === 300, S.incident?.sink);
off(1200); run(10); const a = S.incident.sink; ok('sighted at 1.2 km: it runs', S.incident.seen && Math.abs(a - 290) < 1, a);
off(5000); run(60); const b = S.incident.sink; ok('5 km off and not drawn: it runs on', !S.built && Math.abs(a - b - 60) < 1, b);
S.incident.near || off(5000); run(300); ok('she goes down though you are far away, and it says so', !S.incident && R.toasts.some((t) => /has gone down/.test(t)), R.toasts.filter((t) => /gone down/.test(t)).length);
S.force('maud'); S.incident.seen = true; off(4000); run(120); ok('marked by a quest from the start: she waits for you', S.incident.sink === 300, S.incident.sink);
off(1000); run(5); ok('and her clock starts when you sight her', S.incident.sink < 297, S.incident.sink);
S.incident.sink = 200; delete S.incident.run; off(5000); run(5); ok('an older save with her clock already going: it goes on', Math.abs(S.incident.sink - 195) < 0.6, S.incident.sink);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
