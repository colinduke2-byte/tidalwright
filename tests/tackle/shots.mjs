// Screenshots for the tackle work, in p4shots/tackle/: node tests/tackle/shots.mjs [which]
// which: lineup | popper | troll | box | shop | night | all (default)
import { open } from './harness.mjs';
const which = process.argv[2] || 'all', want = (k) => which === 'all' || which === k;
const h = await open('index-tackle.html', 'play=1&mode=walk&px=0.5&pz=-49.5&face=3.14&cam=3.14&tool=rod&t=10');
await h.ev(() => { const tw = __tw; tw.freeze = true; tw.cam.debug.forceFallback?.(); tw.player.aim = null; tw.state.g.money = 9999;
  for (const x of tw.fishing.tackle.list) if (x.sold?.includes('home')) tw.fishing.tackle.buy(x.id);
  tw.fishing.tackle.add('sandworm', 6); tw.fishing.tackle.add('hermit-crab', 2); tw.fishing.tackle.select('bait'); tw.advance(0.5); });

if (want('lineup')) {
  // every bait and lure in rows, high over the dock against the sky, with its name under it
  await h.ev(() => {
    const tw = __tw, THREE = tw.scene.constructor && window.THREE_REF, f = tw.fishing, looks = f.debug.looks, cam = tw.camera;
    tw.noRender = true;
    const items = f.tackle.list.filter((x) => x.mode !== 'chum');
    const cols = 8, gapX = 0.75, gapY = 0.6, y0 = 60, z0 = -49.5;
    cam.position.set(0, y0, z0 + 5.4); cam.lookAt(0, y0, z0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const labels = [];
    items.forEach((x, i) => {
      const m = looks.get(x.id), r = Math.floor(i / cols), c = i % cols, n = Math.min(cols, items.length - r * cols);
      m.visible = true; m.position.set((c - (n - 1) / 2) * gapX, y0 + 1.1 - r * gapY * 1.35, z0);
      m.rotation.set(0.25, Math.PI / 2 + 0.35, 0); const s = (x.id === 'teaser' ? 0.85 : x.id === 'sabiki' ? 0.75 : 1.5) * looks.drawK(x.id); m.scale.setScalar(s);
      if (x.id === 'sabiki') { m.rotation.set(0, Math.PI / 2, 0); m.position.y += 0.28; }
      if (x.id === 'teaser') m.position.x += 0.25;
      if (x.glow) looks.glow(m, true, 0);
      const p = m.position.clone(); p.y -= 0.24; p.project(cam);
      labels.push([x.name, (p.x * 0.5 + 0.5) * innerWidth, (-p.y * 0.5 + 0.5) * innerHeight]);
    });
    const box = document.createElement('div'); box.id = 'lineup-labels';
    box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:30;font:600 11px system-ui;color:#08202f';
    for (const [t, x, y] of labels) { const d = document.createElement('div'); d.textContent = t; d.style.cssText = `position:absolute;left:${x}px;top:${y}px;transform:translateX(-50%);background:rgba(255,255,255,0.75);padding:1px 5px;border-radius:4px;white-space:nowrap`; box.appendChild(d); }
    document.body.appendChild(box);
    for (const el of document.body.children) if (el !== tw.renderer.domElement && el !== box && el.tagName !== 'SCRIPT') { el.dataset.lineupVis = el.style.visibility; el.style.visibility = 'hidden'; }
    tw.renderer.render(tw.scene, cam);
  });
  await h.page.screenshot({ path: (await import('./harness.mjs')).OUT + 'lineup.png' });
  await h.ev(() => { document.getElementById('lineup-labels')?.remove(); for (const el of document.body.children) if (el.dataset.lineupVis != null) { el.style.visibility = el.dataset.lineupVis; delete el.dataset.lineupVis; } const L = __tw.fishing.debug.looks; L.hideAll(); for (const k in L.meshes) L.meshes[k].scale.setScalar(1); __tw.noRender = false; });
}

const castWith = async (id, hold = 0.6) => h.ev(([id, hold]) => {
  const tw = __tw, f = tw.fishing, d = f.debug, el = tw.renderer.domElement;
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })), up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  if (d.rawState !== 'idle') { tw.pressed.add('Escape'); tw.advance(1.6); }
  f.tackle.select(id); tw.advance(0.2); d.noBite = true;
  down(); tw.advance(hold); up(); let t = 0; while (d.rawState !== 'wait' && t < 5) { tw.advance(0.1); t += 0.1; }
  return d.rawState;
}, [id, hold]);

