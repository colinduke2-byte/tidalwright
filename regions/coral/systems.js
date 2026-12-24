// Tidewright: the far coral chain's systems (Phase 12, task 1.1). The package contract, install(ctx) -> { update, hide, dispose }.
// The generic and global modules (regions/modules.js) serve most of the chain; the chain's own systems install here, each in its
// own function, reading what task 1.3's ctx gives them (regions/loader.js header). It counts its calls so the tests can see it run.
//   village  Brightwater's people (task 2.3, village.js installVillage): drawn near the camera, talk (E), barks
//   boats    Ringwater's village outriggers (task 2.7, boats.js installBoats): two fish the lagoon, two sail between the motu; far models
//   trade    Brightwater's stall and canoe shed (task 2.4, trade.js installTrade): the keeper's talk opens the stall, E at the shed
//   stones   the reef stones of Ringwater (task 2.6, stones.js createStones): placed on the rim, read by E, saved; also api.stones
//   lights   Brightwater's lanterns, lit doors and windows, the fire pit and their far glow at night (P14 S-02, village-lights.js)
//   garden   the corals, fans and sea grass close round a diver (garden.js); drawn under water, and thinly from a deck over the shallows
//   ledges   the walls' relief: ledges and caves standing out of the face (ledges.js); drawn under water only
//   growth   what grows on those walls, in crowds: fans, plates in tiers, sponges, crusts (wallgrowth.js); drawn under water only
//   shoals   the fish close round a diver: clouds over the bommies, schools, grazers, cleaning stations (shoals.js)
//   landfall Ringwater as it is raised from the sea: its cloud, the breakers on the outer reef, terns, canoes outside the pass (landfall.js)
//   grove    the undergrowth close round whoever walks on the motu (grove.js)
import { installVillage, STALL, CANOE_SHED } from './village.js';
import { installTrade } from './trade.js';
import { installBoats } from './boats.js';
import { stonesSteps } from './stones.js';
import { installLights } from './village-lights.js';
import { installGarden } from './garden.js';
import { installLedges } from './ledges.js';
import { installWallGrowth } from './wallgrowth.js';
import { installShoals } from './shoals.js';
import { landfallSteps } from './landfall.js';
import { installGrove } from './grove.js';
import { WRECKS } from './layout.js';
import './islands/ringatoll.js';   // Ringwater's shape: village.js works out Brightwater's plan from it

/** Brightwater's people (task 2.3). */
function village(ctx) { return installVillage(ctx); }
/** Ringwater's village outriggers (task 2.7): fishing and sailing in the lagoon, placed by the game clock alone. */
function boats(ctx) { return installBoats(ctx); }
/** Brightwater's stall and canoe shed (task 2.4). */
function trade(ctx) { return installTrade(ctx, { stall: STALL, shed: CANOE_SHED }); }
/** Brightwater's lights at night (P14 S-02). */
function lights(ctx) { return installLights(ctx); }
const clear = (x, z) => WRECKS.some((W) => Math.hypot(x - W.x, z - W.z) < W.r + 16);
/** What grows on the bottom round a diver (garden.js), and the fish over it (shoals.js); clear of the wreck. */
function garden(ctx) { return installGarden({ ...ctx, clear }); }
function ledges(ctx) { return installLedges({ ...ctx, clear }); }
function growth(ctx) { return installWallGrowth({ ...ctx, clear }); }
function shoals(ctx) { return installShoals({ ...ctx, clear }); }
/** The reef stones of Ringwater (task 2.6), cut a stone a step. */
function* stones(ctx) { return yield* stonesSteps(ctx); }

/** All of it at once (a load, a teleport, a test); near.js takes installSteps, a system a frame, as she sails in. */
export function install(ctx = {}) { const g = installSteps(ctx); for (;;) { const r = g.next(); if (r.done) return r.value; } }
export function* installSteps(ctx = {}) {
  const stats = { updates: 0, hidden: false, disposed: false };
  const parts = {};
  for (const [name, fn] of [['village', village], ['trade', trade], ['boats', boats], ['stones', stones], ['lights', lights], ['garden', garden], ['ledges', ledges], ['growth', growth], ['shoals', shoals], ['landfall', landfallSteps], ['grove', installGrove]]) {
    try { const p = fn(ctx); parts[name] = p && typeof p.next === 'function' ? yield* p : p; } catch (e) { console.warn(`The far coral chain's ${name} failed to start (${e.message})`); }
    yield name;
  }
  const each = (f) => { for (const p of Object.values(parts)) if (p) f(p); };
  return {
    stats, parts, stones: parts.stones || null,
    update(dt, t, focus) { if (stats.disposed) return; stats.updates++; each((p) => p.update(dt, t, focus)); },
    hide(on = true) { stats.hidden = !!on; each((p) => p.hide(on)); },
    dispose() { if (stats.disposed) return; stats.disposed = true; each((p) => p.dispose()); },
  };
}
