// Probe seabed depths around islands (for siting the ruins). node tests/ruins/probe.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1');
const out = await h.ev(async () => {
  const { ISLANDS } = await import('/atlas.js');
  const W = window.__tw.world, rows = [];
  for (const I of ISLANDS) {
    if (I.id === 'home') continue;
    rows.push('## ' + I.id + ' r=' + I.r + ' at ' + I.x + ',' + I.z);
    for (let b = 0; b < 16; b++) {
      const a = b / 16 * Math.PI * 2; let s = `b${(a).toFixed(2)}: `;
      for (let f = 0.3; f <= 1.65; f += 0.075) { const d = I.r * f, g = W.groundAt(I.x + Math.sin(a) * d, I.z + Math.cos(a) * d); s += (g >= 0 ? '+' : '') + g.toFixed(0) + ' '; }
      rows.push(s);
    }
  }
  return rows.join('\n');
});
console.log(out); console.log(h.errors.join('\n')); await h.close();
