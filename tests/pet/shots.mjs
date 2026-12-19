// Screenshots of the ship's pet in the game (written to p4shots/pet/). Look at them; they give no verdict.
//   node --import ./tests/zone/on-index.mjs tests/pet/shots.mjs [scene,scene,...]
// scenes: noon dusk sleep beg market storm parrot tiers
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/pet/'; mkdirSync(OUT, { recursive: true });
const only = (process.argv[2] || 'noon,dusk,sleep,beg,market,storm,parrot,tiers').split(',');
const h = await open('index.html', 'play=1&hour=12&mute=1', { width: 1280, height: 720 });
h.page.setDefaultTimeout(600000);
const ev = (fn, a) => h.page.evaluate(fn, a);
await ev(async () => {
  const tw = window.__tw, T = await import('three'); tw.freeze = true; window.__T = T;
  window.__setup = async (tier, type, name, coat) => {
    const Y = await import('./shipyard.js'); tw.state.g.yard = Y.cleanYard({ tier, owned: [0, 1, 2, 3, 4, 5], up: {} }, true); tw.yard.preview(null); tw.advance(0.2);
    delete tw.state.g.pet; tw.state.emit('load', tw.state.g); tw.state.g.money = 1000; tw.pet.buy(type, name, coat);
    tw.weather.force('calm', { instant: true }); tw.boat.speed = 0; tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2;
    if (tw.boat.setAnchor) tw.boat.setAnchor(true);
    tw.player.setMode('helm'); tw.advance(0.4); tw.crew.standAt(0, tier >= 4 ? -1.7 : 0.3); tw.advance(0.4);
    tw.pet.debug.setOverride('noBirds', true); tw.pet.debug.setOverride('wet', false); tw.pet.debug.setOverride('marine', false);
  };
  // camera at a boat-space offset from the pet, looking at it
  window.__look = (off, up = 0.2, fov = 28) => {
    const gp = tw.boat.group; gp.updateMatrixWorld(true);
    const p = tw.pet.debug.rigRoot.getWorldPosition(new T.Vector3());
    const o = new T.Vector3(off[0], off[1], off[2]).applyEuler(gp.rotation);
    tw.camera.fov = fov; tw.camera.updateProjectionMatrix();
    tw.camera.position.copy(p).add(o); tw.camera.lookAt(p.x, p.y + up, p.z); tw.camera.updateMatrixWorld(true);
  };
});
const shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await h.page.screenshot({ path: OUT + name + '.png' }); console.log('wrote', OUT + name + '.png'); };

