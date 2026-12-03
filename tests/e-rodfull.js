const tw = window.__tw, p = tw.player, cv = tw.renderer.domElement;
for (let i = 0; i < 50 && !tw.fishing; i++) await new Promise(r => setTimeout(r, 100));
if (!tw.fishing) return 'no fishing module';
p.tool = 'rod';
p.setMode('walk', { x: tw.world.dock.x, z: tw.world.dock.zend + 2, facing: 3.14 });
const V = tw.camera.position.constructor, d = tw.fishing.debug;
const tx = tw.world.dock.x - 5, tz = tw.world.dock.zend - 14;
const point = () => { tw.camera.updateMatrixWorld(); const v = new V(tx, 0, tz).project(tw.camera); window.dispatchEvent(new PointerEvent('pointermove', { clientX: (v.x + 1) / 2 * innerWidth, clientY: (1 - v.y) / 2 * innerHeight })); };
const adv = (s) => { for (let i = 0; i < Math.round(s * 30); i++) { point(); tw.advance(1/30); } };
const down = () => cv.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
const up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
const trace = [];
adv(1); down(); adv(0.9); up();
let t = 0; while (t < 120 && d.state !== 'bite') { adv(0.1); t += 0.1; }
trace.push('bite after ' + t.toFixed(1) + 's state ' + d.state);
if (d.state !== 'bite') return trace;
down(); adv(0.1); up(); adv(0.1);
trace.push('after hook ' + d.state);
const n0 = tw.log.entries.length; let held = false; t = 0;
while (t < 180 && tw.log.entries.length === n0 && ['fight','hooked','reel'].some(s => String(d.state).includes(s) ) || (t < 2)) {
  const want = d.tension < 0.6; if (want && !held) { down(); held = true; } else if (!want && held) { up(); held = false; }
  adv(1/30); t += 1/30;
}
if (held) up();
adv(2);
trace.push('end state ' + d.state + ' after ' + t.toFixed(1) + 's; logged ' + (tw.log.entries.length - n0), JSON.stringify(tw.log.entries.at(-1)));
return trace;
