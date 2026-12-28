// A saved game to a file and back in another browser, with real clicks, a real download, the real clipboard and the browser's own file input.
//   FIREFOX=... xvfb-run -a node tests/browsers/files.mjs <firefox|webkit|chromium> [plain|framed|locked]      (see firefox.mjs and webkit.mjs for what they need)
//   plain: the page itself. framed: in a sandboxed frame that may download. locked: in one that may not, where the text is the way out.
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const [which = 'firefox', how = 'plain', PIC] = process.argv.slice(2), KEY = 'tidewright.save.v1';
const { open } = await import(`./${which}.mjs`);
let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${which} ${how}: ${n}${i !== '' ? '  ' + String(i).slice(0, 260) : ''}`); };
const nap = (ms) => new Promise((r) => setTimeout(r, ms)), dir = mkdtempSync(join(process.env.TW_TMP || tmpdir(), 'tw-dl-'));
const framed = how !== 'plain', opts = { width: 1000, height: 700, downloads: dir };
const G = await open(framed ? { ...opts, page: 'tests/browsers/frame.html', query: how === 'framed' ? 'down=1' : '' } : { ...opts, query: 'mute=1&bench=0&prewarm=0&focuspause=0' });
console.log(`${G.name} ${G.version}`);
const ev = (fn, arg) => (framed && G.crossFrame ? G.ev(fn, arg, true) : framed ? G.ev((a) => { const w = window.frames[0]; return w ? w.eval('(' + a.s + ')')(a.arg) : null; }, { s: fn.toString(), arg }) : G.ev(fn, arg));
const word = () => ev(() => document.querySelector('.twm').innerText.replace(/\s+/g, ' '));
const click = async (a) => { const at = await ev((a) => { const e = document.querySelector(`.twm [data-act="${a}"]`); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, a); if (!at) { ok('there is a button ' + a, false, await word()); return; } await G.click(at.x, at.y); await nap(700); };
const until = async (fn, s, arg) => { for (let i = 0; i < s * 2; i++) { let r = null; try { r = await fn(arg); } catch (e) { /* still loading */ } if (r) return r; await nap(500); } return null; };
const pick = async (path) => { await G.pick(path, () => click('file-pick'), framed); await nap(1200); };
try {
  const mid = readFileSync(new URL('../saves/fixtures/midgame.json', import.meta.url), 'utf8'), g = JSON.parse(mid), name = `tidewright-day-${g.day}.json`;
  ok('the page loads', await until(() => ev(() => !!(window.__tw && window.__tw.player && window.__tw.fishing && window.__tw.firstHour && !document.querySelector('.tw-loading'))), 170));
  await ev(([k, t]) => { const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.setItem(k, t); T.menu.refresh(); }, [KEY, mid]);
  await click('move'); await click('file-save');
  const file = await until(() => readdirSync(dir).find((f) => f === name), how === 'locked' ? 4 : 10);
  if (how === 'locked') ok('no download can come', !file); else ok('the file arrives', !!file && JSON.parse(readFileSync(join(dir, file), 'utf8')).save.day === g.day, readdirSync(dir).join());
  ok('the screen says what to do when no file appears', /If no file appears, copy the saved game as text instead/.test(await word()));
  await click('file-copy'); ok('Copy says that it copied', /Copied\. Paste it into an empty text file/.test(await word()), await word());
  if (PIC) await G.shot(join(PIC, `files-${which}-${how}.jpg`)).catch(() => {});
  // what is on the clipboard: pasted with Ctrl+V into a box over the page
  await ev(() => { const t = document.createElement('textarea'); t.id = 'pasted'; t.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99999'; for (const k of ['keydown', 'keyup']) window.addEventListener(k, (e) => { if (document.getElementById('pasted')) e.stopImmediatePropagation(); }, true); document.body.append(t); });
  await G.click(300, 300); await nap(200); await ev(() => document.getElementById('pasted').focus());
  await G.key('ControlLeft', true); await G.key('KeyV', true); await G.key('KeyV', false); await G.key('ControlLeft', false); await nap(800);   // key-ok: paste
  const text = await ev(() => { const t = document.getElementById('pasted'), v = t.value; t.remove(); return v; });
  let day = 0; try { day = JSON.parse(text).save.day; } catch (e) { /* not the game */ } ok('and the whole game is on the clipboard', day === g.day, text.length + ' characters');
  // "another computer": a small game of its own there, then the file (or the text, saved as one)
  await ev(([k, t]) => { const o = JSON.parse(t); o.day = 2; o.money = 31; localStorage.setItem(k, JSON.stringify(o)); window.__tw.menu.refresh(); }, [KEY, mid]);
  const txt = join(dir, 'my game.txt'); writeFileSync(txt, text);
  await pick(file && how !== 'locked' ? join(dir, file) : txt);
  ok('the file is read: what is in it is shown', new RegExp(`Day ${g.day}, `).test(await word()), await word());
  await click('file-yes'); await nap(1500);
  ok('Load this game: it plays', await ev((d) => !window.__tw.menu.isOpen && window.__tw.state.g.day === d, g.day));
  ok('the game it replaced is the newest backup', await ev((k) => JSON.parse(localStorage.getItem(`tidewright.backup.${k}.1`)).day, KEY) === 2);
  // (Chromium notes a refused download, and a focus() asked for before the first click in a frame of another site: neither stops anything)
  ok('no page error', !G.errors.filter((e) => !/Download is disallowed|not allowed to download|sandbox|focus-without-user-activation/i.test(e)).length, G.errors.join(' | '));
} catch (e) { ok('the run ends', false, e.stack); }
await G.close(); rmSync(dir, { recursive: true, force: true }); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
