// Writes people-data.js from the checked drafts, so every line in the game is the drafts' text, letter for letter.
//   node tests/people/gen-data.mjs          (re-run after a draft changes; tests/people/node.mjs checks the file is current)
// Sources: docs/drafts/rescued-crew.md (the 12 crew), docs/drafts/phase6-people.md (ships in trouble, crew personalities,
// villager jobs), docs/drafts/phase6-townsfolk-crew.md (Gullhaven townsfolk, personal stories, life on Driftwood Key).
import fs from 'node:fs';
const ROOT = new URL('../../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, ROOT), 'utf8').replace(/\r/g, '');
const unq = (s) => s.trim().replace(/^["“]/, '').replace(/["”]$/, '');
const idOf = (s) => s.toLowerCase().replace(/[^a-z]+/g, '');

export function build() {
  // ---- rescued-crew.md
  const rc = read('docs/drafts/rescued-crew.md').split('## Checks')[0];
  const crew = [];
  for (const blk of rc.split(/^### /m).slice(1)) {
    const [head, ...rest] = blk.split('\n');
    const m = head.match(/^(\d+)\. (\w+), (\d+)/); if (!m) continue;
    const f = {}; for (const l of rest) { const k = l.match(/^- ([^:]+): (.*)$/); if (k) f[k[1]] = k[2]; }
    const [role, ...weak] = f['Aboard'].split('. ');
    crew.push({ id: idOf(m[2]), name: m[2], age: +m[3], rescue: f['Rescue'], role, aboard: weak.join('. '), keyJobDraft: f['Driftwood Key job'].replace(/\.$/, ''),
      backstory: f['Backstory'], onRescue: unq(f['On rescue']), atWork: unq(f['At work']), onIsland: unq(f['On the island']), request: f['Request'] });
  }
  // ---- phase6-people.md
  const pp = read('docs/drafts/phase6-people.md');
  const sec = (a, b) => pp.split(a)[1].split(b)[0];
  const ships = [];
  for (const blk of sec('## A. Ships in trouble', '## B.').split(/^\d+\. /m).slice(1)) {
    const m = blk.match(/^\*\*(.+?)\.\*\* (.*)/); const g = (k) => (blk.match(new RegExp('^\\s*' + k + ': (.*)$', 'm')) || [])[1];
    ships.push({ id: idOf(m[1].replace(/^The /, '')), name: m[1], trouble: m[2].trim(), arrival: g('On arrival'), help: g('Help'), thanks: unq(g('Thanks')) });
  }
  const personalities = [];
  for (const blk of sec('## B. Hired crew lines', '## C.').split(/^\d+\. /m).slice(1)) {
    const m = blk.match(/^\*\*(.+?)\*\* (.*)/); const g = (k) => unq((blk.match(new RegExp('^\\s*- ' + k + ': (.*)$', 'm')) || [])[1]);
    personalities.push({ id: idOf(m[1].replace(/^The /, '')), name: m[1], trait: m[2].trim(), helm: g('Helm'), sails: g('Sails'), look: g('Lookout'), bigCatch: g('Big catch') });
  }
  const jobs = [];
  for (const blk of sec('## C. Villagers on Driftwood Key', '## D.').split(/^\d+\. /m).slice(1)) {
    const m = blk.match(/^\*\*(.+?)\*\*: (.*)/); const g = (k) => unq((blk.match(new RegExp('^\\s*- ' + k + ': (.*)$', 'm')) || [])[1]);
    jobs.push({ id: idOf(m[1]), name: m[1], what: m[2].trim(), morning: g('Morning'), evening: g('Evening'), rain: g('Rain') });
  }
  // ---- phase6-townsfolk-crew.md
  const tc = read('docs/drafts/phase6-townsfolk-crew.md');
  const partA = tc.split('Part A. Gullhaven townsfolk')[1].split('Part B.')[0];
  const partB = tc.split('Part B. Rescued crew personal stories')[1].split('Part C.')[0];
  const partC = tc.split('Part C. Life on Driftwood Key')[1];
  const dash = (blk, k) => { const m = blk.match(new RegExp('^' + k + ' — (.*)$', 'm')); return m ? m[1].trim() : null; };
  const FOLK_ID = { Morwenna: 'morwenna', Elowen: 'elowen', Piran: 'piran', Jory: 'jory', Demelza: 'demelza', Kitto: 'lamp' };   // town.js FOLK ids
  const townsfolk = [];
  for (const blk of partA.split(/^\d+\. /m).slice(1)) {
    const name = blk.match(/^(\w+),/)[1];
    townsfolk.push({ id: FOLK_ID[name], name, personality: dash(blk, 'Personality'),
      morning: unq(dash(blk, 'Morning')), evening: unq(dash(blk, 'Evening')), rain: unq(dash(blk, 'Rain')), storm: unq(dash(blk, 'Storm')),
      gossip: [...blk.matchAll(/^\* (.*)$/gm)].map((m) => unq(m[1])),
      bigFish: unq(dash(blk, 'First big fish')), firstRescue: unq(dash(blk, 'First rescue at sea')), newBoat: unq(dash(blk, 'New boat')),
      lightRelit: unq(dash(blk, 'Lantern Cays light relit')), firstVillager: unq(dash(blk, 'First villager on Driftwood Key')),
      stranger: unq(dash(blk, 'Stranger')), regular: unq(dash(blk, 'Regular')), friend: unq(dash(blk, 'Friend')),
      favour: dash(blk, 'Favour'), thanks: unq(dash(blk, 'Thanks')) });
  }
  const stories = {};
  for (const blk of partB.split(/^\d+\. /m).slice(1)) {
    const m = blk.match(/^(\w+), \d+ — (.*)$/m); const who = m[1];
    const steps = [];
    for (const k of ['First step', 'Second step', 'Third step']) {
      const t = dash(blk, k), after = blk.split(k + ' — ' + t)[1], line = after.match(new RegExp('^' + who + ' — (.*)$', 'm'))[1];
      steps.push({ text: t, line: unq(line) });
    }
    stories[idOf(who)] = { title: m[2].trim(), steps, reward: dash(blk, 'Reward'), closing: unq(dash(blk, 'Closing line')) };
  }
  const keyLife = {};
  for (const blk of partC.split(/^\d+\. /m).slice(1)) {
    const who = blk.match(/^(\w+)/)[1], job = dash(blk, 'Job'), cl = blk.match(/^Closest to (\w+) — (.*)$/m);
    keyLife[idOf(who)] = { job: job.split('. ')[0], jobWhy: job.split('. ').slice(1).join('. '), morning: unq(dash(blk, 'Morning')), evening: unq(dash(blk, 'Evening')),
      rain: unq(dash(blk, 'Rain')), storm: unq(dash(blk, 'Storm')), homecoming: unq(dash(blk, 'Homecoming')), animal: unq(dash(blk, 'Rescued animal')),
      campfire: unq(dash(blk, 'Campfire')), closestTo: idOf(cl[1]), closest: unq(cl[2]) };
  }
  for (const c of crew) { c.story = stories[c.id]; c.key = keyLife[c.id]; }
  return { crew, ships, personalities, jobs, townsfolk };
}

export function source() {
  const d = build();
  const j = (v) => JSON.stringify(v, null, 1).replace(/\n\s*/g, ' ');
  let s = '// Tidewright Phase 6 people: the checked text of the drafts, written by tests/people/gen-data.mjs. Do not edit by hand:\n'
    + '// change the draft and run the generator again (tests/people/node.mjs fails while this file is out of date).\n'
    + '//   CREW           the 12 rescued crew (docs/drafts/rescued-crew.md), each with .story (3-step personal quest) and .key (life on\n'
    + '//                  Driftwood Key) from docs/drafts/phase6-townsfolk-crew.md parts B and C\n'
    + '//   SHIPS          8 ships in trouble (docs/drafts/phase6-people.md A)\n'
    + '//   PERSONALITIES  6 crew personalities and their station lines (phase6-people.md B)\n'
    + '//   JOBS           8 villager jobs and their lines (phase6-people.md C)\n'
    + '//   TOWNSFOLK      6 Gullhaven townsfolk (phase6-townsfolk-crew.md A); id is the town.js FOLK id (Kitto is \'lamp\')\n';
  for (const [k, v] of [['CREW', d.crew], ['SHIPS', d.ships], ['PERSONALITIES', d.personalities], ['JOBS', d.jobs], ['TOWNSFOLK', d.townsfolk]]) {
    s += `export const ${k} = [\n` + v.map((o) => '  ' + j(o) + ',\n').join('') + '];\n';
  }
  return s;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.writeFileSync(new URL('people-data.js', ROOT), source());
  const d = build();
  console.log(`people-data.js: ${d.crew.length} crew, ${d.ships.length} ships, ${d.personalities.length} personalities, ${d.jobs.length} jobs, ${d.townsfolk.length} townsfolk`);
}
