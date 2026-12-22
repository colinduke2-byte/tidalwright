// node tests/yard/custom-node.mjs : part tiers and customising, the data side (no browser): prices along the curve, old saves and old
// co-op strings keep their looks, new looks travel in the string, and every tier of a part does more than the one before.
import { register } from 'node:module';
const HULLS = await import('../../hulls.js');
register('../ship/hooks.mjs', import.meta.url);
const Y = await import('../../shipyard.js');
const S = await import('../../ship.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

// ── tiers and prices ──
// A level marked rare (parts2.js: the contest chair, the admiral's weather station) is found or won, never sold, so it is not a
// tier on the yard's price curve; the sold levels are. Phase 7 added six parts (parts2.js), all with basic, good and best.
const sold = (k) => Y.UPGRADES[k].levels.filter((q) => !q.rare);
const three = Y.UP_KEYS.filter((k) => sold(k).length === 3), other = Y.UP_KEYS.filter((k) => sold(k).length !== 3);
ok('every part but the vane (two), the crane and the bunk (one of a kind) has basic, good and best for sale',
  other.map((k) => `${k} ${sold(k).length}`).join(',') === 'vane 2,crane 1,bunk 1' && three.length === Y.UP_KEYS.length - 3, `${three.length} with three: others ${other.map((k) => `${k} ${sold(k).length}`).join(', ')}`);
ok('a rare level comes after the levels for sale and is worth more than the best of them', Y.UP_KEYS.every((k) => { const L = Y.UPGRADES[k].levels, i = L.findIndex((q) => q.rare), n = sold(k).length; return i < 0 || (i === n && L.slice(i).every((q) => q.rare && q.price > L[n - 1].price)); }),
  Y.UP_KEYS.filter((k) => Y.UPGRADES[k].levels.some((q) => q.rare)).map((k) => `${k}: ${Y.UPGRADES[k].levels.map((q) => q.price + (q.rare ? ' rare' : '')).join(', ')}`).join('; '));
const steps = []; let curve = true;
for (const k of Y.UP_KEYS) { const L = sold(k); for (let i = 1; i < L.length; i++) { const r = L[i].price / L[i - 1].price; steps.push(`${k} x${r.toFixed(2)}`); if (r < 2.4 || r > 4.01) curve = false; } }
ok('each tier for sale costs about three times the one before (2.4 to 4)', curve, steps.join(' '));
ok('every tier has its own name and a sentence that says what it does', Y.UP_KEYS.every((k) => { const L = Y.UPGRADES[k].levels; return new Set(L.map((q) => q.name)).size === L.length && L.every((q) => q.text.length > 10 && /\.$/.test(q.text)); }));
const priciest = Math.max(...Y.UP_KEYS.flatMap((k) => Y.UPGRADES[k].levels.map((q) => q.price)));
ok('the dearest part costs no more than the schooner', priciest <= Y.TIERS[2].price, priciest);

// ── what the tiers do ──
const tune = (up) => { const b = { tune: {} }; Y.applyTune(b, 1, up); return b.tune; };
const mono = (k, f, dir) => { let p = f(tune({})), good = true; for (let lv = 1; lv <= Y.UPGRADES[k].levels.length; lv++) { const v = f(tune({ [k]: lv })); if (!((v - p) * dir > 1e-9)) good = false; p = v; } return good; };
ok('keel: each tier heels less, slips less and points higher', mono('keel', (T) => T.heel, -1) && mono('keel', (T) => T.lee, -1) && mono('keel', (T) => T.point, 1));
ok('rudder: each tier turns faster', mono('rudder', (T) => T.turn, 1) && mono('rudder', (T) => T.flow, -1));
ok('sheathing: each tier is faster and quicker away', mono('copper', (T) => T.hull, 1) && mono('copper', (T) => T.acc, 1));
ok('winches: each tier moves the sheets faster', mono('winch', (T) => T.sheetRate, 1));
const rising = (a, from = 1) => a.slice(from).every((v, i) => i === 0 || v > a[from + i - 1]);
ok('livewell, platform, lanterns, flares and lookout tables rise with the tier', rising(Y.LIVE_KG) && rising(Y.BOARD_REACH, 0) && rising(Y.LAMP_REACH) && rising(Y.LAMP_GLOW) && rising(Y.FLARE_UP) && rising(Y.FLARE_SEC) && rising(Y.NEST_RANGE) && Y.BIG_KG[3] > Y.BIG_KG[2]
  && Y.ICE_LOSS[3] < Y.ICE_LOSS[2] && Y.ICE_LOSS[2] < Y.ICE_LOSS[1]);
const t0 = tune({}), t2 = tune({ keel: 2, rudder: 2, copper: 1, winch: 2 });
ok('the tiers that existed before are unchanged (deep keel, racing rudder, copper, self-tailing winches)',
  Math.abs(t2.heel / t0.heel - 0.78) < 1e-9 && Math.abs(t2.turn / t0.turn - 1.28) < 1e-9 && Math.abs(t2.hull / t0.hull - 1.05) < 1e-9 && Math.abs(t2.sheetRate - 2.2) < 1e-9);

// ── looks ──
ok('the Paint tab lists every look once', JSON.stringify(Y.LOOK_GROUPS.flatMap((g) => g[1]).sort()) === JSON.stringify([...Y.LOOK_KEYS].sort()));
ok('the looks that existed before keep their places in the co-op string', Y.LOOK_KEYS.slice(0, 7).join() === 'hull,stripe,bottom,sail,pattern,figure,flag', Y.LOOK_KEYS.join());
ok('the old sail colours keep their index and colour', Y.LOOKS.sail.opts[1][1] === '#b5523a' && Y.LOOKS.sail.opts.length === 7 && Y.LOOKS.hull.opts.length === 7);
const old = { tier: 2, owned: [0, 2], up: { keel: 2, copper: 1, lights: 1 }, look: { hull: 3, stripe: 1, bottom: 2, sail: 1, pattern: 2, figure: 1, flag: 4 }, paid: { hull: [3], sail: [1] }, name: 'Kestrel' };
const oc = Y.cleanYard(old, true), os = Y.specOf(oc, 1);
ok('an old save keeps its parts and looks', JSON.stringify(oc.up) === JSON.stringify(old.up) && JSON.stringify(oc.look) === JSON.stringify(old.look) && oc.name === 'Kestrel', oc.look);
ok('an old save builds as before: no finish, cloth, boot top or rope colour', os.look.hull === '#2b2a2e' && os.look.sail === '#b5523a' && os.look.band === '#e2b84a' && !('finish' in os.look) && !('cloth' in os.look) && !('boot' in os.look) && !('rope' in os.look), os.look);
const full = Y.cleanYard({ tier: 3, owned: [0, 3], up: Object.fromEntries(Y.UP_KEYS.map((k) => [k, 9])), look: Object.fromEntries(Y.LOOK_KEYS.map((k) => [k, Y.LOOKS[k].opts.length - 1])), name: 'Wandering Albatros' });
ok('levels and looks beyond the lists are clamped', Y.UP_KEYS.every((k) => full.up[k] === Y.UPGRADES[k].levels.length) && Y.LOOK_KEYS.every((k) => full.look[k] === Y.LOOKS[k].opts.length - 1));
const wire = Y.encodeYard(full, 3), back = Y.decodeYard(wire);
ok('the co-op string still starts with 1 and fits in 64 characters with the longest name', wire[0] === '1' && wire.length <= 64 && full.name.length === 16, `${wire.length}: ${wire}`);
ok('a guest reads every tier and look of the host', back && JSON.stringify(back.up) === JSON.stringify(full.up) && JSON.stringify(back.look) === JSON.stringify(full.look) && back.cloth === 3 && back.name === full.name && back.tier === 3);
const oldWire = `12${Y.UP_KEYS.map((k) => old.up[k] | 0).join('')}.${['hull', 'stripe', 'bottom', 'sail', 'pattern', 'figure', 'flag'].map((k) => old.look[k] | 0).join('')}.1.Kestrel`, ob = Y.decodeYard(oldWire);
ok('a string from a build before today (seven looks) reads as before', ob && JSON.stringify(ob.look) === JSON.stringify(old.look) && JSON.stringify(ob.up) === JSON.stringify(old.up) && ob.name === 'Kestrel', oldWire);
// what a build from before today does with a new string: it reads the first seven look characters and clamps levels it does not know
ok('an old build reading a new string finds its seven looks first', wire.split('.')[1].slice(0, 7) === ['hull', 'stripe', 'bottom', 'sail', 'pattern', 'figure', 'flag'].map((k) => '0123456789abcdefghijklmnopqrstuvwxyz'[full.look[k]]).join(''));
const sp = Y.specOf(Y.cleanYard({ tier: 1, owned: [0, 1], look: { finish: 2, cloth: 1, rope: 3, boot: 4, hull: 1 } }), 0);
ok('finish, cloth, boot top and rope reach the builder', sp.look.finish === 2 && sp.look.cloth === 1 && sp.look.rope === '#2f4d78' && sp.look.boot === '#27496b' && sp.look.hull === '#2c4a6e' && sp.look.band === HULLS.LIVERY[1].band, sp.look);   // (the cutter's own band as built: navy)
ok('ship.js has a wood for every finish, a cloth for every sail cloth and a metal for every sheathing', S.WOODS.length === Y.LOOKS.finish.opts.length && S.CLOTHS.length === Y.LOOKS.cloth.opts.length && S.SHEATHING.length === Y.UPGRADES.copper.levels.length + 1);
const hex = /^#[0-9a-f]{6}$/;
ok('every colour is a six-digit hex', Y.LOOK_KEYS.every((k) => Y.LOOKS[k].opts.every((o) => typeof o[1] !== 'string' || hex.test(o[1]))) && [...S.WOODS, ...S.CLOTHS, ...S.SHEATHING].every((c) => c === null || hex.test(c)));
ok('paint paid for is fleet-wide and survives a clean', JSON.stringify(Y.cleanYard({ tier: 0, paid: { finish: [1, 3, 9], cloth: [2], rope: [5], boot: [1] } }).paid) === '{"boot":[1],"finish":[1,3],"cloth":[2],"rope":[5]}', Y.cleanYard({ tier: 0, paid: { finish: [1, 3, 9], cloth: [2], rope: [5], boot: [1] } }).paid);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
