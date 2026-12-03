export default async (h) => {
  await h.open('mode=dive&cam=0', 800);
  await h.adv(3);
  const tp = (x, y, z, mode = 'dive') => h.ev(([x, y, z, mode]) => { __tw.player.setMode(mode, { x, y, z, facing: 0 }); __tw.player.velocity.set(0, 0, 0); }, [x, y, z, mode]);
  const find = (fam) => h.ev((fam) => { const p = __tw.player.position; const hs = __tw.life.fishNear(p.x, p.y, p.z, 60).filter((f) => f.species.family === 'bony' && f.y < -1.5 && f.species.beh.kind !== 'school'); const f = hs[0]; return f ? { x: f.x, y: f.y, z: f.z, name: f.species.name, r: f.radius, n: hs.length } : null; });
  const S = () => h.ev(() => { const d = __tw.player.debug; return { s: d.spear.state, d: +d.spear.d.toFixed(2), hit: !!d.spear.hit, locked: d.aim.locked, reach: d.aim.inReach, lockDist: +d.aim.lockDist.toFixed(2), charge: +__tw.player.charge.toFixed(2), reload: +d.st.reloadT.toFixed(2), entries: __tw.log.entries.length, bag: __tw.state.g.bag.length }; });
  const aimAt = async (pt) => { const s = await h.proj(pt); await h.page.mouse.move(s.x, s.y); return s; };
  let f = await find(); h.log('fish', f);
  if (!f) return;
  // 1. hit: 5 m from the fish, a little above it
  await tp(f.x - 4.5, f.y + 0.8, f.z - 2); await h.adv(1.2);
  f = await find(); h.log('fish now', f, await h.P());
  await aimAt(f); await h.page.mouse.down(); await h.adv(0.2);
  f = await find(); await aimAt(f); await h.adv(0.25);
  h.log('charging', await S());
  await h.shot('s1-aim');
  f = await find(); await aimAt(f); await h.adv(0.15);
  h.log('full', await S());
  await h.page.mouse.up();
  const tr = []; let shot = false;
  for (let i = 0; i < 50; i++) { await h.adv(1 / 30); const s = await S(); tr.push(`${s.s}${s.hit ? '*' : ''}`); if (s.hit && !shot) { shot = true; await h.shot('s2-hit'); } if (s.s === 'hand' && s.reload === 0) break; }
  h.log('throw trace (1/30 s):', tr.join(' '));
  h.log('after', await S(), (await h.P()).msg);
  // 2. miss: aim at empty water, half charge
  const p = await h.P();
  await aimAt({ x: p.x - 6, y: p.y, z: p.z - 3 }); await h.page.mouse.down(); await h.adv(0.3); h.log('miss charging', await S()); await h.shot('s3-aim-empty'); await h.page.mouse.up();
  const tr2 = [];
  for (let i = 0; i < 60; i++) { await h.adv(1 / 30); const s = await S(); tr2.push(`${s.s}:${s.d}`); if (i === 12) await h.shot('s4-miss'); if (s.s === 'hand' && s.reload === 0) break; }
  h.log('miss trace:', tr2.join(' '));
  // 3. bag full -> release
  await h.ev(() => { const g = __tw.state.g; while (g.bag.length < __tw.state.stat('bagSlots')) g.bag.push({ id: 900 + g.bag.length, speciesId: 'x', name: 'x', length: 1, weight: 1, caughtDay: 1, caughtTime: 0 }); });
  h.log('log.add when full returns', await h.ev(() => String(__tw.log.add({ speciesId: 't', name: 'Test fish', length: 0.3, weight: 0.5, method: 'spear' }))));
};
