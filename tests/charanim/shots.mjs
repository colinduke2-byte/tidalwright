// Pictures of the character animation wave (charanim): the named action clips and sitting, the idle bank, moods and
// talk, the hat on its cord, standing on a heeled deck. Screenshots only, no verdict.
//   node --import ./tests/zone/on-index.mjs tests/charanim/shots.mjs [acts,sit,faces,hat,deck,idles]
// Pictures go to p8shots/character/anim-*.png (1280 x 720).
import { start } from '../charreview/lib.mjs';
const only = process.argv[2] ? process.argv[2].split(',') : null, want = (n) => !only || only.includes(n);
const R = await start('index.html', 'play=1&hour=10&mute=1');
await R.ev(() => { const T = window.__tw; localStorage.clear(); T.menu.skipTitle && T.menu.skipTitle(); T.state.g.time = 10 / 24 * 1200; T.weather.force('calm', { instant: true }); T.advance(1); window.CR.hud(false); T.player.model.visible = false; });
// a row of rigs on the dock root, each with its own animator state S, run for `secs`; camera from the front-quarter
const row = (list, secs, cam) => R.ev(([list, secs, cam]) => {
  const T = window.__tw, CR = window.CR, d = T.world.dock;
  CR.clear();
  const gap = cam.gap ?? 1.3, z0 = d.zroot - 9 + (list.length - 1) / 2 * gap, x = d.x, mids = [];   // the open sand the maker line-ups use, a row along z facing +x
  list.forEach((S, i) => {
    const rig = CR.C.buildCharacter({ ...CR.look(S.look ?? {}), seed: i + 3 }), anim = CR.C.createAnimator(rig); rig.autoLOD = false;
    const z = z0 - i * gap, gy = T.world.walkHeight ? T.world.walkHeight(x, z) : T.world.groundAt(x, z);
    rig.root.position.set(x, gy, z); rig.root.rotation.y = Math.PI / 2; T.scene.add(rig.root);
    const S2 = { mode: 'walk', speed: 0, grounded: true, ...S }; delete S2.look;
    if (S2.groundN) S2.groundN = new CR.T.Vector3(...S2.groundN).normalize();
    else if (S2.mode === 'walk' || S2.mode === undefined) S2.ground = (gx, gz) => (T.world.walkHeight ? T.world.walkHeight(gx, gz) : T.world.groundAt(gx, gz));   // feet planted on the sand
    if (S2.face) { Object.assign(rig.face, S2.face); delete S2.face; }
    if (S2.react) { anim.update(1 / 30, 0, S2); anim.react(S2.react); }
    for (let f = 0; f < secs * 30; f++) anim.update(1 / 30, 1 + f / 30, S2);
    rig.root.updateMatrixWorld(true);
    CR.rigs.push({ rig, anim, S: S2 }); mids.push(rig.root.position);
  });
  const p = mids[Math.floor(mids.length / 2)].clone(); p.z = (mids[0].z + mids[mids.length - 1].z) / 2;
  CR.aim(p, cam.dist, Math.PI / 2 + (cam.yaw ?? 0.35), cam.up ?? 0.4, cam.lookY ?? 0.9, cam.fov ?? 40);
  return CR.rigs.map((r) => r.anim.state).join(' | ');
}, [list, secs, cam]);
if (want('acts')) {
  console.log(await row([{ act: 'carry' }, { act: 'carry:shoulder' }, { act: 'carry:side' }, { act: 'haul' }, { act: 'lantern' }, { act: 'talk' }], 2, { dist: 7.5 })); await R.shot('anim-acts-a');
  console.log(await row([{ act: 'lean' }, { act: 'pipe' }, { act: 'work:mend' }, { act: 'work:coil' }, { act: 'work:saw' }, { act: 'work:sweep' }], 2, { dist: 7.5 })); await R.shot('anim-acts-b');
  console.log(await row([{ act: 'work:roll' }, { act: 'work:gut' }, { act: 'work:hammer' }, { act: 'work:lamp' }, { act: 'work:scrub' }, { act: 'work:dig' }], 2, { dist: 7.5 })); await R.shot('anim-acts-c');
  console.log(await row([{ act: 'carry', speed: 1.8 }, { act: 'lantern', speed: 1.8 }, { act: 'talk', speed: 1.4 }], 1.5, { dist: 5.5, yaw: 1.2 })); await R.shot('anim-acts-walking');
}
if (want('sit')) {
  console.log(await row([{ seat: 0.35 }, { seat: 0.45 }, { seat: 0.6 }, { seat: 0.45, act: 'work:mend' }, { seat: 0.45, act: 'talk' }, { seat: 0.45, act: 'pipe' }], 2, { dist: 7, yaw: 0.8 })); await R.shot('anim-sit');
}
if (want('idles')) {
  const L = [{ react: 'stretch' }, { react: 'shade' }, { react: 'hat' }, { react: 'knife' }, { react: 'rub' }, { react: 'cheer' }];
  console.log(await row(L, 1.0, { dist: 7.5 })); await R.shot('anim-idles');
  console.log(await row([{ rain: 1, storm: 0.8 }, { rain: 1, react: 'wipe' }, { speed: 0, groundN: [0.25, 1, 0] }], 1.6, { dist: 4.5 })); await R.shot('anim-weather');
}
if (want('faces')) {
  const M = ['', 'smile', 'grin', 'laugh', 'gasp', 'shout', 'frown', 'grimace'];
  console.log(await row(M.map((m) => ({ face: { mood: m } })), 1.0, { dist: 2.6, gap: 0.42, lookY: 1.62, up: 0.05, yaw: 0.25, fov: 34 })); await R.shot('anim-faces');
}
if (want('hat')) {
  // the hat on its cord: treading water and a crawl, shown on the dock planks (stand-ins: no water under them)
  console.log(await row([{ mode: 'swim', speed: 0 }, { mode: 'swim', speed: 1.5, stroke: 2 }], 1.5, { dist: 3.4, yaw: 2.4, up: 0.6, lookY: 0.4 })); await R.shot('anim-hat-cord');
}
if (want('deck')) {
  console.log(await row([{ mode: 'crew', groundN: [0, 1, 0] }, { mode: 'crew', groundN: [0.18, 1, 0] }, { mode: 'crew', groundN: [0.36, 1, 0] }], 2, { dist: 4.2, yaw: 0, up: 0.1, lookY: 0.5 })); await R.shot('anim-deck-heel');
}
await R.close();
