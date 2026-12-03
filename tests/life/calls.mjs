// Draw calls with and without reef life (same frame), plus CPU time of reefLife.update.
export async function measure(page) {
  return page.evaluate(() => {
    const tw = window.__tw, r = tw.renderer, objs = [];
    tw.scene.traverse((o) => { if (o.name && o.name.startsWith('reeflife-')) objs.push(o); });
    const count = () => { r.info.autoReset = false; r.info.reset(); r.render(tw.scene, tw.camera); const c = { calls: r.info.render.calls, tris: r.info.render.triangles }; r.info.autoReset = true; return c; };
    const on = count();
    const vis = objs.map((o) => o.visible); objs.forEach((o) => { o.visible = false; });
    const off = count();
    objs.forEach((o, i) => { o.visible = vis[i]; });
    const L = tw.reefLife, times = [];
    for (let i = 0; i < 120; i++) { const t0 = performance.now(); L.update(1 / 60, tw.clock.t + i / 60, tw.player.position, tw.player.mode); times.push(performance.now() - t0); }
    times.sort((a, b) => a - b);
    const visible = objs.filter((o) => o.visible).map((o) => o.name.replace('reeflife-', ''));
    return { extraCalls: on.calls - off.calls, totalCalls: on.calls, extraTris: on.tris - off.tris, cpuMedianMs: +times[60].toFixed(3), cpuP95Ms: +times[114].toFixed(3), visible };
  });
}
