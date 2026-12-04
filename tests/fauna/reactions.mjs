// node tests/fauna/reactions.mjs [ids] : for each island, walk the player up to one animal of every kind and check that it
// reacts (state changes from its resting state), and that nothing ends up floating above or sunk below where it should be.
import { open } from './lib.mjs';
const ids = (process.argv[2] || 'home,atoll,volcano,mangrove,cliffs,cays,kelprock,whalebone').split(',');
const { browser, page, logs } = await open('play=1&mode=walk&hour=12');
let bad = 0;
for (const id of ids) {
  const r = await page.evaluate(async ([id]) => {
    const tw = window.__tw, L = tw.islandLife, W = tw.world, I = W.islands.find((r) => r.id === id);
    let best = null;
    if (id !== 'home') for (let k = 0; k < 64 && !best; k++) { const a = k * 2.399; for (let r = I.r * 1.2; r > 0; r -= 4) { const x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r, h = W.groundAt(x, z); if (h > 0.6 && h < 3) { best = { x, z }; break; } } }
    if (id === 'home') best = { x: 20, z: 20 };
    tw.player.setMode('walk', { x: best.x, z: best.z });
    for (let i = 0; i < 600; i++) { tw.advance(0.25); const E = W._islands?.list.find((e) => e.I.id === id); if (L.stats.colonies.includes(id) && (!E || E.state !== 'loading')) break; }
    tw.advance(2);
    const C = L._colonies.get(id), out = {}, seen = new Set();
    for (const a of C.agents) {
      const k = a.kit.name + ':' + a.spId; if (seen.has(k) || !a.vis || a.st === 'fly' || a.brain.name === 'butterfly') continue;
      seen.add(k);
      const st0 = a.st, x0 = a.x, z0 = a.z;
      // stand 1 m from it (on land if it is on land), then step the sim; the player stays put (frozen keys)
      tw.player.setMode(W.groundAt(a.x, a.z) > -0.2 ? 'walk' : 'swim', { x: a.x + 1, z: a.z + 0.3 });
      const trail = [st0];
      for (let s = 0; s < 8; s++) { tw.advance(0.5); if (trail[trail.length - 1] !== a.st) trail.push(a.st); }
      out[k] = { trail: trail.join('>'), moved: +Math.hypot(a.x - x0, a.z - z0).toFixed(1), vis: a.vis };
    }
    tw.player.setMode('walk', { x: best.x, z: best.z }); tw.advance(3);   // let landings settle
    // floating or sinking: walkers within 0.25 m of the ground (or their perch); swimmers at the surface
    const odd = [];
    for (const a of C.agents) {
      if (!a.vis || a.kit.name === 'bird' || a.kit.name === 'butterfly' || a.W) continue;
      if (a.kit.name === 'wader' && a.st !== 'freeze' && a.st !== 'stalk' && a.st !== 'strike' && a.st !== 'swallow' && a.st !== 'probe' && a.st !== 'run') continue;
      if (['swim', 'ashore', 'toSea', 'back', 'away', 'emerge', 'flee', 'hidden'].includes(a.st)) continue;
      const g = W.groundAt(a.x, a.z), ref = a.perchY != null && Math.hypot(a.x - a.hx, a.z - a.hz) < 0.4 ? a.perchY : g;
      if (Math.abs(a.y - (a.hopOff || 0) - ref) > 0.25 + 0.3 * a.s) odd.push(`${a.kit.name}:${a.spId} ${a.st} y ${a.y.toFixed(2)} ground ${g.toFixed(2)}`);
    }
    tw.player.setMode('walk', best || { x: 0, z: 0 });
    return { id, reactions: out, odd: odd.slice(0, 8) };
  }, [id]);
  const still = Object.entries(r.reactions).filter(([, v]) => !v.trail.includes('>') && v.moved < 0.2 && v.vis);
  console.log(id, JSON.stringify(r.reactions));
  if (still.length) console.log('  did not react:', still.map(([k]) => k).join(', '));
  if (r.odd.length) { bad++; console.log('  off the ground:', r.odd.join(' | ')); }
}
console.log(logs.join('\n') || 'no console errors');
console.log(bad ? `${bad} island(s) with animals off the ground` : 'everything on the ground');
await browser.close();
