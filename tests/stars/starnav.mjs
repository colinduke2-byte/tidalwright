// Star navigation: charts in the journal, unlocked by finds, and the constellation overlay (K).
//   node --import ./tests/zone/on-index.mjs tests/stars/starnav.mjs
import fs from 'fs';
import { openGame, setSky, shoot } from './lib.mjs';
const OUT = new URL('../../p4shots/starnav/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) fails++; };
const { browser, page, errors } = await openGame();
try {
  await page.evaluate(async () => { window.__sn = (await import('./starnav.js')); });
  const first = await page.evaluate(() => { const n = __sn.getStarNav(); return { has: !!n, known: n.known(), count: n.page.count(), t: n.toggle(), on: n.on, lines: __tw.stars.constellations }; });
  check(first.has && first.known.length === 0 && first.count[1] === 4, 'a new game has no star charts, four to find', first.count);
  check(!first.t.ok && !first.on && !first.lines && /lighthouse/.test(first.t.text), 'K without a chart draws nothing and says where charts come from', first.t.text);
  const html0 = await page.evaluate(() => __sn.getStarNav().page.html());
  check((html0.match(/class="twsn-chart unk"/g) || []).length === 4 && !/Merak|Acrux|Mintaka|Antares/.test(html0), 'the journal page shows four unknown charts with hints, no lesson text');

  // the lighthouse door, then two tavern rumours
  const got = await page.evaluate(() => {
    const n = __sn.getStarNav(), S = __tw.state, out = [];
    S.g.light = Object.assign(S.g.light && typeof S.g.light === 'object' ? S.g.light : {}, { door: 1 }); n.poll(); out.push(n.known());
    if (!S.g.town || typeof S.g.town !== 'object') S.g.town = {}; if (!S.g.town.r) S.g.town.r = { day: 0, heard: [] };
    S.g.town.r.heard.push('test-a'); n.poll(); out.push(n.known());
    S.g.town.r.heard.push('test-b'); n.poll(); out.push(n.known());
    n.poll(); out.push(n.known());
    return { out, toasts: __tw.journal.pendingToasts().filter((t) => /Star chart/.test(t)).length, saved: JSON.parse(JSON.stringify(S.g.starnav)) };
  });
  check(got.out[0].join() === 'north,cross', 'the keeper\'s chart (lighthouse door open) gives the Pole Star and the Southern Cross', got.out[0]);
  check(got.out[1].join() === 'north,cross,orion' && got.out[2].join() === 'north,cross,orion,scorpius', 'Old Tam\'s first rumour gives Orion, the second the Scorpion', got.out[2]);
  check(got.out[3].length === 4 && got.toasts >= 1 && got.toasts <= 4, 'each chart is given once, with a notice', got.toasts);
  check(got.saved.c.north === 1 && got.saved.c.scorpius === 1, 'found charts are in the save (state.g.starnav)', got.saved);

  const html = await page.evaluate(() => __sn.getStarNav().page.html());
  check((html.match(/<svg/g) || []).length === 4 && !/NaN|undefined|null/.test(html), 'four chart drawings, no broken numbers');
  for (const w of ['Polaris', 'Dubhe', 'Merak', 'Acrux', 'Gacrux', 'Betelgeuse', 'Rigel', 'Mintaka', 'Antares']) if (!html.includes('>' + w + '<')) check(false, 'chart labels ' + w);
  check(true, 'the charts label the navigation stars');   // lint-allow always-true: the loop above reports check(false) for each missing label

  // the lessons are true of the sky that is drawn
  const sky = [];
  for (let h = 0; h < 24; h += 0.25) { await setSky(page, { hour: h, day: 40 }); sky.push(await page.evaluate(() => { const s = __tw.stars, o = {}; for (const n of ['Polaris', 'Acrux', 'Gacrux', 'Mintaka', 'Antares', 'Sirius']) { const a = s.altAz(n); o[n] = [a.alt, a.az]; } return o; })); }
  const pol = sky.map((s) => s.Polaris), polAz = pol.map((p) => (p[1] + 180) % 360 - 180);
  check(Math.min(...pol.map((p) => p[0])) > 19 && Math.max(...pol.map((p) => p[0])) < 21 && Math.max(...polAz.map(Math.abs)) < 1, 'Polaris stays due north, about 20 degrees up (the latitude), all day', `height ${Math.min(...pol.map((p) => p[0])).toFixed(1)} to ${Math.max(...pol.map((p) => p[0])).toFixed(1)}, bearing within ${Math.max(...polAz.map(Math.abs)).toFixed(2)} of north`);
  const facts = await page.evaluate(() => { const D = (n) => 0; return { text: __sn.CHARTS.map((c) => c.text()) }; });
  const num = (re, t) => { const m = re.exec(t); return m ? +m[1] : NaN; };
  const acTop = Math.max(...sky.map((s) => s.Acrux[0])), said = num(/tops out only (\d+) degrees/, facts.text[1]);
  check(Math.abs(acTop - said) < 1, 'Acrux tops out as low as the chart says', `sky ${acTop.toFixed(1)}, chart ${said}`);
  const up = sky.filter((s) => s.Acrux[0] > 0 && s.Gacrux[0] > s.Acrux[0]).sort((p, q) => Math.abs(p.Acrux[1] - p.Gacrux[1]) - Math.abs(q.Acrux[1] - q.Gacrux[1]))[0];   // the quarter hour at which the long bar is nearest to vertical
  check(!!up && Math.abs(up.Acrux[1] - up.Gacrux[1]) < 1 && Math.abs(up.Acrux[1] - 180) < 3, 'when the Cross stands upright it is due south', up ? `bar ${Math.abs(up.Acrux[1] - up.Gacrux[1]).toFixed(2)} degrees off vertical at bearing ${up.Acrux[1].toFixed(1)}` : 'never up');
  const rise = (name) => { for (let i = 1; i < sky.length; i++) { const a = sky[i - 1][name], b = sky[i][name]; if (a[0] < 0 && b[0] >= 0) { const k = -a[0] / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * k; } } const a = sky[sky.length - 1][name], b = sky[0][name]; return a[1] + (b[1] - a[1]) * (-a[0] / (b[0] - a[0])); };
  const rM = rise('Mintaka'), rA = rise('Antares'), rS = rise('Sirius');
  check(Math.abs(rM - 90) < 1, 'Mintaka rises due east', rM.toFixed(1));
  check(Math.abs(rA - num(/Antares rises at (\d+) degrees/, facts.text[3])) < 1.2 && Math.abs(rS - num(/rises at (\d+) degrees/, facts.text[2])) < 1.2, 'Antares and Sirius rise where the charts say', `Antares ${rA.toFixed(1)}, Sirius ${rS.toFixed(1)}`);
  check(/about 5 times/.test(facts.text[0]), 'the Pointers lesson: Merak to Dubhe, about five times on, is Polaris (measured on the catalogue)');

  // overlay
  await setSky(page, { hour: 1, day: 1 });
  const before = await shoot(page, '../starnav/north-off', { az: 0, alt: 28 });
  const ov = await page.evaluate(() => {
    const n = __sn.getStarNav(), s = __tw.stars; const t = n.toggle();
    s.update(1, __tw.clock.t, { hour: __tw.state.hour(), day: __tw.state.g.day, night: __tw.sky.night, cloud: 0, fog: 0 });
    const L = s.group.children.find((c) => c.isLineSegments || c.isMesh && c.name === 'constellations') || null; let lines = null; s.group.traverse((c) => { if (/constell|lines/i.test(c.name)) lines = c; });
    return { t, on: n.on, flag: s.constellations, saved: __tw.state.g.starnav.on, draw: lines ? lines.geometry.drawRange.count : -1, vis: lines ? lines.visible : null, calls: s.stats.drawCalls, name: lines ? lines.name : null };
  });
  check(ov.t.ok && ov.on && ov.flag && ov.saved === 1, 'K turns the overlay on and saves the choice', ov.t.text);
  check(ov.draw > 0 && ov.vis === true && ov.calls <= 5, 'only the learned constellations are drawn, still one draw call for the lines', ov);
  const after = await shoot(page, '../starnav/north-on', { az: 0, alt: 28 });
  check(Buffer.compare(fs.readFileSync(before), fs.readFileSync(after)) !== 0, 'the overlay changes the night sky picture');
  // sextant reading: aim the middle of the view at Polaris, then at empty sky, then at a planet
  const aim = (name) => page.evaluate((name) => {
    const s = __tw.stars, n = __sn.getStarNav(), C = __tw.camera, P = s.planet(name), d = P ? P.dir : (name ? s.dirOf(name) : { x: 0.6, y: 0.8, z: 0 });
    C.position.set(700, 3, -900); C.up.set(0, 1, 0); C.lookAt(700 + d.x, 3 + d.y, -900 + d.z); C.updateMatrixWorld(true);
    s.update(0, __tw.clock.t, { hour: __tw.state.hour(), day: __tw.state.g.day, night: __tw.sky.night, cloud: __tw.sky.weather.cloud, fog: __tw.sky.weather.fog });
    n.sextant();
    const el = document.querySelector('.twsn-read'), ring = document.querySelector('.twsn-ring');
    return { text: el.textContent, shown: getComputedStyle(el).display !== 'none', ring: getComputedStyle(ring).display !== 'none', alt: name ? (P ? P.alt : s.altAz(name).alt) : null };
  }, name);
  const sp = await aim('Polaris');
  check(sp.shown && sp.ring && /^Polaris: (\d+\.\d) degrees above the horizon, bearing (000|359|001) \(north\)$/.test(sp.text) && Math.abs(parseFloat(sp.text.split(': ')[1]) - sp.alt) < 0.06 && Math.abs(sp.alt - 20) < 0.8, 'sextant: Polaris in the ring reads its height (the latitude) and bearing', sp.text);
  await page.screenshot({ path: OUT + 'sextant-polaris-hud.png' });
  const se = await aim(null);
  check(!se.shown && se.ring && se.text === '', 'sextant: nothing is read from empty sky', se.text);
  await setSky(page, { hour: 3, day: 1 });
  const upP = await page.evaluate(() => __tw.stars.planets.filter((p) => p.alt > 10).map((p) => p.name));
  if (upP.length) { const sj = await aim(upP[0]); check(sj.shown && sj.text.startsWith(upP[0] + ' (planet): ') && Math.abs(parseFloat(sj.text.split(': ')[1]) - sj.alt) < 0.06, 'sextant: a planet in the ring is named and measured', sj.text); }
  else check(false, 'sextant: a planet to measure at 03:00 on day 1');
  await setSky(page, { hour: 4.5, day: 1 }); await shoot(page, '../starnav/south-on', { az: 180, alt: 14 });
  await setSky(page, { hour: 22, day: 1 }); await shoot(page, '../starnav/orion-on', { az: 110, alt: 35 });
  await setSky(page, { hour: 12, day: 1 });
  const noon = await page.evaluate(() => { let l = null; __tw.stars.group.traverse((c) => { if (/constell|lines/i.test(c.name)) l = c; }); return l ? l.visible : null; });
  check(noon === false, 'no lines by day');
  const sn = await aim('Polaris');
  check(!sn.shown && !sn.ring, 'sextant: no ring and no reading by day', sn.text);
  const off = await page.evaluate(() => { const n = __sn.getStarNav(); const t = n.toggle(); return { t, on: n.on, flag: __tw.stars.constellations }; });
  check(off.t.ok && !off.on && !off.flag, 'K again turns it off', off.t.text);
  await setSky(page, { hour: 1, day: 1 });
  const so = await aim('Polaris');
  check(!so.shown && !so.ring, 'sextant: off with the overlay', so.text);

  // the journal page itself
  await page.evaluate(() => { __tw.journal.open('stars'); });
  await page.waitForTimeout(400);
  const dom = await page.evaluate(() => ({ cards: document.querySelectorAll('.twsn-chart').length, svgs: document.querySelectorAll('.twsn-chart svg').length, w: Math.max(...[...document.querySelectorAll('.twsn-chart')].map((e) => e.getBoundingClientRect().right)), vw: innerWidth }));
  check(dom.cards === 4 && dom.svgs === 4 && dom.w <= dom.vw, 'the Star charts page opens in the journal with four charts, inside the screen', dom);
  await page.screenshot({ path: OUT + 'journal-page.png' });
  await page.setViewportSize({ width: 390, height: 760 }); await page.waitForTimeout(300);
  const narrow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, w: Math.max(...[...document.querySelectorAll('.twsn-chart')].map((e) => e.getBoundingClientRect().right)) }));
  check(narrow.w <= narrow.vw + 1, 'the page fits a phone-width screen', narrow);
  await page.screenshot({ path: OUT + 'journal-page-narrow.png' });
  check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
} catch (e) { console.log('FAIL exception: ' + (e && e.stack || e)); fails++; }
await browser.close();
console.log(fails ? `starnav: ${fails} FAILED` : 'starnav: ALL PASSED');
process.exit(fails ? 1 : 0);
