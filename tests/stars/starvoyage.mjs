// The star voyage: a night job from the boards, no compass, steer by the stars.
//   node --import ./tests/zone/on-index.mjs tests/stars/starvoyage.mjs
import fs from 'fs';
import { openGame, setSky } from './lib.mjs';
const OUT = new URL('../../p4shots/starvoyage/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) fails++; };
const { browser, page, errors } = await openGame();
try {
  await page.evaluate(async () => { window.__sv = await import('./starvoyage.js'); });
  const have = await page.evaluate(() => !!__sv.getStarVoyage() && typeof __tw.compass.setBlind === 'function' && typeof __tw.map.setBlind === 'function');
  check(have, 'the star voyage module is running and the compass and map have their hooks');
  const offered = (board = 'home') => page.evaluate((b) => __tw.missions.offers(b).filter((j) => j.k === 'starvoyage').map((j) => ({ id: j.id, to: j.to, pay: j.pay, tier: j.tier, budget: j.budget, title: j.title })), board);

  // ---- offered at night only, and only under a clear sky
  const days = {};
  await setSky(page, { hour: 13, day: 5 });
  days.noon = await offered();
  check(days.noon.length === 0, 'not offered by day (13:00)');
  await setSky(page, { hour: 19.5, day: 5 });
  check((await offered()).length === 0, 'not offered at dusk (19:30)');
  await setSky(page, { hour: 4, day: 5 });
  check((await offered()).length === 0, 'not offered in the small hours (04:00): the night is nearly over');
  // the weather module drives the sky: force it, then step a moment so its state and the sky agree
  const force = (kind) => page.evaluate((k) => { __tw.weather.force(k, { instant: true }); __tw.advance(0.05); }, kind);
  for (const kind of ['storm', 'squall', 'fog']) {
    await force(kind); await setSky(page, { hour: 23, day: 5 });
    const w = await page.evaluate(() => ({ ...__tw.weather.state, c: __sv.getStarVoyage().conditions() }));
    check((await offered()).length === 0 && !w.c.ok, `not offered at night in ${kind} weather`, { cloud: +w.c.cloud.toFixed(2), fog: +w.c.fog.toFixed(2), rain: +w.c.rain.toFixed(2), why: w.c.reason });
    if (kind === 'storm') check(/Cloud or fog hides the stars/.test(w.c.reason), 'the refusal names the real cause', w.c.reason);
  }
  await page.evaluate(() => { __tw.weather.force(null, { instant: true }); __tw.advance(0.05); });
  // a clear night: scan days until the forecast allows it, and count the days the forecast refuses
  let okDay = -1, refused = 0, seen = [];
  for (let d = 2; d < 40; d++) {
    await setSky(page, { hour: 22, day: d });
    const o = await offered(); const g = await offered('gull');
    if (o.length) { seen.push(o[0].to); if (okDay < 0) okDay = d; } else refused++;
    if (g.length && g[0].id.indexOf('gull') < 0) { check(false, 'gull job id names the board', g[0].id); }
  }
  check(okDay > 0 && refused > 0, 'on a clear night it is offered on most days; the forecast withholds it on some', { okDay, refusedDays: refused, islands: [...new Set(seen)] });
  await setSky(page, { hour: 22, day: okDay });
  const o1 = await offered(), o1b = await offered();
  check(o1.length === 1 && JSON.stringify(o1) === JSON.stringify(o1b) && o1[0].budget > 600 && o1[0].pay >= 100, 'one voyage on the home board, the same each time you look', o1[0]);
  const wind = await page.evaluate(() => { const o = __tw.missions.offers('home').find((j) => j.k === 'starvoyage'); return { due: o.due, hint: o.hint }; });
  check(/clear night/i.test(wind.hint), 'the card says what the job is', wind.hint);

  // ---- every clue is true: check the sky geometry from the drawn sky and the boat, many hours and many places
  const bad = await page.evaluate(async ({ okDay }) => {
    const out = { n: 0, bad: [], star: 0, polaris: 0, belt: 0 }, sv = __sv.getStarVoyage(), S = __tw.state, I = __tw.world ? null : null;
    const isl = (await import('./atlas.js')).ISLANDS;
    const wrap = (d) => ((d + 540) % 360 + 360) % 360 - 180;
    const places = [[0, 0], [800, -400], [-900, 600], [300, 1500], [-1500, -2500], [2000, 300]];
    for (let h = 21; h < 29; h += 0.25) {
      S.g.day = okDay; S.g.time = (h % 24) / 24 * 1200; __tw.sky.setWeather({ cloud: 0, fog: 0 }); __tw.advance(0.02);
      __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 });
      for (const [px, pz] of places) for (const I of isl) {
        if (Math.hypot(I.x - px, I.z - pz) < I.r + 200) continue;
        const c = sv.clueAt(px, pz, { x: I.x, z: I.z, name: I.name }); out.n++;
        if (c.kind !== 'stars') { out.bad.push(['kind', h, c.kind]); continue; }
        const B = Math.atan2(I.x - px, -(I.z - pz)), f = [Math.sin(B), -Math.cos(B)], r = [Math.cos(B), Math.sin(B)];
        const hz = (name) => { const d = __tw.stars.dirOf(name); return { rel: Math.atan2(d.x * r[0] + d.z * r[1], d.x * f[0] + d.z * f[1]) * 180 / Math.PI, alt: Math.asin(d.y) * 180 / Math.PI, az: ((Math.atan2(d.x, -d.z) * 180 / Math.PI) + 360) % 360 }; };
        const p = hz('Polaris');
        // Polaris line: the quoted side and angle match the geometry of the drawn sky
        const m = /Keep it (right ahead of the bow|dead astern|square off your (starboard|port) beam|about (\d+) degrees off your (starboard|port) (bow|beam|quarter))/.exec(c.lines[0] || '');
        if (!m) { out.bad.push(['no polaris line', h, c.lines[0]]); continue; }
        out.polaris++;
        const a = Math.abs(p.rel);
        let ok;
        if (m[1].startsWith('right ahead')) ok = a < 4; else if (m[1].startsWith('dead astern')) ok = a > 176;
        else if (m[1].startsWith('square')) ok = Math.abs(a - 90) <= 3 && (p.rel > 0) === (m[2] === 'starboard');
        else { const n = +m[3]; ok = Math.abs(a - n) <= 2.6 && (p.rel > 0) === (m[4] === 'starboard') && (m[5] === 'bow' ? a < 67.5 : m[5] === 'beam' ? a >= 67.5 && a < 112.5 : a >= 112.5); }
        if (!ok) out.bad.push(['polaris', h, px, pz, I.id, p.rel.toFixed(1), m[1]]);
        if (Math.abs(p.alt - 20) > 1.5) out.bad.push(['polaris height', p.alt]);
        // star line: the named star really is within 5 degrees of the island's bearing and above the haze
        if (c.star) {
          out.star++; const q = hz(c.star.name); if (['Mintaka', 'Alnilam', 'Alnitak'].includes(c.star.name)) out.belt++;
          if (Math.abs(q.rel) > 5.05 || q.alt < 6.9) out.bad.push(['star', c.star.name, h, q.rel.toFixed(1), q.alt.toFixed(1)]);
          const line = c.lines[1] || '';
          if (!line.includes(c.star.name) || (q.alt < 14 && !/low over the sea/.test(line)) || (q.alt >= 14 && !new RegExp(`about ${Math.round(q.alt / 5) * 5} degrees up`).test(line))) out.bad.push(['star words', line, q.alt]);
          if (q.alt < 14 && /just rising/.test(line) !== (q.az < 180)) out.bad.push(['rising/setting', line, q.az]);
        } else if (c.lines.length > 1) out.bad.push(['extra line', c.lines]);
      }
    }
    return out;
  }, { okDay }).catch((e) => ({ err: String(e) }));
  if (bad.err) { check(false, 'clue geometry run', bad.err); }
  else {
    check(bad.n > 500 && bad.bad.length === 0, 'every Polaris clue matches the sky geometry (side and angle), 8 hours x 6 places x islands', { clues: bad.n, bad: bad.bad.slice(0, 4) });
    check(bad.star > 20, 'a bright star is named when one stands within 5 degrees of the bearing, and it really does', { stars: bad.star, belt: bad.belt });
  }
  // the first night of the world, at the given hour: the clue is worked out from the sky then, not from a table
  const timeline = await page.evaluate(async ({ okDay }) => {
    const sv = __sv.getStarVoyage(), S = __tw.state, out = [];
    for (const h of [21, 23, 25, 27]) { S.g.day = okDay; S.g.time = (h % 24) / 24 * 1200; __tw.advance(0.02); __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 }); const c = sv.clueAt(0, 0, { x: 1900, z: -1300, name: 'Palm Ring' }); out.push([h, c.lines.join(' | ')]); }
    return out;
  }, { okDay });
  console.log(timeline.map((t) => `  ${t[0]}h: ${t[1]}`).join('\n'));
  check(new Set(timeline.map((t) => t[1])).size >= 2 && timeline.every((t) => /Polaris/.test(t[1])), 'the star line changes as the night turns, the Polaris line is steady (the bearing does not change)');
  const pol = new Set(timeline.map((t) => t[1].split(' | ')[0]));
  check(pol.size === 1, 'Polaris line identical through the night (Polaris does not move)', [...pol][0]);

  // ---- accept: compass and map markers hidden
  await setSky(page, { hour: 22, day: okDay });
  const before = await page.evaluate(() => { const m = __tw.map; m.setWaypoint(-500, -500); return { wp: m.waypoint, north: __tw.starnav ? 1 : 0, chart: __tw.state.g.starnav && __tw.state.g.starnav.c && __tw.state.g.starnav.c.north || 0 }; });
  check(before.wp && before.wp.x === -500, 'a waypoint can be set before the voyage', before.wp);
  const acc = await page.evaluate(() => { const o = __tw.missions.offers('home').find((j) => j.k === 'starvoyage'); window.__jobId = o.id; const r = __tw.missions.accept(o.id, 'home'); return { ok: r.ok, reason: r.reason, job: r.job && { dl: r.job.dl, due: r.job.due, brief: r.job.brief, to: r.job.to, budget: r.job.budget } }; });
  check(acc.ok && acc.job.brief && /Polaris/.test(acc.job.brief), 'accepted; the briefing is a star clue', acc.job);
  const st = await page.evaluate(() => { __tw.compass.update(0.1); __tw.map.update(0.1); __sv.getStarVoyage().update(); const chart = __tw.state.g.starnav.c.north; return { blind: __sv.getStarVoyage().blind, cb: __tw.compass.blind, hidden: __tw.compass.debug.hidden, root: __tw.compass.root.classList.contains('off'), mb: __tw.map.blind, wp: __tw.map.waypoint, chart, saved: __tw.state.g.waypoint, panel: getComputedStyle(__sv.getStarVoyage().panel).display, text: __sv.getStarVoyage().panel.textContent }; });
  check(st.blind && st.cb && st.hidden && st.root && st.mb, 'compass strip hidden, map told to hide your markers', st);
  check(st.chart === 1, 'the Pole Star chart is given if you had none');
  check(st.panel === 'block' && /Night voyage to /.test(st.text) && /Polaris/.test(st.text) && /Give up/.test(st.text), 'the panel shows the clue and the way out', st.text);
  // the map: no markers for you, boat or waypoint (read the pixels), nothing set on click, no centring, no trail
  const mapRes = await page.evaluate(async () => {
    const m = __tw.map, S = __tw.state; const probe = (x, z) => { const p = m.worldToScreen(x, z); return p; };
    __tw.boat.position.set(300, 0, -200); __tw.player.setMode?.('helm', { x: 300, z: -200 });
    m.open(); m.update(0.1);
    const cv = m.canvas, ctx = cv.getContext('2d');
    const a0 = ctx.getImageData(0, 0, cv.width, cv.height).data;
    const stat = document.querySelector('.twmap-stat')?.textContent;
    const ov = m.view.cx, oz = m.view.cz;
    m.setWaypoint(900, 900); const wpAfter = m.waypoint;
    const before = m.exploredCount(); __tw.boat.position.set(-6500, 0, 5500); m.update(1); m.update(1); const after = m.exploredCount();
    const unchanged = after === before;
    document.querySelector('[data-a="world"]').click(); m.update(0.1); const mid = [m.view.cx, m.view.cz];   // (where the button for the whole world puts it)
    m.close();
    return { mid, stat, view: [ov, oz], wpAfter, unchanged, before, after };
  });
  check(/position is not shown/.test(mapRes.stat) && mapRes.wpAfter && mapRes.wpAfter.x === -500, 'the map says your position is hidden, takes no new waypoint, keeps the old one', mapRes);
  check(mapRes.unchanged, 'no explored trail is drawn while blind', { before: mapRes.before, after: mapRes.after });
  check(Math.abs(mapRes.view[0] - mapRes.mid[0]) < 1 && Math.abs(mapRes.view[1] - mapRes.mid[1]) < 1, 'the map opens on the whole world, not on you', mapRes.view);

  // ---- the course is given once; nothing changes while sailing; fixes are limited, spaced, and true
  const sky = (S) => { __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 }); };
  const fx = await page.evaluate(() => {
    const sv = __sv.getStarVoyage(), S = __tw.state, out = { texts: [], r: [] };
    const j = sv.job(), start = JSON.stringify(j.cl), startFx = j.fx;
    // sail around for a long while (far from the mooring, an hour of night later): panel and stored instruction do not move
    for (const [x, z, dt] of [[-100, 400, 20], [900, -200, 40], [1200, -700, 50]]) { __tw.boat.position.set(x, 0, z); S.g.time += dt; __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 }); sv.update(); sv.update(); out.texts.push([...sv.panel.querySelectorAll('p')].map((p) => p.textContent).join(' | ')); }   // the instruction lines (the minutes left do count down)
    out.stable = JSON.stringify(j.cl) === start && out.texts.every((t) => t === out.texts[0]) && j.fx === startFx;
    out.startText = j.cl.lines[0];
    const take = () => { __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 }); const r = sv.takeFix(); out.r.push({ ok: r.ok, text: r.text.slice(0, 90), fix: r.fix }); return r; };
    // a fix: from the boat's place now; the Polaris rule in it matches geometry for THIS place
    __tw.boat.position.set(1200, 0, -700); S.g.time += 61;   // past the start (no fix yet, so no cooldown)
    const geo = (r, px, pz) => {
      const I = { x: j.x, z: j.z }, B = Math.atan2(I.x - px, -(I.z - pz)), f = [Math.sin(B), -Math.cos(B)], rr = [Math.cos(B), Math.sin(B)], d = __tw.stars.dirOf('Polaris');
      const rel = Math.atan2(d.x * rr[0] + d.z * rr[1], d.x * f[0] + d.z * f[1]) * 180 / Math.PI;
      const m = /Keep it about (\d+) degrees off your (starboard|port)/.exec(r.clue.lines[0]) || [];
      const star = r.clue.star ? (() => { const q = __tw.stars.dirOf(r.clue.star.name), qa = Math.atan2(q.x * rr[0] + q.z * rr[1], q.x * f[0] + q.z * f[1]) * 180 / Math.PI; return Math.abs(qa) <= 5.05 && q.y > 0.1; })() : true;
      return { polaris: m.length ? Math.abs(Math.abs(rel) - +m[1]) <= 2.6 && (rel > 0) === (m[2] === 'starboard') : /right ahead|dead astern|square/.test(r.clue.lines[0]), star };
    };
    const r1 = take(); out.g1 = r1.ok ? geo(r1, 1200, -700) : null; out.fix1 = j.fx; out.new1 = r1.ok && JSON.stringify(j.cl) !== start;
    const r2 = take(); out.cool = !r2.ok && /Wait \d+ more seconds/.test(r2.text) && j.fx === 1;      // straight away: too soon
    S.g.time += 30; const r2b = take(); out.cool30 = !r2b.ok && j.fx === 1;
    __tw.boat.position.set(1500, 0, -900); S.g.time += 31; const r3 = take(); out.g3 = r3.ok ? geo(r3, 1500, -900) : null; out.fix2 = j.fx;
    __tw.boat.position.set(1700, 0, -1100); S.g.time += 61; const r4 = take(); out.g4 = r4.ok ? geo(r4, 1700, -1100) : null; out.fix3 = j.fx;
    S.g.time += 61; const r5 = take(); out.none = !r5.ok && /all 3 fixes/.test(r5.text) && j.fx === 3;
    sv.update(); out.panel = sv.panel.textContent; out.btn = sv.panel.querySelector('[data-fix]').disabled;
    __tw.boat.position.set(0, 0, 0);
    return out;
  });
  check(fx.stable && /Polaris/.test(fx.startText), 'the start course is given once; sailing around for minutes changes nothing in the panel or the instruction', fx.startText);
  check(fx.r[0].ok && fx.fix1 === 1 && fx.new1 && fx.g1 && fx.g1.polaris && fx.g1.star, 'fix 1 gives a new instruction from the boat\'s place, true of the sky now', { r: fx.r[0], g: fx.g1 });
  check(fx.cool && fx.cool30, 'a second fix inside 60 s is refused with the reason, and the count does not move', fx.r.slice(1, 3));
  check(fx.fix2 === 2 && fx.g3 && fx.g3.polaris && fx.g3.star && fx.fix3 === 3 && fx.g4 && fx.g4.polaris && fx.g4.star, 'fixes 2 and 3 after the cooldown are true from their own places', { g3: fx.g3, g4: fx.g4 });
  check(fx.none && /No fixes left/.test(fx.panel) && fx.btn, 'a fourth fix is refused; the panel says no fixes are left and the button is off', fx.panel.slice(-120));
  // under cloud a fix is refused (nothing to read) and the clock waits
  const wait = await page.evaluate(() => {
    const sv = __sv.getStarVoyage(), j = sv.job(), S = __tw.state; j.fx = 0; j.fxAt = -1e9; __tw.sky.setWeather({ cloud: 0.9 }); __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0.9, fog: 0 });
    sv.update(); const d0 = j.dl; S.g.time += 30; sv.update(); const d1 = j.dl; const r = sv.takeFix();
    __tw.sky.setWeather({ cloud: 0 }); __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 }); sv.update(); const d2 = j.dl; S.g.time += 30; sv.update();
    return { grew: d1 - d0, clear: j.dl - d2, t: r.text, fx: j.fx };
  });
  check(Math.abs(wait.grew - 30) < 1 && wait.clear === 0 && !/^x/.test(wait.t) && /Cloud or twilight hides the stars/.test(wait.t) && wait.fx === 0, 'under cloud a fix is refused (nothing to read), the fix is not used, and the clock waits; clear again, it runs', wait);

  // ---- save / load in the middle
  const sl = await page.evaluate(async () => {
    const S = __tw.state, sv = __sv.getStarVoyage(); sv.update(); const j0 = JSON.stringify(sv.job());
    const ok1 = S.save();
    S.newGame(); sv.update(); const cleared = { blind: sv.blind, comp: __tw.compass.blind, map: __tw.map.blind, job: !!sv.job() };
    const ok2 = S.load(); sv.update(); __tw.compass.update(0.1);
    return { ok1, ok2, cleared, back: { blind: sv.blind, comp: __tw.compass.blind, map: __tw.map.blind, hidden: __tw.compass.debug.hidden }, same: JSON.stringify(sv.job()) === j0, job: !!sv.job() };
  });
  check(sl.ok1 && sl.ok2 && !sl.cleared.blind && !sl.cleared.comp && !sl.cleared.map && !sl.cleared.job, 'a new game clears the voyage and brings the compass back', sl.cleared);
  check(sl.back.blind && sl.back.comp && sl.back.map && sl.back.hidden && sl.same && sl.job, 'loading the mid-voyage save: same job, deadline and hidden compass and map', sl.back);
  // and a real page reload with the save in browser storage
  const { savedJob, raw } = await page.evaluate(() => { __tw.state.save(); return { savedJob: JSON.stringify(__sv.getStarVoyage().job()), raw: localStorage.getItem('tidewright.save.v1') }; });
  await page.reload(); await page.waitForFunction(() => window.__tw && window.__tw.stars, null, { timeout: 180000 });
  await page.evaluate(async () => { __tw.freeze = true; __tw.noRender = true; window.__sv = await import('./starvoyage.js'); __tw.stars.finishBake(); });
  await page.evaluate((raw) => { localStorage.setItem('tidewright.save.v1', raw); __tw.state.load(); }, raw);   // the page may have autosaved a fresh game at start: put the real save back, then load it
  const rl = await page.evaluate(() => { const sv = __sv.getStarVoyage(); sv.update(); __tw.compass.update(0.1); return { job: JSON.stringify(sv.job()), blind: sv.blind, comp: __tw.compass.blind, map: __tw.map.blind }; });
  check(rl.job === savedJob && rl.blind && rl.comp && rl.map, 'after a full page reload and load, the voyage carries on, compass and map hidden', { same: rl.job === savedJob, blind: rl.blind, got: (rl.job || '').slice(0, 80) });

  // ---- screenshots: the panel at night, the map while blind
  await setSky(page, { hour: 22, day: okDay });
  await page.evaluate(() => { __tw.boat.position.set(0, 0, 0); __sv.getStarVoyage().update(); });
  const aim = await page.evaluate(() => { const j = __sv.getStarVoyage().job(); return ((Math.atan2(j.x, -j.z) * 180 / Math.PI) + 360) % 360; });
  const shot = async (name, az, alt, w = 1280, h = 720) => {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(({ az, alt, w, h }) => {      // draw the sky once, then lay it under the page as a picture (the canvas does not keep its buffer)
      const C = __tw.camera, R = __tw.renderer, a = az * Math.PI / 180, e = alt * Math.PI / 180;
      R.setSize(w, h); C.aspect = w / h; C.fov = 70; C.near = 0.5; C.updateProjectionMatrix();
      __tw.boat.position.set(0, 0, 0); C.position.set(700, 3, -900); C.up.set(0, 1, 0); C.lookAt(700 + Math.sin(a) * Math.cos(e), 3 + Math.sin(e), -900 - Math.cos(a) * Math.cos(e)); C.updateMatrixWorld(true);
      __tw.stars.update(1, __tw.clock.t, { hour: __tw.state.hour(), day: __tw.state.g.day, night: __tw.sky.night, cloud: 0, fog: 0 });
      R.render(__tw.scene, C); const im = document.createElement('img'); im.id = 'skyshot'; im.src = R.domElement.toDataURL('image/png');
      im.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:1;object-fit:cover'; document.body.appendChild(im);
      __sv.getStarVoyage().update();
    }, { az, alt, w, h });
    await page.waitForTimeout(150);
    await page.screenshot({ path: OUT + name + '.png' });
    await page.evaluate(() => { const im = document.getElementById('skyshot'); if (im) im.remove(); });
  };
  await shot('panel-north', 0, 24);
  await shot('panel-toward-island', aim, 24);
  await shot('panel-narrow', 0, 24, 390, 760);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => { __tw.boat.position.set(1000, 0, -900); __tw.player.setMode?.('helm', { x: 1000, z: -900 }); __tw.map.setWaypoint?.(1500, 600); __tw.map.open(); __tw.map.update(0.1); __tw.map.update(0.1); });
  await page.screenshot({ path: OUT + 'map-blind.png' });
  await page.evaluate(() => { __tw.map.close(); __tw.map.setBlind(false); __tw.map.setWaypoint(1500, 600); __tw.map.open(); __tw.map.centreOnMe(); __tw.map.update(0.1); __tw.map.update(0.1); });
  await page.screenshot({ path: OUT + 'map-not-blind.png' });
  await page.evaluate(() => { __tw.map.close(); __tw.map.clearWaypoint(); __tw.map.setBlind(true); });
  // board card
  await page.evaluate(() => { __sv.getStarVoyage().giveUp(true); });
  await setSky(page, { hour: 22, day: okDay });
  await page.evaluate(() => { __tw.missions.openBoard('home'); });
  await page.screenshot({ path: OUT + 'board-offer.png' });
  await page.evaluate(() => { __tw.missions.closeBoard(); });

  // ---- give up: no penalty, compass back
  await setSky(page, { hour: 22, day: okDay });
  const g = await page.evaluate(() => {
    const M = __tw.missions, sv = __sv.getStarVoyage(); M.rep = 20; const o = M.offers('home').find((j) => j.k === 'starvoyage');
    if (!o) return { none: true, offers: M.offers('home').map((j) => j.id), taken: M.data().taken };
    const a = M.accept(o.id, 'home'); sv.update(); const rep0 = M.rep, blind0 = __tw.compass.blind;
    const first = sv.giveUp(); const still = !!sv.job();
    const second = sv.giveUp(); sv.update(); __tw.compass.update(0.1);
    return { accepted: a.ok, blind0, ask: first.text, still, done: second.done, job: !!sv.job(), comp: __tw.compass.blind, map: __tw.map.blind, hidden: __tw.compass.debug.hidden, rep: [rep0, M.rep], day: __tw.state.g.day };
  });
  check(g.accepted && g.blind0 && /again/.test(g.ask) && g.still && g.done && !g.job && !g.comp && !g.map && !g.hidden && g.rep[0] === g.rep[1], 'give up: asks first, second press does it; compass and map markers back; no reputation lost', g);
  // the board's own Give up button does the same
  const g2 = await page.evaluate(() => {
    const M = __tw.missions, sv = __sv.getStarVoyage(); const j = M.data().taken; const id = `sv${__tw.state.g.day}-gull`; const o = M.offers('gull').find((q) => q.k === 'starvoyage');
    if (!o) return { none: true };
    M.accept(o.id, 'gull'); sv.update(); const was = __tw.compass.blind; const rep0 = M.rep; const r = M.abandon(o.id); sv.update(); return { was, r: r.text, comp: __tw.compass.blind, rep: [rep0, M.rep], j: Object.keys(j).length };
  });
  check(g2.none || (g2.was && !g2.comp && g2.rep[0] === g2.rep[1] && /gave up/.test(g2.r)), 'Give up under Your jobs does the same with no penalty', g2);

  // ---- arrival pays, writes the journal note, restores the compass
  await setSky(page, { hour: 21.5, day: okDay + 1 });
  let jd = await page.evaluate(() => { const M = __tw.missions, o = M.offers('home').find((j) => j.k === 'starvoyage'); return o ? o.id : null; });
  if (!jd) { for (let d = okDay + 2; d < okDay + 30 && !jd; d++) { await setSky(page, { hour: 21.5, day: d }); jd = await page.evaluate(() => { const o = __tw.missions.offers('home').find((j) => j.k === 'starvoyage'); return o ? o.id : null; }); } }
  const arr = await page.evaluate(() => {
    const M = __tw.missions, sv = __sv.getStarVoyage(), S = __tw.state, o = M.offers('home').find((j) => j.k === 'starvoyage');
    __tw.boat.position.set(0, 0, 0); M.rep = 0; const money0 = S.g.money, rep0 = M.rep; const a = M.accept(o.id, 'home'); sv.update();
    const I = { x: a.job.x, z: a.job.z, r: a.job.r }, dirx = Math.sign(I.x), out = {};
    // not yet: just outside the island
    __tw.boat.position.set(I.x - (I.r + 60) * Math.sign(I.x || 1), 0, I.z); S.g.time += 200; sv.update(); out.outside = !!sv.job();
    // arrived
    __tw.boat.position.set(I.x - I.r * 0.5, 0, I.z); const logBefore = (S.g.starvoy && S.g.starvoy.log || []).length; S.g.time += 60; sv.update(); __tw.compass.update(0.1);
    out.done = !sv.job(); out.paid = S.g.money - money0; out.pay = a.job.pay; out.rep = M.rep - rep0; out.comp = __tw.compass.blind; out.map = __tw.map.blind; out.hidden = __tw.compass.debug.hidden;
    out.log = S.g.starvoy.log[0]; out.logN = S.g.starvoy.log.length - logBefore; out.hist = M.data().hist[0];
    out.toast = __tw.journal.pendingToasts().filter((t) => /Landfall/.test(t));
    out.page = (() => { const e = document.createElement('div'); return null; })();
    return out;
  });
  check(arr.outside && arr.done && arr.paid === arr.pay && arr.rep > 0 && !arr.comp && !arr.map && !arr.hidden, 'arriving (inside the island radius) pays, adds reputation, and brings the compass and map back; outside it does not', arr);
  check(arr.logN === 1 && arr.log && arr.log.minutes >= 1 && /Polaris/.test(arr.log.brief) && arr.toast.length === 1, 'a journal note is written (log + landfall notice)', { log: arr.log, toast: arr.toast.length });
  const html = await page.evaluate(() => { const j = __tw.journal; return (j.pages ? null : null); });
  const jr = await page.evaluate(async () => {
    const j = __tw.journal; j.open && j.open(); await new Promise((r) => setTimeout(r, 200));
    const tab = [...document.querySelectorAll('.twj button, .twj [role=tab]')].find((b) => /Night voyages/.test(b.textContent)); if (tab) tab.click(); await new Promise((r) => setTimeout(r, 200));
    const txt = document.querySelector('.twj') ? document.querySelector('.twj').textContent : ''; return { both: [...document.querySelectorAll('.twj button, .twj [role=tab]')].some((b) => /^Voyages/.test(b.textContent.trim())), tab: !!tab, has: /Night voyages/.test(txt) && /\d+ minutes out of/.test(txt), sample: txt.slice(txt.indexOf('Night voyages'), txt.indexOf('Night voyages') + 300) };
  });
  check(jr.tab && jr.has && jr.both, 'the journal page "Night voyages" lists the voyage', jr.sample);
  await page.screenshot({ path: OUT + 'journal-note.png' });
  await page.evaluate(() => { __tw.journal.close && __tw.journal.close(); });

  // ---- time runs out: no penalty, compass back
  const to = await page.evaluate(() => {
    const M = __tw.missions, sv = __sv.getStarVoyage(), S = __tw.state; S.g.day += 1; S.g.time = 21.5 / 24 * 1200; __tw.sky.setWeather({ cloud: 0, fog: 0 });
    __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 });
    let o = null; for (let d = 0; d < 40 && !o; d++) { o = M.offers('home').find((j) => j.k === 'starvoyage'); if (!o) { S.g.day++; } }
    if (!o) return { none: true };
    __tw.boat.position.set(0, 0, 0); M.accept(o.id, 'home'); sv.update(); const rep0 = M.rep, j = sv.job();
    S.g.time += j.budget + 5; if (S.g.time >= 1200) { S.g.time -= 1200; S.g.day++; }
    __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 });
    // the sky may be dawn by now: the clock only runs when there is something to steer by, so keep the sun/stars rule honest
    sv.update(); const left = !!sv.job(); S.g.time += 1; sv.update();
    return { left1: left, job: !!sv.job(), comp: __tw.compass.blind, map: __tw.map.blind, rep: [rep0, M.rep], hour: S.hour() };
  });
  check(to.none || (!to.job && !to.comp && !to.map && to.rep[0] === to.rep[1]), 'running out of time ends the voyage with no penalty and the compass back', to);

  // ---- by day the same rule is given with the sun, and it is true of the sun's drawn direction
  const sun = await page.evaluate(async () => {
    const sv = __sv.getStarVoyage(), S = __tw.state, out = [];
    for (const h of [8, 10, 13, 16, 18.5]) {
      S.g.time = h / 24 * 1200; __tw.advance(0.02); __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 });
      const c = sv.clueAt(0, 0, { x: 1900, z: -1300, name: 'Palm Ring' });
      const L = __tw.sun, d = L.position.clone().sub(L.target ? L.target.position : new (L.position.constructor)()).normalize();
      out.push({ h, kind: c.kind, line: c.lines[0], sunAz: ((Math.atan2(d.x, -d.z) * 180 / Math.PI) + 360) % 360 });
    }
    return out;
  });
  check(sun.every((s) => s.kind === 'sun' && /sun is \d+ degrees up in the/.test(s.line)), 'by day the clue uses the sun', sun.map((s) => s.line.slice(0, 70)));

  // ---- the compass and map hooks work on their own
  const hook = await page.evaluate(() => { const c = __tw.compass; c.setBlind(true); c.update(0.1); const a = c.root.classList.contains('off'); c.setBlind(false); c.update(0.1); const b = c.root.classList.contains('off'); return { a, b }; });
  check(hook.a && !hook.b, 'compass.setBlind hides and restores the strip');

  check(errors.length === 0, 'no console errors', errors.slice(0, 5));
} finally { await browser.close(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
