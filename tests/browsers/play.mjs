// The game played through once in another browser: Firefox, or WebKitGTK (the engine family of Safari). See firefox.mjs and webkit.mjs for what they need.
//   FIREFOX=... xvfb-run -a node --import ./tests/zone/on-index.mjs tests/browsers/play.mjs firefox [folder for pictures] [region]
// Real keys and real clicks: a new game, sail, dive, walk, board, every menu, save, load the page again, Continue. The game's own fixed steps move it
// (a software renderer is far too slow to play at speed) and a few frames of every scene are drawn, so that every shader met is really compiled.
// With a region (?region=, such as north) it only starts there and draws: the helm, the deck by night, under water, ashore.
// Prints PASS or FAIL, then every console error and warning. No network is touched.
import { join } from 'node:path';
const [which = 'firefox', dir = '', region = ''] = process.argv.slice(2);
const { open } = await import(`./${which}.mjs`);
let fails = 0; const T0 = Date.now(), ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i ? '  ' + String(i).slice(0, 300) : ''}  (${Math.round((Date.now() - T0) / 1000)} s)`); };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const G = await open({ query: region ? `region=${region}&mute=1&bench=0&focuspause=0` : 'bench=0&focuspause=0', width: 800, height: 450 });
console.log(`${G.name} ${G.version}`);
const ready = async () => { for (let i = 0; i < 180; i++) { let r = null; try { r = await G.ev(() => (window.__tw && window.__tw.player && window.__tw.docking && window.__tw.firstHour ? (document.querySelector('.tw-loading') ? 'loading' : 1) : document.body ? document.body.innerText.slice(0, 200) : '')); } catch (e) { /* the page is changing */ } if (r === 1) return true; await nap(1000); } return false; };
/** Game seconds in fixed steps, nothing drawn. */
const tick = (s) => G.ev((s) => { const T = window.__tw; T.freeze = true; T.noRender = true; T.advance(s, 1 / 20); }, s);
/** A few drawn frames. */
const draw = async (name) => { const r = await G.ev(async () => { const T = window.__tw; T.freeze = true; T.noRender = false; const n0 = T.renderer.info.render.frame; for (let i = 0; i < 400 && T.renderer.info.render.frame < n0 + 2; i++) await new Promise((r) => setTimeout(r, 50)); const g = T.renderer.getContext(); const n = T.renderer.info.render.frame - n0; T.noRender = true; return { n, lost: g.isContextLost(), gl: g.getError(), programs: T.renderer.info.programs.length }; });
  if (dir) await G.shot(join(dir, `${which}-${region || 'home'}-${name}.jpg`)).catch((e) => console.log('  no picture: ' + e.message));
  ok(`${name}: frames are drawn, no GL error`, r.n > 0 && !r.lost && !r.gl, JSON.stringify(r)); };
const press = async (k, after = 0.3) => { await G.key(k, true); await nap(60); await G.key(k, false); await nap(60); await tick(after); };
const clickText = async (src) => { const at = await G.ev(async (src) => { const re = new RegExp(src); for (const e of document.querySelectorAll('button, [role=button], .twk-panel [data-act]')) { if (!e.offsetParent || e.disabled || !re.test(e.textContent.trim())) continue; e.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 60)); const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, t = document.elementFromPoint(x, y); if (t && (t === e || e.contains(t))) return { x, y }; } return null; }, src); if (!at) return false; await G.click(at.x, at.y); await nap(250); return true; };
const until = async (fn, arg, n = 40) => { for (let i = 0; i < n; i++) { const r = await G.ev(fn, arg); if (r) return r; await tick(0.25); } return null; };
/** "What's new" opens over the first minutes of a game (not in a browser that says it is automated): waits for it a while, once, and closes it with Esc. */
let newsSeen = false;
const noNews = async () => { if (newsSeen || await G.ev(() => navigator.webdriver)) return; for (let i = 0; i < 20; i++) { if (await G.ev(() => document.getElementById('tww')?.classList.contains('on'))) { newsSeen = true; await press('Escape'); ok("What's new closes with Esc", !(await G.ev(() => document.getElementById('tww').classList.contains('on')))); return; } await tick(0.25); await nap(200); } };
try {
  ok('the page loads', await ready());
  await tick(0.1);
  if (region) {
    await tick(2); await draw('helm');
    await G.ev(() => { const T = window.__tw; T.state.g.time = 22 * 50; T.weather.force('gale', { instant: true }); }); await tick(2); await draw('night');
    await G.ev(() => { const b = window.__tw.boat.position; window.__tw.player.setMode('dive', { x: b.x + 8, z: b.z + 8 }); }); await tick(1.5); await draw('dive');
  } else {
    await draw('title');
    ok('New game takes a click', await clickText('^New game'));
    ok('the character maker opens', await until(() => !!window.__tw.charLooks?.isOpen));
    await draw('looks');
    ok('Set sail takes a click', await clickText('^Set sail'));
    ok('the guide is offered', await until(() => window.__tw.firstHour.offering, null, 80));
    await noNews(); ok('the offer takes a click', await clickText('^I know my way'));
    ok('a new game at the helm', await until(() => window.__tw.player.mode === 'helm' && !window.__tw.menu.onTitle));
    await draw('helm');
    await noNews();
    // the mouse look: the click captures the mouse where the browser allows it
    const v0 = await G.ev(() => window.__tw.cam.yaw ?? 0);
    await G.click(400, 200); await nap(600); const lock = await G.ev(() => ({ api: 'requestPointerLock' in document.body, on: !!document.pointerLockElement, focus: document.hasFocus() }));
    const why = lock.on ? '' : await G.ev(() => new Promise((r) => { document.addEventListener('pointerlockchange', () => r('works when asked again'), { once: true }); document.addEventListener('pointerlockerror', () => r('refused: pointerlockerror'), { once: true }); try { const p = window.__tw.renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch((e) => r('refused: ' + e.name + ' ' + e.message)); } catch (e) { r('threw ' + e.message); } setTimeout(() => r('no answer'), 1500); })); await G.move(60, 0).catch(() => {}); await tick(0.2);
    console.log('  mouse capture:', JSON.stringify(lock), why);
    const snd = await G.ev(async () => { const { audio } = await import('/audio.js'); return audio.ctx ? { state: audio.ctx.state, t: audio.ctx.currentTime } : null; });
    // (a machine without any sound device keeps every AudioContext waiting: then a bare one made here does the same)
    const bare = snd && snd.state !== 'running' ? await G.ev(async () => { const c = new AudioContext(); c.resume().catch(() => {}); await new Promise((r) => setTimeout(r, 1500)); return c.state; }) : '';
    ok('sound starts after the first click', snd && (snd.state === 'running' || bare !== 'running'), JSON.stringify(snd) + (bare ? ` a bare AudioContext here: ${bare}` : ''));
    // sail
    const h0 = await G.ev(() => window.__tw.boat.heading);
    await G.key('KeyD', true); await tick(5); await G.key('KeyD', false); await tick(8);
    const s = await G.ev((h0) => ({ kn: window.__tw.boat.speed * 1.94, turned: Math.abs(Math.atan2(Math.sin(window.__tw.boat.heading - h0), Math.cos(window.__tw.boat.heading - h0))) }), h0);
    ok('she sails, and D turns her', s.kn > 0.5 && s.turned > 0.1, JSON.stringify(s));
    // dive, down with C
    await G.ev(() => { const T = window.__tw, r = T.world.reef; T.boat.position.set(r.x - 8, 0, r.z - 8); T.boat.speed = 0; T.player.setMode('dive', { x: r.x, z: r.z }); }); await tick(1);
    const y0 = await G.ev(() => window.__tw.player.position.y); await G.key('KeyC', true); await tick(2.5); await G.key('KeyC', false);
    const y1 = await G.ev(() => window.__tw.player.position.y); ok('C takes her down', y1 < y0 - 0.5, `${y0.toFixed(2)} to ${y1.toFixed(2)} m`);
    await draw('dive');
    // ashore: walk with W, then board with E from beside the boat
    const st = await G.ev(() => { const T = window.__tw, i = T.state.interactables.find((q) => q.id === 'market'); T.player.setMode('walk', { x: i.x + 1.5, z: i.z + 1.5 }); T.advance(0.5); return { x: T.player.position.x, z: T.player.position.z, prompt: T.player.prompt }; });
    await G.key('KeyW', true); await tick(1); await G.key('KeyW', false);
    let d = await G.ev((p) => Math.hypot(window.__tw.player.position.x - p.x, window.__tw.player.position.z - p.z), st);
    if (d < 0.5) { await G.key('KeyS', true); await tick(1); await G.key('KeyS', false); d = await G.ev((p) => Math.hypot(window.__tw.player.position.x - p.x, window.__tw.player.position.z - p.z), st); }
    ok('W and S walk her', d > 0.5, `${d.toFixed(2)} m, at "${st.prompt}"`);
    await draw('ashore');
    await G.ev(() => { const T = window.__tw, b = T.boat.position; T.player.setMode('dive', { x: b.x + 2.2, z: b.z, y: -0.5 }); T.advance(0.5); });
    const near = await until(() => (/board|climb/i.test(window.__tw.player.prompt || '') ? window.__tw.player.prompt : ''), null, 12);
    let m = ''; for (let i = 0; i < 4 && !/helm|deck/.test(m); i++) { await press('KeyE', 3); m = await G.ev(() => window.__tw.player.mode); }
    ok('E boards her', /helm|deck/.test(m), `"${near}" then ${m}`);
    // the night, for the lights and the stars
    await G.ev(async () => { const T = window.__tw; T.state.g.time = 22 * 50; }); await tick(2); await draw('night');
    // every menu by its key
    for (const [k, what] of [['KeyI', 'inv'], ['KeyM', 'map'], ['KeyJ', 'journal'], ['Escape', 'menu']]) {
      await press(k); let o = await until((w) => !!(window.__tw[w] && window.__tw[w].isOpen), what, 8);
      if (!o && what === 'menu') { await press(k); o = await until((w) => window.__tw[w].isOpen, what, 8); }   // (the first Esc only frees the mouse, as the game says)
      if (dir) await G.shot(join(dir, `${which}-home-${what}.jpg`)).catch(() => {});
      ok(`${k} opens ${what}`, o);
      if (what === 'menu') break;
      await press('Escape'); if (await G.ev((w) => window.__tw[w].isOpen, what)) await press(k); ok(`${what} closes`, !(await G.ev((w) => window.__tw[w].isOpen, what)));
    }
    await clickText('^(Settings|Controls|Graphics)'); if (dir) await G.shot(join(dir, `${which}-home-settings.jpg`)).catch(() => {}); await press('Escape', 0.1);
    if (!(await G.ev(() => window.__tw.menu.isOpen))) await press('Escape', 0.1);
    ok('Save game takes a click', await clickText('^Save game')); await nap(500);
    const was = await G.ev(() => { const T = window.__tw, k = T.state.saveKey, s = JSON.parse(localStorage.getItem(k) || 'null'); return { key: k, day: s && s.day, bytes: (localStorage.getItem(k) || '').length }; });
    ok('the save is in this browser', was.day > 0, JSON.stringify(was));
    await G.nav(); await nap(1500); ok('the page loads again', await ready()); await tick(0.1);
    ok('Continue takes a click', await clickText('^Continue'));
    ok('the game goes on where it was', await until((d) => !window.__tw.menu.onTitle && window.__tw.state.g.day === d, was.day, 40));
    await tick(1); await draw('again');
  }
} catch (e) { ok('the run went to its end', false, e.stack || e.message); }
// Safari on a Mac and Windows both have 16 textures for one fragment shader (and as many again for a vertex shader), where the software renderer here has 32
const tex = await G.ev(() => { const T = window.__tw, g = T.renderer.getContext(), X = g.getExtension('WEBGL_debug_shaders'); if (!X) return { top: [], e: 'no WEBGL_debug_shaders here' };
  const list = (sh) => { const out = []; for (const m of (X.getTranslatedShaderSource(sh) || '').matchAll(/uniform[^;]*sampler\w*\s+(\w+)(?:\[(\d+)\])?\s*;/g)) for (let i = 0; i < (Number(m[2]) || 1); i++) out.push(m[1].replace(/^_u?/, '')); return out; };   // (as the browser rewrote it: only what is really read)
  const all = T.renderer.info.programs.map((p) => { const F = list(p.fragmentShader), V = list(p.vertexShader); return { name: p.name, key: String(p.cacheKey).slice(0, 60), f: F.length, v: V.length, list: F.join(' ') }; }); all.sort((a, b) => b.f - a.f); return { n: all.length, v: Math.max(...all.map((q) => q.v)), top: all.slice(0, 3) }; }).catch((e) => ({ top: [], e: e.message }));
if (!tex.top.length) console.log('  textures not counted: ' + tex.e);
if (tex.top.length) { ok('no shader asks for more than 16 textures', tex.top[0].f <= 16 && tex.v <= 16, `${tex.n} shaders, most in one: ${tex.top[0].f}, vertex ${tex.v}`); for (const q of tex.top) console.log(`  ${q.f} ${q.name} ${q.key.replace(/\s+/g, ' ')}: ${q.list}`); }
console.log(`console errors: ${G.errors.length}`); for (const e of [...new Set(G.errors)].slice(0, 15)) console.log('  ' + e.slice(0, 1500));
console.log(`console warnings: ${G.warnings.length}`); for (const e of [...new Set(G.warnings)].slice(0, 12)) console.log('  ' + e.slice(0, 400));
ok('no console errors', G.errors.length === 0);
await G.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
