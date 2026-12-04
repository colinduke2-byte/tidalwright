import { loadField } from './field.mjs';
const { field } = await loadField();
const g = field.groundAt;
const line = (x0, z0, x1, z1, n) => { const o = []; for (let i = 0; i <= n; i++) { const t = i / n; o.push(Math.round(g(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t))); } return o.join(' '); };
console.log('whalebone -> +z (700, 5700..7400) step 50'); console.log(line(700, 5700, 700, 7400, 34));
console.log('x=-600'); console.log(line(-600, 5600, -600, 7400, 36));
console.log('x=2000'); console.log(line(2000, 5600, 2000, 7400, 36));
console.log('trench along z=6900 x -4000..5000'); console.log(line(-4000, 6900, 5000, 6900, 36));
console.log('trench edge toward home: x=700 z 4800..5800'); console.log(line(700, 4800, 700, 5800, 20));
for (const b of [0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, 5.6]) { console.log('ember bearing', b); console.log(line(-2700 + Math.sin(b) * 200, 1500 + Math.cos(b) * 200, -2700 + Math.sin(b) * 1100, 1500 + Math.cos(b) * 1100, 30)); }
console.log('west deep edge z=1500 x -8000..-3200'); console.log(line(-8000, 1500, -3200, 1500, 32));
console.log('open sea samples'); for (const [x, z] of [[900, -400], [1000, 1200], [-1200, 800], [3300, 900], [-800, -1500], [600, 2800], [-1500, 3500], [3500, -2000], [5200, 1500]]) console.log(x, z, g(x, z).toFixed(1));
