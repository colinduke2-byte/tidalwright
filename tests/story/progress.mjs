// Node tests (agent story, Phase 7): the found story from the chart room to the Long Gate, and the side quests.
//   node tests/story/progress.mjs        (no browser; prints PASS / FAIL rows and exits 1 on a failure)
// Story: every piece can be found once what it needs is true and not before, every step to the ending is reachable from a
// new game in order, the fire cannot be lit without the flask, the light, the dark and the spring low water, the gate rises
// at the first dawn after the fire, the closing page replaces the old one, the save survives JSON, the words are the draft's.
// Quests: every quest walks from its offer through both choices to its reward with the events the game sends.
import fs from 'node:fs';
const ROOT = new URL('../../', import.meta.url);
const S = await import('../../story.js');
const Qm = await import('../../quests.js');
const { tideHeight } = await import('../../tides.js');
let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };

function newState(hour = 12) {
  const listeners = new Map();
  const st = { g: { found: {}, day: 1, time: hour / 24 * 1200, money: 0, bag: [], hold: [] },
    hour() { return this.g.time / 1200 * 24; }, isNight() { const h = this.hour(); return h < 5.5 || h > 20; },
    on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); }, emit(ev, ...a) { for (const f of listeners.get(ev) || []) f(...a); },
    save() {}, addMoney(n) { this.g.money += n; } };
  return st;
}

// ───────── the words: every Phase 7 text is the checked draft's, letter for letter (except the two edits in the report)
{
  const draft = fs.readFileSync(new URL('docs/drafts/phase7-found-story.md', ROOT), 'utf8').replace(/\s+/g, ' ');
  const edited = { c11: 'Tavari carving on the sill at the head of the Tide Stair', c12: 'Bring oil to the sill when the step is dry.' };
  const off = [];
  for (const f of S.P7_FINDS) {
    if (!draft.includes(f.title)) off.push(f.id + ' title');
    if (f.what !== edited[f.id] && !draft.includes(f.what)) off.push(f.id + ' what');
    const t = f.id === 'c12' ? f.text.replace(edited.c12, 'Bring oil to the lowest landing when the step is dry.') : f.text;
    if (!draft.includes(t)) off.push(f.id + ' text');
  }
  for (const r of S.P7_RUMOURS) if (!draft.includes(r.text)) off.push(r.id);
  for (const p of S.ENDING.text) for (const sen of p.split('. ')) if (!draft.includes(sen.replace(/\.$/, ''))) off.push('ending: ' + sen.slice(0, 30));
  ok('the found story\'s words are the draft\'s (13 pieces, 6 rumours, the closing page)', off.length === 0 && S.P7_FINDS.length === 13 && S.P7_RUMOURS.length === 6, off.join(', '));
  ok('every piece is 30 to 90 words and has a drawing', S.P7_FINDS.every((f) => { const n = f.text.split(/\s+/).length; return n >= 30 && n <= 90 && f.draw; }));
}

// ───────── the rules of the fire
{
  const W = S.nextFireWindow(0, 40);
  ok('a dry sill after dark comes round within the first weeks', W != null && W < 30 * 24, S.windowText(W));
  ok('in that window: after dark and the tide below the sill', S.isNightAt(W) && tideHeight(W) < S.P7.sillBare, { W, h: tideHeight(W) });
  let n = 0; for (let T = 0; T < 60 * 24; T += 1 / 6) if (S.isNightAt(T) && S.sillBare(T)) { n++; T += 12; }
  ok('the window comes again and again (at least 6 nights in 60 days)', n >= 6, n);
  const base = { flask: true, lit: true, T: W, done: false };
  ok('fire: no flask, no fire', /flask/.test(S.fireBlocker({ ...base, flask: false })));
  ok('fire: the light dark, no fire', /light is dark/.test(S.fireBlocker({ ...base, lit: false })));
  const day = Math.floor(W / 24) * 24 + 12;
  ok('fire: by day, no fire', /after dark/.test(S.fireBlocker({ ...base, T: day })));
  let wet = W; while (S.sillBare(wet) || !S.isNightAt(wet)) wet += 0.25;
  ok('fire: sill under water, no fire', /under water/.test(S.fireBlocker({ ...base, T: wet })), wet);
  ok('fire: everything right, it lights', S.fireBlocker(base) === '');
  ok('the gate rises at the first dawn after', S.dawnAfter(22.5) === 29.5 && S.dawnAfter(2) === 5.5 && S.dawnAfter(5.5) === 29.5);
}

