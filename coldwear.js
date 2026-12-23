// Tidewright: warm clothes in the cold north. A sailor dressed for the coral puts on more when the north's cold begins and takes it off on the way
// home: a short wool jacket in the shirt's own colour, long trousers of the shorts' cloth, boots, a neckerchief, and a wool cap for the straw
// hat. Clothes that are warm already (a coat, trousers, boots) are left as they are, and nothing in the wardrobe, the save or the look code
// changes. Going into the water the warm things come off, unless you own the drysuit: then it is the drysuit you are seen in.
// Pure (no three.js, no DOM); looks-char.js, char-ui.js, crew.js and remote-players.js use it.
//   coldOpts(opts, { drysuit })  character options -> the same person dressed for the cold
//   WEAR                         { cold, palettes } what holds now; coldSwitch(k) moves it by the north's share of the climate here (0..1)
//   dress(rig, opts)             puts a look on in slices, dressTick(ms) once a frame
export const WEAR = { cold: false, palettes: {} };
/** On in the north, off well out of it, with a margin so a course along the edge does not change clothes twice. Returns true when it changed. */
export function coldSwitch(k) { const on = WEAR.cold ? k > 0.3 : k > 0.5; if (on === WEAR.cold) return false; WEAR.cold = on; return true; }

const hex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const blend = (a, b, k) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => hex(v + (B[i] - v) * k)).join(''); };
const COATED = { jacket: 1, coat: 1, oilskin: 1, smock: 1 };
/** The drysuit of Ravenhithe: oiled canvas, tight at the neck and the cuffs. */
export const DRYSUIT = { top: 'jersey', sleeve: 'long', tuck: false, legs: 'trousers', roll: false, feet: 'boot', scarf: false, fade: null, patch: null, knees: true, salt: 0, palette: { shirt: '#4f4a38', stripe: '#4f4a38', trim: '#23211c', shorts: '#4f4a38', shortsTrim: '#35322a', boot: '#23211c', sandal: '#161513' } };

export function coldOpts(o = {}, { drysuit = false } = {}) {
  const P = { ...(WEAR.palettes.islander || {}), ...(typeof o.palette === 'string' ? WEAR.palettes[o.palette] || {} : o.palette || {}) }, of = (k, d) => o[k] ?? P[k] ?? d;
  const top = of('top', 'camp'), legs = of('legs', 'shorts'), feet = of('feet', 'sandal'), hat = o.hat ?? P.wearsHat ?? true, pal = { ...P }, out = { ...o, palette: pal };
  if (!COATED[top]) { out.top = 'jacket'; out.fade = null; out.patch = null; pal.shirt = blend(P.shirt || '#3f6f9a', '#2b2f3a', 0.42); pal.stripe = pal.shirt; pal.trim = blend(pal.shirt, '#10131c', 0.3); out.scarf = true; if (!of('scarf', false) && o.scarf === false) pal.accent = blend(P.shirt || '#3f6f9a', '#efe6d2', 0.72); }
  if (legs === 'shorts' || (legs === 'slops' && of('roll', true) !== false)) { out.legs = 'trousers'; out.roll = false; out.salt = 0; pal.shorts = blend(P.shorts || '#c99a52', '#4a3b30', 0.5); pal.shortsTrim = blend(pal.shorts, '#10131c', 0.2); }
  if (feet !== 'boot') { out.feet = 'boot'; pal.boot = '#3e2c22'; pal.sandal = '#2a1e18'; }
  if (hat === true || hat === 'hat' || hat === 'bandana') { const c = blend(P.accent && of('scarf', false) ? P.accent : P.shirt || '#2b3a55', '#2b2f3a', 0.45); out.hat = 'watch'; pal.hat = c; pal.hatLight = blend(c, '#ffffff', 0.12); pal.hatEdge = blend(c, '#10131c', 0.22); }
  // in the water: the drysuit; without it what you would wear at home (a bathing costume if you have one on, else your own light things)
  if (o.suit !== null) out.suit = drysuit ? DRYSUIT : o.suit || { top, sleeve: of('sleeve', 'short'), tuck: of('tuck', true), legs, roll: of('roll', true), feet, scarf: of('scarf', true), fade: of('fade', null), patch: of('patch', null), salt: of('salt', 0), palette: { ...P } };
  return out;
}

// ---- putting it on ----
const jobs = [];
/** Dress a rig in a look over the coming frames (character.js restyleSteps); the newest wish for a rig wins. */
export function dress(rig, opts) {
  if (!rig) return;
  const i = jobs.findIndex((j) => j.rig === rig); if (i >= 0) { jobs[i].steps?.drop(); jobs.splice(i, 1); }
  if (rig.restyleSteps) jobs.push({ rig, opts, steps: null }); else if (rig.restyle) rig.restyle(opts);
}
/** Is a rig still waiting for its clothes? */
export const dressing = (rig) => jobs.some((j) => j.rig === rig);
export function undress(rig) { const i = jobs.findIndex((j) => j.rig === rig); if (i >= 0) { jobs[i].steps?.drop(); jobs.splice(i, 1); } }
export function dressTick(ms = 1.2) {
  const j = jobs[0]; if (!j) return false;
  if (!j.steps) { j.steps = j.rig.restyleSteps(j.opts); return true; }
  if (j.ready) { jobs.shift(); j.steps.finish(); return true; }
  j.ready = j.steps.step(ms); return true;
}
