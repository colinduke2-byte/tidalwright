// Tidewright: registers each home island's worked-land plan with farmland.js (flora.js imports this once).
import { registerLand } from '../farmland.js';
import { LAND as gullhaven } from './land-gullhaven.js';
import { LAND as emberpeak } from './land-emberpeak.js';
import { LAND as palmring } from './land-palmring.js';
import { LAND as tangle } from './land-tangle.js';
import { LAND as whalebone } from './land-whalebone.js';
import { LAND as cays } from './land-cays.js';
import { LAND as stillwater } from './land-stillwater.js';
for (const [id, plan] of Object.entries({ cliffs: gullhaven, volcano: emberpeak, atoll: palmring, mangrove: tangle, whalebone, cays, kelprock: stillwater })) registerLand(id, plan);
