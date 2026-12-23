// The touch screen's prompt button and its one other button (touchkeys.js), in node with a made-up page.
//   node --import ./tests/zone/on-index.mjs tests/ui/touchkeys-node.mjs
const sent = []; const mk = (tag) => { const L = {}; return { tag, style: {}, hidden: false, textContent: '', attrs: {}, addEventListener: (t, f) => (L[t] ??= []).push(f), fire: (t, e = {}) => (L[t] ?? []).forEach((f) => f({ preventDefault() {}, stopPropagation() {}, pointerId: 1, ...e })), setPointerCapture() {}, setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { (this.kids ??= []).push(c); } }; };
let one = null; const body = mk('body'), slot = { replaceWith: (b) => { one = b; } }; body.dispatchEvent = (e) => sent.push(`${e.type} ${e.code}`);
globalThis.KeyboardEvent = class { constructor(type, o) { Object.assign(this, o, { type }); } };
globalThis.window = globalThis.window ?? globalThis; const win = {}; window.addEventListener = (t, f) => { win[t] = f; };
globalThis.document = { createElement: mk, head: mk('head'), body, querySelector: (q) => (q === '.touch span' ? slot : null), querySelectorAll: () => [], addEventListener() {} };
const { createTouchKeys, keyFrom, promptWords } = await import('../../touchkeys.js'), { ACTIONS } = await import('../../controls-settings.js');
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
ok('each place has its action', [['swim', 'spear', 'idle', 'dive'], ['dive', 'spear', 'idle', 'dive'], ['walk', 'rod', 'fight', 'gaff'], ['helm', 'rod', 'landed', 'release'], ['walk', 'rod', 'idle', 'bait'], ['walk', 'spear', 'idle', ''], ['helm', 'rod', 'idle', 'anchor'], ['crew', 'spear', 'idle', 'anchor']].every(([m, t, r, w]) => keyFrom(m, t, r) === w && (!w || ACTIONS.some((a) => a.id === w && a.name))));
ok('the prompt keeps its own words', promptWords('E board the boat') === 'board the boat' && promptWords('E stand up · hold E cast off') === 'stand up · hold: cast off' && promptWords('') === '', promptWords('E stand up · hold E cast off'));
ok('nothing on a mouse', createTouchKeys({ player: {}, coarse: false }).on === false && !body.kids);
const player = { prompt: '', mode: 'walk', tool: 'spear' }; let busy = false; const T = createTouchKeys({ player, rodState: () => 'idle', busy: () => busy, coarse: true }), say = body.kids[0];
T.update(); ok('no prompt, no button', say.hidden && one.style.visibility === 'hidden');
player.prompt = 'E board the boat'; player.mode = 'swim'; T.update(); ok('the prompt is a button', !say.hidden && say.textContent === 'board the boat' && one.style.visibility === '' && one.attrs['aria-label'].startsWith('Dive'));
say.fire('pointerdown'); say.fire('pointerup'); say.fire('lostpointercapture'); ok('a touch is the E key down and up, once', sent.join() === 'keydown KeyE,keyup KeyE', sent.join()); sent.length = 0;
one.fire('pointerdown'); player.mode = 'helm'; T.update(); ok('dive is held while the finger is', sent.join() === 'keydown KeyC'); one.fire('pointercancel'); T.update(); ok('and let go; then it is the anchor', sent.join() === 'keydown KeyC,keyup KeyC' && one.attrs['aria-label'].includes('anchor')); sent.length = 0;
say.fire('pointerdown'); player.prompt = ''; T.update(); ok('held: it stays under the finger', !say.hidden); win.blur(); T.update(); ok('the window loses focus: let go', sent.at(-1) === 'keyup KeyE' && say.hidden);
player.prompt = 'E talk'; busy = true; T.update(); ok('not over a panel', say.hidden && one.style.visibility === 'hidden');
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
