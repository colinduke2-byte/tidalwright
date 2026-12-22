// Old saves in the real page: node --import ./tests/zone/on-index.mjs tests/oneworld/saves-page.mjs <outdir> [fixture ...]   (through blane.sh)
//   a version 3 save from a far shore is put in the browser before the page opens; Continue, and the player is on that shore in the one sea; the
//   old text is kept before the first write; the game then saves as version 4, and that save loads at the same place. Pictures: the place, the map.
import { readFileSync } from 'node:fs';
import { open } from '../dive/harness.mjs';
const [out, ...names] = process.argv.slice(2); let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); };
const KEY = 'tidewright.save.v1', COPY = 'tidewright.backup.before-update.' + KEY, t0 = Date.now(), list = names.length ? names : ['v3-coral', 'v3-north', 'v3-sea'];
const fx = (n) => {
  if (n !== 'rock') return readFileSync(new URL(`../saves/fixtures/history/${n}.json`, import.meta.url), 'utf8');
  // the sloop at anchor off Longfjord's old outer coast, where the coast has grown rock since (tests/saves/old-shore-node.mjs does them all); on her deck
  const g = JSON.parse(fx('v3-north')); g.world.boat = { x: -3300, z: -820, heading: 1, anchor: 1, reef: 0 }; g.world.player = { mode: 'deck', x: -3300, z: -820, lx: 0.3, lz: 2.4, lf: 0.4 }; return JSON.stringify(g);
};
const h = await open('index.html', 'mute=1', { width: 960, height: 540, init: `if (!localStorage.getItem('${KEY}')) localStorage.setItem('${KEY}', ${JSON.stringify(fx(list[0]))});` });
const frame = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 82 }); };
for (const [i, n] of list.entries()) {
  const text = fx(n), old = JSON.parse(text);
  const A = await h.ev(async ([KEY, COPY, text, first]) => {
    const tw = __tw, st = tw.state; tw.freeze = true; tw.noRender = true; if (!first) { localStorage.removeItem(COPY); localStorage.setItem(KEY, text); }
    const btn = [...document.querySelectorAll('.twm .twm-btn')].find((b) => b.textContent.trim().startsWith('Continue'));   // the title's own Continue, once
    let loaded = false; if (first && btn) { btn.click(); loaded = st.g.version === 4; } else { loaded = st.load(); if (loaded) await tw.menu.onContinue(); } const kept = localStorage.getItem(COPY) === text;
    for (let k = 0; k < 60 && !tw.regionLoader.near?.every?.((q) => q); k++) await new Promise((r) => setTimeout(r, 50));
    tw.advance(1.5); const R = await import('./region.js'), p = tw.player.position;
    return { loaded, kept, v: st.g.version, money: st.g.money, day: st.g.day, mode: tw.player.mode, p: [Math.round(p.x), +p.y.toFixed(1), Math.round(p.z)], g: +tw.world.groundAt(p.x, p.z).toFixed(1), boat: [Math.round(tw.boat.position.x), Math.round(tw.boat.position.z)], rules: R.REGION.id };
  }, [KEY, COPY, text, i === 0]);
  console.log(((Date.now() - t0) / 1000).toFixed(0), 's in');
  ok(`${n}: loads, and the old text is kept`, A.loaded && A.kept && A.v === 4, JSON.stringify(A));
  ok(`${n}: the money and the day are as they were`, A.money === old.money && A.day === old.day);
  ok(`${n}: ${old.world.player.mode === 'walk' ? 'on foot on dry land' : 'aboard'}`, old.world.player.mode === 'walk' ? A.mode === 'walk' && A.g > -0.8 : A.g < -2 && (old.world.player.mode !== 'deck' || A.mode === 'crew'));
  await h.adv(1); await h.ev(() => { __tw.noRender = false; }); await h.adv(0.1); await frame('save-' + n);
  const B = await h.ev(([KEY, COPY, text]) => { __tw.noRender = true; const st = __tw.state; st.save({ now: true }); const s = JSON.parse(localStorage.getItem(KEY)), p0 = __tw.player.position.clone(); const again = st.load(); __tw.menu.onContinue(); __tw.advance(0.3); return { v: s.version, kept: localStorage.getItem(COPY) === text, again, off: +__tw.player.position.distanceTo(p0).toFixed(1) }; }, [KEY, COPY, text]);
  ok(`${n}: saves as version 4 and comes back to the same place, the old copy still there`, B.v === 4 && B.kept && B.again && B.off < 3, JSON.stringify(B));
}
await h.ev(() => { __tw.noRender = false; __tw.map.open(); __tw.advance(0.1); }); await new Promise((r) => setTimeout(r, 600)); await frame('save-map'); await h.ev(() => __tw.map.close());
ok('no console errors', h.errors.length === 0, [...new Set(h.errors)].slice(0, 12).join(' | ').slice(0, 3000));
await h.browser.close(); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(fails ? 1 : 0);
