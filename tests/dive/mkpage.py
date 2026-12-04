#!/usr/bin/env python3
# Rebuilds index-dive.html from the current index.html plus agent I's wiring (and zones + discoveries for the test page).
# python3 tests/dive/mkpage.py
import os, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
s = open(os.path.join(root, 'index.html')).read()
def rep(a, b, need=True):
    global s
    if a not in s:
        if need: sys.exit('mkpage: anchor not found: ' + a[:70])
        return
    s = s.replace(a, b, 1)
# --- dive wiring (what the lead copies) ---
rep("import { createWeather } from './weather.js';", "import { createWeather } from './weather.js';\nimport { createDive } from './dive.js';")
rep("const settings = createSettings(", "const dive = createDive({ scene, camera, renderer, player, ocean, world, state, cam,\n  uiOpen: () => menu.isOpen || market.isOpen || inv.isOpen || !!(map && map.isOpen) || !!(journal && journal.isOpen) || !!window.__tw?.lobby?.isOpen });   // underwater look, dive light (L), sound\nconst settings = createSettings(")
rep("'KeyC', 'Space',", "'KeyC', 'KeyL', 'Space',")
rep("swim · ${K('C')} down · ${K('Space')} up · ${K('Shift')} fast (scares fish) · ${spear}${low}", "swim where you look · ${K('C')} down · ${K('Space')} up · ${K('Shift')} fast (scares fish) · ${spear}${dive.light.owned ? ` · ${K('L')} light` : ''}${low}")
rep("{ keys, pressed, camYaw: cam.yaw, locked:", "{ keys, pressed, camYaw: cam.yaw, lookY: cam.lookY, locked:")
rep("    reefLife.update(dt, clock.t, player.position, 'helm');\n", "    reefLife.update(dt, clock.t, player.position, 'helm');\n    ZONES_PAUSED    dive.update(dt);   // after view() (camera, sky) and zones.update\n")
rep("  reefLife.update(dt, t, player.position, player.mode);\n", "  reefLife.update(dt, t, player.position, player.mode);\n  ZONES_LIVE  dive.update(dt);   // after view() (camera, sky) and zones.update\n")
rep("window.__tw = { scene,", "window.__tw = { dive, scene,")
# --- other agents' modules this page needs to test against (not part of the dive wiring) ---
if 'createZones' not in s:
    rep("import { createDive } from './dive.js';", "import { createDive } from './dive.js';\nimport { createZones } from './zones.js';")
    rep("const state = createGameState();", "const zones = createZones({ scene, world, ocean, camera });\n{ const reefCollide = world.reefCollide; world.reefCollide = (p, r) => { const a = reefCollide ? reefCollide(p, r) : false; const b = zones.collide(p, r); return a || b; }; }\nconst state = createGameState();")
    s = s.replace('ZONES_PAUSED', "zones.update(dt, clock.t, focus, player.mode);\n").replace('ZONES_LIVE', "zones.update(dt, t, focus, player.mode);\n")
    rep("window.__tw = { dive,", "window.__tw = { zones, dive,")
else:
    s = s.replace('ZONES_PAUSED', '').replace('ZONES_LIVE', '')
if 'createDiscoveries' not in s:
    rep("import { createDive } from './dive.js';", "import { createDive } from './dive.js';\nimport { withDiscoveries, createDiscoveries } from './discoveries.js';")
    rep("createWorld(scene, { kinds: isleKinds,", "createWorld(scene, { kinds: withDiscoveries(isleKinds),")
    rep("const boatMarker = createBoatMarker(", "const discoveries = createDiscoveries({ scene, world, state, player, ocean, camera, market });\ncam.solidAt = discoveries.solidAt;\nconst boatMarker = createBoatMarker(")
    rep("  life.update(dt, t, player.position);\n", "  life.update(dt, t, player.position);\n  discoveries.update(dt, t, focus);\n")
    rep("window.__tw = {", "window.__tw = { discoveries,")
# --- test hook ---
rep("window.__tw = {", """window.__twTeleport = (x, z, mode = 'dive', y = null, yaw = 0, pitch = null) => {
  boat.position.set(x + 60, 0, z + 60); boat.speed = 0;
  player.setMode(mode, { x, z, y: y ?? undefined, facing: yaw }); player.velocity.set(0, 0, 0);
  cam.reset(yaw, pitch); cam.settle();
};
window.__tw = {""")
open(os.path.join(root, 'index-dive.html'), 'w').write(s)
print('index-dive.html written,', len(s), 'bytes')
