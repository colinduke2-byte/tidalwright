// Where the CPU goes in a frame, and how much garbage a frame makes: node tests/perf/cpu-profile.mjs [sail,town,reef] [--frames=240]
// Runs the game's own frame loop (Ultra setting, cost-init.mjs; 480x270, since software drawing is not what is measured) and
// samples it with the V8 CPU profiler, then again with the allocation sampler (objects already collected included). Self time is
// split into JavaScript (game files, three.js), native WebGL calls, other native work and garbage collection; idle is left out.
// Times are CPU milliseconds per frame on this machine, for comparing runs with each other. Never a frame rate.
import './cost-init.mjs';
import { open } from '../zone/harness.mjs';
const args = process.argv.slice(2), N = +((args.find((a) => a.startsWith('--frames=')) || '--frames=240').slice(9));
const only = (args.find((a) => !a.startsWith('--')) || 'sail,town,reef').split(',');
const SCENES = {
  sail: () => { const tw = window.__tw, B = tw.boat; B.position.set(3000, 0, 1200); B.heading = 1.57; tw.weather.force('breezy', { instant: true }); tw.player.setMode('helm'); B.speed = 4; tw.cam.reset(B.heading); tw.cam.settle(); },
  town: () => { const tw = window.__tw, L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayRoot; tw.weather.force('calm', { instant: true }); tw.boat.position.set(q.x + 60, 0, q.z + 60); tw.player.setMode('walk', { x: q.x, z: q.z, facing: Math.atan2(L.ax, L.az) + 2.4 }); tw.cam.reset(Math.atan2(L.ax, L.az) + 2.4); tw.cam.settle(); },
  reef: () => { const tw = window.__tw, W = tw.world; tw.weather.force('calm', { instant: true }); tw.boat.position.set(W.reef.x - 4, 0, W.reef.z); tw.player.setMode('dive', { x: W.reef.x, z: W.reef.z, y: -5, facing: 0.8 }); tw.cam.reset(0.8); tw.cam.settle(); },
};
const GL = /^(drawElements|drawArrays|drawElementsInstanced|drawArraysInstanced|drawRangeElements|bufferData|bufferSubData|texImage2D|texSubImage2D|texImage3D|texSubImage3D|texStorage2D|uniform\w+|useProgram|bindTexture|bindBuffer|bindVertexArray|bindFramebuffer|activeTexture|vertexAttrib\w+|enable|disable|blendFunc\w*|blendEquation\w*|depthMask|depthFunc|colorMask|cullFace|frontFace|viewport|scissor|clear\w*|flush|finish|getError|getProgramParameter|getProgramInfoLog|getShaderInfoLog|getShaderParameter|getUniformLocation|getAttribLocation|getActiveUniform|getActiveAttrib|linkProgram|compileShader|shaderSource|attachShader|createProgram|createShader|deleteShader|blitFramebuffer|generateMipmap|pixelStorei|texParameter\w+|framebuffer\w+|invalidateFramebuffer|polygonOffset|stencil\w+|drawBuffers|readPixels|renderbufferStorage\w*|bindRenderbuffer|createBuffer|createTexture|deleteBuffer|deleteTexture|createVertexArray|getParameter|getExtension)$/;
const short = (u) => u.replace('http://tw.test/', '').replace(/\?.*/, '');
for (const name of only) {
  const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 480, height: 270 });
  const p = h.page;
  await h.ev((src) => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(0.5); (0, eval)(src)(); for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { const at = tw.player.position.clone(); tw.advance(0.5); if (tw.player.mode === 'dive') tw.player.position.copy(at); calm = tw.world.stats.tiles.queued > 0 || tw.world.stats.islands.loading ? 0 : calm + 1; } }, `(${SCENES[name].toString()})`);
  const frames = (n) => h.ev((n) => new Promise((res) => { let k = 0; const t0 = performance.now(); const f = () => (++k > n ? res(performance.now() - t0) : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  await h.ev(() => { window.__tw.freeze = false; window.__tw.noRender = false; });
  await frames(60);   // warm: shaders linked, textures uploaded, the code optimised
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
  const wall = await frames(N);
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await frames(N);
  const { profile: heap } = await cdp.send('HeapProfiler.stopSampling');

  const byId = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), tot = { js: 0, three: 0, gl: 0, native: 0, gc: 0 };
  for (let i = 0; i < profile.samples.length; i++) {
    const n = byId.get(profile.samples[i]), c = n.callFrame, ms = Math.max(0, profile.timeDeltas[i + 1] || 0) / 1000;
    if (c.functionName === '(idle)' || c.functionName === '(program)' || c.functionName === '(root)') continue;
    const kind = c.functionName === '(garbage collector)' ? 'gc' : c.url ? (/vendor|three/.test(c.url) ? 'three' : 'js') : GL.test(c.functionName) ? 'gl' : 'native';
    tot[kind] += ms;
    const key = `${c.functionName || '(anonymous)'} ${c.url ? short(c.url) + ':' + (c.lineNumber + 1) : kind === 'gl' ? '[WebGL]' : '[native]'}`;
    self.set(key, (self.get(key) || 0) + ms);
  }
  const alloc = new Map(); let bytes = 0;
  const walk = (n, stack) => { const c = n.callFrame, me = `${c.functionName || '(anonymous)'} ${c.url ? short(c.url) + ':' + (c.lineNumber + 1) : '[native]'}`; if (n.selfSize) { bytes += n.selfSize; const k = c.url || !stack ? me : `${me} from ${stack}`; alloc.set(k, (alloc.get(k) || 0) + n.selfSize); } for (const q of n.children) walk(q, c.url ? me : stack); };
  walk(heap.head, '');
  console.log(`\n== ${name}: ${N} frames (software drawing made them ${(wall / N).toFixed(0)} ms apart; not a game number)`);
  console.log(`CPU ms per frame: game JS ${(tot.js / N).toFixed(2)}, three.js ${(tot.three / N).toFixed(2)}, WebGL calls ${(tot.gl / N).toFixed(2)}, other native ${(tot.native / N).toFixed(2)}, garbage collection ${(tot.gc / N).toFixed(2)}`);
  console.log(`garbage: ${(bytes / N / 1024).toFixed(1)} KiB a frame`);
  console.log('top 25 by self time (ms per frame), WebGL calls and GC listed apart:');
  const rows = [...self].sort((a, b) => b[1] - a[1]);
  rows.filter(([k]) => !/\[WebGL\]$|\(garbage/.test(k)).slice(0, 25).forEach(([k, v], i) => console.log(`${String(i + 1).padStart(3)}. ${(v / N).toFixed(3)}  ${k}`));
  console.log('top WebGL calls (ms per frame, software GL):');
  rows.filter(([k]) => /\[WebGL\]$/.test(k)).slice(0, 8).forEach(([k, v]) => console.log(`     ${(v / N).toFixed(3)}  ${k}`));
  console.log('top allocators (KiB per frame):');
  [...alloc].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, v]) => console.log(`     ${(v / N / 1024).toFixed(2)}  ${k}`));
  console.log(h.errors.length ? h.errors.slice(0, 5).join('\n') : 'no console errors');
  await h.close();
}
