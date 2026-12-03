// Scripted scenes for the remote-players tests (run in the page). Each returns nothing; it fills __tw.fake.
import { walkPath } from './fakenet.js';
const r2 = (v) => Math.round(v * 100) / 100;

export function walkingGroup(fake, world, cx, cz) {
  const gy = (x, z) => world.groundAt(x, z);
  fake.add('a', { name: 'Sam', pal: 'coral', path: walkPath({ cx, cz, r: 5, speed: 3.3, phase: 0, y: gy }) });
  fake.add('b', { name: 'Ana', pal: 'moss', path: walkPath({ cx, cz, r: 7, speed: 6.0, phase: 2, y: gy, tool: 'rod' }) });
  fake.add('c', { name: 'Kai', pal: 'dusk', path: walkPath({ cx, cz, r: 3, speed: 1.2, phase: 4, y: gy }) });
}

// swimmers and a diver in the cove
export function swimmers(fake, world, cx, cz) {
  fake.add('s1', { name: 'Sam', pal: 'coral', path: walkPath({ cx, cz, r: 5, speed: 1.9, phase: 0, mode: 'swim', y: -0.1 }) });
  fake.add('s2', { name: 'Ana', pal: 'moss', path: walkPath({ cx, cz, r: 8, speed: 3.0, phase: 2, mode: 'swim', y: -0.1 }) });
  fake.add('s3', { name: 'Kai', pal: 'dusk', path: walkPath({ cx, cz, r: 4, speed: 2.3, phase: 4, mode: 'dive', y: (x, z, T) => -2.2 + Math.sin(T * 0.6) * 0.8, extras: (pl, T) => { pl.a.c = 0; } }) });
}

// a spear thrower: every 4 s she draws (0.6 s), throws toward `face`, spear counter +1
export function spearThrower(fake, x, y, z, face, { mode = 'walk', id = 't', name = 'Ana', pal = 'moss', pitch = -0.25 } = {}) {
  const dx = Math.sin(face), dz = Math.cos(face), cp = Math.cos(pitch), dirx = dx * cp, diry = Math.sin(pitch), dirz = dz * cp;
  fake.add(id, { name, pal, path: (T) => {
    const k = Math.floor(T / 4), ph = T - k * 4;
    const pl = { m: mode, x, y, z, f: face, vx: 0, vz: 0, tool: 'spear', seat: null, a: {} };
    if (k > 0 || ph >= 0.6) { pl.a.sn = ph >= 0.6 ? k + 1 : k; pl.a.sx = r2(dirx); pl.a.sy = r2(diry); pl.a.sz = r2(dirz); pl.a.sv = 17; pl.a.sr = 9; }
    if (ph < 0.6) pl.a.c = r2(ph / 0.55 > 1 ? 1 : ph / 0.55);
    return pl;
  } });
}

// an angler: 14 s cycle: idle, charge, whip, flight, wait, bite, fight (runs, tension), landed
export const ANGLER_CYCLE = 15;
export function angler(fake, x, y, z, face, { id = 'r', name = 'Sam', pal = 'coral', range = 13, sea = (bx, bz) => 0 } = {}) {
  const tx = x + Math.sin(face) * range, tz = z + Math.cos(face) * range;
  fake.add(id, { name, pal, path: (T) => {
    const ph = ((T % ANGLER_CYCLE) + ANGLER_CYCLE) % ANGLER_CYCLE;
    const pl = { m: 'walk', x, y, z, f: face, vx: 0, vz: 0, tool: 'rod', seat: null, a: {} }, a = pl.a;
    const bob = (bx, by, bz) => { a.bx = r2(bx); a.by = r2(by); a.bz = r2(bz); };
    if (ph < 1) { /* idle */ }
    else if (ph < 2) { a.rs = 1; a.c = r2(Math.min(1, (ph - 1) / 0.9)); }
    else if (ph < 2.2) { a.rs = 2; bob(x, y + 2, z); }
    else if (ph < 3.2) { const u = (ph - 2.2); a.rs = 3; bob(x + (tx - x) * u, y + 2 + 4 * 3 * u * (1 - u) * 1 - (y + 1.9) * u, z + (tz - z) * u); }
    else if (ph < 7) { a.rs = 4; bob(tx, 0.08, tz); }
    else if (ph < 7.7) { a.rs = 5; bob(tx + Math.sin(face) * 0.5, 0.08, tz + Math.cos(face) * 0.5); }
    else if (ph < 13) {
      const s = ph - 7.7, cyc = s % 3, run = cyc > 1.4 && cyc < 2.4, tell = cyc > 1.0 && cyc <= 1.4;
      a.rs = 6; a.rf = run ? 2 : tell ? 1 : 0; a.rt = r2(run ? 0.8 + 0.1 * Math.sin(s * 9) : tell ? 0.65 : 0.4 + 0.1 * Math.sin(s * 2));
      const d = 1 - Math.min(0.55, s * 0.08) ; bob(x + (tx - x) * d, 0.08, z + (tz - z) * d);
    }
    else if (ph < 14.5) { a.rs = 7; }
    return pl;
  } });
}
