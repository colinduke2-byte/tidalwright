import { loadField } from './field.mjs';
const { field } = await loadField();
const g = field.groundAt;
function map(cx, cz, half, step) { console.log(`map centre ${cx},${cz} step ${step} (rows z from ${cz - half})`); for (let z = cz - half; z <= cz + half; z += step) { let s = String(z).padStart(6) + ' '; for (let x = cx - half; x <= cx + half; x += step) { const h = g(x, z); s += (h > 0 ? '  ^' : String(Math.max(-99, Math.round(h))).padStart(3)) + ' '; } console.log(s); } }
map(4300, -300, 900, 100);
map(700, 5900, 800, 100);
map(-2700, 1500, 800, 100);
