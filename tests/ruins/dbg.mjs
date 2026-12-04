import { open } from '../zone/harness.mjs';
const h = await open('index-ruins.html', 'play=1&hour=11');
console.log(JSON.stringify(await h.ev(() => {
  const tw = window.__tw, st = tw.ruins.story; tw.freeze = true; const o = [];
  window.addEventListener('keydown', (e) => o.push('win-capture-late ' + e.code), true);
  window.addEventListener('keydown', (e) => o.push('win-bubble ' + e.code));
  st.open('f04'); o.push('card ' + st.cardOpen);
  document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  o.push('after card ' + st.cardOpen + ' menu ' + tw.menu.isOpen);
  return o;
})));
console.log(h.errors.join('\n')); await h.close();
