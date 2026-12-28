// Save-file robustness (browser): each fixture is put into localStorage before the page loads, then Continue is clicked with the real mouse.
//   [TW_TIDE=low|high] node --import ./tests/zone/on-index.mjs tests/saves/saves-browser.mjs [fixture-file ...] [--part=1/6]      (no names: all of them)
//   All eleven take about ten minutes on a busy machine: --part=1/6 to --part=6/6 run them in six goes, --part=1/11 and so on one save at a time.
// Good saves: the game runs for 10 seconds with no console errors; after a save and a reload the coins and the position come back (within 1 m).
// Bad saves (damaged, newer version): Continue says in plain words that the save could not be loaded, nothing throws, the stored text is untouched.
import { readFileSync } from 'node:fs';
import { open } from '../dive/harness.mjs';

// Checks that fail because of a real bug in the game. Each entry is "fixture: check name"; one that starts to pass is reported as FIXED
// and fails the run, so the list cannot go stale. (none found yet)
const EXPECTED_FAILURES = [];

const GOOD = [
  { file: 'fresh.json', key: 'tidewright.save.v1' },
  { file: 'midgame.json', key: 'tidewright.save.v1' },
  { file: 'old-version.json', key: 'tidewright.save.v1' },
  { file: 'missing-newer.json', key: 'tidewright.save.v1' },
  { file: 'unknown-extra.json', key: 'tidewright.save.v1' },
  { file: 'damaged-bag-null.json', key: 'tidewright.save.v1', bag: 0 },   // the entries that are not fish are dropped, the rest of the game loads (saves-node.mjs)
  { file: 'creative.json', key: 'tidewright.save.creative.v1', label: 'Continue the Creative sandbox' },
];
const BAD = ['damaged-truncated.json', 'damaged-garbage.json', 'damaged-null.json', 'newer-version.json'];
const args = process.argv.slice(2), part = args.map((a) => /^--part=(\d+)\/(\d+)$/.exec(a)).find(Boolean), only = args.filter((a) => !a.startsWith('--'));
if (args.some((a) => a.startsWith('--')) && !(part && +part[1] >= 1 && +part[1] <= +part[2])) { console.log('FAIL the part is written --part=1/6'); process.exit(1); }
if (part) { const all = [...GOOD.map((g) => g.file), ...BAD].filter((f) => !only.length || only.includes(f)); only.splice(0, only.length, ...all.filter((f, i) => i % +part[2] === +part[1] - 1)); if (!only.length) { console.log('ALL PASS (nothing in this part)'); process.exit(0); } }
for (const f of only) if (!BAD.includes(f) && !GOOD.some((g) => g.file === f)) { console.log('FAIL no such save in this test: ' + f); process.exit(1); }
// TW_TIDE=low | high: the good saves are given a time at the lowest or the highest water of a spring tide (the next one after their own day), so they are loaded with the sea down or up.
const TIDE = process.env.TW_TIDE || '', { tidePhase, tideRange } = await import('../../tides.js');
function atTide(text) {
  let g; try { g = JSON.parse(text); } catch { return text; } if (!TIDE || !g || typeof g !== 'object' || !Number.isFinite(g.day)) return text;
  for (let T = (g.day - 1) * 24; T < (g.day + 40) * 24; T += 0.05) if (tideRange(T) > 1.13 && Math.abs(tidePhase(T) - (TIDE === 'low' ? 0.004 : 0.5)) < 0.003) { g.day = Math.floor(T / 24) + 1; g.time = (T % 24) * 50; delete g.moon; break; }
  return JSON.stringify(g);
}
const fixture = (f) => atTide(readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'));

let fails = 0, current = '';
const ok = (name, cond, info = '') => {
  const key = current + ': ' + name;
  if (EXPECTED_FAILURES.includes(key)) { if (cond) { console.log('FIXED (remove from EXPECTED_FAILURES) ' + key); fails++; } else console.log('XFAIL ' + key + (info ? '  ' + info : '')); return; }
  console.log((cond ? 'PASS ' : 'FAIL ') + key + (info ? '  ' + info : '')); if (!cond) fails++;
};

// Puts the fixture in storage once per browser session: a reload inside the test must see what the game saved, not the fixture again.
const seed = (key, text) => `try { if (!sessionStorage.getItem('__fixture')) { localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(text)}); sessionStorage.setItem('__fixture', '1'); } } catch (e) {}`;

async function realClickButton(h, label) {
  const at = await h.ev((label) => {
    const e = [...document.querySelectorAll('.twm .twm-btn')].find((b) => b.textContent.trim().startsWith(label)); if (!e) return null;
    const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
    return { x, y, hit: !!top && (top === e || e.contains(top)), top: top && top.tagName + '.' + String(top.className).slice(0, 40) };
  }, label);
  if (!at) { console.log('  no button "' + label + '"'); return false; }
  if (!at.hit) { console.log('  button "' + label + '" is covered by ' + at.top); return false; }
  await h.page.mouse.click(at.x, at.y); return true;
}
const snap = (h) => h.ev(() => { const T = window.__tw, g = T.state.g, p = T.player.position, b = T.boat.position;
  return { money: g.money, day: g.day, bag: g.bag.length, hold: g.hold.length, owned: JSON.stringify(g.yard && g.yard.owned), journal: Object.keys((g.journal && g.journal.p) || {}).length,
    p: [p.x, p.z], b: [b.x, b.z], mode: T.player.mode, paused: T.state.paused, time: g.time }; });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boot = async (key, text) => {
  const h = await open('index.html', 'mute=1', { width: 1280, height: 720, init: seed(key, text) });
  h.page.setDefaultTimeout(120000);
  return h;
};

for (const { file, key, label = 'Continue', bag } of GOOD) {
  if (only.length && !only.includes(file)) continue;
  current = file; console.log('--- ' + file);
  const src = JSON.parse(fixture(file));
  const h = await boot(key, fixture(file));
  ok('the title offers Continue for this save', await h.ev((l) => [...document.querySelectorAll('.twm .twm-btn')].some((b) => b.textContent.trim().startsWith(l)), label));
  ok('Continue takes a real mouse click', await realClickButton(h, label));
  await h.page.waitForTimeout(2500);
  await h.ev(() => { window.__tw.advance(0.5); });
  const s0 = await snap(h);
  ok('the game is out of the menu and running', s0.paused === false);
  if (TIDE) { const w = await h.ev(async () => { const { SEA } = await import('/sealevel.js'), T = window.__tw, b = T.boat.position, p = T.player; return { sea: +SEA.y.toFixed(2), boat: +b.y.toFixed(2), swell: +T.ocean.heightAt(b.x, b.z, T.clock.t).toFixed(2), ground: +T.world.groundAt(b.x, b.z).toFixed(2), mode: p.mode, py: +p.position.y.toFixed(2), pg: +T.world.groundAt(p.position.x, p.position.z).toFixed(2) }; });
    ok('the sea stands at ' + TIDE + ' springs', Math.abs(w.sea - (TIDE === 'low' ? -0.51 : 0.51)) < 0.03, JSON.stringify(w)); ok('the boat floats on it, or lies on the ground', Math.abs(w.boat - w.swell) < 0.6 || w.boat > w.swell && w.ground > w.sea - 1.2, JSON.stringify(w)); }
  ok('coins are the saved coins', s0.money === src.money, `${s0.money} vs ${src.money}`);
  ok('day is the saved day', s0.day === src.day);
  ok('bag, hold and journal counts are the saved ones', s0.bag === (bag ?? src.bag.length) && s0.hold === src.hold.length && s0.journal === Object.keys((src.journal && src.journal.p) || {}).length);
  if (src.yard && src.mode && src.mode.id === 'creative') ok('Creative: the saved boats are still owned (the sandbox unlocks every boat on load, by design)', src.yard.owned.every((t) => JSON.parse(s0.owned).includes(t)), s0.owned);
  else if (src.yard) ok('owned boats are the saved ones', s0.owned === JSON.stringify(src.yard.owned), s0.owned);
  // ten seconds of real play, with the real frame loop
  const t0 = s0.time, d0 = s0.day;
  await h.ev(() => { window.__tw.freeze = false; window.__frames = 0; const f = () => { window.__frames++; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await h.page.waitForTimeout(10000);
  const s1 = await snap(h);
  const frames = await h.ev(() => window.__frames);
  ok('the game ran for 10 seconds (frames were drawn)', frames > 0, frames + ' frames');
  if (src.mode && src.mode.freeze) ok('Creative: time is held as saved', s1.day === d0 && Math.abs(s1.time - t0) < 1);
  else ok('the clock moved while it ran', s1.day !== d0 || s1.time !== t0, `${t0} -> ${s1.time}`);
  ok('no console errors in 10 seconds of play', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
  // save, reload, Continue again: the same coins and the same place
  await h.ev(() => { window.__tw.freeze = true; });
  await h.page.waitForTimeout(300);
  const before = await snap(h);
  ok('saving works', await h.ev(() => window.__tw.state.save()));
  await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
  await h.ev(() => { window.__tw.freeze = true; });
  ok('Continue after the reload takes a real mouse click', await realClickButton(h, label));
  await h.page.waitForTimeout(2500);
  await h.ev(() => { window.__tw.advance(0.2); });
  const after = await snap(h);
  ok('coins come back after save and reload', after.money === before.money, `${after.money} vs ${before.money}`);
  ok('day and bag come back', after.day === before.day && after.bag === before.bag && after.hold === before.hold);
  ok('the player is in the same place within 1 m', dist(after.p, before.p) <= 1, dist(after.p, before.p).toFixed(2) + ' m');
  ok('the boat is in the same place within 1 m', dist(after.b, before.b) <= 1, dist(after.b, before.b).toFixed(2) + ' m');
  ok('still the same mode of travel', after.mode === before.mode, before.mode + ' -> ' + after.mode);
  ok('no console errors after the reload', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
  await h.browser.close();
}

for (const file of BAD) {
  if (only.length && !only.includes(file)) continue;
  current = file; console.log('--- ' + file);
  const h = await boot('tidewright.save.v1', fixture(file));
  const had = await h.ev(() => !!document.querySelector('.twm [data-act="continue"]'));
  ok('the title still offers Continue (the save is there, it is just not readable)', had);
  ok('Continue takes a real mouse click', await realClickButton(h, 'Continue'));
  await h.page.waitForTimeout(1500);
  const r = await h.ev(() => ({ msg: (document.querySelector('.twm .twm-msg') || {}).textContent || '', paused: window.__tw.state.paused, onTitle: !!document.querySelector('.twm [data-act="new"]'),
    stored: localStorage.getItem('tidewright.save.v1') }));
  ok('a plain message says the save could not be loaded', /could not be loaded/i.test(r.msg) && /damaged|newer version/i.test(r.msg), JSON.stringify(r.msg));
  ok('the player is left on the title screen, game paused', r.paused === true && r.onTitle);
  ok('the stored save is not touched', r.stored === fixture(file));
  await h.ev(() => { window.__tw.freeze = false; });
  await h.page.waitForTimeout(3000);   // the frame loop runs on the title: nothing may write over the save
  ok('the stored save is still not touched after the loop ran', (await h.ev(() => localStorage.getItem('tidewright.save.v1'))) === fixture(file));
  ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
  await h.browser.close();
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
