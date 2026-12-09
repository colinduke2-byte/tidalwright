// Shared helpers for the character review screenshots (Phase 8, charreview). Screenshots only: they give no verdict.
//   import { start } from './lib.mjs'; const R = await start('index.html', 'play=1&hour=10&mute=1');
// R.ev(fn, arg)   evaluate in the page;  R.shot(name)   1280x720 picture into p8shots/character/<name>.png (deviceScaleFactor 1)
// In the page: window.CR = { T (three), look(L) -> rig opts, lineup(list, x, z, yaw, gap) -> rigs, aimAt(obj|vec, dist, yaw, up, lookY, fov) }.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
export const OUT = ROOT + 'p8shots/character/';
mkdirSync(OUT, { recursive: true });

export async function start(page = 'index.html', query = 'play=1&hour=10&mute=1', size = { width: 1280, height: 720 }) {
  const h = await open(page, query, size);
  h.page.setDefaultTimeout(900000);
  const ev = (fn, a) => h.page.evaluate(fn, a);
  await ev(async () => {
    const tw = window.__tw; tw.freeze = true;
    const T = await import('three'), C = await import('/character.js'), LK = await import('/looks-char.js');
    const st = document.createElement('style'); st.id = 'cr-hide'; st.textContent = '.twc-hint, .tw-tips, #tips { display: none !important; }'; document.head.appendChild(st);
    const rigs = [];
    const CR = window.CR = {
      T, C, LK, rigs,
      hud(on) { let s = document.getElementById('cr-nohud'); if (!on && !s) { s = document.createElement('style'); s.id = 'cr-nohud'; s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); } if (on && s) s.remove(); },
      look: (L) => LK.lookOpts({ ...LK.defaultLook(), ...L }),
      // a row of idle rigs standing at (x, z), facing yaw, spread sideways by gap
      lineup(list, x, z, yaw = 0, gap = 1.0, pose = null) {
        for (const r of rigs) { r.rig.root.parent && r.rig.root.parent.remove(r.rig.root); }
        rigs.length = 0;
        const sx = Math.cos(yaw), sz = -Math.sin(yaw);
        list.forEach((o, i) => {
          const rig = C.buildCharacter(o), anim = C.createAnimator(rig); rig.autoLOD = false;
          const k = i - (list.length - 1) / 2, px = x + sx * k * gap, pz = z + sz * k * gap;
          const gy = tw.world.walkHeight ? tw.world.walkHeight(px, pz) : tw.world.groundAt(px, pz);
          rig.root.position.set(px, gy, pz); rig.root.rotation.y = yaw; tw.scene.add(rig.root);
          const S = { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0, ...(pose || {}) };
          for (let f = 0; f < 40; f++) anim.update(1 / 30, f / 30 + i * 0.7, S);
          rig.root.updateMatrixWorld(true);
          rigs.push({ rig, anim, S });
        });
        return rigs.length;
      },
      clear() { for (const r of rigs) r.rig.root.parent && r.rig.root.parent.remove(r.rig.root); rigs.length = 0; },
      // camera at dist from a point, around it by yaw (0 = in front of something facing +z), up metres higher, looking at its y + lookY
      aim(p, dist, yaw, up = 0, lookY = 1, fov = 40) {
        const c = tw.camera; c.fov = fov; c.updateProjectionMatrix();
        c.position.set(p.x + Math.sin(yaw) * dist, p.y + lookY + up, p.z + Math.cos(yaw) * dist); c.lookAt(p.x, p.y + lookY, p.z); c.updateMatrixWorld(true);
      },
      // camera on a rig's root, relative to the way it faces
      aimRig(rig, dist, yawOff = 0, up = 0.2, lookY = 1.0, fov = 40) {
        rig.root.updateWorldMatrix(true, false);
        const p = rig.root.getWorldPosition(new T.Vector3()), q = rig.root.getWorldQuaternion(new T.Quaternion());
        const f = new T.Vector3(0, 0, 1).applyQuaternion(q); f.y = 0; f.normalize();
        CR.aim(p, dist, Math.atan2(f.x, f.z) + yawOff, up, lookY, fov);
      },
      // aim at a bone of a rig (world position)
      aimBone(rig, bone, dist, yawOff = 0, up = 0, fov = 30) {
        rig.root.updateWorldMatrix(true, true);
        const p = bone.getWorldPosition(new T.Vector3()), q = rig.root.getWorldQuaternion(new T.Quaternion());
        const f = new T.Vector3(0, 0, 1).applyQuaternion(q); f.y = 0; f.normalize();
        const a = Math.atan2(f.x, f.z) + yawOff, c = tw.camera; c.fov = fov; c.updateProjectionMatrix();
        c.position.set(p.x + Math.sin(a) * dist, p.y + up, p.z + Math.cos(a) * dist); c.lookAt(p); c.updateMatrixWorld(true);
      },
      playerRig: () => tw.player.model.userData.rig,
      freezeCam() { if (!tw.cam.__upd) { tw.cam.__upd = tw.cam.update; tw.cam.update = () => {}; } },
      thawCam() { if (tw.cam.__upd) { tw.cam.update = tw.cam.__upd; delete tw.cam.__upd; } },
      info() { const r = tw.renderer.info.render; return { tris: r.triangles, calls: r.calls }; },
    };
  });
  const shots = [];
  return {
    h, ev, page: h.page, shots,
    async shot(name, { info = false } = {}) {
      await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      await h.page.screenshot({ path: OUT + name + '.png', timeout: 900000 });
      shots.push(name);
      const i = info ? await ev(() => window.CR.info()) : null;
      console.log('shot', name, i ? JSON.stringify(i) : '');
    },
    async close() { console.log('console errors:', h.errors.length ? h.errors.slice(0, 10).join('\n') : 'none'); await h.close(); },
  };
}
