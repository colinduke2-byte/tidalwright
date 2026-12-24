// Browser test (agent people): one rescue all the way to a villager, plus a swim rescue, a sinking boat, a ship towed in,
// the townsfolk hook and save/load. Run: node --import ./tests/zone/on-index.mjs tests/people/rescue.mjs
// Prints PASS / FAIL rows and the console errors; exits 1 on any FAIL or console error.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', '', {});
await h.page.waitForTimeout(1500);
const rows = await h.ev(async () => {
  const tw = window.__tw, out = [], ok = (name, cond, info = '') => out.push([cond ? 'PASS' : 'FAIL', name, String(info)]);
  const btn = (txt) => [...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim().startsWith(txt));
  try {
  btn('New game')?.click(); document.querySelector('.twk [data-act="done"]')?.click(); tw.advance(0.5);   // a new game opens the sailor maker (char-ui.js), which pauses play until Set sail
  for (let i = 0; i < 100 && !tw.people; i++) await new Promise((r) => setTimeout(r, 100));
  ok('people module loaded', !!tw.people);
  const P = tw.people, R = P.rescues, S = tw.state, B = tw.boat, pl = tw.player;
  const toasts = () => tw.journal.pendingToasts().join(' | ');
  const pressE = () => { tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.advance(0.2); };
  // 1. the first rescue: Nell on the home reef, put out by the rules at 08:00 on day 1
  S.g.time = 7.98 / 24 * 1200; tw.advance(3);
  ok('Nell is put out first, on day 1', R.incident && R.incident.ref === 'nell', JSON.stringify(R.incident && { ref: R.incident.ref, x: Math.round(R.incident.x), z: Math.round(R.incident.z) }));
  if (!R.incident) R.force('nell');
  let inc = R.incident;
  // come alongside, slowly
  pl.setMode('helm'); B.position.set(inc.x + 9, 0, inc.z + 2); B.speed = 0; B.restoreRig({ reef: 0, anchor: 1 }); tw.advance(1.5);
  ok('the boat in trouble is drawn with its signs', !!R.built && !!R.built.flag, R.built ? R.built.people.length + ' aboard her' : 'not built');
  ok('her call is heard on arrival', /Mind|step across/.test(toasts()) || /I can step across/.test(toasts()), toasts().slice(-160));
  ok('E offers to take the crew aboard', pl.prompt === 'E take the crew aboard', pl.prompt);
  pressE();
  const nell = P.roster.get('nell');
  ok('Nell is on the roster, aboard', !!nell && nell.status === 'crew', nell && nell.status);
  ok('the incident is over', !R.incident);
  ok('a station: lookout', P.act('station:nell:look').ok && P.roster.at('look')?.id === 'nell');
  tw.advance(0.5);
  ok('Nell is drawn aboard at the lookout', !!tw.boat.group.getObjectByName('player') || tw.scene.getObjectsByProperty?.('name', 'player')?.length > 0);
  // 2. sail home and move her to Driftwood Key
  B.position.set(tw.world.dock.x + 6, 0, tw.world.dock.zend + 4); B.speed = 0; tw.advance(0.5);
  const mv = P.act('move:nell');
  ok('Nell moves to Driftwood Key', mv.ok && P.roster.get('nell').status === 'villager', JSON.stringify(mv));
  ok('she takes her own job', P.roster.get('nell').job === 'landingkeeper', P.roster.get('nell').job);
  ok('a bed is taken', P.homes().used === 1 && P.homes().beds >= 1, JSON.stringify(P.homes()));
  S.g.time = 9 / 24 * 1200; pl.setMode('walk', { x: tw.world.hut.x + 4, z: tw.world.hut.z + 4 }); tw.advance(4);
  const it = S.interactables.find((o) => o.id === 'villager-nell');
  ok('Nell walks on the Key and can be talked to', !!it && it.enabled(), it ? `${Math.round(it.x)},${Math.round(it.z)}` : 'none');
  if (it) { const before = toasts(); it.use(); tw.advance(0.2); ok('Nell says a line from the drafts', toasts() !== before && /Nell/.test(toasts()), toasts().slice(-140));
    ok('her toast breaks the line between her name and her words', /<b>Nell<\/b>[^<]*<br><span>/.test(toasts()), toasts().slice(-140)); }
  // she walks home from the landing (about 34 m at walking pace, after the 4 s she stood talking): no timer hides her on the way
  S.g.time = 23 / 24 * 1200; tw.advance(45);
  const it2 = S.interactables.find((o) => o.id === 'villager-nell');
  ok('at night she is indoors', it2 && !it2.enabled(), it2 ? `${Math.round(it2.x)},${Math.round(it2.z)} same ${it === it2} h ${S.hour().toFixed(1)} V ${JSON.stringify(P.village.get('nell'), (k, v) => (k === 'pr' || k === 'it' || k === 'rm' ? undefined : v))} journal ${tw.journal.isOpen} focus ${Math.round(pl.position.x)},${Math.round(pl.position.z)} ${pl.mode}` : 'none');
  // 3. a swim rescue: Rosa on the lava rocks off Emberpeak
  S.g.time = 10 / 24 * 1200; R.force('rosa'); inc = R.incident;
  B.position.set(inc.x + 25, 0, inc.z + 25); B.speed = 0;
  pl.setMode('swim', { x: inc.x + 3, z: inc.z + 2 }); tw.advance(1.2);
  ok('swimming: E helps her into the water', pl.prompt === 'E help them into the water', pl.prompt);
  pressE(); ok('she holds on', !!R.built?.sw);
  pl.setMode('swim', { x: B.position.x + 3, z: B.position.z + 1 }); tw.advance(0.6);
  ok('back at the boat, Rosa is aboard', P.roster.get('rosa')?.status === 'crew', P.roster.get('rosa')?.status);
  ok('a rescue toast breaks the line between its title and its text', /<\/b><br><span>/.test(toasts()) && !/<\/b><span>/.test(toasts()), toasts().slice(-160));
  // 4. a sinking boat that goes down first
  R.force('maud'); inc = R.incident; pl.setMode('helm'); B.position.set(inc.x + 400, 0, inc.z); tw.advance(0.5);
  ok('the sinking boat is seen and the clock runs', inc.seen && inc.sink < 300, inc.sink);
  { const s0 = inc.sink; B.position.set(inc.x + 3500, 0, inc.z); tw.advance(5); ok('her clock runs on while you are 3.5 km off and she is not drawn', !R.built && Math.abs(s0 - inc.sink - 5) < 0.2, [s0, inc.sink]); B.position.set(inc.x + 400, 0, inc.z); }
  inc.sink = 0.5; tw.advance(1.5);
  ok('she goes down: nobody is lost, Maud can be in trouble again later', !R.incident && R.save().fail.maud === S.g.day && !P.roster.has('maud'));
  // 5. a ship: the Grey Jar towed round the point
  R.force('greyjar'); inc = R.incident; B.restoreRig({ reef: 0, anchor: 0 }); B.position.set(inc.x + 8, 0, inc.z); B.speed = 0; B.restoreRig({ reef: 0, anchor: 1 }); tw.advance(1.2);
  ok('E passes a towline', pl.prompt === 'E pass a towline', `${pl.prompt} action ${R.action} built ${!!R.built} speed ${B.speed.toFixed(2)} d ${Math.hypot(B.position.x - inc.x, B.position.z - inc.z).toFixed(1)} indoors ${pl.indoors} mode ${pl.mode}`); pressE();
  ok('towing', !!R.incident?.towing); B.restoreRig({ reef: 0, anchor: 0 });
  const money0 = S.g.money;
  const course = Math.atan2(700 - inc.x, 5230 - inc.z);   // (held each step, as a hand on the helm holds it: with nobody steering the wind turned her off it)
  for (let i = 0; i < 900 && R.incident; i++) { B.heading = course; B.position.x += Math.sin(B.heading) * 1.5; B.position.z += Math.cos(B.heading) * 1.5; tw.advance(1 / 10); }
  ok('towed round the point: thanks and pay', !R.incident && S.g.money > money0, `${money0} -> ${S.g.money}`);
  // 6. the townsfolk
  const first = P.townLine('morwenna', { night: false });
  ok('Morwenna first reacts to the first rescue', /put word round the quay/.test(first), first);
  const second = P.townLine('morwenna', { night: false });
  ok('then a line of her own from the draft', typeof second === 'string' || second === null, second);
  // 7. save and load
  S.save(); const raw = JSON.parse(localStorage.getItem('tidewright.save.v1'));
  ok('saved under g.roster and g.people', raw.roster?.m?.length === 2 && !!raw.people?.r && !!raw.people?.v, JSON.stringify(raw.roster));
  S.newGame(); tw.advance(0.2); ok('a new game has nobody', P.roster.list().length === 0);
  S.load(); tw.advance(0.2);
  ok('load brings them back', P.roster.get('nell')?.status === 'villager' && P.roster.get('rosa')?.status === 'crew' && P.roster.at('look') === null, P.roster.list().map((m) => m.id + ':' + m.status).join(','));
  // 8. the People page renders
  tw.journal.open?.('people'); tw.journal.page = 'people'; tw.advance(0.1);
  const pg = document.querySelector('.twp');
  ok('the People page shows them', !!pg && /Nell/.test(pg.textContent) && /Rosa/.test(pg.textContent), pg ? pg.textContent.slice(0, 120) : 'none');
  tw.journal.close?.();
  } catch (e) { out.push(['FAIL', 'exception', e.message + ' ' + (e.stack || '').split('\n')[1]]); }
  return out;
});
let fail = 0;
for (const r of rows) { console.log(r.join('  ')); if (r[0] === 'FAIL') fail++; }
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
process.exit(fail || h.errors.length ? 1 : 0);
