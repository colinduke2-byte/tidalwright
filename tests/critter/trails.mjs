// Agent N: each guide trail leads to its secret place (index-critter.html, headless).  node tests/critter/trails.mjs [id ...]
// For every trail: start where its conditions hold, force the guide to appear, follow it (staying 5-8 m behind, at its
// pace) and check that it reaches its place, that the place is found (toast key, journal place, map landmark) and built.
// The turtle trail also checks waiting: the diver stops for 20 s, the turtle waits and says so, then leads on.
import { open } from './lib.mjs';
const only = process.argv.slice(2);
const T = await open('play=1&hour=11');
const results = [];
const check = (name, ok, info) => { results.push({ ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + '  ' + JSON.stringify(info)); };
const RUN = {
  turtle: { hour: 10, mode: 'dive', start: 'reef' },
  dolphin: { hour: 11, mode: 'helm', start: 260 },
  seabird: { hour: 16, mode: 'helm', start: 300 },
  squid: { hour: 22, mode: 'dive', start: 110 },
  pip: { hour: 11, mode: 'dive', start: 'pip' },
};
try {
  await T.ev(() => { localStorage.clear(); const tw = window.__tw; tw.state.g.friends = {}; tw.state.g.found = tw.state.g.found || {}; });
  const sites = await T.ev(() => window.__tw.guides.siteAll());
  console.log('sites', JSON.stringify(sites.map((s) => ({ id: s.id, x: Math.round(s.x), z: Math.round(s.z), y: +(+s.y).toFixed(1) }))));
  for (const id of Object.keys(RUN)) {
    if (only.length && !only.includes(id)) continue;
    const cfg = RUN[id];
    const r = await T.ev(async ({ id, cfg }) => {
      const tw = window.__tw, G = tw.guides, W = tw.world, info = G.trails.find((q) => q.id === id), S = { x: info.x, z: info.z, y: info.y };
      tw.state.g.time = cfg.hour / 24 * 1200;
      const deep = (x, z) => -W.groundAt(x, z);
      let sx, sz;
      if (cfg.start === 'reef') { sx = W.reef.x + 10; sz = W.reef.z + 10; }
      else if (cfg.start === 'pip') {
        // make Pip a friend first: five days of visits
        const h = G.homes.pip; window.__twTeleport(h.x + 4, h.z, 'dive', Math.max(W.groundAt(h.x, h.z) + 3, -12)); tw.advance(3);
        for (let d = 0; d < 5; d++) { tw.state.g.day++; const o = tw.critters.systems.followers.byFriend('pip'); if (o) { window.__twTeleport(o.x + 3, o.z, 'dive', o.y); tw.player.breath = 1; tw.advance(3); } }
        sx = h.x + 4; sz = h.z;
      } else {   // out from the place, away from the island, in water deep enough
        const I = info.island, ax = S.x - (cfg.ix ?? 0), az = S.z - (cfg.iz ?? 0);
        let best = null;
        for (let k = 0; k < 24 && !best; k++) { const a = k / 24 * Math.PI * 2, x = S.x + Math.sin(a) * cfg.start, z = S.z + Math.cos(a) * cfg.start; if (deep(x, z) > (cfg.mode === 'helm' ? 4 : 6)) best = { x, z }; }
        ({ x: sx, z: sz } = best || { x: S.x + cfg.start, z: S.z }); void I; void ax; void az;
      }
      if (cfg.mode === 'helm') { window.__twTeleport(sx, sz, 'helm'); tw.boat.position.set(sx, 0, sz); }
      else window.__twTeleport(sx, sz, 'dive', Math.max(W.groundAt(sx, sz) + 2.5, -Math.min(6, deep(sx, sz) - 1)));
      tw.advance(1);
      const ok = G.force(id); if (!ok) return { forced: false };
      const me = () => (cfg.mode === 'helm' ? tw.boat.position : tw.player.position);
      const phases = []; let t = 0, waited = null, maxGap = 0, foundAt = null;
      const startD = Math.hypot(me().x - S.x, me().z - S.z);
      const h = 1 / 15;
      for (; t < 600; t += h) {
        const a = G.active; if (!a) break;
        if (phases[phases.length - 1] !== a.phase) phases.push(a.phase);
        const p = me(), dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz);
        // the turtle: stop for 20 s once it is leading, to see it wait
        const pause = id === 'turtle' && waited === null && t > 25 && t < 55;
        if (pause && t + h >= 55) waited = { waits: G.stats.waits, phaseDuringPause: phases.slice(-2) };
        const keep = cfg.mode === 'helm' ? 25 : 5, sp = cfg.mode === 'helm' ? 9 : 2.6;
        let mv = 0; if (!pause && d > keep) { const k = Math.min(d - keep, sp * h) / d; p.x += dx * k; p.z += dz * k; mv = k * d / h; }
        if (cfg.mode === 'helm') { tw.boat.speed = d > keep ? sp : 0; }
        else { const g = W.groundAt(p.x, p.z); p.y = Math.max(g + 1.2, Math.min(a.y, -1.0)); tw.player.velocity.set(dx / (d || 1) * mv, 0, dz / (d || 1) * mv); tw.player.breath = 1; }
        tw.advance(h);
        maxGap = Math.max(maxGap, d);
        const fnd = !!(tw.state.g.found || {})['place:guide-' + info.place];
        if (fnd && foundAt === null) foundAt = { t: +t.toFixed(1), d: +Math.hypot(p.x - S.x, p.z - S.z).toFixed(1) };
        if (foundAt && t > foundAt.t + 4) break;
        await 0;
      }
      const tr = G.trails.find((q) => q.id === id);
      const D = tw.discoveries, place = D && D.places.find((q) => q.id === 'guide-' + info.place);
      const mapMark = (W.mapPlaces || []).find((m) => m.id === 'guide-' + info.place);
      return { forced: true, place: info.place, site: { x: Math.round(S.x), z: Math.round(S.z) }, startD: Math.round(startD), seconds: +t.toFixed(1), phases, foundAt, built: tr.built,
        journal: !!(place && place.found), map: !!mapMark, waited, stats: { ...G.stats }, active: G.active && G.active.phase };
    }, { id, cfg });
    check(`trail ${id}: the guide leads to its place and it is found`, r.forced && r.foundAt && r.journal && r.map && r.built && (id !== 'turtle' || (r.waited && r.waited.waits >= 1)), r);
    // a picture at the place
    await T.ev(({ id }) => { const tw = window.__tw, info = tw.guides.trails.find((q) => q.id === id); tw.advance(1); return info; }, { id });
    const pic = await T.ev(({ id }) => { const tw = window.__tw, info = tw.guides.trails.find((q) => q.id === id), a = tw.guides.active; return { x: info.x, y: info.y, z: info.z, a: info.a, gx: a ? a.x : null, gy: a ? a.y : null, gz: a ? a.z : null }; }, { id });
    const air = id === 'seabird' || id === 'dolphin';
    const at = { x: pic.x, y: air ? Math.max(pic.y, 0) + 0.5 : pic.y + 1.2, z: pic.z };
    const door = id === 'turtle' || id === 'pip', da = (pic.a || 0) + 0.35;
    const from = air ? { x: pic.x + 26, y: 9, z: pic.z + 18 } : door ? { x: pic.x + Math.sin(da) * (id === 'turtle' ? 12 : 8), y: pic.y + 2.2, z: pic.z + Math.cos(da) * (id === 'turtle' ? 12 : 8) } : { x: pic.x + 7, y: pic.y + 3.2, z: pic.z + 5 };
    await T.close_up('trail-' + id, at, from, air ? { x: from.x, y: 0, z: from.z } : from);
    await T.ev(() => window.__tw.guides.stop());
  }
} catch (e) { console.log('test threw', e.stack || e); results.push({ ok: false }); }
finally {
  console.log('console errors:', T.errors.length, T.errors.slice(0, 5).join('\n'));
  console.log(`${results.filter((r) => r.ok).length} of ${results.length} checks passed`);
  await T.close();
  process.exit(results.every((r) => r.ok) && T.errors.length === 0 ? 0 : 1);
}
