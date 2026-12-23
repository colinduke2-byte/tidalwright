// Warm clothes and lying snow in the cold north: coldwear.js, character.js restyleSteps, wet.js stepSnow. Node only.
//   node --import ./tests/zone/on-index.mjs tests/char/coldwear-node.mjs
globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), style: {} }), body: null, getElementById: () => null };
const { buildCharacter, PALETTES } = await import('../../character.js');
const { WEAR, coldOpts, coldSwitch, dress, dressTick, dressing, DRYSUIT } = await import('../../coldwear.js');
const { lookOpts, defaultLook, encodeLook, rigOptsFor } = await import('../../looks-char.js');
const { stepSnow, snowRime, SNOW_LAY, SNOW } = await import('../../wet.js');
const { snowUnder } = await import('../../cold-rock.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
WEAR.palettes = PALETTES;
const L = defaultLook(), o = lookOpts(L), before = JSON.stringify(o), w = coldOpts(o);
ok(JSON.stringify(o) === before, 'the look itself is not changed');
ok(w.top === 'jacket' && w.legs === 'trousers' && w.feet === 'boot' && w.hat === 'watch' && w.scarf, 'the starting clothes: jacket, long trousers, boots, cap, neckerchief');
ok(w.suit.top === 'camp' && w.suit.legs === 'shorts' && w.suit.palette.shirt === o.palette.shirt, 'in the water without a drysuit: the light clothes of home');
ok(coldOpts(o, { drysuit: true }).suit === DRYSUIT, 'with the drysuit: the drysuit');
const own = coldOpts(lookOpts({ ...L, top: 'bluecoat', legs: 'wooltrousers', feet: 'quayboots', hat: 'rainhat', dive: 'woolcostume' }));
ok(own.top === 'coat' && own.palette.shirt === '#243a5e' && own.legs === 'trousers' && own.palette.shorts === '#6a4a34' && own.palette.boot === '#3e2c22' && own.hat === 'souwester', 'warm clothes of your own are left as they are');
ok(own.suit.top === 'jersey' && own.suit.palette.shirt === '#24324a', 'and your own bathing costume');
ok(coldOpts(lookOpts({ ...L, hat: 'none' })).hat === false, 'no hat stays no hat');
for (const p of Object.keys(PALETTES)) { const q = coldOpts({ palette: p }); if (q.legs !== 'trousers' && PALETTES[p].legs !== 'trousers') ok(false, p); if (!/^#[0-9a-f]{6}$/.test(q.palette.shirt)) ok(false, p + ' colour'); }
ok([0.4, 0.55, 0.4, 0.2, 0.4].map((k) => (coldSwitch(k), WEAR.cold)).join() === 'false,true,true,false,false', 'on past half, off under three tenths, no flicker between');
const code = encodeLook(L); WEAR.cold = true; ok(rigOptsFor(code).top === 'jacket' && encodeLook(L) === code, 'a friend dresses too; the look code is the same'); WEAR.cold = false; ok(rigOptsFor(code).top === 'camp', 'and undresses');
// restyleSteps gives the very rig restyle gives, and nothing shows until it is finished
const sum = (rig) => [rig.geometries[0], rig.geometries[1], ...(rig.geometries.slice(2))].map((g) => { let a = 0; for (const k of ['position', 'color']) { const q = g.attributes[k].array; for (let i = 0; i < q.length; i++) a = (a * 31 + Math.round(q[i] * 1e4)) | 0; } return a + ':' + g.attributes.position.count; }).join();
const A = buildCharacter(o), B = buildCharacter(o), s0 = sum(B); A.restyle(w); dress(B, w); let n = 0, longest = 0, held = true, wo = 0;
while (dressing(B)) { if (dressTick(1)) n++; if (dressing(B) && (B.outfit.top !== 'camp' || B.mesh.geometry !== B.geometries[0] || (n % 40 === 0 && sum(B) !== s0))) held = false; }
ok(held, 'the old clothes stay on until the new are ready'); ok(sum(A) === sum(B) && B.outfit.top === 'jacket' && B.hatKind === 'watch' && B.palette.shirt === w.palette.shirt, `the same rig as restyle, in ${n} slices`);
ok(n > 20, 'really in slices'); B.setSuit(true); ok(B.suit && B.mesh.geometry !== B.geometries[0], 'the suit goes on in the water');
dress(B, o); dressTick(1); dress(B, w); let k = 0; while (dressing(B) && k++ < 5000) dressTick(1); ok(B.outfit.top === 'jacket', 'a new wish replaces one half made');
// snow
let v = 0; for (let i = 0; i < 60; i++) v = stepSnow(v, 1, 0.5, 0); ok(v > 0.6 && v < 1, `white after a minute of snow (${v.toFixed(2)})`);
let m = v, t = 0; while (m > 0 && t < 3000) { m = stepSnow(m, 1, 0, 3, 0.8); t++; } ok(t > 120 && t < 500, `gone ${t} s after at 3 degrees in the sun`);
let c = v; for (let i = 0; i < 600; i++) c = stepSnow(c, 1, 0, -2, 0); ok(c > 0.3, 'stays on a freezing night'); ok(stepSnow(0, 1, 0, null) === 0 && stepSnow(1, 80, 0, null) === 0, 'none at home, and what she brought home melts');
ok(snowRime(-2) > 0.3 && snowRime(1) === 0 && snowRime(null) === 0, 'rime only below freezing');
ok(SNOW_LAY('isle-water') === '' && SNOW_LAY('isle-solid').includes('uTwSnow') && SNOW_LAY('character').includes('0.62'), 'none on water; a dusting on people');
SNOW.value.x = 0.8; ok(snowUnder(3) && !snowUnder(0.3), 'a snow step where it lies, not in the wash'); SNOW.value.x = 0; ok(!snowUnder(3), 'none without it');
// the paint of the ground: where Longfjord's reach covers the Skerries, the Skerries' own rock is theirs (it was painted sand and snow)
{ const T = await import('../../terrain.js'), O = await import('../../oneworld-land.js'), LY = await import('../../regions/north/layout.js'), { skerries } = await import('../../regions/north/islands/skerries.js'), F = T.createField({ islands: LY.ISLANDS, kinds: await O.farKinds(), seabed: () => -12, zones: [] });
  const LE = skerries(LY.ISLANDS.find((i) => i.id === 'north-skerries')).ledges, C = (await import('three')).Color, c = new C(); let own = 0, grey = 0, dry = 0;
  for (const q of LE) { if (F.islandAt(q.x, q.z).I.id === 'north-skerries') own++; const h = F.groundAt(q.x, q.z); F.paint(q.x, q.z, h, 1, c); if (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 0.04 && c.g < 0.45) grey++; let up = 0; for (let a = 0; a < 80; a++) if (F.groundAt(q.x + Math.sin(a * 2.4) * Math.sqrt(a) * 2, q.z + Math.cos(a * 2.4) * Math.sqrt(a) * 2) > 1.2) up++; if (up > 8) dry++; }
  ok(own === LE.length && grey === LE.length, `every seal ledge is the Skerries' own grey rock (${own}, ${grey} of ${LE.length})`); ok(dry === LE.length, 'and there is dry rock behind each at the highest tide (1.15 m in the tide table, 0.52 m of sea)'); }
console.log(bad ? bad + ' FAILED' : 'all pass'); process.exit(bad ? 1 : 0);
