// Tidewright: controller button bindings (Phase 10, wave 2). Pure: no DOM, no three.js; node tests call these
// (tests/ui/padbinds.mjs). gamepad.js uses them for the pad's layout and for Settings, Controller.
//
// A "slot" is a button on its own ('A') or with LB held ('LB+A'). Each slot holds one action id (or nothing), and each action is
// on at most one slot, the way each action has one key in controls-settings.js. The defaults are gamepad.js LAYOUT. Only the
// slots the player changed are saved, in localStorage under PADBINDS_STORAGE, apart from the game save, like the keys.
//
//   const pb = createPadBinds({ defaults, buttons, layerButton, ids, storage })
//   pb.layout                      { A: [alone, withLB], ... } for gamepad.js (a fresh object after every change)
//   pb.slotOf(id) / pb.label(id)   where an action is ('A', 'LB+A', or ''), and the text a hint shows
//   pb.set(id, button, layer)      move an action onto a slot: { ok, reason, swapped } (the action that was there takes the slot
//                                  the moved one left, or goes unbound when it had none)
//   pb.unbind(id) / pb.reset(id) / pb.resetAll()
//   pb.subscribe(f)                called after every change
//   capturePress(wasDown, pad)     the button that just came down on a pad (not LB itself), with whether LB is held, or null

export const PADBINDS_STORAGE = 'tidewright.padbinds.v1';
/** Actions that must always have a button, or the player could be locked out of the pause menu. */
export const PROTECTED = ['pause'];

const slotKey = (button, layer) => (layer ? 'LB+' : '') + button;
const parseSlot = (k) => (k.startsWith('LB+') ? { button: k.slice(3), layer: 1 } : { button: k, layer: 0 });

export function createPadBinds({ defaults, buttons, layerButton = 'LB', ids, storage = null, key = PADBINDS_STORAGE } = {}) {
  const okButton = (b) => buttons.includes(b) && b !== layerButton;
  const okId = (id) => ids.includes(id);
  const base = {};   // slot -> id, the defaults
  for (const [b, pair] of Object.entries(defaults)) for (let l = 0; l < 2; l++) if (pair[l]) base[slotKey(b, l)] = pair[l];
  let cur = { ...base };
  const subs = new Set();
  const problems = [];

  function load() {
    cur = { ...base }; problems.length = 0;
    let raw = null;
    try { raw = storage ? storage.getItem(key) : null; } catch (e) { problems.push('storage could not be read'); }
    if (raw == null) return;
    let o = null;
    try { o = JSON.parse(raw); } catch (e) { problems.push('the saved buttons are not valid JSON'); return; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) { problems.push('the saved buttons are not a list of slots'); return; }
    const next = { ...base };
    for (const [k, id] of Object.entries(o)) {
      const { button } = parseSlot(k);
      if (!okButton(button)) { problems.push(`${k} is not a button that can be changed`); continue; }
      if (id === null) { delete next[k]; continue; }
      if (!okId(id)) { problems.push(`${k}: unknown action ${String(id)}`); continue; }
      next[k] = id;
    }
    // one slot per action: when the saved list puts an action on two slots, the changed one wins over the default
    const seen = new Map();
    for (const k of Object.keys(next)) {
      const id = next[k];
      if (!seen.has(id)) { seen.set(id, k); continue; }
      const first = seen.get(id), drop = base[first] === id && base[k] !== id ? first : k;   // the slot it only holds by default gives way
      delete next[drop]; seen.set(id, drop === k ? first : k); problems.push(`${id} was on two buttons`);
    }
    for (const id of PROTECTED) if (!Object.values(next).includes(id)) { const k = Object.keys(base).find((s) => base[s] === id); if (k && !next[k]) next[k] = id; }
    cur = next;
  }
  function persist() {
    const diff = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(cur)])) if (cur[k] !== base[k]) diff[k] = cur[k] ?? null;
    try { if (storage) storage.setItem(key, JSON.stringify(diff)); } catch (e) { /* storage blocked: the change lasts until reload */ }
  }
  const emit = () => { for (const f of subs) { try { f(); } catch (e) { console.error(e); } } };
  const slotOf = (id) => Object.keys(cur).find((k) => cur[k] === id) || '';
  load();
  return {
    problems,
    get layout() {
      const out = {};
      for (const b of buttons) { if (b === layerButton) continue; const a = cur[slotKey(b, 0)] || null, c = cur[slotKey(b, 1)] || null; if (a || c) out[b] = [a, c]; }
      return out;
    },
    slotOf,
    label: (id) => slotOf(id),
    isMoved: (id) => slotOf(id) !== (Object.keys(base).find((k) => base[k] === id) || ''),
    idAt: (button, layer) => cur[slotKey(button, layer)] || null,
    set(id, button, layer = 0) {
      if (!okId(id)) return { ok: false, reason: `There is no action called ${id}.`, swapped: null };
      if (button === layerButton) return { ok: false, reason: `${layerButton} is the second set of buttons, so it cannot be used for an action.`, swapped: null };
      if (!okButton(button)) return { ok: false, reason: `${button} is not a controller button.`, swapped: null };
      layer = layer ? 1 : 0;
      const to = slotKey(button, layer), from = slotOf(id), there = cur[to] || null;
      if (there === id) return { ok: true, reason: '', swapped: null };
      if (there && !from && PROTECTED.includes(there)) return { ok: false, reason: `That button opens the pause menu. Move the pause menu to another button first.`, swapped: null };
      if (from) { if (there) cur[from] = there; else delete cur[from]; }
      cur[to] = id;
      persist(); emit();
      return { ok: true, reason: '', swapped: there };
    },
    unbind(id) {
      const k = slotOf(id); if (!k) return { ok: true, reason: '' };
      if (PROTECTED.includes(id)) return { ok: false, reason: 'The pause menu needs a button. Move it to another button instead.' };
      delete cur[k]; persist(); emit(); return { ok: true, reason: '' };
    },
    reset(id) {
      const def = Object.keys(base).find((k) => base[k] === id);
      if (!def) { const k = slotOf(id); if (k) { delete cur[k]; persist(); emit(); } return; }
      const there = cur[def], from = slotOf(id);
      if (from === def) return;
      if (from) delete cur[from];
      if (there && there !== id) { const own = Object.keys(base).find((k) => base[k] === there); if (own && !cur[own]) cur[own] = there; }
      cur[def] = id; persist(); emit();
    },
    resetAll() { cur = { ...base }; persist(); emit(); },
    reload() { load(); emit(); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    get changed() { return Object.keys(cur).length !== Object.keys(base).length || Object.keys(cur).some((k) => cur[k] !== base[k]); },
  };
}

/** The button that just came down. wasDown: a Set of button names held last frame (updated here). pad: { buttons: [{ pressed }] }.
 *  Returns { button, layer } for a new press of any button but the layer button, with layer 1 when LB is held, or null. */
export function capturePress(wasDown, pad, buttons, layerButton = 'LB') {
  let found = null;
  const lb = buttons.indexOf(layerButton), down = (i) => { const b = pad && pad.buttons && pad.buttons[i]; return !!b && (typeof b === 'object' ? (b.pressed || (b.value ?? 0) > 0.5) : !!b); };
  const layer = lb >= 0 && down(lb) ? 1 : 0;
  for (let i = 0; i < buttons.length; i++) {
    const name = buttons[i], now = down(i), was = wasDown.has(name);
    if (now) wasDown.add(name); else wasDown.delete(name);
    if (now && !was && name !== layerButton && !found) found = { button: name, layer };
  }
  return found;
}
