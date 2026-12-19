// Phase 14, shops group C (node only): what Elowen's chandlery stocks (tackle.js `sold` has 'gull'): every line is also sold at the
// Driftwood Key market, costs coins, is a bought one (not gathered), and the stock covers bait, lures and chum.
import { TACKLE } from '../../tackle.js';
let bad = 0; const ok = (n, p, i = '') => { if (!p) bad++; console.log(`${p ? 'PASS' : 'FAIL'}  ${n}  ${i}`); };
const gull = TACKLE.filter((x) => x.sold?.includes('gull'));
ok('Elowen stocks bait, lures and chum', gull.length >= 12, gull.map((x) => x.id).join(','));
ok('every line she stocks is also at the market', gull.every((x) => x.sold.includes('home')));
ok('every line she stocks costs coins and is not a gathered one', gull.every((x) => x.price > 0 && !x.gather));
ok('she stocks live bait, cut bait, lures and the chum bucket', ['live', 'cut', 'soft', 'hard', 'metal', 'troll', 'special'].every((g) => gull.some((x) => x.group === g)));
ok('the dearest lines stay at the market (skirt, plug, stickbait)', ['skirt', 'plug', 'stickbait', 'slow-pitch'].every((id) => !TACKLE.find((x) => x.id === id).sold.includes('gull')));
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
