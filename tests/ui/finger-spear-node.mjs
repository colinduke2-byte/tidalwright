// A finger with the spear in hand (player.js FINGER): held still it aims, let go it shoots; a swipe only looks round.
//   node --import ./tests/zone/on-index.mjs tests/ui/finger-spear-node.mjs
const { playerRig } = await import('../move/node-rig.mjs');
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
const win = {}; window.addEventListener = (t, f) => { (win[t] ??= []).push(f); };
let level = 2; const state = { stat: (n) => ({ spearRange: 8, spearSpeed: 1, breathSeconds: 45, swimSpeed: 1 })[n] ?? 1, on() {}, emit() {}, g: { stats: {}, inv: {}, bag: [], money: 0, up: {} }, upgradeLevel: (id) => (id === 'spear' ? level : 0), dive: null };
const R = await playerRig({ state }), P = R.player, st = P.debug.st;
const ev = (o) => ({ button: 0, buttons: 1, pointerId: 5, pointerType: 'touch', clientX: 640, clientY: 360, target: R.dom, preventDefault() {}, stopPropagation() {}, ...o });
const down = (o) => { for (const f of R.dom.L.pointerdown) f(ev(o)); }, up = (o) => { for (const f of win.pointerup) f(ev({ buttons: 0, ...o })); }, move = (o) => { for (const f of win.pointermove) f(ev(o)); };
const go = (s) => { let thrown = false, aimed = false; for (let i = 0; i < s * 60; i++) { R.step(); if (st.charging) aimed = true; if (P.spearApi.state !== 'hand') thrown = true; } return { thrown, aimed }; };
const fresh = () => { R.place('dive', 235, -340, 0.4, -3); P.tool = 'spear'; for (let i = 0; i < 400; i++) R.step(); };
for (const [lv, name] of [[2, 'speargun'], [0, 'pole spear']]) { level = lv; fresh(); const mode = P.spearApi.gear?.name ?? ''; let r;
  down(); r = go(0.6); ok(`${name}: held still, it is raised and does not go off`, r.aimed && !r.thrown, mode);
  move({ clientX: 700 }); r = go(0.3); ok(`${name}: the finger moves the aim`, r.aimed && !r.thrown);
  up({ clientX: 700 }); r = go(0.5); ok(`${name}: let go, it shoots`, r.thrown); r = go(1); ok(`${name}: and it is not raised after`, !st.charging);
  fresh(); down(); move({ clientX: 690 }); r = go(0.5); up({ clientX: 760 }); const q = go(0.5); ok(`${name}: a swipe looks and never shoots`, !r.aimed && !r.thrown && !q.thrown);
  fresh(); down(); go(0.05); up(); r = go(0.5); ok(`${name}: a tap shoots at once`, r.thrown);
  fresh(); P.tool = 'rod'; down(); r = go(0.2); up(); ok(`${name}: with the rod it is the rod's`, !r.aimed); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
