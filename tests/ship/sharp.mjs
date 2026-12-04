// How crisp each tier reads at the same on-screen size: node tests/ship/sharp.mjs <label> [mode]
// Renders the boat alone (everything else hidden, flat sky background) from the side and from the stern quarter, the
// camera at a distance proportional to the boat's length so every tier fills the frame alike, and saves
// p4shots/boats/<label>-sharp-t<tier>-<view>.png. tests/ship/sharp.py scores them (edge density inside the boat).
// mode: '' as is; other values flip one suspected cause at a time (see the page code below) to see what it does.
import { open, ROOT } from '../zone/harness.mjs';
const label = process.argv[2] || 'now', mode = process.argv[3] || '';
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
for (let t = 0; t < 4; t++) for (const view of ['side', 'quarter']) {
  await h.page.evaluate(async ([t, view, mode]) => {
    const { boat, advance, player, yard, state, scene, camera } = __tw;
    const THREE = await import('three');
    const Y = await import('./shipyard.js');
    yard.preview({ tier: t, owned: [0, 1, 2, 3], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    __tw.freeze = true; state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.autoTrim = true;
    advance(10);
    const T = Y.TIERS[t], L = T.loa, mid = T.mid;
    // hide the world: keep the boat's group, the lights
    const keep = new Set(); boat.group.traverseAncestors((o) => keep.add(o)); keep.add(boat.group);
    for (const c of scene.children) c.visible = keep.has(c) || c.isLight;
    scene.background = new THREE.Color('#9fd3ee'); if (scene.fog) { if ('far' in scene.fog) { scene.fog.near = 1e4; scene.fog.far = 2e4; } if ('density' in scene.fog) scene.fog.density = 0; }
    const hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position;
    const W = (x, y, z) => new THREE.Vector3(p.x + x * c + z * s, p.y + y, p.z - x * s + z * c);
    const D = L * (view === 'side' ? 2.1 : 2.4), tgt = W(0, T.mastH * 0.38, mid);
    camera.position.copy(view === 'side' ? W(-D, D * 0.12, mid) : W(D * 0.45, D * 0.35, mid - D * 0.83));
    camera.fov = 40; camera.updateProjectionMatrix(); camera.lookAt(tgt);
    boat.viewFade(camera.position, null, false, 0.016);
  }, [t, view, mode]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/boats/${label}-sharp-t${t}-${view}.png` });
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
