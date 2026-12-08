// Tidewright character customisation on screen (Phase 6, agent char). The data is looks-char.js; the mesh is character.js.
//   const looks = createCharLooks({ scene, state, player, renderer, menu, net, world, town, activities, wrecks, palette })
//   looks.update(dt)     once per frame (places the Gullhaven stall once the town is laid out)
//   looks.open(mode)     'make' (a new game: choose your sailor), 'chest' (the sea chest at home), 'shop' (the Gullhaven clothes stalls)
//   looks.code           your look as a short text ('' while you have never made one: the co-op lobby colours are used)
//
// What it does:
//  - The panel: a turning picture of your sailor (drawn once per change with the game's own renderer into a small
//    off-screen buffer, never per frame), and tabs for the body, the face and hair, the clothes you own and, at Gullhaven,
//    the clothes for sale with a try-on. A new game opens it after the menu (menu.onNewGame, wrapped).
//  - Wearing: the look goes onto the player and onto the helm sailor who stands in for you at the tiller (rig.restyle in
//    character.js: the same skeleton, animator and tools, a new mesh). A bathing costume is worn in the water.
//  - Co-op: your look rides in your presence as `lk` (looks-char.js encodeLook); remote-players.js and crew.js draw it.
//  - Found and given: the third find you pick up on a beach brings a washed-up shirt, finding Kestrel Light the keeper's rain
//    hat, searching the wreck off Whalebone the pilot's coat, and the first rescued skippers each give something.
//  - Props: the sea chest by the hut on Driftwood Key, and a clothes stall beside the Gullhaven chandlery. One draw call each.
// Saved in state.g.char (looks-char.js emptyChar). Old saves have none: they keep the lobby look until the chest is opened.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { buildCharacter } from './character.js';
import { LOOK_TABLE, WARDROBE, ITEM, SLOTS, SLOT_NAME, SELLERS, RESCUE_GIFTS, FOUND, defaultLook, emptyChar, cleanChar, cleanLook, lookOpts, encodeLook,
  grant, buy, owns, shopList } from './looks-char.js';
import { UI_VARS, UI_BASE_CSS, UI_SCALE_CSS, scalePx } from './ui-style.js';

const PV = { w: 280, h: 400, k: 2 };   // the picture, CSS px, drawn at k times that

