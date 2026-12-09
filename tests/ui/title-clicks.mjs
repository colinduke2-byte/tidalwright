// The title screen works with real mouse clicks: New game opens the character maker, Set sail starts play, and after
// that nothing invisible covers the screen. (Demo 8 shipped with an empty full-screen overlay that ate every click:
// barks.js's container had the same class as the job board's dimmed backdrop.)
// node --import ./tests/zone/on-index.mjs tests/ui/title-clicks.mjs
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'mute=1', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { page } = h;
await page.evaluate(() => { window.__tw.freeze = false; });
// a real mouse click at the button's centre (the page renders slowly here, so no actionability wait); first check
// that the button itself is what the mouse would hit there
const realClick = async (sel) => {
  const at = await h.ev((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)), top: top && top.tagName + '.' + String(top.className).slice(0, 40) }; }, sel);
  if (!at) { console.log('  no element ' + sel); return false; }
  if (!at.hit) { console.log('  covered by ' + at.top); return false; }
  await page.mouse.click(at.x, at.y); return true;
};
const clicked = await realClick('[data-act="new"]');
ok('New game takes a real mouse click on the title screen', clicked);
await page.waitForTimeout(1500);
ok('New game opens the character maker', await h.ev(() => !!window.__tw.charLooks?.isOpen));
const sailed = await realClick('.twk-panel [data-act="done"]');
ok('Set sail takes a real mouse click', sailed);
await page.waitForTimeout(1500);
const cover = await h.ev(() => {
  const out = [];
  for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.4], [0.75, 0.6], [0.5, 0.85]]) {
    const el = document.elementFromPoint(innerWidth * fx, innerHeight * fy);
    if (el && el.tagName !== 'CANVAS') out.push(el.tagName + '.' + String(el.className).slice(0, 40));
  }
  const full = [...document.body.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect();
    return s.position === 'fixed' && s.pointerEvents !== 'none' && s.display !== 'none' && s.visibility !== 'hidden' && r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9; })
    .map((e) => e.tagName + '.' + String(e.className).slice(0, 40));
  return { out, full, paused: window.__tw.state.paused };
});
ok('in play, the middle of the screen is the game, not a hidden layer', cover.out.length === 0, JSON.stringify(cover.out));
ok('in play, no full-screen layer catches the mouse', cover.full.length === 0, JSON.stringify(cover.full));
ok('the game is running after Set sail', cover.paused === false);
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
