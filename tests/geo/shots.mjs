// Screenshots of the sea floor geology. Usage: node tests/geo/shots.mjs [name ...]   (p4shots/geo/<name>.png)
import { open } from './h.mjs';
const want = process.argv.slice(2);
const h = await open();
const L = await h.ev(() => {
  const s = window.__tw.seafloor, w = (i, u, sv) => s.wallWorld(i, u, sv), r = s.recs.reduce((o, q) => (o[q.d.id] = { x: q.d.x, z: q.d.z, box: q.d.box, airY: q.d.airY, mouth: q.d.mouth, dome: q.d.dome }, o), {});
  const B = s.layout.BENCH, D = s.layout.DUNE, br = s.layout.WALLS[0].brine;
  return { w0a: w(0, 40, 34), w0b: w(0, 40, -8), w0c: w(0, -60, 40), w1a: w(1, 0, 30), w1b: w(1, 30, 36), r, B, D, br, brOut: w(0, -150, 46), brRim: w(0, -150 + 30, -14), brTop: w(0, -150, -50),
    g: (x, z) => 0 };
});
const day = async (hr) => h.ev((hr) => { __tw.state.g.time = hr / 24 * 1200; __tw.advance(0.3); }, hr);
const gAt = (x, z) => h.ev(([x, z]) => __tw.world.groundAt(x, z), [x, z]);
const info = () => h.ev(() => ({ r: { ...__tw.renderer.info.render }, s: { ...__tw.seafloor.stats } }));
const shots = {
  'wall-hover': async () => { const p = L.w0a; await h.go(p.x, p.z, -30, p.th + Math.PI / 2 + 0.5, -0.35); },
  'wall-face': async () => { const p = L.w0c; await h.go(p.x, p.z, -48, p.th + Math.PI, -0.1); },
  'wall-lip': async () => { const p = L.w0b; await h.go(p.x, p.z, -19, p.th + 0.5, -0.5); },
  'wall-deep': async () => { const p = L.w0a; await h.go(p.x, p.z, -70, p.th + Math.PI - 0.6, 0.25); },
  'ember-wall': async () => { const p = L.w1a; await h.go(p.x, p.z, -34, p.th + Math.PI / 2 + 0.6, -0.3); },
  'ember-face': async () => { const p = L.w1b; await h.go(p.x, p.z, -40, p.th + Math.PI, -0.05); },
  'dunes': async () => { const y = await gAt(L.D.x, L.D.z); await h.go(L.D.x, L.D.z, y + 4.5, 1.1 + 1.2, -0.3); },
  'dunes-top': async () => { await h.go(L.D.x - 20, L.D.z, -6, 1.1, -0.8); },
  'lava-day': async () => { await h.go(L.B.x, L.B.z, -17, 3.8 + 1.4, -0.3); },
  'lava-night': async () => { await day(23.5); await h.go(L.B.x, L.B.z, -17, 3.8 + 1.4, -0.3); },
  'tooth-air': async () => { const t = L.r.tooth; await h.go(t.x, t.z, t.airY - 0.2, 0.5, 0.1); },
  'tooth-out': async () => { const t = L.r.tooth; await h.go(t.x + 24, t.z + 14, -14, Math.atan2(-24, -14), -0.1); },
  'bore-air': async () => { const t = L.r.bore; await h.go(t.dome.x, t.dome.z, t.airY - 0.2, 1.0, 0.1); },
  'bore-out': async () => { const t = L.r.bore; await h.go(t.mouth.x + 10, t.mouth.z + 8, t.mouth.y + 3, Math.atan2(t.x - t.mouth.x - 10, t.z - t.mouth.z - 8), -0.15); },
  'brine-above': async () => { const p = L.brTop; const yaw = Math.atan2(L.br.x - p.x, L.br.z - p.z); await h.go(L.br.x - Math.sin(yaw) * 12, L.br.z - Math.cos(yaw) * 12, -31, yaw, -0.85); },
  'brine-shore': async () => { const p = L.brTop; const yaw = Math.atan2(L.br.x - p.x, L.br.z - p.z); await h.go(L.br.x - Math.sin(yaw) * 9, L.br.z - Math.cos(yaw) * 9, -42.3, yaw, -0.12); },
  'brine-fall': async () => { const p = L.brOut; await h.go(p.x, p.z, -62, Math.atan2(L.br.x - p.x, L.br.z - p.z), 0.25); },
  'arch-span': async () => { const t = L.r.span; await h.go(t.x + 18, t.z - 22, t.box.y0 + 5, Math.atan2(-18, 22), 0.1); },
  'arch-cinder': async () => { const t = L.r.cinder; await h.go(t.x + 16, t.z + 14, -18, Math.atan2(-16, -14), 0.1); },
  'sentinel-surface': async () => { const t = L.r.sentinel; await h.go(t.x + 14, t.z + 10, -1.2, Math.atan2(-14, -10), -0.6); },
  'organ': async () => { const t = L.r.organ; await h.go(t.x + 20, t.z + 16, -12, Math.atan2(-20, -16), -0.05); },
  'cleft': async () => { const t = L.r.span; await h.go(t.x * 0.9 + 700 * 0.1 - 6, t.z * 0.9 + 5700 * 0.1, -22, Math.atan2(t.x - 700, t.z - 5700), -0.25); },
};
for (const [name, fn] of Object.entries(shots)) {
  if (want.length && !want.includes(name)) continue;
  await day(12); await fn(); await h.snap(name);
  const i = await info(); console.log(name, 'tris', i.r.triangles, 'calls', i.r.calls, JSON.stringify(i.s));
}
console.log('errors', h.errors.length, h.errors.slice(0, 5));
await h.close();