export function createCharLooks({ scene, state, player, renderer, menu = null, net = null, world, town = null, activities = null, wrecks = null, palette = 'islander' } = {}) {
  const C = () => { if (!state.g.char || !Array.isArray(state.g.char.owned)) state.g.char = emptyChar(); return state.g.char; };
  state.g.char = cleanChar(state.g.char);
  const say = (t) => { if (player && player.say) player.say(t, player._t ?? 0); else state.emit('message', t); };
  const palName = () => (typeof palette === 'function' ? palette() : palette) || 'islander';

  // ---------------------------------------------------------------- wearing
  const playerRig = () => player.model?.userData?.rig ?? null;
  const helmRig = () => player.captain?.children?.[0]?.userData?.rig ?? null;
  let applied = '';      // the look on the player now ('' = as built: the lobby colours)
  function apply() {
    const L = C().look, code = L ? encodeLook(L) : '';
    if (code === applied) return;
    const pr = playerRig(), hr = helmRig();
    if (L) { const o = lookOpts(L); if (pr && pr.restyle) pr.restyle(o); if (hr && hr !== pr && hr.restyle) hr.restyle({ ...o, suit: null }); }
    else { if (pr && pr.restyle) pr.restyle({ palette: palName() }); if (hr && hr !== pr && hr.restyle) hr.restyle({}); }
    applied = code;
    if (net && net.setPresence) net.setPresence({ lk: code || null });
  }
  state.on('load', () => { state.g.char = cleanChar(state.g.char); finds0 = -1; apply(); });

  // ---------------------------------------------------------------- found and given
  function give(id, how) {
    const c = C(); if (!grant(c, id)) return false;
    const it = ITEM[id];
    say(`${how} ${it.name}. It is in your sea chest on Driftwood Key.`);
    state.emit('change');
    return true;
  }
  state.on('rescue', (e) => {
    if (!e || e.kind !== 'ship') return;
    const c = C(), id = RESCUE_GIFTS[c.rescues]; c.rescues++;
    if (id) give(id, 'The skipper presses a parcel on you as thanks: a');
  });
  state.on('landmark', (id) => { const it = FOUND.landmark[id]; if (it) give(it, 'Something worth keeping here:'); });
  if (wrecks && wrecks.onItem) wrecks.onItem((x) => { const it = x && FOUND.wreck[x.wreck]; if (it) give(it, 'In a locker beside it you find a'); });
  let finds0 = -1;
  if (activities && activities.takeFind) {
    const take = activities.takeFind;
    activities.takeFind = (I, f) => {
      const r = take(I, f);
      if (r && r.ok) { const c = C(); c.finds++; if (c.finds >= FOUND.beach.afterFinds && !owns(c, FOUND.beach.item)) queueMicrotask(() => give(FOUND.beach.item, 'Tangled in the weed on the wrack line: a')); }
      return r;
    };
  }

  // ---------------------------------------------------------------- props: the sea chest at home, the Gullhaven stall
  const propMat = makeToonMaterial({ vertexColors: true, key: 'char-props' });
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  function propMesh(boxes) {   // boxes: [w, h, d, colour, x, y, z, ry?, rz?] in the prop's own frame -> one mesh, vertex colours
    const pos = [], nor = [], colr = [], c = new THREE.Color();
    for (const [w, h, d, hex, x, y, z, ry = 0, rz = 0] of boxes) {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      g.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, rz)), _s.set(1, 1, 1)));
      c.set(hex);
      const P = g.attributes.position.array, N = g.attributes.normal.array;
      for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(N[i]); }
      for (let i = 0; i < P.length / 3; i++) colr.push(c.r, c.g, c.b);
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    const m = new THREE.Mesh(geo, propMat); m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  // The sea chest (docs/drafts/phase6-boat-home-skills.md: "A blue-painted chest has rope handles and iron corner straps"), by the hut.
  let chest = null;
  {
    const hb = (world.boxes || []).find((b) => b.hut), rot = hb ? hb.rot : 0, hx = world.hut ? world.hut.x : 0, hz = world.hut ? world.hut.z : 0;
    const lx = -2.15, lz = 2.35, x = hx + Math.cos(rot) * lx + Math.sin(rot) * lz, z = hz - Math.sin(rot) * lx + Math.cos(rot) * lz;
    const y = world.groundAt ? world.groundAt(x, z) : 0;
    const blue = '#3d6a8e', blueD = '#2f5472', iron = '#34383c', rope = '#cdb98a';
    const B = [[0.86, 0.4, 0.5, blue, 0, 0.2, 0], [0.9, 0.1, 0.54, blueD, 0, 0.45, 0], [0.84, 0.06, 0.48, blue, 0, 0.52, 0]];
    for (const sx of [-0.42, 0.42]) for (const sz of [-0.24, 0.24]) B.push([0.06, 0.52, 0.06, iron, sx, 0.26, sz]);   // corner straps
    for (const sx of [-0.45, 0.45]) B.push([0.03, 0.05, 0.2, rope, sx, 0.3, 0]);                                     // rope handles
    B.push([0.08, 0.1, 0.02, iron, 0, 0.42, 0.27]);                                                                   // the hasp
    chest = propMesh(B); chest.name = 'sea-chest'; chest.position.set(x, y - 0.02, z); chest.rotation.y = rot; scene.add(chest);
    if (Array.isArray(world.obstacles)) world.obstacles.push({ x, z, r: 0.5 });
    state.addInteractable({ id: 'sea-chest', x, z, r: 2.0, label: 'E open your sea chest', enabled: () => !isOpen, use: () => open('chest') });
  }
  // The clothes stall at Gullhaven: a trestle with folded cloth, an awning and a line of shirts, beside the chandlery.
  let stall = null;
  function placeStall() {
    const L = town && town.layout, f = L && L.B && L.B.chandlery;
    if (!f || !f.front || !town.built) return;
    const n = [Math.sin(f.ry), Math.cos(f.ry)], a = [Math.cos(f.ry), -Math.sin(f.ry)];
    let best = null;
    for (const side of [1, -1]) for (const out of [1.6, 2.4]) {
      const x = f.front.x + a[0] * side * (f.w / 2 + 2.2) + n[0] * out, z = f.front.z + a[1] * side * (f.w / 2 + 2.2) + n[1] * out, y = world.groundAt(x, z);
      const sl = Math.abs(world.groundAt(x + 1, z) - world.groundAt(x - 1, z)) + Math.abs(world.groundAt(x, z + 1) - world.groundAt(x, z - 1));
      if (y > 0.8 && (!best || sl < best.sl)) best = { x, z, y, sl };
    }
    if (!best) best = { x: f.front.x + n[0] * 3, z: f.front.z + n[1] * 3, y: world.groundAt(f.front.x + n[0] * 3, f.front.z + n[1] * 3) };
    const wood = '#8a6a48', woodD = '#6a4e34', cloth = '#e6dcc4';
    const B = [[1.8, 0.06, 0.8, wood, 0, 0.82, 0]];
    for (const sx of [-0.8, 0.8]) for (const sz of [-0.32, 0.32]) B.push([0.06, 0.82, 0.06, woodD, sx, 0.41, sz]);
    for (const sx of [-0.92, 0.92]) B.push([0.07, 2.2, 0.07, woodD, sx, 1.1, -0.42]);                       // awning posts
    B.push([2.1, 0.04, 1.1, '#b8402f', 0, 2.2, 0.08, 0, 0], [2.1, 0.18, 0.04, '#e9dfc4', 0, 2.1, 0.62]);    // the awning and its fringe
    const folded = ['#3b5f8a', '#e9dfc4', '#7a5236', '#5f7a5a', '#c9a83a', '#6c6f72'];
    folded.forEach((c, i) => B.push([0.34, 0.07, 0.26, c, -0.6 + (i % 3) * 0.48, 0.89 + Math.floor(i / 3) * 0.075, -0.12 + Math.floor(i / 3) * 0.2]));
    B.push([1.84, 0.02, 0.02, '#cdb98a', 0, 1.85, -0.42]);                                                  // the line
    ['#ece6d6', '#c8503e', '#3f6f9a'].forEach((c, i) => B.push([0.42, 0.5, 0.03, c, -0.55 + i * 0.55, 1.58, -0.42]));
    stall = propMesh(B); stall.name = 'clothes-stall';
    stall.position.set(best.x, best.y - 0.02, best.z); stall.rotation.y = Math.atan2(n[0], n[1]); scene.add(stall);
    const ix = best.x + n[0] * 1.1, iz = best.z + n[1] * 1.1;
    state.addInteractable({ id: 'clothes-stall', x: ix, z: iz, r: 2.4, label: 'E look at the clothes stalls', enabled: () => !isOpen && !!(town && town.built), use: () => open('shop') });
  }

  // ---------------------------------------------------------------- the picture
  let pv = null;
  function previewInit() {
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight('#cfe6f5', '#4a5a60', 1.05));   // close to the main scene's light (index.html: hemisphere 1.1, sun 2.2)
    const sun = new THREE.DirectionalLight('#fff2dc', 1.8); sun.position.set(3, 4, 3); s.add(sun);
    const cam = new THREE.PerspectiveCamera(22, PV.w / PV.h, 0.1, 30); cam.position.set(0, 1.02, 5.4); cam.lookAt(0, 0.93, 0);
    const W = PV.w * PV.k, H = PV.h * PV.k;
    const rt = new THREE.WebGLRenderTarget(W, H); rt.texture.colorSpace = THREE.SRGBColorSpace;   // an sRGB 8-bit buffer: the GPU encodes on write, so the pixels read back are as on the canvas
    pv = { s, cam, rt, W, H, buf: new Uint8Array(W * H * 4), img: null, rig: null, code: '', yaw: 0.45, water: false };
  }
  function poseRig(r) {
    r.L.sh.rotation.set(0.05, 0, 0.14); r.R.sh.rotation.set(-0.05, 0, -0.14); r.L.el.rotation.x = -0.2; r.R.el.rotation.x = -0.25;
    r.LL.hip.rotation.set(0, 0, 0.03); r.RL.hip.rotation.set(0, 0, -0.03); r.setGrip('L', 0.25); r.setGrip('R', 0.25);
  }
  const _cc = new THREE.Color();
  const pvOpts = (L) => { const o = lookOpts(L); if (o.suit) o.suit.bare = true; return o; };   // the picture of the bathing costume shows the costume alone: no knife, no creel strap
  function drawPreview(canvas) {
    if (!canvas || !renderer) return;
    if (!pv) previewInit();
    const L = draft, code = encodeLook(L);
    if (!pv.rig) { pv.rig = buildCharacter(pvOpts(L)); pv.rig.autoLOD = false; pv.rig.autoWet = false; pv.s.add(pv.rig.root); poseRig(pv.rig); pv.code = code; }
    else if (code !== pv.code) { pv.rig.restyle(pvOpts(L)); pv.code = code; }
    const r = pv.rig, w = pv.water;
    r.setSuit(w); r.mask.visible = w; r.LL.fin.visible = r.RL.fin.visible = w; r.hat.visible = r.hasHat && !w;
    r.setWet(w ? 1 : 0);
    r.root.rotation.y = pv.yaw; r.root.updateMatrixWorld(true);
    r.updateSecondary(0, { t: 0, mode: 'walk', speed: 0 });
    const R = renderer, prevRT = R.getRenderTarget(), auto = R.autoClear, alpha = R.getClearAlpha(); R.getClearColor(_cc);
    try {
      R.setRenderTarget(pv.rt); R.setClearColor(0x000000, 0); R.autoClear = true; R.clear(); R.render(pv.s, pv.cam);
      R.readRenderTargetPixels(pv.rt, 0, 0, pv.W, pv.H, pv.buf);
    } finally { R.setRenderTarget(prevRT); R.setClearColor(_cc, alpha); R.autoClear = auto; }
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    if (!pv.img) pv.img = ctx.createImageData(pv.W, pv.H);
    const d = pv.img.data, row = pv.W * 4;
    for (let y = 0; y < pv.H; y++) d.set(pv.buf.subarray((pv.H - 1 - y) * row, (pv.H - y) * row), y * row);
    ctx.putImageData(pv.img, 0, 0);
  }

  // ---------------------------------------------------------------- the panel
  let root = null, isOpen = false, wasPaused = false, mode = 'chest', tab = 'clothes', draft = defaultLook(), saved = null, note = '', noteBad = false;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TABS = { make: [['body', 'Body'], ['face', 'Face and hair'], ['clothes', 'Clothes']], chest: [['clothes', 'Clothes'], ['body', 'Body'], ['face', 'Face and hair']],
    shop: [['sale', 'For sale'], ['clothes', 'Your clothes']] };
  const TITLE = { make: 'Your sailor', chest: 'Your sea chest', shop: 'The Gullhaven clothes stalls' };
  function open(m = 'chest') {
    if (isOpen || typeof document === 'undefined') return false;
    css();
    mode = TABS[m] ? m : 'chest'; tab = TABS[mode][0][0]; note = ''; noteBad = false;
    saved = C().look ? cleanLook(C().look, C()) : defaultLook();
    draft = { ...saved };
    if (pv) { pv.water = false; pv.yaw = 0.45; }   // each opening starts on deck, three-quarter view
    root = document.createElement('div'); root.className = 'twk';
    for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu', 'keydown']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' ? true : undefined });
    root.addEventListener('click', onClick);
    isOpen = true; wasPaused = state.paused; state.paused = true;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    document.body.appendChild(root); render(true);
    return true;
  }
  function close(keep = false) {
    if (!isOpen) return;
    if (keep) wear();
    isOpen = false; if (root) root.remove(); root = null; state.paused = wasPaused;
  }
  // Put the chosen look on: what you own of it (a try-on you did not buy goes back to what you wore).
  function wear() {
    const c = C(), L = { ...draft };
    for (const s of SLOTS) if (!owns(c, L[s])) L[s] = saved ? saved[s] : defaultLook()[s];
    c.look = cleanLook(L, c); if (mode === 'make') c.made = true;
    apply(); state.emit('change'); state.save();
  }
  const btn = (act, label, on = false, extra = '') => `<button class="ui-btn${on ? ' on' : ''}" data-act="${act}" ${extra}>${label}</button>`;
  const sw = (act, hex, on, i, label) => `<button class="twk-sw${on ? ' on' : ''}" data-act="${act}" data-i="${i}" title="${esc(label)}" aria-label="${esc(label)}" style="background:${hex}"></button>`;
  function opts(field, list) { return `<div class="twk-opts">${list.map(([v, n]) => btn('set', esc(n), draft[field] === v, `data-f="${field}" data-v="${v}"`)).join('')}</div>`; }
  function body() {
    const T = LOOK_TABLE, c = C();
    if (tab === 'body') return `<h3>Build</h3>${opts('build', T.builds)}<h3>Skin tone</h3><div class="twk-opts">${T.skins.map((s, i) => sw('skin', s[0], draft.skin === i, i, 'Skin tone ' + (i + 1))).join('')}</div>`;
    if (tab === 'face') return `<h3>Hair</h3>${opts('hair', T.hairStyles)}<h3>Hair colour</h3><div class="twk-opts">${T.hairColours.map((h, i) => sw('hairCol', h[0], draft.hairCol === i, i, h[1])).join('')}</div>
      <h3>Eyes</h3>${opts('eyes', T.eyes)}<div class="twk-opts">${T.irises.map((h, i) => sw('iris', h[0], draft.iris === i, i, h[1] + ' eyes')).join('')}</div>
      <h3>Brows</h3>${opts('brows', T.brows)}<h3>Nose</h3>${opts('nose', T.noses)}<h3>Beard</h3>${opts('beard', T.beards)}
      <h3>Details</h3><div class="twk-opts">${btn('flag', 'Freckles', draft.freckles, 'data-f="freckles"')}${btn('flag', 'Long lashes', draft.lashes, 'data-f="lashes"')}</div>`;
    if (tab === 'clothes') {
      let h = '';
      for (const s of SLOTS) {
        const mine = WARDROBE.filter((w) => w.slot === s && owns(c, w.id));
        const none = s === 'hat' ? 'No hat' : s === 'neck' ? 'None' : s === 'dive' ? 'Your clothes' : '';
        h += `<h3>${esc(SLOT_NAME[s])}</h3><div class="twk-opts">${none ? btn('wear', none, draft[s] === 'none', `data-s="${s}" data-id="none"`) : ''}${mine.map((w) => btn('wear', esc(w.name), draft[s] === w.id, `data-s="${s}" data-id="${w.id}" title="${esc(w.text)}"`)).join('')}</div>`;
        if (s === 'dive') h += '<p class="twk-q">A bathing costume is worn whenever you are in the water. Turn the picture to the water to see it.</p>';
      }
      const more = WARDROBE.filter((w) => !owns(c, w.id)).length;
      if (more) h += `<p class="twk-q">${more} more pieces are sold at the Gullhaven clothes stalls beside the chandlery, or found: on beaches after a storm, in wrecks, and given by the people you rescue.</p>`;
      return h;
    }
    // for sale
    let h = '<p class="twk-q">Try anything on before you buy it. What you buy goes in your sea chest at home, and you can wear it straight away.</p>';
    const list = shopList();
    for (const k of Object.keys(SELLERS)) {
      if (!list[k]) continue;
      h += `<h3>${esc(SELLERS[k])}</h3>`;
      for (const w of list[k]) {
        const have = owns(c, w.id), trying = draft[w.slot] === w.id;
        h += `<div class="twk-row"><div><b>${esc(w.name)}</b><span>${esc(w.text)}</span></div>${btn('try', trying ? (have && saved[w.slot] === w.id ? 'Wearing' : 'Trying on') : 'Try on', trying, `data-s="${w.slot}" data-id="${w.id}"`)}${have ? '<small>In your chest</small>' : btn('buy', `Buy <small>${w.price}</small>`, false, `data-id="${w.id}"`)}</div>`;
      }
    }
    return h;
  }
  function render(first = false) {
    if (!root) return;
    const tabs = TABS[mode].map(([k, n]) => `<button class="ui-tab${tab === k ? ' on' : ''}" data-act="tab" data-t="${k}">${n}</button>`).join('');
    const foot = mode === 'make' ? btn('done', 'Set sail', true) : mode === 'shop' ? btn('done', 'Done', true) : `${btn('cancel', 'Close')}${btn('done', 'Wear this', true)}`;
    const money = mode === 'shop' ? `<span class="twk-money">${Math.floor(state.g.money).toLocaleString('en-US')} coins</span>` : '';
    root.innerHTML = `<div class="twk-panel" role="dialog" aria-label="${esc(TITLE[mode])}"><header><h2>${esc(TITLE[mode])}</h2>${money}</header>
      <div class="twk-main"><div class="twk-view"><canvas width="${PV.w * PV.k}" height="${PV.h * PV.k}"></canvas>
        <div class="twk-turn">${btn('turn', 'Turn left', false, 'data-d="-1"')}${btn('water', pv && pv.water ? 'On deck' : 'In the water')}${btn('turn', 'Turn right', false, 'data-d="1"')}</div></div>
      <div class="twk-side"><div class="twk-tabs" role="tablist">${tabs}</div><div class="twk-list">${body()}</div></div></div>
      <footer><span class="twk-note${noteBad ? ' bad' : ''}">${esc(note)}</span>${foot}</footer></div>`;
    drawPreview(root.querySelector('canvas'));
    if (first) { const b = root.querySelector('footer .ui-btn.on'); if (b) b.focus(); }
  }
  function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, T = LOOK_TABLE;
    if (a === 'tab') { tab = b.dataset.t; note = ''; }
    else if (a === 'set') draft[b.dataset.f] = b.dataset.v;
    else if (a === 'flag') draft[b.dataset.f] = !draft[b.dataset.f];
    else if (a === 'skin' || a === 'hairCol' || a === 'iris') draft[a] = Math.max(0, Math.min((a === 'skin' ? T.skins : a === 'hairCol' ? T.hairColours : T.irises).length - 1, +b.dataset.i | 0));
    else if (a === 'wear' || a === 'try') { const s = b.dataset.s, id = b.dataset.id; if (SLOTS.includes(s) && (id === 'none' || (ITEM[id] && ITEM[id].slot === s))) draft[s] = a === 'try' && draft[s] === id ? saved[s] : id; if (s === 'dive' && pv) pv.water = id !== 'none'; }
    else if (a === 'buy') {
      const id = b.dataset.id, r = buy(C(), id, state.g.money);
      if (r.ok) { state.addMoney(-r.cost); draft[ITEM[id].slot] = id; note = `You bought the ${ITEM[id].name.toLowerCase()}. It is yours to wear.`; noteBad = false; state.save(); }
      else { note = r.reason; noteBad = true; }
    }
    else if (a === 'turn') { if (!pv) previewInit(); pv.yaw += (+b.dataset.d || 1) * 0.6; }
    else if (a === 'water') { if (!pv) previewInit(); pv.water = !pv.water; }
    else if (a === 'done') { close(true); if (mode === 'make') say('Your sailor is ready. Clothes can be changed at the sea chest by the hut.'); return; }
    else if (a === 'cancel') { close(false); return; }
    render();
  }
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || (e.code === 'KeyE' && mode !== 'make')) { if (!e.repeat) close(mode !== 'chest'); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);

  // a new game: choose your sailor once the menu has gone
  if (menu) { const prev = menu.onNewGame; menu.onNewGame = (...a) => { const r = prev ? prev(...a) : undefined; open('make'); return r; }; }

  function update() { if (!stall) placeStall(); }
  apply();
  return { update, open, close: () => close(false), apply, get isOpen() { return isOpen; }, get code() { return applied; }, data: C, get stall() { return stall; }, get chest() { return chest; },
    debug: { get draft() { return draft; }, preview: () => pv, give } };
}

