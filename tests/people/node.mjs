// Node tests (agent people): the drafts' text, the rescue spawn rules, the roster, the quest steps and save/load.
//   node tests/people/node.mjs        (or: node --import ./tests/zone/on-index.mjs tests/people/node.mjs)
// No browser. Prints PASS / FAIL rows; exits 1 on any FAIL.
import { register } from 'node:module';
import fs from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const ROOT = new URL('../../', import.meta.url);
const { source } = await import('./gen-data.mjs');
const D = await import('../../people-data.js');
const { getRoster, cleanRoster } = await import('../../roster.js');
const R = await import('../../rescues.js');
const V = await import('../../villagers.js');

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + info}`); if (!cond) fail++; };

// ───────── the drafts' text ─────────
ok('people-data.js is what gen-data.mjs writes from the drafts', fs.readFileSync(new URL('people-data.js', ROOT), 'utf8') === source(), 'run node tests/people/gen-data.mjs');
const drafts = ['rescued-crew.md', 'phase6-people.md', 'phase6-townsfolk-crew.md'].map((f) => fs.readFileSync(new URL('docs/drafts/' + f, ROOT), 'utf8')).join('\n');
const strings = [];
const walk = (v) => { if (typeof v === 'string') strings.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
for (const k of ['CREW', 'SHIPS', 'PERSONALITIES', 'JOBS', 'TOWNSFOLK']) walk(D[k]);
const missing = strings.filter((s) => s.length > 12 && !/^[a-z]+$/.test(s) && !drafts.includes(s));   // ids are made from names
ok('every line in people-data.js is in the drafts, letter for letter', missing.length === 0, missing.slice(0, 3).join(' / '));
ok('12 crew, 8 ships, 6 personalities, 8 jobs, 6 townsfolk', D.CREW.length === 12 && D.SHIPS.length === 8 && D.PERSONALITIES.length === 6 && D.JOBS.length === 8 && D.TOWNSFOLK.length === 6);
ok('every crew member has a 3-step story with lines, a reward and Key life', D.CREW.every((c) => c.story && c.story.steps.length === 3 && c.story.steps.every((s) => s.text && s.line) && c.story.reward && c.key && c.key.campfire && c.key.homecoming));
ok('every crew member and ship has a site, a look, a personality and a quest', D.CREW.every((c) => R.SITES[c.id] && R.LOOKS[c.id] && V.PERSONALITY[c.id] && V.QUESTS[c.id]?.length === 3) && D.SHIPS.every((s) => R.SITES[s.id]));
ok('every townsperson has a favour', D.TOWNSFOLK.every((t) => V.FAVOURS[t.id] && t.favour && t.thanks));

// ───────── spawn rules ─────────
const base = { day: 1, hour: 9, saved: {}, ships: {}, fail: {}, px: -1.85, pz: -95, wxAt: () => 'calm', tide: 0.3, reef: { x: 60, z: -84, rx: 58, rz: 44 } };
const always = () => 0;   // rng: always rolls the chance, always picks the first candidate
let p = R.pickIncident(base);
ok('Nell is first, by day, on day 1', p && p.ref === 'nell' && p.kind === 'crew', JSON.stringify(p));
const np = R.siteXZ(R.SITES.nell, base.reef);
ok('Nell is on the home reef\'s far edge', Math.hypot(np.x - 60, np.z + 84) < 58 && Math.hypot(np.x, np.z) > Math.hypot(60, 84));
ok('not at night', R.pickIncident({ ...base, hour: 22, rng: () => 0.99 }) === null);
ok('not before her day', R.pickIncident({ ...base, day: R.TUNE.firstDay - 1, rng: () => 0.99 }) === null);
ok('not when you are on top of her', R.pickIncident({ ...base, px: np.x, pz: np.z, rng: () => 0.99 }) === null);
ok('once Nell is saved, nothing without the chance roll', R.pickIncident({ ...base, saved: { nell: 1 }, rng: () => 0.99 }) === null);
const far = { ...base, saved: { nell: 1 }, px: 0, pz: 0 };
const all = (ctx) => { const seen = new Set(); for (let i = 0; i < 400; i++) { let k = 0; const seq = [0, i / 400]; const r = R.pickIncident({ ...ctx, rng: () => seq[Math.min(k++, 1)] }); if (r) seen.add(r.ref); } return seen; };
let seen = all(far);
ok('calm weather: no boat whose draft needs a squall or a storm', !seen.has('hedra') && !seen.has('maud') && !seen.has('agnes') && seen.size > 0, [...seen].join(','));
seen = all({ ...far, wxAt: () => 'storm' });
ok('in a storm, Maud\'s Little Linnet can be put out', seen.has('maud'), [...seen].join(','));
seen = all({ ...far, tide: 0.3 });
ok('Ansel\'s Dunlin only on the ebb', !seen.has('ansel') && all({ ...far, tide: 0.7 }).has('ansel'));
const savedAll = Object.fromEntries(D.CREW.map((c) => [c.id, 1]));
seen = all({ ...far, saved: savedAll, wxAt: () => 'storm', tide: 0.7 });
ok('rescued crew are never put out again', [...seen].every((id) => !D.CREW.some((c) => c.id === id)) && seen.size > 0, [...seen].join(','));
seen = all({ ...far, saved: savedAll, ships: Object.fromEntries(D.SHIPS.map((s) => [s.id, 1])), day: 3 });
ok('ships helped lately are not put out (cooldown)', seen.size === 0, [...seen].join(','));
seen = all({ ...far, saved: savedAll, ships: Object.fromEntries(D.SHIPS.map((s) => [s.id, 1])), day: 1 + R.TUNE.shipCooldownDays });
ok('after the cooldown they can be', seen.size > 0);
ok('a crew member whose boat went down waits crewRetryDays', !all({ ...far, fail: { bram: 5 }, day: 6 }).has('bram') && all({ ...far, fail: { bram: 5 }, day: 5 + R.TUNE.crewRetryDays }).has('bram'));
ok('Nell after a failure waits too', R.pickIncident({ ...base, fail: { nell: 1 }, rng: () => 0.99 }) === null);
let distOk = true;
for (let i = 0; i < 200; i++) { const r = R.pickIncident({ ...far, wxAt: () => 'squall', day: 2 + i, hour: i % 24 }); if (r) { const d = Math.hypot(r.site.x, r.site.z); if (d < R.TUNE.minSpawnDist || d > R.TUNE.maxSpawnDist) distOk = false; } }
ok('every boat put out is between minSpawnDist and maxSpawnDist', distOk);
ok('the same hour gives the same pick (seeded)', JSON.stringify(R.pickIncident({ ...far, day: 7, hour: 13 })) === JSON.stringify(R.pickIncident({ ...far, day: 7, hour: 13 })));
const inf = R.incidentInfo('ship', 'greyjar');
ok('incidentInfo: a ship has the draft\'s text and its help', inf.name && inf.thanks && inf.help && inf.help.length > 0, JSON.stringify(inf).slice(0, 120));

// ───────── the roster ─────────
const mkState = () => { const ev = {}; return { g: { day: 3 }, on: (k, f) => (ev[k] ||= []).push(f), emit: (k, ...a) => (ev[k] || []).forEach((f) => f(...a)), _ev: ev }; };
const S = mkState(), RO = getRoster(S);
ok('one roster per state', getRoster(S) === RO && getRoster(mkState()) !== RO);
const changes = []; const un = RO.onChange((k, m) => changes.push(k + ':' + (m ? m.id : '')));
const nell = RO.add({ id: 'nell', name: 'Nell', source: 'rescue' });
ok('add: a rescued member, aboard, joined today', nell && nell.status === 'crew' && nell.source === 'rescue' && nell.joinedDay === 3);
ok('add: a taken id is refused', RO.add({ id: 'nell', name: 'Other', source: 'hired' }) === null);
ok('add: a bad id is refused', RO.add({ id: 'Bad Id!', name: 'X', source: 'hired' }) === null);
RO.add({ id: 'h1', name: 'Hand', source: 'hired', wage: { perDay: 5 }, data: { from: 'travel' } });
ok('add: a hired hand keeps wage and data', RO.get('h1').source === 'hired' && RO.get('h1').wage.perDay === 5 && RO.get('h1').data.from === 'travel');
ok('assign: the lookout', RO.assign('nell', 'look').ok && RO.at('look').id === 'nell');
ok('assign: one member a station (the other is stood down)', RO.assign('h1', 'look').ok && RO.at('look').id === 'h1' && RO.get('nell').station === null);
ok('assign: not a station', !RO.assign('nell', 'galley').ok);
ok('assign: nobody by that id', !RO.assign('zed', 'helm').ok);
RO.assign('nell', 'helm'); RO.setStatus('nell', 'villager');
ok('setStatus: leaving the boat frees the station', RO.get('nell').status === 'villager' && RO.at('helm') === null);
ok('assign: a villager cannot take a station', !RO.assign('nell', 'helm').ok);
ok('aboard / villagers', RO.aboard().map((m) => m.id).join() === 'h1' && RO.villagers().map((m) => m.id).join() === 'nell');
RO.setJob('nell', 'landingkeeper'); RO.setHome('nell', 'hut');
ok('setJob / setHome', RO.get('nell').job === 'landingkeeper' && RO.get('nell').home === 'hut');
ok('remove', RO.remove('h1') && !RO.has('h1') && !RO.remove('h1'));
ok('onChange hears every change; unsubscribe works', changes.includes('add:nell') && changes.includes('station:nell') && changes.includes('status:nell') && changes.includes('remove:h1'));
un(); RO.setJob('nell', 'gardener'); ok('after unsubscribe, nothing', !changes.includes('job:nell') || changes.filter((c) => c === 'job:nell').length === 1);
ok('saved shape in g.roster', S.g.roster.v === 1 && S.g.roster.m[0].id === 'nell' && S.g.roster.m[0].st === 'villager' && S.g.roster.m[0].job === 'gardener');
const raw = JSON.parse(JSON.stringify(S.g));
S.g = { day: 9, roster: raw.roster }; S.emit('load');
ok('load: a new g is read', RO.get('nell')?.status === 'villager' && RO.list().length === 1);
S.g = { day: 1 }; ok('a save without a roster loads empty', RO.list().length === 0 && S.g.roster.m.length === 0);
const cl = cleanRoster({ m: [{ id: 'a', name: 'A', st: 'crew', stn: 'helm' }, { id: 'a', name: 'A2' }, { id: 'b', name: 'B', st: 'crew', stn: 'helm' }, { id: 'c', name: 'C', st: 'villager', stn: 'look' }, { id: '!', name: 'X' }, null, { id: 'd' }, { id: 'e', name: 'E', data: { big: 'x'.repeat(2000) } }] });
ok('cleanRoster: duplicates, doubled stations, stations off the boat, bad entries and big data dropped',
  cl.m.map((m) => m.id).join() === 'a,b,c,e' && cl.m[0].stn === 'helm' && cl.m[1].stn === null && cl.m[2].stn === null && cl.m[3].data === undefined, JSON.stringify(cl.m));
ok('cleanRoster: junk gives an empty roster', cleanRoster('junk').m.length === 0 && cleanRoster(null).v === 1);

// ───────── quest steps ─────────
const where = (st) => (id) => st[id] || null;
const DOCK = { x: 0.5, z: -37 }, FIRE = { x: -25, z: -20 };   // world.dock and world.fire stand-ins (villagers.js reads them from world)
const at = (id) => { const P = V.PLACES[id]; return P.dock ? { ...P, ...DOCK } : P.fire ? { ...P, ...FIRE } : P; };
const inP = (id, x, z) => { const P = V.PLACES[id] && at(id); return P ? Math.hypot(x - P.x, z - P.z) < P.r : false; };
let q = { s: 0, p: 0 };
const H = V.QUESTS.hedra;
ok('a wrong person does nothing', V.advance(q, H, { k: 'town', who: 'piran' }, where({}), inP).length === 0 && q.s === 0);
let done = V.advance(q, H, { k: 'town', who: 'jory' }, where({}), inP);
ok('the right townsperson completes step 1', done.length === 1 && done[0].stepDone && q.s === 1 && q.p === 0);
ok('a "key" talk needs them to live on the Key', V.advance(q, H, { k: 'crew', who: 'cadan', onKey: true }, where({ cadan: 'crew' }), inP).length === 0);
ok('...and you there with them', V.advance(q, H, { k: 'crew', who: 'cadan', onKey: false }, where({ cadan: 'villager' }), inP).length === 0);
ok('with both, step 2 is done', V.advance(q, H, { k: 'crew', who: 'cadan', onKey: true }, where({ cadan: 'villager' }), inP).length === 1 && q.s === 2);
done = V.advance(q, H, { k: 'town', who: 'elowen' }, where({}), inP);
ok('a two-part step: one part per action', done.length === 1 && !done[0].stepDone && q.s === 2 && q.p === 1);
V.advance(q, H, { k: 'crew', who: 'hedra', onKey: true }, where({ hedra: 'villager' }), inP);
ok('the story is finished after 3 steps, and stays finished', q.s === 3 && V.advance(q, H, { k: 'town', who: 'jory' }, where({}), inP).length === 0);
// visits and catches
const nellQ = V.QUESTS.nell, dock = at('keyDock'), gq = V.PLACES.gullQuay;
q = { s: 1, p: 0 };
const tick = (x, z, o = {}) => ({ k: 'tick', x, z, mode: 'walk', hour: 10, tide: 0.2, anchored: false, depth: 0, bag: [], ...o });
ok('a visit "with" someone needs them along', V.advance(q, nellQ, tick(dock.x, dock.z), where({}), inP).length === 0);
ok('a visit on the flood fails on the ebb', V.advance(q, nellQ, tick(dock.x, dock.z, { tide: 0.7 }), where({ nell: 'villager' }), inP).length === 0);
ok('...and holds on the flood (a villager counts on the Key)', V.advance(q, nellQ, tick(dock.x, dock.z), where({ nell: 'villager' }), inP).length === 1 && q.p === 1);
q = { s: 2, p: 0 };
ok('"helm" visits need you at the helm', V.advance(q, nellQ, tick(gq.x, gq.z), where({}), inP).length === 0);
done = V.advance(q, nellQ, tick(gq.x, gq.z, { mode: 'helm' }), where({}), inP);
ok('a tick can do one place part, then waits for the next place', done.length === 1 && q.p === 1);
const an = V.QUESTS.ansel, mg = V.PLACES.mangrove;
q = { s: 0, p: 0 };
ok('a catch at a place, with the crew member aboard', V.advance(q, an, { k: 'catch', sp: 'stripedmullet', kg: 1, x: mg.x, z: mg.z }, where({ ansel: 'crew' }), inP).length === 1 && q.s === 1);
q = { s: 0, p: 0 };
ok('not without them', V.advance(q, an, { k: 'catch', sp: 'stripedmullet', kg: 1, x: mg.x, z: mg.z }, where({ ansel: 'villager' }), inP).length === 0);
ok('not somewhere else', V.advance(q, an, { k: 'catch', sp: 'stripedmullet', kg: 1, x: mg.x + 5000, z: mg.z }, where({ ansel: 'crew' }), inP).length === 0);
q = { s: 1, p: 0 }; const sh = V.PLACES.keyShallows;
ok('anchor in shallow water', V.advance(q, an, tick(sh.x, sh.z, { mode: 'helm', anchored: true, depth: 9 }), where({ ansel: 'crew' }), inP).length === 0
  && V.advance(q, an, tick(sh.x, sh.z, { mode: 'helm', anchored: true, depth: 4 }), where({ ansel: 'crew' }), inP).length === 1);
const dz = V.FAVOURS.demelza; q = { s: 0, p: 0 };
const favSteps = [dz];
ok('a favour: a small mackerel, not a big one', V.advance(q, favSteps, { k: 'catch', sp: 'atlmackerel', kg: 2 }, where({}), inP).length === 0
  && V.advance(q, favSteps, { k: 'catch', sp: 'atlmackerel', kg: 0.4 }, where({}), inP).length === 1);
q = { s: 0, p: 0 };
ok('a favour: a beach find in the bag', V.advance(q, [V.FAVOURS.elowen], tick(0, 0, { bag: ['Glass stopper'] }), where({}), inP).length === 1);
const fq = V.QUESTS.agnes[2][0];
ok('fetch: the right item at the right place', V.partDone(fq, { k: 'fetch', at: fq.at, what: fq.what }, where({}), inP) && !V.partDone(fq, { k: 'fetch', at: 'office', what: fq.what }, where({}), inP));
const iw = V.QUESTS.iwan[2][0], cy = V.PLACES.cays;
ok('a visit at dusk only', !V.partDone(iw, tick(cy.x, cy.z, { hour: 12 }), where({ iwan: 'crew' }), inP) && V.partDone(iw, tick(cy.x, cy.z, { hour: 19 }), where({ iwan: 'crew' }), inP));
ok('every quest part has a plain-words hint', Object.values(V.QUESTS).flat(2).concat(Object.values(V.FAVOURS).flat()).every((p) => /^[A-Z].*\.$/.test(V.partHint(p))));

// ───────── lines ─────────
const c = D.CREW.find((o) => o.id === 'nell');
ok('villager: homecoming first, then a rescued animal, storm, rain', V.villagerLine(c, { hour: 10, homecoming: true, storm: true }) === c.key.homecoming
  && V.villagerLine(c, { hour: 10, animal: true, storm: true }) === c.key.animal && V.villagerLine(c, { hour: 10, storm: true, rain: true }) === c.key.storm && V.villagerLine(c, { hour: 10, rain: true }) === c.key.rain);
ok('villager: morning, evening and the campfire', V.villagerLine(c, { hour: 8, n: 0 }) === c.key.morning && V.villagerLine(c, { hour: 19, n: 0 }) === c.key.evening && V.villagerLine(c, { hour: 19, atFire: true }) === c.key.campfire);
const J = D.JOBS.find((j) => j.id !== V.ownJob(c));
ok('villager on another job: that job\'s lines', V.villagerLine(c, { hour: 8, n: 0, job: J.id }) === J.morning && V.villagerLine(c, { hour: 10, rain: true, job: J.id }) === J.rain);
ok('villager: the person they are closest to, when they live there too', V.villagerLine(c, { hour: 14, n: 2, closestHere: true }) === c.key.closest);
ok('villager jobs: own job or one of the eight', V.jobsFor(c).length === 9 || V.jobsFor(c).length === 8);
ok('the day: inside at night, work by day, the fire in the evening, home in a storm',
  V.dayPlan(2) === 'inside' && V.dayPlan(23) === 'inside' && V.dayPlan(10) === 'work' && V.dayPlan(19) === 'fire' && V.dayPlan(10, true) === 'home' && V.dayPlan(12.3) === 'fire');
ok('station: their own At work line at their own station', D.CREW.every((o) => !V.roleStation(o) || V.stationLine(o, V.roleStation(o)) === o.atWork));
ok('station: otherwise their personality\'s', V.stationLine(c, 'sails') === D.PERSONALITIES.find((p) => p.id === V.PERSONALITY.nell).sails || V.roleStation(c) === 'sails');
const T = D.TOWNSFOLK.find((t) => t.id === 'morwenna');
ok('townsfolk: a stranger first', V.townsfolkLine(T, { n: 0 }, { hour: 10 }).line === T.stranger);
ok('townsfolk: a milestone line once', V.townsfolkLine(T, { n: 3, said: {} }, { hour: 10, ms: { rescue: 1 } }).said === 'rescue' && V.townsfolkLine(T, { n: 3, said: { rescue: 1 } }, { hour: 10, ms: { rescue: 1 } }).said === undefined);
ok('townsfolk: storm and rain', V.townsfolkLine(T, { n: 2 }, { storm: true }).line === T.storm && V.townsfolkLine(T, { n: 2 }, { rain: true }).line === T.rain);
ok('townsfolk: thanks after a favour', V.townsfolkLine(T, { n: 2 }, { favourDone: true }).line === T.thanks);
ok('townsfolk: stranger, regular, friend', V.friendLevel(0) === 'stranger' && V.friendLevel(V.TUNE.friend.regular) === 'regular' && V.friendLevel(V.TUNE.friend.friend) === 'friend'
  && V.townsfolkLine(T, { n: 2, f: 99 }, { hour: 10 }).line === T.friend);
ok('townsfolk: a regular is asked a favour', V.townsfolkLine(T, { n: 3, f: V.TUNE.friend.regular }, { hour: 10, favourState: 0 }).ask === true && !V.townsfolkLine(T, { n: 3, f: 0 }, { hour: 10 }).ask);
ok('townsfolk: gossip from the draft', T.gossip.includes(V.townsfolkLine(T, { n: 1, gi: 2 }, { hour: 10 }).line));

// ───────── save and load ─────────
const rs = R.cleanRescueSave({ inc: { ref: 'maud', x: 1, z: 2, step: 9, towing: true }, saved: { nell: 1, nobody: 2, bram: 'x' }, ships: { greyjar: 4 }, fail: { maud: 3 }, lastCheck: 50, n: 2 });
ok('cleanRescueSave keeps good fields and drops bad ones', rs.inc.ref === 'maud' && rs.inc.step === 3 && rs.inc.towing === false && rs.inc.sink === R.TUNE.sinkSeconds
  && JSON.stringify(rs.saved) === '{"nell":1}' && rs.ships.greyjar === 4 && rs.fail.maud === 3 && rs.lastCheck === 50 && rs.n === 2);
ok('cleanRescueSave: junk is a fresh save', JSON.stringify(R.cleanRescueSave('junk')) === JSON.stringify({ v: 1, inc: null, saved: {}, ships: {}, fail: {}, lastCheck: -1, n: 0 }));
ok('cleanRescueSave: an incident for nobody is dropped', R.cleanRescueSave({ inc: { ref: 'zed', x: 0, z: 0 } }).inc === null);
const vs = V.cleanVillageSave({ q: { nell: { s: 9, p: -1 }, zed: { s: 1 } }, fav: { piran: { st: 5, p: 1 } }, folk: { jory: { n: 3, f: 2, said: { rescue: 1 } } }, ms: { rescue: 1, junk: 2 }, hc: ['nell', 'zed'], talks: { nell: 4 }, away: 'x' });
ok('cleanVillageSave keeps good fields and drops bad ones', vs.q.nell.s === 3 && vs.q.nell.p === 0 && !vs.q.zed && vs.fav.piran.st === 2 && vs.folk.jory.n === 3 && vs.folk.jory.said.rescue === 1
  && JSON.stringify(vs.ms) === '{"rescue":1}' && vs.hc.join() === 'nell' && vs.talks.nell === 4 && vs.away === null && vs.boats === -1);
const round = V.cleanVillageSave(JSON.parse(JSON.stringify(vs)));
ok('cleanVillageSave round-trips', JSON.stringify(round) === JSON.stringify(vs));
ok('cleanVillageSave: junk is a fresh save', V.cleanVillageSave(null).v === 1 && Object.keys(V.cleanVillageSave(null).q).length === 0);

console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
