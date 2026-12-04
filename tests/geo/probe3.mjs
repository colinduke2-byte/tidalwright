import { loadField } from './field.mjs';
const { field } = await loadField();
const g = field.groundAt;
const prof = (cx, cz, b, rs) => rs.map((r) => Math.round(g(cx + Math.sin(b) * r, cz + Math.cos(b) * r))).join(' ');
console.log('Emberpeak radial r=260..420 step 20, then 460 520 600');
for (let b = 3.2; b < 6.9; b += 0.15) console.log(b.toFixed(2), prof(-2700, 1500, b, [260, 280, 300, 320, 340, 360, 380, 400, 420, 460, 520, 600]));
console.log('Whalebone radial r=380..680 step 20');
for (let b = -1.2; b <= 1.21; b += 0.15) console.log(b.toFixed(2), prof(700, 5700, b, [380, 420, 460, 500, 520, 540, 560, 580, 600, 620, 640, 680, 760]));
console.log('Whalebone home side b=2.4..4.4 r=300..640 step 40');
for (let b = 2.4; b <= 4.41; b += 0.2) console.log(b.toFixed(2), prof(700, 5700, b, [300, 340, 380, 420, 460, 500, 540, 580, 620, 660]));
console.log('dune site'); for (let z = -2950; z <= -2710; z += 40) { let s = ''; for (let x = 3000; x <= 3300; x += 50) s += g(x, z).toFixed(0) + ' '; console.log(s); }
let t0 = performance.now(); let acc = 0; for (let i = 0; i < 200000; i++) acc += g(3000 + (i % 300), -2900 + (i / 300 | 0) * 0.3); console.log('groundAt us', ((performance.now() - t0) / 200000 * 1000).toFixed(2));
t0 = performance.now(); for (let i = 0; i < 200000; i++) acc += g(700 + (i % 300), 6200 + (i / 300 | 0) * 0.3); console.log('groundAt whalebone us', ((performance.now() - t0) / 200000 * 1000).toFixed(2));
