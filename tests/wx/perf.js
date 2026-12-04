// Cost of the weather visuals at the page's resolution (run with FREEZE=1; size from the wxshot arguments).
// Headless Chromium draws with SwiftShader (software), so absolute times mean little; each pair below renders the SAME
// frozen frame with one thing switched on and off, interleaved, and reports the median of each.
const tw = __tw, b = tw.boat, wx = tw.weather, gl = tw.renderer.getContext(), px = new Uint8Array(4);
b.position.set(600, 0, -900); b.heading = 2.4;
const draw = () => { const t0 = performance.now(); tw.renderer.render(tw.scene, tw.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t0; };
const med = (a) => { a.sort((x, y) => x - y); return Math.round(a[a.length >> 1]); };
const pair = (off, on, n = 7) => { const A = [], B = []; for (let i = 0; i < n; i++) { off(); A.push(draw()); on(); B.push(draw()); } return { offMs: med(A), onMs: med(B) }; };
const info = () => ({ tris: tw.renderer.info.render.triangles, calls: tw.renderer.info.render.calls });
const out = { size: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
const rain = tw.scene.getObjectByName('tw-rain'), u = tw.ocean.uniforms;
wx.force('calm', { instant: true }); tw.advance(5); draw(); draw(); out.calm = info();
wx.force('storm', { instant: true }); tw.advance(8); draw(); draw(); out.storm = info();
out.rainStreaks = pair(() => { rain.material.visible = false; }, () => { rain.material.visible = true; });
out.rainRings = pair(() => { u.uRain.value = 0; }, () => { u.uRain.value = 1; });
// Whole storm against the fair-weather frame at the same spot (waves, murk, fog, rain, everything).
out.stormVsCalm = pair(() => { wx.force('calm', { instant: true }); tw.advance(0.1); }, () => { wx.force('storm', { instant: true }); tw.advance(0.1); }, 5);
return out;
