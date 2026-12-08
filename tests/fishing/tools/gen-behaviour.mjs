// Dev tool: turns docs/drafts/fishing-behaviour-1..3.md into the BEHAVIOUR rows of fight.js (keyword rules, then hand overrides).
import fs from 'fs';
import { parse } from './parse-drafts.mjs';
const ids = JSON.parse(fs.readFileSync(process.env.IDS ?? 'ids.json', 'utf8'));   // { species name: id }, from species/index.js
const D = parse();
const has = (s, re) => re.test(s);
const rows = [];
for (const e of D.values()) {
  if (!e['The fight']) continue;
  const id = ids[e.name]; if (!id) throw new Error('no id ' + e.name);
  const m = (e.Method ?? e.Catchable).toLowerCase(), rel = (e.Release ?? '').toLowerCase();
  const bite = e['Takes the bait'], bl = bite.toLowerCase(), fight = e['The fight'], fl = fight.toLowerCase(), land = e.Landing, ll = land.toLowerCase();
  // ---- methods
  let via = '';
  if (m.includes('rod')) via += 'r';
  if (m.includes('hand net')) via += 'h';
  if (m.includes('cast net')) via += 'c';
  if (m.includes('spear')) via += 's';
  let flags = '';
  if (m.includes('incidental')) flags += 'i';
  // ---- rule
  let rule = 'keep';
  if (rel.startsWith('release only')) rule = 'release';
  else if (rel.startsWith('aquarium when netted')) rule = 'release';
  else if (rel.startsWith('aquarium')) rule = 'aquarium';
  // ---- bite style
  let bs = 'take';
  if (has(bl, /bill before/)) bs = 'bill';
  else if (has(bl, /tentacles|with its arms/)) bs = 'grab';
  else if (has(bl, /slash|slices? across|turn away before|sweep its tail|bites clean/)) bs = 'slash';
  else if (has(bl, /pecks?|picks at|nibbles?|nips?|taps?\b|small taps|removing pieces/)) bs = 'peck';
  else if (has(bl, /mouths|works a|may hold it|holds? it against|before moving|before drawing/)) bs = 'mouth';
  else if (has(bl, /moves? (off|away|steadily away)|turns away|swims off|rolls away|takes off|draws? (it )?back|pulls it into|draws it into|turns towards deeper|moves away as/)) bs = 'run';
  else if (has(bl, /engulf|gulps|sucks|swallow|wide-mouthed/)) bs = 'gulp';
  else if (has(bl, /hits?|slams|strikes?|hard|rush|lunges|grabs|snaps|seizes|darts (out|from)|springs|overtakes|pursues|accelerates/)) bs = 'hit';
  else if (has(bl, /pulls down|bears down|firm (knock|bite)|settles over|covers/)) bs = 'pull';
  // ---- fight numbers
  const dur = has(fl, /very long fight/) ? 1.8 : has(fl, /long(, low)? fight/) ? 1.3 : has(fl, /prolonged/) ? 1.8 : has(fl, /steady(, heavy)? (fight|pull)/) ? 0.85 : has(fl, /short (active )?(fight|struggle)|encounter is short/) ? 0.5 : 0.7;
  let run = 0.8;
  if (has(fl, /very fast first run|strips line|tears (off|away)|long,? (fast )?first run|bolts across/)) run = 1.5;
  else if (has(fl, /fast (first |opening )?run|runs hard|runs fast|runs sharply|strong (first )?run|powerful first run|hard run|strong sweeping run|heavy first run|shoots for|makes a long first run|rushes|broad first run|long first run|quick first run|strong low run|fast, shallow run|hard at first/)) run = 1.2;
  else if (has(fl, /dead weight|heavy pull|leans|feels heavy|low, heavy|holds (on|like)|presses|clamps|braces|slow run|faint pull|like a small weight/)) run = 0.55;
  else if (has(fl, /darts?|sideways run|quick|short bursts?|flutters?|skitters/)) run = 0.75;
  let jump = 0;
  if (has(fl, /leap repeatedly|often jumps|further jumps|more jumps/)) jump = 0.85;
  else if (has(fl, /can leap|may leap|can jump|may jump|leap clear|leaps? or roll|break(ing)? (the surface|clear)|possible jumps|occasional jumps|may splash clear/)) jump = 0.4;
  else if (has(fl, /splash|skim|few jumps/)) jump = 0.12;
  let shake = 0.25;
  if (has(fl, /head-shakes?|shakes? (its|of the) head|shaking its head|shakes hard|heavy shakes/)) shake = 1;
  else if (has(fl, /shakes?|twists?|beats|tailbeats/)) shake = 0.6;
  let sound = 0;
  if (has(fl, /sounds hard|sound well|sounds and/)) sound = 1;
  else if (has(fl, /may then sound|may sound|then sounds|pulls down (beneath|into open)|below the boat|deeper water|jets down|turn down|turns? down/)) sound = 0.6;
  const COV = /(wreck|kelp|reef|rock|ledge|hole|cave|coral|cover|piling|roots|crevice|weed|grass|structure|shelter|timber|oysters|boulder|mooring|fan|channel|bottom)/;
  let cover = 0;
  const neg = has(fl, /no (usual|regular) (run|drive|move|dash|route)|little (movement|pull|interest) (towards|in) cover|usually clear of cover|no cover to reach|not? jumps or a (run|drive)|without jumping or a (drive|run)|rather than a (dive|drive)|no usual/);
  if (has(fl, /(dives?|drives?|turns back|shoots|pulls hard) (straight |back |hard )*(for|into|towards) [a-z ,]*?/ ) && has(fl, /(straight|as soon as|almost as soon|drives? (back|straight|down)|dives (hard|straight)|backs into|shoots for|pulls hard for|clamps|braces)/) && has(fl, COV)) cover = 1;
  else if (has(fl, new RegExp('(pulls?|heads?|aims?|darts?|turns?|lunges?|run|dives?|efforts?|attempts?|pulls back|press|wedge|settle)[a-z ,]* (towards?|for|into|round|back into|against|to reach) [a-z ,]*' + COV.source))) cover = has(fl, /may |chance|possible|if (it|the fish)|sometimes|can /) ? 0.35 : 0.7;
  if (neg && cover < 1) cover = Math.min(cover, has(fl, /may |possible|chance/) && cover > 0 && !has(fl, /no usual (run|drive) (for|into) (cover|rocks?)\b/) ? 0.2 : 0);
  let fg = '';
  if (has(fl, /circles?/)) fg += 'c';
  if (has(fl, /(near|close to|alongside|nears|sees|reaches) the (boat|landing net|net|surface)|last (drive|dive)|comes close|run alongside|near the net/)) fg += 'b';
  if (has(fl, /dead weight|heavy|leans|weight|braces|clamps|holds? (on|like|heavily|against)|presses/)) fg += 'w';
  if (has(fl, /jets/)) fg += 'j';
  if (has(fl, /twists?/)) fg += 't';
  if (has(fl, /surface|high in the water|stays? high|shallow run/)) fg += 's';
  if (has(fl, /inflate/)) fg += 'p';
  if (has(fl, /ink/)) fg += 'k';
  // ---- landing
  let tool = 'net';
  if (has(ll, /alongside release|hand to the leader|for release alongside/)) tool = 'leader';
  else if (has(ll, /^hand in the water/)) tool = 'hand';
  else if (has(ll, /fine-mesh/)) tool = 'fine';
  let hz = '';
  if (has(ll, /electric shock/)) hz = 'shock';
  else if (has(ll, /\bbill\b/)) hz = 'bill';
  else if (has(ll, /venomous/)) hz = 'venom';
  else if (has(ll, /spines?|thorns|gill covers?|back fin|horns|hard scales|sharp (back )?fin/)) hz = 'spines';
  else if (has(ll, /teeth|jaws|beak|mouth\b(?! and)|bill/) && !has(ll, /soft mouth|small mouth|narrow mouth/)) hz = 'teeth';
  else if (has(ll, /tail/)) hz = 'tail';
  let mouth = has(ll, /soft mouth|small mouth|narrow mouth|narrow snout/) ? 'soft' : has(ll, /teeth|jaws|beak/) ? 'teeth' : 'firm';
  rows.push({ id, name: e.name, rule, via, flags, bs, f: [dur, run, jump, shake, sound, cover], fg, tool, hz, mouth, line: e['Fight line'] });
}
// ---- hand overrides (decisions from the check notes)
const by = Object.fromEntries(rows.map((r) => [r.id, r]));
const set = (id, o) => { if (!by[id]) throw new Error('override ' + id); Object.assign(by[id], o); };
for (const id of ['greatwhite', 'mola']) set(id, { flags: 'ix' });           // released straight away, without a full fight
set('tigershark', { flags: '' });
const setF = (id, i, v) => { if (!by[id]) throw new Error('override ' + id); by[id].f[i] = v; };
setF('almaco', 5, 1); setF('amberjack', 5, 0.8); setF('sailfish', 5, 0); setF('escolar', 5, 0); setF('tarpon', 2, 0.85);                                            // targeted catch-and-release, very long fight
for (const r of rows) if (/^(squid|.*squid)$/.test(r.id) && !r.via.includes('d') && r.id !== 'humboldtsquid') r.via += 'd';
if (by.flyingfish) by.flyingfish.via = 'dhc';                                 // night dip net with a lamp (part 1 check note)
if (process.argv[2] === 'stat') {
  const c = (k, f) => { const m = {}; for (const r of rows) { const v = f(r); m[v] = (m[v] ?? 0) + 1; } console.log(k, JSON.stringify(m)); };
  c('rule', (r) => r.rule); c('via', (r) => r.via); c('bite', (r) => r.bs); c('dur', (r) => r.f[0]); c('run', (r) => r.f[1]); c('jump', (r) => r.f[2]); c('shake', (r) => r.f[3]); c('sound', (r) => r.f[4]); c('cover', (r) => r.f[5]); c('tool', (r) => r.tool); c('hz', (r) => r.hz); c('mouth', (r) => r.mouth); c('fg', (r) => r.fg);
  for (const r of rows.filter((r) => r.via.includes('r'))) console.log(r.id.padEnd(18), r.rule.padEnd(8), r.bs.padEnd(6), r.f.join(','), r.fg.padEnd(5), r.tool, r.hz, r.mouth);
} else {
  const q = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  const key = (id) => (/^[a-z_$][\w$]*$/i.test(id) ? id : q(id));
  console.log(rows.map((r) => `  ${key(r.id)}: R(${q(r.rule)}, ${q(r.via + (r.flags ? '+' + r.flags : ''))}, ${q(r.bs)}, [${r.f.join(', ')}], ${q(r.fg)}, ${q(r.tool)}, ${q(r.hz)}, ${q(r.mouth)}, ${q(r.line)}),`).join('\n'));
}
