// Island places on land and in the cliffs (Phase 4, agent T): one object for index.html to wire.
//
//   const places = createIslandPlaces({ scene, world, state, player, log, ocean, hemi, danger?, hidden? });
//   places.update(dt, t, focus, camera)   in step(), after discoveries.update (streams the cave, crystals, eruption, tide HUD)
//   places.afterSky(scene, look, focus)    in view(), right after sky.update: the eruption's orange sky and haze
//   places.collide(p, r) / airAt(p)        chained onto player.collide / player.airAt (the tide-gate cave)
//   places.solidAt(x, y, z)                chained onto cam.solidAt
//   places.boatGround(x, z)                chained into boatWorld.groundAt (the cave buttress)
//   places.places                          [{ id, name, kind, x, z, found }] for the map and journal
//   places.onFind(fn)                      fn(place) the first time a place is found
//   places.tides                           tides.js clock: height(T), phase(T), text(), biteSpeed(x, z) for fishing.js BITE_HOOKS.speed
//   places.warmCloudyAt(x, z)              0..1, the sea after an eruption night (also exported from emberpeak.js)
//   places.ember, places.gull              the two runtimes (tests: ember.forceEruption(k), gull.forceGate(v), gull.buildNow())
import * as THREE from 'three';
import { createTides } from '../tides.js';
import { createEmberpeak, warmCloudyAt } from './emberpeak.js';
import { createGullhaven } from './gullhaven.js';
import CRATER_SPECIES from './crater-species.js';

const CSS = `
.isx-toast { position: fixed; left: 50%; top: calc(136px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font: 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
  pointer-events: none; text-align: center; max-width: min(520px, calc(100vw - 64px)); z-index: 21; }
.isx-toast.show { opacity: 1; transform: translate(-50%, 0); }
.isx-toast b { color: #ffd27a; font-weight: 600; } .isx-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.isx-toast.warn b { color: #ffb4a0; }`;

function makeUI() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.className = 'isx-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let tt = 0;
  return {
    last: null,
    toast(title, sub = '', warn = false) {
      this.last = { title, sub, warn };
      el.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; el.classList.toggle('warn', !!warn); el.classList.add('show');
      clearTimeout(tt); tt = setTimeout(() => el.classList.remove('show'), 4200);
    },
  };
}

export function createIslandPlaces({ scene, world, state, player = null, log = null, ocean = null, hemi = null, danger = null, hidden = () => false }) {
  const ui = makeUI();
  const root = new THREE.Group(); root.name = 'isx-places'; scene.add(root);
  const findFns = [];
  const onPlace = (p) => { for (const fn of findFns) { try { fn(p); } catch (e) { console.error(e); } } };
  const tides = createTides({ state, hidden });
  const ember = createEmberpeak({ scene, world, state, player, log, danger, ocean, ui, root, species: CRATER_SPECIES, onPlace });
  const gull = createGullhaven({ world, state, player, ui, root, onPlace });
  const glows = [];
  const api = {
    ui, tides, ember, gull, root,
    places: [...ember.places, ...(gull ? gull.places : [])],
    onFind(fn) { findFns.push(fn); return () => { const i = findFns.indexOf(fn); if (i >= 0) findFns.splice(i, 1); }; },
    warmCloudyAt,
    update(dt, t, focus, camera = null) {
      tides.update(dt);
      ember.update(dt, t, focus, camera);
      if (gull) { gull.update(dt, t, focus); gull.checkArches(focus); }
      // pulse the glints and glow-worms (poi-props glowPoints)
      glows.length = 0; root.traverse((o) => { if (o.userData.tick) glows.push(o); });
      for (const o of glows) o.userData.tick(t);
    },
    afterSky(sceneArg, look, focus) { ember.afterSky(sceneArg || scene, look, hemi, focus); },
    collide(p, r) { return gull ? gull.collide(p, r) : false; },
    airAt(p) { return gull ? gull.airAt(p) : false; },
    solidAt(x, y, z) { return gull ? gull.solidAt(x, y, z) : false; },
    boatGround(x, z) { return gull ? gull.boatGround(x, z) : null; },
  };
  return api;
}
