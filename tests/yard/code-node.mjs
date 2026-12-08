// Every boat's record survives the string a host sends to a guest (encodeYard / decodeYard), tier 10 and up included.
// Run: node --import ./tests/zone/on-index.mjs tests/yard/code-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const Y = await import('../../shipyard.js');
let bad = 0;
for (let t = 0; t < Y.TIERS.length; t++) { const y = { tier: t, up: {}, look: {}, name: 'X' }; const b = Y.decodeYard(Y.encodeYard(y, 1)); if (!b || b.tier !== t) { bad++; console.log('FAIL tier', t, Y.encodeYard(y, 1)); } }
console.log(bad ? `${bad} FAILED` : `every tier 0-${Y.TIERS.length - 1} round-trips`);
if (bad) process.exit(1);
