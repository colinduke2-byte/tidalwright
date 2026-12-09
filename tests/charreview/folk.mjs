// Character review 4 (charfolk): the folk acts (folk-acts.js). A line-up of every act with its props on the home dock,
// then Gullhaven by day (people at work), the tavern in the evening (on the benches, lanterns), and the street in a storm
// (oilskins). Screenshots only: tests/town/folk-acts.mjs is the check.
//   node --import ./tests/zone/on-index.mjs tests/charreview/folk.mjs [only,names]      (acts, day, evening, storm, persons)
import { start } from './lib.mjs';
const only = process.argv[2] ? process.argv[2].split(',') : null, want = (n) => !only || only.includes(n);
const R = await start('index.html', 'play=1&hour=10&mute=1');
await R.ev(() => { const T = window.__tw; localStorage.clear(); T.menu.skipTitle && T.menu.skipTitle(); T.state.g.time = 10 / 24 * 1200; T.weather.force('calm', { instant: true }); T.advance(1); window.CR.hud(false); });

if (want('acts')) {
  for (const [name, acts] of [['folk-acts-a', ['mend', 'coil', 'saw', 'sweep', 'gut', 'write', 'knead']], ['folk-acts-b', ['hammer', 'hoe', 'haul', 'watch', 'pipe', 'lamp', 'talk', 'sit']]]) {
    await R.ev(async (acts) => {
      const T = window.__tw, FA = await import('/folk-acts.js'), C = window.CR.C, d = T.world.dock;
      __twTeleport(d.x, d.zroot + 8, 'walk'); T.advance(1); T.player.model.visible = false;
      const sys = FA.folkActs(T.scene);
      for (const q of window.__folkLine ?? []) { sys.remove(q.p); q.rig.root.parent && q.rig.root.parent.remove(q.rig.root); }
      const ids = ['jory', 'cador', 'piran', 'elowen', 'tegan', 'morwenna', 'loveday', 'pasco', 'salome', 'demelza', 'treve', 'tam', 'lamp', 'quayle', 'tam'];
      const dir = Math.sign(d.zend - d.zroot) || 1, x0 = d.x, z0 = d.zroot + dir * 9, gap = 1.45;
      window.__folkLine = acts.map((a, i) => {
        const look = FA.lookOf(ids[i % ids.length], { palette: ['islander', 'coral', 'moss', 'dusk', 'amber', 'storm'][i % 6], kit: false });
        const rig = C.buildCharacter(look), anim = C.createAnimator(rig); rig.autoLOD = false;
        const k = i - (acts.length - 1) / 2, x = x0, z = z0 + dir * k * gap;
        const gy = T.world.walkHeight ? T.world.walkHeight(x, z) : T.world.groundAt(x, z);
        rig.root.position.set(x, gy, z); rig.root.rotation.y = Math.PI / 2; T.scene.add(rig.root);
        const p = sys.add(rig, anim, { look, id: ids[i % ids.length], seed: i, kit: false }); p.want = a;
        return { rig, anim, p, gy, S: { mode: 'walk', speed: 0, grounded: true } };
      });
      const L = window.__folkLine;
      for (let f = 0; f < 60; f++) for (const q of L) { q.anim.update(1 / 30, f / 30, q.S); sys.step(q.p, 1 / 30, f / 30, { gy: q.gy, dist: 8 }); }
      window.CR.aim({ x: x0, y: L[0].gy, z: z0 }, 10.5, Math.PI / 2 - 0.25, 1.4, 0.8, 50);
    }, acts);
    await R.shot(name);
  }
  await R.ev(() => { const L = window.__folkLine; window.CR.aimRig(L[0].rig, 2.6, 0.5, 0.4, 0.8, 40); });
  await R.shot('folk-acts-close');
}
if (want('persons')) {
  // the Gullhaven townsfolk side by side, as they are now (height, build, age, pieces)
  await R.ev(async () => {
    const T = window.__tw, FA = await import('/folk-acts.js'), C = window.CR.C, d = T.world.dock, TW = await import('/town.js');
    const sys = FA.folkActs(T.scene);
    for (const q of window.__folkLine ?? []) { sys.remove(q.p); q.rig.root.parent && q.rig.root.parent.remove(q.rig.root); }
    window.__folkLine = [];
    __twTeleport(d.x, d.zroot + 8, 'walk'); T.advance(1); T.player.model.visible = false;
    const folk = T.town.folk.map((F) => F);
    const dir = Math.sign(d.zend - d.zroot) || 1, x0 = d.x, z0 = d.zroot + dir * 9, gap = 0.95;
    folk.forEach((F, i) => {
      const look = F.fa.look, rig = C.buildCharacter(look), anim = C.createAnimator(rig); rig.autoLOD = false;
      if (F.d.scale) rig.root.scale.setScalar(F.d.scale);
      const k = i - (folk.length - 1) / 2, x = x0, z = z0 + dir * k * gap, gy = T.world.walkHeight ? T.world.walkHeight(x, z) : T.world.groundAt(x, z);
      rig.root.position.set(x, gy, z); rig.root.rotation.y = Math.PI / 2; T.scene.add(rig.root);
      const p = sys.add(rig, anim, { look, id: F.d.id, seed: i, kit: false });
      window.__folkLine.push({ rig, anim, p, gy, S: { mode: 'walk', speed: 0, grounded: true } });
    });
    for (let f = 0; f < 40; f++) for (const q of window.__folkLine) { q.anim.update(1 / 30, f / 30, q.S); sys.step(q.p, 1 / 30, f / 30, { gy: q.gy, dist: 8 }); }
    window.CR.aim({ x: x0, y: window.__folkLine[0].gy, z: z0 }, 11, Math.PI / 2, 0.6, 0.95, 50);
  });
  await R.shot('folk-persons');
}
const toTown = async () => R.ev(() => { const T = window.__tw, L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk'); for (let i = 0; i < 160 && !T.town.built; i++) T.advance(0.5); T.player.model.visible = false; });
if (want('day')) {
  await toTown();
  await R.ev(() => { const T = window.__tw; T.state.g.time = 9.5 / 24 * 1200; T.advance(60); });
  const folk = await R.ev(() => window.__tw.town.folk.map((F) => ({ id: F.d.id, vis: F.rig.root.visible && !F.inside, act: F.fa.act, w: +F.fa.w.toFixed(2), stop: F.d.stops[F.si], path: F.path.length })));
  console.log('folk', JSON.stringify(folk));
  for (const f of folk.filter((q) => q.vis && q.act).slice(0, 6)) {
    await R.ev((id) => { const F = window.__tw.town.folk.find((q) => q.d.id === id); window.CR.aimRig(F.rig, 3.6, 0.6, 0.5, 0.9, 40); }, f.id);
    await R.shot('folk-day-' + f.id);
  }
  await R.ev(() => { const T = window.__tw, L = T.town.layout, h = L.spots.quayRoot ?? L.spots.head; window.CR.aim({ x: h.x, y: T.world.groundAt(h.x, h.z), z: h.z }, 16, 0.9, 6, 1, 50); });
  await R.shot('folk-street', { info: true });
}
if (want('evening')) {
  await toTown();
  await R.ev(() => { const T = window.__tw; T.state.g.time = 20.4 / 24 * 1200; });
  for (let i = 0; i < 8; i++) await R.ev(() => window.__tw.advance(10));
  await R.ev(() => { const T = window.__tw; const t = T.town.layout.spots.tavern; window.CR.aim({ x: t.x, y: T.world.groundAt(t.x, t.z), z: t.z }, 9, 0.6, 3, 1, 45); });
  const folk = await R.ev(() => window.__tw.town.folk.map((F) => ({ id: F.d.id, vis: F.rig.root.visible && !F.inside, act: F.fa.act, lan: +F.fa.layers.lantern.toFixed(2), st: F.st })));
  console.log('evening', JSON.stringify(folk));
  await R.shot('folk-tavern-evening', { info: true });
  await R.ev(() => { const T = window.__tw, F = T.town.folk.find((q) => q.fa.act === 'sit') ?? T.town.folk.find((q) => q.rig.root.visible); window.CR.aimRig(F.rig, 3.2, 0.7, 0.6, 0.8, 40); });
  await R.shot('folk-tavern-close');
  await R.ev(() => { const T = window.__tw, F = T.town.folk.find((q) => q.d.id === 'lamp'); if (F && F.rig.root.visible) window.CR.aimRig(F.rig, 4.5, 0.7, 0.8, 1.4, 45); });
  await R.shot('folk-lamplighter');
}
if (want('storm')) {
  await toTown();
  await R.ev(() => { const T = window.__tw; T.state.g.time = 11 / 24 * 1200; T.weather.force('storm', { instant: true }); for (let i = 0; i < 40; i++) T.advance(0.5); });
  const folk = await R.ev(() => window.__tw.town.folk.map((F) => ({ id: F.d.id, vis: F.rig.root.visible && !F.inside, gear: F.fa.gear })));
  console.log('storm', JSON.stringify(folk), JSON.stringify(await R.ev(() => window.__tw.weather.state.rain)));
  await R.ev(() => { const T = window.__tw, F = T.town.folk.find((q) => q.rig.root.visible && !q.inside && q.fa.gear) ?? T.town.folk.find((q) => q.rig.root.visible); window.CR.aimRig(F.rig, 4, 0.6, 0.6, 0.9, 40); });
  await R.shot('folk-storm');
}
await R.close();