if (want('popper')) {
  await castWith('popper', 0.35);
  // tap, tap, tap: the camera close behind the angler; shoot a frame just after a pop
  await h.ev(() => { const tw = __tw, el = tw.renderer.domElement, d = tw.fishing.debug;
    const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })), up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
    for (let i = 0; i < 3; i++) { down(); tw.advance(1 / 30); up(); tw.advance(0.6); }
    down(); tw.advance(1 / 30); up(); tw.advance(0.12);
    const b = d.bobber, c = tw.camera; c.position.set(b.x + 2.2, 1.6, b.z + 3.2); c.lookAt(b.x, 0, b.z); tw.noRender = true; tw.renderer.render(tw.scene, c); });
  await h.page.screenshot({ path: (await import('./harness.mjs')).OUT + 'popper-splash.png' });
  // the same moment from the angler's view
  await h.ev(() => { const tw = __tw, el = tw.renderer.domElement; tw.noRender = false;
    const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })), up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
    down(); tw.advance(1 / 30); up(); tw.advance(0.12); });
  await h.shot('popper-angler');
}

if (want('box')) {
  await castWith('spoon', 0.7);
  await h.ev(() => { const tw = __tw; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT' })); tw.pressed.add('KeyT'); tw.advance(0.5);
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true })); window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true })); tw.advance(0.1); });
  await h.shot('tackle-box');
  await h.ev(() => { const tw = __tw; window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT' })); tw.advance(2); });
}

if (want('shop')) {
  await h.ev(() => { const tw = __tw; if (tw.fishing.debug.rawState !== 'idle') { tw.pressed.add('Escape'); tw.advance(1.6); } tw.market.open(); });
  await h.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Tackle'); b?.click(); });
  await h.page.waitForTimeout(300);
  await h.shot('shop-tackle');
  await h.page.evaluate(() => { const s = document.querySelector('.twm-rows')?.parentElement; if (s) s.scrollTop = 900; });
  await h.shot('shop-tackle-2');
  await h.ev(() => { __tw.market.close?.(); });
}

if (want('night')) {
  // the glow jig at night, hopped off the bottom under the dock lights
  await h.ev(() => { const tw = __tw; tw.state.g.time = 22.5 / 24 * 20 * 60; tw.advance(0.5); });
  await castWith('glow', 0.5);
  await h.ev(() => { const tw = __tw, d = tw.fishing.debug; tw.advance(3); const b = d.bobber, c = tw.camera; c.position.set(b.x + 1.6, b.y + 0.9, b.z + 2.4); c.lookAt(b.x, b.y, b.z); tw.noRender = true; tw.renderer.render(tw.scene, c); });
  await h.page.screenshot({ path: (await import('./harness.mjs')).OUT + 'glow-night.png' });
  await h.ev(() => { const tw = __tw; tw.noRender = false; tw.pressed.add('Escape'); tw.advance(1.6); tw.state.g.time = 10 / 24 * 20 * 60; tw.advance(0.5); });
}

if (want('troll')) {
  // the trolling spread: skirted lure 28 m astern, flasher teaser off the stern quarter, boat on a reach in open water
  const r = await h.ev(() => {
    const tw = __tw, f = tw.fishing, d = f.debug, el = tw.renderer.domElement;
    const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })), up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
    if (d.rawState !== 'idle') { tw.pressed.add('Escape'); tw.advance(1.6); }
    __twTeleport(800, 600, 'walk'); tw.advance(0.2);
    tw.boat.position.set(800, 0, 600); tw.player.setMode('helm'); tw.advance(0.5);
    tw.cam.debug.forceCapture?.(true);
    f.tackle.select('skirt'); if (!f.tackle.teaserOn) f.tackle.select('teaser'); d.noBite = true;
    tw.boat.heading = tw.ocean.wind.dir + 1.7; tw.keys.add('KeyW'); tw.advance(5); tw.keys.delete('KeyW'); tw.advance(3);
    down(); tw.advance(0.1); up(); tw.advance(14);
    return { state: d.rawState, troll: d.trolling, lure: d.lure, teaser: d.teaser.out, speed: tw.boat.speed, hint: document.querySelector('.fx-status')?.textContent + ' / ' + document.querySelector('.fx-sub')?.textContent };
  });
  console.log('troll', JSON.stringify(r));
  await h.ev(() => { const tw = __tw, B = tw.boat, c = tw.camera, hd = B.heading;
    c.position.set(B.position.x + Math.sin(hd) * 6 + Math.cos(hd) * 7, 7.5, B.position.z + Math.cos(hd) * 6 - Math.sin(hd) * 7);
    c.lookAt(B.position.x - Math.sin(hd) * 18, 0, B.position.z - Math.cos(hd) * 18); tw.noRender = true; tw.renderer.render(tw.scene, c); });
  await h.page.screenshot({ path: (await import('./harness.mjs')).OUT + 'trolling-spread.png' });
  await h.ev(() => { __tw.noRender = false; });
  await h.shot('trolling-game-cam');
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