function css() {
  if (document.getElementById('twk-css')) return;
  const s = document.createElement('style'); s.id = 'twk-css';
  s.textContent = UI_SCALE_CSS + scalePx(`
.twk { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; background: rgba(4,16,26,0.5); ${UI_VARS}
  font: 400 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ui-ink); }
.twk-panel { width: min(900px, calc(100vw - 32px)); height: min(620px, calc(100vh - 32px)); display: flex; flex-direction: column; background: var(--ui-panel-menu);
  border-radius: var(--ui-radius); padding: 14px 16px; box-shadow: 0 10px 40px rgba(0,0,0,0.4); gap: 10px; }
.twk-panel header { display: flex; align-items: baseline; justify-content: space-between; }
.twk-panel h2 { margin: 0; font-size: 18px; font-weight: 600; }
.twk-money { color: var(--ui-accent); }
.twk-main { flex: 1; min-height: 0; display: flex; gap: 14px; }
.twk-view { flex: none; display: flex; flex-direction: column; gap: 6px; align-items: center; }
.twk-view canvas { width: 280px; height: 400px; max-height: calc(100vh - 210px); object-fit: contain; border-radius: var(--ui-radius-s);
  background: radial-gradient(ellipse at 50% 35%, rgba(140,190,215,0.35), rgba(20,50,70,0.4)); }
.twk-turn { display: flex; gap: 6px; }
.twk-side { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.twk-tabs { display: flex; gap: 4px; margin-bottom: 6px; }
.twk-list { flex: 1; min-height: 0; overflow: auto; padding-right: 4px; }
.twk-list h3 { margin: 10px 0 4px; font-size: 12.5px; color: var(--ui-accent); font-weight: 600; }
.twk-opts { display: flex; flex-wrap: wrap; gap: 5px; }
.twk .ui-btn.on { background: var(--ui-on); box-shadow: inset 0 0 0 1px var(--ui-on-line); }
.twk-sw { width: 28px; height: 28px; border-radius: 50%; border: 0; cursor: pointer; box-shadow: inset 0 0 0 2px rgba(255,255,255,0.25); }
.twk-sw.on { box-shadow: 0 0 0 2px var(--ui-accent), inset 0 0 0 2px rgba(0,0,0,0.3); }
.twk-q { color: var(--ui-quiet); margin: 8px 0; font-size: 12.5px; }
.twk-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: var(--ui-radius-s); background: var(--ui-fill); margin-bottom: 5px; }
.twk-row > div { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.twk-row span { color: var(--ui-quiet); font-size: 12px; }
.twk-row small { color: var(--ui-quiet); white-space: nowrap; }
.twk-panel footer { display: flex; align-items: center; gap: 8px; justify-content: flex-end; }
.twk-note { flex: 1; color: var(--ui-good); }
.twk-note.bad { color: var(--ui-warn); }
`) + UI_BASE_CSS('.twk');
  document.head.appendChild(s);
}