if (only.includes('noon')) {
  await ev(async () => {
    await window.__setup(1, 'cat', 'Biscuit', 0); const tw = window.__tw; tw.state.g.time = 12 / 24 * 1200; tw.advance(0.5);
    const d = tw.pet.debug; d.place(0.15, 4.0); d.force('sit', 60); tw.advance(2.5); window.__look([1.0, 0.7, -1.6], 0.25, 30);
  });
  await shot('pet-noon-deck');
  await ev(() => { const tw = window.__tw, d = tw.pet.debug; d.place(-0.4, 3.0); d.force('idle', 60); tw.advance(1.0); window.__look([-1.5, 0.8, 1.7], 0.2, 30); });
  await shot('pet-noon-deck-b');
}
if (only.includes('dusk')) {
  await ev(() => { const tw = window.__tw; tw.state.g.time = 18.7 / 24 * 1200; tw.advance(1.0); const d = tw.pet.debug; d.place(0.3, 3.4); d.force('stretch', 60); tw.advance(1.4); window.__look([1.2, 0.7, -1.4], 0.2, 30); });
  await shot('pet-dusk-deck');
}
if (only.includes('sleep')) {
  await ev(async () => {
    const tw = window.__tw; await window.__setup(1, 'cat', 'Biscuit', 1); tw.state.g.time = 23 / 24 * 1200; tw.advance(0.6);
    const d = tw.pet.debug, s = d.spot('night'); d.place(s.x, s.z); d.force('sleep', 300); tw.advance(4); window.__look([0.9, 1.1, -1.5], 0.1, 30);
  });
  await shot('pet-night-sleeping');
  await ev(() => { const tw = window.__tw; tw.state.g.time = 13 / 24 * 1200; tw.advance(0.6); const d = tw.pet.debug, s = d.spot('sun'); d.place(s.x, s.z); d.force('sleep', 300); tw.advance(4); window.__look([1.0, 0.9, -1.4], 0.1, 30); });
  await shot('pet-day-sleeping-in-the-sun');
}
if (only.includes('beg')) {
  await ev(async () => {
    const tw = window.__tw; await window.__setup(1, 'cat', 'Biscuit', 0); tw.state.g.time = 11 / 24 * 1200; tw.advance(0.5);
    const d = tw.pet.debug, q = d.layout.nearest(0.5, 4.0); d.place(q.x, q.z); d.force('idle', 60);
    tw.crew.debug.my.lx = -0.4; tw.crew.debug.my.lz = 2.6; tw.advance(0.3);
    tw.state.addCatch({ speciesId: 'snapper', name: 'Snapper', length: 38, weight: 1.6, method: 'rod' }, { nearBoat: true });
    for (let k = 0; k < 70; k++) tw.advance(0.1);
    window.__look([1.5, 0.9, -1.0], 0.3, 34);
  });
  await shot('pet-begging-at-a-catch');
  await ev(() => { const tw = window.__tw; tw.pet.rec.fed = 0.2; tw.state.g.bag.length = 0; tw.state.addCatch({ speciesId: 'sardine', name: 'Sardine', length: 20, weight: 0.12, method: 'rod' }); const v = tw.pet.view(); tw.crew.debug.my.lx = v.x - 0.5; tw.crew.debug.my.lz = v.z; tw.advance(0.3); tw.pressed.add('KeyE'); tw.advance(0.1); tw.advance(0.9); window.__look([1.0, 0.6, -0.9], 0.15, 30); });
  await shot('pet-eating-a-fish');
}
if (only.includes('market')) {
  await ev(() => {
    const tw = window.__tw; tw.state.newGame(); tw.state.g.money = 120; tw.pet.debug.setOverride('noBirds', true);
    tw.player.setMode('walk', { x: tw.market.stall.front.x, z: tw.market.stall.front.z }); tw.advance(0.5); tw.market.unlockAll(); tw.market.open();
    tw.camera.fov = 38; tw.camera.updateProjectionMatrix();
  });
  await h.page.click('.twm-groups [data-group="more"]');   // Phase 14 (SH-03): the market's tabs sit in groups; pick the group first
  await h.page.click('.twm-tabs button[data-tab="pet"]');
  await h.page.focus('input[data-key="pet-name"]'); await h.page.keyboard.type('Pepper');
  await shot('pet-market-panel');
  await h.page.click('button[data-act="pet-buy"][data-type="cat"]');
  await shot('pet-market-panel-bought');
  await ev(() => window.__tw.market.close());
}
if (only.includes('storm')) {
  await ev(async () => {
    const tw = window.__tw; await window.__setup(1, 'cat', 'Biscuit', 2); tw.state.g.time = 15 / 24 * 1200; tw.weather.force('storm', { instant: true }); tw.pet.debug.setOverride('wet', true); tw.advance(0.5);
    for (let k = 0; k < 160; k++) tw.advance(0.1);
    window.__look([1.4, 0.9, -1.3], 0.1, 30);
  });
  await shot('pet-hiding-in-the-storm');
  await ev(() => { const tw = window.__tw; tw.weather.force('calm', { instant: true }); tw.pet.debug.setOverride('wet', undefined); tw.pet.debug.setOverride('wet', false); });
}
if (only.includes('parrot')) {
  await ev(async () => {
    const tw = window.__tw; await window.__setup(1, 'parrot', 'Polly', 0); tw.state.g.time = 12 / 24 * 1200; tw.advance(0.5);
    const d = tw.pet.debug; d.perch(0); d.force('perch', 60); tw.advance(2.0); window.__look([1.4, 0.45, -1.3], 0.0, 28);
  });
  await shot('parrot-on-the-cabin-roof');
  await ev(() => { const tw = window.__tw, d = tw.pet.debug; d.perch(1); d.force('squawk', 60); tw.advance(0.5); window.__look([-1.3, 0.45, 1.2], 0.0, 26); });
  await shot('parrot-squawking');
  await ev(() => { const tw = window.__tw, d = tw.pet.debug; d.perch(0); d.force('perch', 60); tw.advance(0.4); d.hop(1); tw.advance(0.3); window.__look([-1.6, 0.5, 0.6], 0.2, 34); });
  await shot('parrot-hopping');
}
if (only.includes('tiers')) {
  for (const [tier, type, off] of [[0, 'cat', [1.2, 0.8, -1.5]], [2, 'cat', [1.4, 0.9, -1.6]], [3, 'cat', [1.5, 1.0, -1.6]], [4, 'cat', [0.9, 0.6, -0.9]], [5, 'cat', [1.2, 0.7, -1.3]],
    [0, 'parrot', [1.4, 0.4, -1.4]], [2, 'parrot', [1.6, 0.5, -1.7]], [3, 'parrot', [1.7, 0.6, -1.8]], [4, 'parrot', [0.9, 0.4, -0.9]], [5, 'parrot', [1.2, 0.5, -1.3]]]) {
    await ev(async ([tier, type, off]) => {
      const tw = window.__tw; await window.__setup(tier, type, 'Pip', 0); tw.state.g.time = 12 / 24 * 1200; tw.advance(0.5);
      const d = tw.pet.debug; if (type === 'cat') { const s = d.spot('sun'); d.place(s.x, s.z); d.force('sit', 60); } else { d.perch(Math.min(1, d.layout.perches.length - 1)); d.force('perch', 60); }
      tw.advance(2.0); window.__look(off, type === 'cat' ? 0.2 : 0.1, 30);
    }, [tier, type, off]);
    await shot(`pet-tier${tier}-${type}`);
  }
}
console.log('errors', JSON.stringify(h.errors));
await h.close();
