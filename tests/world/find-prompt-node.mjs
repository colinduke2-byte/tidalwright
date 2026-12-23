// E on a beach does exactly what the prompt says, and every find can still be picked up (activities.js):
//   node --import ./tests/zone/on-index.mjs tests/world/find-prompt-node.mjs
import { createGameState, DAY_SECONDS } from '../../state.js';
import * as A from '../../activities.js';
import { PLAIN_PROMPTS } from '../../prompts.js';
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + JSON.stringify(i).slice(0, 200) : ''}`); if (!c) fails++; };
const I = (await import('../../region.js')).islands().find((q) => q.id === 'home');
const cone = (x, z) => { const d = Math.hypot(x - I.x, z - I.z); return d < I.r * 0.6 ? 3.5 : 3.5 - (d - I.r * 0.6) * 0.075; };
const state = createGameState(), said = []; state.on('message', (m) => said.push(m)); state.g.time = 10 / 24 * DAY_SECONDS;
// other: what the layers inside put on the line and do; the way player.js and the quests do it
const other = { text: '', used: 0 }, player = { mode: 'walk', indoors: false, position: { x: 0, y: 1, z: 0 }, prompt: '', facing: 0, say: (t) => said.push(t), _t: 0, onNear: () => {}, onInteract: () => { if (!other.text) return false; other.used++; return true; } };
const act = A.createActivities({ state, world: { groundAt: cone, fire: { x: I.x, z: I.z } }, boat: { position: { x: I.x + 900, y: 0, z: I.z }, heading: 0 }, player });
act.surveyNow(I); act.stormEnded('home', 0.9); const all = act.findsOn(I); ok('there are finds on the beach', all.length > 3, all.length);
const tick = () => act.update(0.5, 0, player.position), stand = (f, d) => { player.position.x = f.x + d; player.position.z = f.z; tick(); player.prompt = other.text; player.onNear(); return player.prompt; };
const press = () => { const n = act.findsOn(I).length, u = other.used; player.onInteract(0); return { took: n - act.findsOn(I).length, used: other.used - u }; };
const alone = (f) => all.every((q) => q === f || Math.hypot(q.x - f.x, q.z - f.z) > 4), list = all.filter(alone); let r;
const [a, b, c, d] = list; ok('four that lie alone', !!d);
stand(a, 1.2); ok('near a find with no other prompt, the line offers it', /^E pick up /.test(player.prompt), player.prompt); r = press(); ok('and E picks it up', r.took === 1 && r.used === 0, r);
other.text = 'E talk to Nell'; stand(b, 1.2); ok('another prompt stays on the line', player.prompt === other.text, player.prompt); r = press(); ok('and E does that, not the find', r.took === 0 && r.used === 1, r);
stand(b, 0.3); ok('standing on the find, the line offers it', /^E pick up /.test(player.prompt)); r = press(); ok('and E picks it up', r.took === 1 && r.used === 0, r);
stand(b, 0.3); ok('then the other prompt is back', player.prompt === other.text); r = press(); ok('and works', r.used === 1 && r.took === 0);
for (const p of PLAIN_PROMPTS) { other.text = p; const s = stand(c, 1.2); if (!/^E pick up /.test(s)) ok('a find beats: ' + p, /^E pick up /.test(s), s); } ok('a find beats the plain ways on and off the boat', true);
// no room: never in front of something else
state.g.activities.pocket = { corknetfloat: A.TUNE.pocketMax }; for (let i = 0; i < 40; i++) state.g.bag.push({ id: i + 1, speciesId: 'sardine', name: 'Sardine', length: 0.1, weight: 0.1 });
other.text = 'E board the boat'; stand(c, 0.2); ok('with full pockets and bag it does not stand in front of the boat', player.prompt === other.text); r = press(); ok('and E boards', r.used === 1);
other.text = ''; stand(c, 0.2); said.length = 0; press(); ok('alone, it says why it cannot be taken', /full/.test(said.join()), said);
state.g.activities.pocket = {}; state.g.bag.length = 0;
// the beach fire in the evening
state.g.time = 20 / 24 * DAY_SECONDS; other.text = 'E board the boat'; const sand = all.map((f) => ({ x: f.x, z: f.z })).find((p) => { player.position.x = p.x + 3; player.position.z = p.z; return A.isBeach(cone, p.x + 3, p.z) && !act.nearestFind(p.x + 3, p.z); });
const at = { x: sand.x, z: sand.z }; stand(at, 3); r = press(); ok('in the evening E under "board the boat" boards, and lights no fire', r.used === 1 && !state.g.activities.fire, player.prompt);
other.text = ''; stand(at, 3); ok('with nothing else there the fire is offered', /fire/.test(player.prompt), player.prompt); said.length = 0; press(); ok('and E sees to it', said.length > 0 || !!state.g.activities.fire, said);
// each one, everywhere, under a prompt that never goes away
state.g.time = 10 / 24 * DAY_SECONDS; other.text = 'E sit down'; for (const f of act.findsOn(I)) { stand(f, 0); state.g.bag.length = 0; press(); } ok('every find can be picked up under a prompt that never goes away', act.findsOn(I).length === 0, act.findsOn(I).length);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