// ───────── the story, step by step from a new game
{
  const st = newState(), story = S.createStory({ state: st }), p = story.p7;
  ok('a new game: nothing read, no flask, gate shut, no ending', p.count()[0] === 0 && !p.hasFlask && !p.gateOpen && !p.ending);
  ok('the submarine page waits for the chart room', !p.available('c05') && p.read('c05') === null);
  ok('the tablet inside the gate waits for the gate', !p.available('c13') && p.read('c13') === null);
  ok('the journal says nothing of the found story yet', !/Hale's chart room|Long Gate|Tavaren/.test(story.journalHTML()));
  const r1 = p.read('c01');
  ok('Act 3: the first chart room carving (the chart room toast)', r1.first && r1.chart && p.groupKnown('chart'));
  ok('Act 3: the submarine page can now be found', p.available('c05'));
  for (const id of ['c02', 'c03', 'c04', 'c05', 'c06', 'c07']) ok(`Act 3: ${id} is read`, p.read(id).first);
  ok('the knot line puts the gate on the map as a rumour', p.rumours().has('gate'));
  ok('the journal names what was found, not the gate', /Hale's chart room/.test(story.journalHTML()) && !/The Long Gate</.test(story.journalHTML()));
  for (const id of ['c08', 'c09', 'c10', 'c11', 'c12']) ok(`Act 4: ${id} is read`, p.read(id).first);
  ok('Act 4: Ada\'s flask is taken once', p.takeFlask() && !p.takeFlask() && p.hasFlask);
  const T0 = 0, W = p.nextWindow(T0);
  ok('the journal gives the next window from the tide tables once the sill is read', /tide tables give the next spring low water/.test(story.journalHTML()));
  ok('Act 4: the fire is lit in the window', p.fireBlocker({ T: W, lit: true }) === '' && p.lightFire(W) && p.fireAt === W);
  ok('the fire is lit once', p.fireBlocker({ T: W, lit: true }) !== '' && !p.lightFire(W + 0.1));
  ok('no gate before dawn', p.tick(W + 0.05) === null && !p.gateOpen);
  ok('Act 5: the gate rises at dawn', p.tick(S.dawnAfter(W) + 0.01) === 'gate' && p.gateOpen && p.tick(S.dawnAfter(W) + 1) === null);
  ok('the tablet can now be found', p.available('c13'));
  ok('passing beneath the gate is noted once', p.enterGate() && !p.enterGate());
  const m0 = st.g.money, rE = p.read('c13');
  ok('the ending: the last tablet read', rE.first && rE.ending && p.ending && st.g.money === m0 + S.P7.reward, { money: st.g.money - m0 });
  const html = story.journalHTML();
  ok('the closing page replaces the old one', html.includes(S.ENDING.text[0].slice(0, 40)) && !html.includes('No one knows where they landed'));
  ok('free play goes on: reading again pays nothing more', !p.read('c13').ending && st.g.money === m0 + S.P7.reward);
  // save and load
  const st2 = newState(); st2.g = JSON.parse(JSON.stringify(st.g)); const p2 = S.createStory({ state: st2 }).p7;
  ok('the whole story survives a save and load', p2.ending && p2.gateOpen && p2.hasFlask && p2.count()[0] === 13);
  const st3 = newState(); st3.g.tavaren = 'junk'; const p3 = S.createStory({ state: st3 }).p7;
  ok('a broken record loads as a new one', !p3.hasFlask && !p3.gateOpen && p3.data().heard && typeof p3.data().heard === 'object');
  // the old epilogue is still there before the ending
  const st4 = newState(), s4 = S.createStory({ state: st4 });
  for (const f of S.FRAGMENTS.slice(0, 14)) s4.read(f.id); s4.read('f19'); s4.read('f20');
  ok('before the ending the old closing page still shows (Phase 4)', s4.epilogue && s4.journalHTML().includes('No one knows where they landed'));
  // rumours ashore
  ok('a rumour is heard once', s4.p7.hear('r15') && s4.p7.hear('r15') === null && s4.p7.heard('r15'));
}

// ───────── co-op: a guest stands at the host's sea, and its save keeps its own calendar
{
  const { seaDay, gameHours, seaHours } = await import('../../tides.js'), { sharedDay } = await import('../../net.js'), DAY = 1200;
  const bareH = S.nextFireWindow(0, 40), hostDay = Math.floor(bareH / 24) + 1, h = bareH % 24;
  let own = hostDay + 2; while (S.sillBare((own - 1) * 24 + h)) own++;                       // a day of the guest's own on which the table has the sill under water at that hour
  const mk = (day) => { const st = newState(h); st.g.day = day; st.g.time = h / 24 * DAY; const p = S.createStory({ state: st }).p7; p.takeFlask(); return { st, p }; };
  const hostOn = (day) => { const net = { mode: 'guest', hostPresence: () => ({ w: { clock: { day, time: h / 24 * DAY } } }) }; seaDay.of = (d, t) => sharedDay(net, d, t, DAY); };
  const before = seaDay.of;
  try {
    seaDay.of = null; const alone = mk(own);
    ok('alone on that day: the sill is under water', /under water/.test(alone.p.strike(true)) && !alone.p.fireAt);
    hostOn(hostDay); const g = mk(own);
    ok('a guest of a host whose sill is bare lights the fire', seaHours(g.st) !== gameHours(g.st) && g.p.strike(true) === '' && g.p.fireAt > 0);
    ok('and its save has the hour of its own calendar', g.p.fireAt === gameHours(g.st) && g.p.data().fire === g.p.fireAt, [g.p.fireAt, gameHours(g.st)]);
    ok('the gate rises at the first dawn of its own calendar', g.p.tick(g.p.fireAt + 0.05) === null && g.p.tick(S.dawnAfter(g.p.fireAt) + 0.01) === 'gate');
    const kept = JSON.parse(JSON.stringify(g.st.g)); seaDay.of = null; const back = newState(h); back.g = kept;
    ok('the save loads the same alone', (() => { const p = S.createStory({ state: back }).p7; return p.fireAt === g.p.fireAt && p.gateOpen; })());
    hostOn(own); const w = mk(hostDay);
    ok('and where the host\'s sill is under water it does not light, whatever the guest\'s own day says', /under water/.test(w.p.strike(true)) && !w.p.fireAt);
    // the journal: the host's next low water, told in the guest's own days
    const j = mk(own), story = S.createStory({ state: j.st }); for (const id of ['c08', 'c09', 'c10', 'c11']) story.p7.read(id);
    const line = () => (/after dark as ([^<]*?)\./.exec(story.journalHTML()) || [])[1];
    hostOn(hostDay); ok('the journal tells the host\'s next low water in the guest\'s own days', line() === S.windowText(S.nextFireWindow(seaHours(j.st)) + (own - hostDay) * 24), line());
    seaDay.of = null; ok('and alone it says what it always said', line() === S.windowText(S.nextFireWindow(gameHours(j.st))), line());
  } finally { seaDay.of = before; }
}

// ───────── the ending is reachable in any order inside each act (Act 3 and 4 pieces shuffled)
{
  let all = true;
  for (let seed = 1; seed <= 20; seed++) {
    const st = newState(), p = S.createStory({ state: st }).p7;
    let r = seed; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
    const ids = ['c01', 'c02', 'c03', 'c04', 'c05', 'c06', 'c07', 'c08', 'c09', 'c10', 'c11', 'c12'].sort(() => rnd() - 0.5);
    for (let pass = 0; pass < 2; pass++) for (const id of ids) p.read(id);   // c05 may come before the chart room: it is found on the second pass
    p.takeFlask(); const W = p.nextWindow(rnd() * 200); p.lightFire(W); p.tick(S.dawnAfter(W) + 0.1); p.read('c13');
    if (!p.ending || p.count()[0] !== 13) all = false;
  }
  ok('the ending is reached for 20 shuffled orders', all);
}

// ───────── quests
{
  const { QUESTS, WAITING, createQuests, advance, stepOf } = Qm;
  const draft = fs.readFileSync(new URL('docs/drafts/phase7-side-quests.md', ROOT), 'utf8');
  ok('36 quests load and none waits: the draft\'s 36', QUESTS.length === 36 && WAITING.length === 0 && new Set([...QUESTS.map((q) => q.n), ...WAITING.map((w) => w.n)]).size === 36);
  const off = [];
  for (const Q of QUESTS) { if (!draft.includes(`**${Q.n}. ${Q.title}`)) off.push(Q.id + ' title'); if (!draft.includes(Q.start)) off.push(Q.id + ' start'); for (const c of ['a', 'b']) if (!draft.includes(Q.close[c])) off.push(Q.id + ' close ' + c); }
  ok('the quests\' titles, opening and closing lines are the draft\'s', off.length === 0, off.join(', '));
  const I = { cliffs: { x: -1600, z: -3300 }, home: { x: 0, z: 0 }, atoll: { x: 1900, z: -1300 }, cays: { x: 4300, z: -300 }, mangrove: { x: 2300, z: 2500 } };
  // the events that finish each kind of step
  const evFor = (S, k) => S.k === 'catch' ? { type: 'catch', sp: S.sp, method: S.method || 'rod', x: 0, z: 0 }
    : S.k === 'release' ? { type: 'release', sp: S.sp, method: S.method } : S.k === 'photo' ? { type: 'photo', key: S.key, stars: 3 }
    : S.k === 'spot' ? { type: 'spot', bird: S.bird, t: k * 10 } : S.k === 'haul' ? { type: S.apart == null ? 'catch' : 'pot', sp: S.sp || 'bluecrab', method: 'trap', x: S.apart ? 40 : 2, z: 0 } : null;
  let walked = 0;
  const { WHEN } = await import('../../quests-more.js');   // the later 26 are played both ways in tests/quests/walk-node.mjs
  for (const Q of QUESTS.filter((q) => !WHEN[q.id])) for (const c of ['a', 'b']) {
    const st = newState(Q.night ? 22 : 12); st.g.money = 0;
    const pl = { position: { x: I[Q.island].x, y: 1, z: I[Q.island].z }, mode: 'walk' };
    const rowing = { out: false };
    const qs = createQuests({ state: st, player: pl, get: () => ({ rowing }) });
    ok(`${Q.id} is offered at its island`, qs.offers().includes(Q.id));
    const elsewhere = createQuests({ state: newState(), player: { position: { x: 7000, y: 0, z: 7000 }, mode: 'helm' } });
    if (c === 'a') ok(`${Q.id} is not offered far away`, !elsewhere.offers().includes(Q.id) && !elsewhere.take(Q.id).ok);
    qs.take(Q.id);
    let guard = 0;
    while (qs.active().length && guard++ < 30) {
      const rec = st.g.quests.a[Q.id], S0 = Q.steps[rec.s], S = stepOf(Q, rec);
      if (S0 && S0.k === 'choose') { qs.choose(Q.id, c); continue; }
      if (!S) { qs.update(1); continue; }
      if (S.k === 'at') { pl.mode = S.on === 'land' ? 'walk' : S.on === 'water' || S.on === 'swim' ? 'swim' : 'helm'; rowing.out = S.on === 'row'; qs.update(1); continue; }
      const ev = evFor(S, guard); if (!ev) break;
      if (S.night && !st.isNight()) break;
      qs.event(ev); qs.update(1);
    }
    const done = qs.done().find((d) => d.id === Q.id);
    ok(`${Q.id} choice ${c}: offer to reward`, !!done && done.choice === c && st.g.money === Q.coins && st.g.quests.keep.includes(Q.keep[c]), { guard, active: qs.active(), money: st.g.money });
    if (done) walked++;
  }
  ok('every quest, both endings (20 walks)', walked === 20);
  // the wrong thing does not count
  {
    const Q = QUESTS.find((q) => q.id === 'q12'), rec = { s: 2, c: 'b', n: 0 }, ctx = { pos: { x: 0, z: 0 }, mode: 'swim', night: false };
    ok('a photo of another animal does not count', advance(Q, rec, ctx, { type: 'photo', key: 'snapper', stars: 5 }) === null && rec.s === 2);
    ok('a one-star photo does not count', advance(Q, rec, ctx, { type: 'photo', key: 'peacockflounder', stars: 1 }) === null && rec.s === 2);
    const Q24 = QUESTS.find((q) => q.id === 'q24'), r24 = { s: 2, c: 'b', n: 0 };
    ok('a night quest\'s catch by day does not count', advance(Q24, r24, { ...ctx, night: false }, { type: 'catch', sp: 'frenchgrunt', method: 'rod' }) === null);
    const Q6 = QUESTS.find((q) => q.id === 'q06'), r6 = { s: 2, c: 'a', n: 0 }, far = { pos: { x: 6000, z: 6000 }, mode: 'swim' };
    advance(Q6, r6, far, { type: 'catch', sp: 'stripedmullet', method: 'rod' });
    ok('a rod-caught mullet is not a net cast', r6.s === 2 && !r6.n);
    advance(Q6, r6, far, { type: 'catch', sp: 'stripedmullet', method: 'net' }); const one = r6.s; advance(Q6, r6, far, { type: 'catch', sp: 'stripedmullet', method: 'net' });
    ok('two net-caught mullet are needed', one === 2 && r6.s === 3);
    const Q15 = QUESTS.find((q) => q.id === 'q15'), r15 = { s: 3, c: 'b', n: 0 };
    advance(Q15, r15, far, { type: 'spot', bird: 'pelican', t: 0 }); advance(Q15, r15, far, { type: 'spot', bird: 'pelican', t: 1 });
    ok('a count needs separate sightings', r15.n === 1);
  }
  const st = newState(), pl = { position: { x: 4300, y: 1, z: -300 }, mode: 'walk' }, qs = createQuests({ state: st, player: pl });
  for (const id of ['q22', 'q23', 'q24']) qs.take(id);
  pl.position = { x: -1600, y: 1, z: -3300 };
  ok('no more than three at once', !qs.take('q05').ok && /3 quests at once/.test(qs.take('q05').reason));
  const st2 = newState(); st2.g.quests = { a: { q99: { s: 0 }, q22: 'x' }, d: 5 }; const q2 = createQuests({ state: st2 });
  ok('a broken quest record loads clean', q2.active().length === 0 && q2.done().length === 0);
}

console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
