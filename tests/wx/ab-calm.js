// Scripted 150 s sail (steer, trim, tack). Run on index.html and on index-wx.html: the numbers must match exactly.
__tw.freeze = true; __tw.noRender = true;
const out = [], b = __tw.boat;
b.position.set(300, 0, -600); b.heading = 2.4;
const leg = (s, key) => { if (key) __tw.keys.add(key); __tw.advance(s); if (key) __tw.keys.delete(key); out.push([b.position.x, b.position.y, b.position.z, b.heading, b.speed, b.heel, __tw.ocean.wind.dir, __tw.ocean.wind.speed]); };
leg(20); leg(4, 'KeyA'); leg(25); leg(3, 'KeyW'); leg(20); leg(7, 'KeyD'); leg(30); leg(2, 'KeyS'); leg(39);
// The CPU sea against the original five-wave formula (ocean.js before weather), bit for bit.
const TAU = Math.PI * 2, W = [[58, 0.34, 0.05], [37, 0.22, -0.26], [21, 0.14, 0.32], [12, 0.085, -0.12], [6.5, 0.045, 0.55]].map(([L, A, off]) => { const k = TAU / L, a = 0.8 + off; return { dx: Math.sin(a), dz: Math.cos(a), k, A, w: Math.sqrt(9.81 * k), Ah: A * 2.2 }; });
const ref = (x, z, t) => { let px = x, pz = z; for (let it = 0; it < 3; it++) { let ox = 0, oz = 0; for (const w of W) { const c = Math.cos(w.k * (w.dx * px + w.dz * pz) - w.w * t) * w.Ah; ox += w.dx * c; oz += w.dz * c; } px = x - ox; pz = z - oz; } let y = 0; for (const w of W) y += w.A * Math.sin(w.k * (w.dx * px + w.dz * pz) - w.w * t); return y; };
let diff = 0;
for (let i = 0; i < 2000; i++) { const x = Math.sin(i * 12.9) * 3000, z = Math.cos(i * 7.3) * 3000, t = i * 1.7; if (__tw.ocean.heightAt(x, z, t) !== ref(x, z, t)) diff++; }
return { legs: out, heightMismatch: diff, kind: __tw.weather ? __tw.weather.state.kind : 'no weather module' };
