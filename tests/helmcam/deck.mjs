// Deck walk (agent HC): E at the helm -> on deck, walk, E beside the tiller -> back at the helm; she sails on and does not
// spin out while nobody steers; E at the rail by the dock -> ashore; Space on deck -> over the side; a wave knocks you off the deck.
// node tests/helmcam/deck.mjs     (served from disk through Playwright routing)
import { open } from '../zone/harness.mjs';
const T = await open('index.html', 'play=1', { width: 960, height: 540 });
let fails = 0;
const ok = (name, c, extra = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${name}${extra ? ' | ' + extra : ''}`); };
await T.ev(() => { localStorage.clear(); const tw = window.__tw; tw.freeze = true; tw.noRender = true; });
const S = () => T.ev(() => { const tw = window.__tw, p = tw.player, b = tw.boat, m = tw.crew.debug.my;
  return { mode: p.mode, prompt: p.prompt, lx: m.lx, lz: m.lz, spd: b.speed, h: b.heading, yr: b.yawRate, hoist: b.hoist, crewed: b.crewed, py: p.position.y,
    deckY: b.position.y, x: p.position.x, z: p.position.z, transit: p.animState.transit, hint: document.getElementById('hint')?.textContent || '' }; });
const adv = (s) => T.ev((s) => window.__tw.advance(s), s);
const press = (k) => T.ev((k) => window.__tw.pressed.add(k), k);
const hold = (k, s) => T.ev(([k, s]) => { const tw = window.__tw; tw.keys.add(k); tw.advance(s); tw.keys.delete(k); }, [k, s]);
const f = (x, n = 2) => (+x).toFixed(n);

// out on a beam reach in open water, up to speed
await T.ev(() => { const tw = window.__tw, b = tw.boat, wd = tw.ocean.wind.dir;
  for (let r = 300; r < 3000; r += 100) { const x = b.position.x + r, z = b.position.z + r; if (tw.world.groundAt(x, z) < -30) { b.position.x = x; b.position.z = z; break; } }
  b.heading = wd + Math.PI / 2; tw.cam.reset(b.heading); tw.cam.settle(); });
await adv(25);
let s = await S();
ok('at the helm under way', s.mode === 'helm' && s.spd > 0.5, `speed ${f(s.spd)} m/s, prompt "${s.prompt}"`);
ok('the helm offers to leave it', s.prompt === 'E leave the helm' && /leave the helm/.test(s.hint), s.hint.slice(0, 120));
const spd0 = s.spd;
// let go while she is still turning (A held until the moment E is pressed)
await T.ev(() => { const tw = window.__tw; tw.keys.add('KeyA'); tw.advance(1); tw.keys.delete('KeyA'); tw.pressed.add('KeyE'); tw.advance(0.3); });
s = await S();
ok('E at the helm: standing on deck beside the tiller', s.mode === 'crew' && Math.hypot(s.lx, s.lz + 2.15) < 0.75, `mode ${s.mode}, deck spot (${f(s.lx)}, ${f(s.lz)}), prompt "${s.prompt}"`);
ok('the prompt offers the helm back', s.prompt === 'E take the helm', s.prompt);
// nobody steering for 40 s: she sails on and holds her course
let maxYr = 0, h0 = s.h, minSpd = 99;
for (let i = 0; i < 40; i++) { await adv(1); const q = await S(); maxYr = Math.max(maxYr, Math.abs(q.yr)); minSpd = Math.min(minSpd, q.spd); if (q.mode !== 'crew') { ok('still on deck', false, q.mode); break; } }
s = await S();
const turned = Math.atan2(Math.sin(s.h - h0), Math.cos(s.h - h0));
ok('she sails on with nobody steering (sails up, way on)', s.crewed && s.hoist > 0.99 && minSpd > 0.6 * spd0, `speed at the helm ${f(spd0)} -> lowest ${f(minSpd)} -> now ${f(s.spd)} m/s, hoist ${f(s.hoist)}`);
ok('she does not spin out', Math.abs(turned) < 0.8 && maxYr < 0.3, `heading change in 40 s ${f(turned, 3)} rad, largest yaw rate ${f(maxYr, 3)} rad/s`);
// walk forward along the deck, then back to the tiller
await hold('KeyW', 1.2); s = await S();
const fwd = s.lz;
ok('W walks forward on the deck', s.mode === 'crew' && fwd > -1.6, `deck spot (${f(s.lx)}, ${f(s.lz)}), feet ${f(s.py - s.deckY)} m above the boat origin`);
ok('away from the tiller E offers something else', s.prompt !== 'E take the helm', `"${s.prompt}"`);
await hold('KeyS', 2.0); s = await S();
ok('S walks back to the tiller', s.lz < -1.5 && s.prompt === 'E take the helm', `deck spot (${f(s.lx)}, ${f(s.lz)}), prompt "${s.prompt}"`);
// walk far: the deck keeps us aboard (crew.constrain)
await hold('KeyA', 3); s = await S();
ok('the rail keeps us on the deck', s.mode === 'crew' && Math.abs(s.lx) < 1.2, `deck spot (${f(s.lx)}, ${f(s.lz)})`);
await hold('KeyD', 3); await hold('KeyS', 2);
// back to the tiller and take it
await T.ev(() => { const m = window.__tw.crew.debug.my; m.lx = 0.3; m.lz = -1.9; }); await adv(0.3);
await press('KeyE'); await adv(0.3); s = await S();
ok('E beside the tiller: back at the helm', s.mode === 'helm', `mode ${s.mode}, prompt "${s.prompt}"`);
const hA = s.h; await hold('KeyA', 2); s = await S();
ok('steering works again', Math.abs(Math.atan2(Math.sin(s.h - hA), Math.cos(s.h - hA))) > 0.1, `A for 2 s turned her ${f(s.h - hA, 3)} rad`);
// Space on deck: over the side
await press('KeyE'); await adv(0.3);
await T.ev(() => { const m = window.__tw.crew.debug.my; m.lx = -0.8; m.lz = 0.9; }); await adv(0.2);
await press('Space'); await adv(1.5); s = await S();
ok('Space on deck: over the side into the water', s.mode === 'swim', `mode ${s.mode}`);
// back aboard (to the helm), stand up, a wave knocks us off the deck
await T.ev(() => { const tw = window.__tw, p = tw.player, b = tw.boat; b.speed = 0; p.position.x = b.position.x + Math.cos(b.heading) * 2.2; p.position.z = b.position.z - Math.sin(b.heading) * 2.2; tw.advance(0.4); tw.pressed.add('KeyE'); tw.advance(2.5); });
s = await S(); ok('climbed back aboard to the helm', s.mode === 'helm', s.mode);
await press('KeyE'); await adv(0.3);
const kn = await T.ev(() => { const tw = window.__tw, b = tw.boat; return tw.player.knockOverboard(Math.cos(b.heading), -Math.sin(b.heading)); });
await adv(1.5); s = await S();
ok('a breaking wave knocks us off the deck', kn && s.mode === 'swim', `knockOverboard ${kn}, mode ${s.mode}`);
// at the dock: E at the helm stands up, E at the rail on the dock side steps ashore
await T.ev(() => { const tw = window.__tw, p = tw.player, b = tw.boat, d = tw.world.dock;
  b.position.x = d.x + 5.0; b.position.z = d.zend + 1.5; b.heading = 0; b.speed = 0; p.setMode('helm'); tw.cam.reset(0); tw.cam.settle(); tw.advance(0.3); });
const park = () => T.ev(() => { const tw = window.__tw, b = tw.boat, d = tw.world.dock; b.position.x = d.x + 5.0; b.position.z = d.zend + 1.5; b.heading = 0; b.speed = 0; });
await park(); await press('KeyE'); await adv(0.3); await park(); s = await S();
ok('by the dock E at the helm still stands you up first', s.mode === 'crew', `mode ${s.mode}`);
await T.ev(() => { const m = window.__tw.crew.debug.my; m.lx = -0.8; m.lz = 0.9; }); await park(); await adv(0.3); await park(); await adv(0.1);
s = await S(); const pr = s.prompt;
await press('KeyE'); await adv(1.5); s = await S();
ok('E at the rail by the dock: ashore', pr === 'E step ashore' && s.mode === 'walk', `prompt "${pr}", mode ${s.mode}, feet at y ${f(s.py)}`);
await press('KeyE'); await adv(1.5); s = await S();
ok('E on the dock: back aboard at the helm', s.mode === 'helm', s.mode);
console.log('console errors:', T.errors.length, T.errors.slice(0, 5));
if (T.errors.length) fails++;
console.log(fails ? `${fails} FAILED` : 'all passed');
await T.close();
process.exit(fails ? 1 : 0);
