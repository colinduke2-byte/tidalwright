// Character review 1: the character maker (every tab), and line-ups of every option standing on the home dock at 10:00,
// plus close-ups of the face, hands and feet.   node --import ./tests/zone/on-index.mjs tests/charreview/maker.mjs [only,names]
import { start } from './lib.mjs';
const only = process.argv[2] ? process.argv[2].split(',') : null, want = (n) => !only || only.includes(n);
const R = await start('index.html', 'play=1&hour=10&mute=1');
await R.ev(() => { const T = window.__tw; localStorage.clear(); T.menu.skipTitle && T.menu.skipTitle(); T.state.g.time = 10 / 24 * 1200; T.weather.force('calm', { instant: true }); T.advance(1);
  const d = T.world.dock; __twTeleport(d.x, d.zroot - 6, 'walk'); T.advance(1); window.CR.hud(false); });

// ---- the maker panel, each tab, deck and water picture
if (want('panel')) {
  await R.ev(() => { const T = window.__tw, c = T.state.g.char; window.CR.hud(true); for (const w of window.CR.LK.WARDROBE) if (!c.owned.includes(w.id)) c.owned.push(w.id); T.charLooks.open('make'); });
  await R.shot('maker-body');
  await R.ev(() => document.querySelector('.twk [data-t="face"]').click()); await R.shot('maker-face');
  await R.ev(() => document.querySelector('.twk [data-t="clothes"]').click()); await R.shot('maker-clothes');
  await R.ev(() => document.querySelector('.twk [data-act="water"]').click()); await R.shot('maker-water');
  await R.ev(() => { window.__tw.charLooks.close(); window.CR.hud(false); });
}
// a line-up on the dock: rigs face the camera that stands down the dock
const place = async (name, list, gap = 0.95, dist = null, lookY = 0.95, fov = 32, yawCam = 0, turn = 0) => {
  const n = await R.ev(({ list, gap, turn }) => { try { const T = window.__tw, d = T.world.dock; T.player.model.visible = false; const k = window.CR.lineup(list.map((L) => (L.raw ? L.raw : window.CR.look(L))), d.x, d.zroot - 9, Math.PI / 2, gap);
    if (turn) for (const r of window.CR.rigs) { r.rig.root.rotation.y = Math.PI / 2 + turn; r.rig.root.updateMatrixWorld(true); } return k; } catch (e) { return 'ERR ' + e.message + ' ' + e.stack; } }, { list, gap, turn });
  if (typeof n === 'string') { console.log(name, n); return; }
  await R.ev(({ n, gap, dist, lookY, fov, yawCam }) => { const T = window.__tw, d = T.world.dock, y = T.world.walkHeight ? T.world.walkHeight(d.x, d.zroot - 9) : 0; window.CR.aim({ x: d.x, y, z: d.zroot - 9 }, dist ?? Math.max(3.2, n * gap * 1.1 + 1.5), Math.PI / 2 + yawCam, 0.15, lookY, dist ? fov : Math.max(fov, 44)); }, { n, gap, dist, lookY, fov, yawCam });
  await R.shot(name);
};
const WD = await R.ev(() => window.CR.LK.WARDROBE.map((w) => ({ id: w.id, slot: w.slot })));
const ofSlot = (s) => WD.filter((w) => w.slot === s).map((w) => w.id);
if (want('builds')) {
  await place('line-builds-skins', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ build: ['slight', 'average', 'sturdy'][i % 3], skin: i, hair: ['tousle', 'pony', 'bob', 'curls', 'crop'][i % 5], hairCol: i })));
  await place('line-builds-back', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ build: ['slight', 'average', 'sturdy'][i % 3], skin: i, hair: ['tousle', 'pony', 'bob', 'curls', 'crop'][i % 5], hairCol: i })), 0.95, null, 0.95, 32, 0, Math.PI);
  await place('line-builds-side', [{ build: 'slight', hat: 'none' }, { build: 'average', hat: 'none' }, { build: 'sturdy', hat: 'none' }], 1.0, 5.0, 0.95, 32, 0, Math.PI / 2);
}
if (want('hair')) {
  const H = ['tousle', 'pony', 'bob', 'curls', 'crop'];
  await place('line-hair-front', H.map((h, i) => ({ hair: h, hat: 'none', hairCol: i + 1 })), 0.8, 4.2, 1.45, 22);
  await place('line-hair-back', H.map((h, i) => ({ hair: h, hat: 'none', hairCol: i + 1 })), 0.8, 4.2, 1.45, 22, 0, Math.PI * 0.8);
}
if (want('hats')) await place('line-hats', ['none', ...ofSlot('hat')].map((h) => ({ hat: h })), 0.8, 4.4, 1.35, 24);
if (want('tops')) {
  const tops = ofSlot('top');
  await place('line-tops-a', tops.slice(0, 6).map((t) => ({ top: t })), 0.9);
  if (tops.length > 6) await place('line-tops-b', tops.slice(6).map((t) => ({ top: t })), 0.9);
  await place('line-tops-back', tops.slice(0, 6).map((t) => ({ top: t })), 0.9, null, 0.95, 32, 0, Math.PI);
}
if (want('legs')) await place('line-legs-feet', ofSlot('legs').map((l, i) => ({ legs: l, feet: ofSlot('feet')[i % ofSlot('feet').length] })), 0.9, null, 0.55, 30);
if (want('feet')) await place('line-feet', ofSlot('feet').map((f) => ({ feet: f })), 0.8, 3.2, 0.2, 26);
if (want('neck')) await place('line-neck', ['none', ...ofSlot('neck')].map((n) => ({ neck: n })), 0.8, 3.4, 1.3, 24);
if (want('dive')) {
  await place('line-costumes', ofSlot('dive').map((s) => ({ dive: s })), 0.9);
  await R.ev(() => { for (const r of window.CR.rigs) { r.rig.setSuit(true); r.rig.mask.visible = true; r.rig.LL.fin.visible = r.rig.RL.fin.visible = true; r.rig.hat.visible = false; } });
  await R.shot('line-costumes-on');
}
if (want('faces')) {
  const F = [{ eyes: 'almond', brows: 'soft', nose: 'straight', beard: 'none' }, { eyes: 'round', brows: 'thick', nose: 'broad', beard: 'full', skin: 6 }, { eyes: 'narrow', brows: 'fine', nose: 'button', beard: 'stubble', skin: 4 },
    { eyes: 'almond', brows: 'arched', nose: 'button', lashes: true, freckles: true, skin: 0, hairCol: 3, hair: 'pony' }, { eyes: 'round', brows: 'soft', nose: 'straight', skin: 7, hair: 'curls', hairCol: 0, iris: 1 }];
  await place('line-faces', F.map((f) => ({ ...f, hat: 'none' })), 0.55, 2.4, 1.55, 18);
  // one face, very close, front and three-quarter
  for (const [n, yo] of [['face-front', 0], ['face-34', 0.7], ['face-side', 1.5]]) {
    await R.ev(({ yo }) => { const T = window.__tw, d = T.world.dock; window.CR.lineup([window.CR.look({ hat: 'none', freckles: true })], d.x, d.zroot - 9, Math.PI / 2); const r = window.CR.rigs[0].rig; window.CR.aimBone(r, r.head, 0.75, yo, 0.02, 30); }, { yo });
    await R.shot(n);
  }
  await R.ev(() => { const T = window.__tw, d = T.world.dock; window.CR.lineup([window.CR.look({ hat: 'none', beard: 'full', skin: 6, eyes: 'round', brows: 'thick' })], d.x, d.zroot - 9, Math.PI / 2); const r = window.CR.rigs[0].rig; window.CR.aimBone(r, r.head, 0.75, 0.4, 0.02, 30); });
  await R.shot('face-beard');
}
if (want('hands')) {
  await R.ev(() => { const T = window.__tw, d = T.world.dock; window.CR.lineup([window.CR.look({})], d.x, d.zroot - 9, Math.PI / 2); const r = window.CR.rigs[0].rig; r.L.sh.rotation.set(-1.2, 0, 0.3); r.L.el.rotation.x = -0.6; r.setGrip('L', 0); r.R.sh.rotation.set(-1.0, 0, -0.3); r.R.el.rotation.x = -0.9; r.setGrip('R', 1); r.root.updateMatrixWorld(true); window.CR.aimBone(r, r.chest, 1.2, 0.2, 0.0, 34); });
  await R.shot('hands-open-grip');
  await R.ev(() => { const r = window.CR.rigs[0].rig; window.CR.aimBone(r, r.L.hand, 0.38, 0.4, 0.05, 34); }); await R.shot('hand-close');
}
if (want('feet')) {
  for (const f of ofSlot('feet').concat(['none'])) {
    await R.ev((f) => { const T = window.__tw, d = T.world.dock; window.CR.lineup([window.CR.look({ feet: f, legs: 'shorts' })], d.x, d.zroot - 9, Math.PI / 2); const r = window.CR.rigs[0].rig; window.CR.aimBone(r, r.LL.foot, 0.9, 0.6, 0.25, 34); }, f);
    await R.shot('foot-' + f);
  }
}
await R.close();
