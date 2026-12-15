// WebGPU spike harness. Measures each scene on WebGLRenderer (the game's r160, vendored) and, where the browser has
// WebGPU, on WebGPURenderer (a pinned CDN build). Never imported by the game.
import * as GL from '../../vendor/three.module.js';
import * as scenes from './scenes.js';

const q = new URLSearchParams(location.search);
const QUICK = q.has('quick');
const CDN = (q.get('cdn') || 'https://cdn.jsdelivr.net/npm/three@0.171.0/build/').replace(/\/?$/, '/');
const PASS_FRACTION = 2 / 3;   // the bar from PHASE11 section 8: the heaviest scene must fall by a third or more
const SEC = QUICK ? 0.6 : 5, WARM = QUICK ? 0.3 : 1.5;
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const raf = () => new Promise((r) => requestAnimationFrame(r));

const log = (m) => { $('log').textContent += m + '\n'; $('log').scrollTop = 1e9; };
const setStatus = (m) => { $('status').textContent = m; };

function pct(sorted, p) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null; }
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

// GPU time. WebGL: EXT_disjoint_timer_query_webgl2 around each render. WebGPU: three.js timestamp queries, if present.
function glTimer(renderer) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return null;
  const pending = [], done = [];
  return {
    begin() { const qy = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, qy); this.cur = qy; },
    end() { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(this.cur); },
    poll() {
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const qy = pending.shift();
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) done.push(gl.getQueryParameter(qy, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(qy);
      }
    },
    take() { const d = done.splice(0); return d; },
  };
}

function heapMB() { const m = performance.memory; return m ? r2(m.usedJSHeapSize / 1048576) : null; }

async function runLoop(h, seconds, warm, onFrame) {
  const frames = [], cpu = [], gpu = [];
  let last = await raf(), t0 = last, started = false, tStart = 0, n = 0;
  h.timer?.take();
  for (;;) {
    const now = await raf();
    const dt = now - last; last = now;
    const t = (now - t0) / 1000;
    onFrame?.(t, Math.min(dt / 1000, 0.1));
    const c0 = performance.now();
    // WebGPU: every 8th frame goes through renderAsync, which resolves the GPU timestamp; the next frame reads it.
    if (h.asyncGpu && n % 8 === 1 && started) { const ts = h.renderer.info.render.timestamp; if (ts > 0) gpu.push(ts); }
    const probe = h.asyncGpu && n % 8 === 0;
    h.timer?.begin();
    if (probe) await h.renderer.renderAsync(h.sc.scene, h.sc.camera); else h.renderer.render(h.sc.scene, h.sc.camera);
    h.timer?.end();
    const c1 = performance.now();
    h.timer?.poll();
    n++;
    if (t >= warm) { if (!started) { started = true; tStart = t; h.timer?.take(); } frames.push(dt); if (!probe) cpu.push(c1 - c0); }
    if (started && t - tStart >= seconds) break;
    if (t > warm + seconds + 5) break;
  }
  if (h.timer) { await sleep(60); h.timer.poll(); gpu.push(...h.timer.take()); }
  return { frames, cpu, gpu };
}

function summarize(l, refreshMs) {
  const f = [...l.frames].sort((a, b) => a - b), c = [...l.cpu].sort((a, b) => a - b);
  const worst = f.slice(Math.floor(f.length * 0.99));
  const avg = mean(f);
  return {
    frames: f.length, avgFrameMs: r2(avg), onePctLowMs: r2(mean(worst)), onePctLowFps: r2(1000 / mean(worst)),
    p99FrameMs: r2(pct(f, 0.99)), cpuSubmitAvgMs: r2(mean(c)), cpuSubmitP99Ms: r2(pct(c, 0.99)),
    gpuAvgMs: l.gpu.length ? r2(mean(l.gpu)) : null, gpuSamples: l.gpu.length,
    cappedAtRefresh: avg < refreshMs * 1.1,
  };
}

async function makeBackend(kind) {
  if (kind === 'webgl') {
    const canvas = $('cv-webgl');
    const renderer = new GL.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = GL.PCFSoftShadowMap;
    const dbg = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
    return { kind, T: GL, tsl: null, canvas, renderer, timer: glTimer(renderer), adapter: dbg ? renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown', programs: () => renderer.info.programs?.length ?? null };
  }
  // three.tsl.js imports the bare name 'three/webgpu', which needs an import map; W.TSL is the same set of nodes.
  const W = await import(CDN + 'three.webgpu.js');
  const canvas = $('cv-webgpu');
  const renderer = new W.WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance', trackTimestamp: true });
  await renderer.init();
  if (!renderer.backend?.isWebGPUBackend) throw new Error('three.js fell back to its WebGL 2 backend, so this is not a WebGPU result');
  renderer.backend.device?.lost?.then((i) => log(`WebGPU device lost: ${i.reason}: ${i.message}`));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = W.PCFSoftShadowMap;
  const tsl = { ...W.TSL, MeshBasicNodeMaterial: W.MeshBasicNodeMaterial, MeshStandardNodeMaterial: W.MeshStandardNodeMaterial, renderer };
  const h = { kind, T: W, tsl, canvas, renderer, timer: null, adapter: [renderer.backend.device?.adapterInfo?.vendor, renderer.backend.device?.adapterInfo?.architecture, renderer.backend.device?.adapterInfo?.description].filter(Boolean).join(' ') || 'webgpu', programs: () => null };
  h.asyncGpu = true; // three.js only resolves GPU timestamps in renderAsync(); see runLoop
  return h;
}

function fit(h) {
  const c = h.canvas, w = Math.min(960, c.parentElement.clientWidth || 960), hh = Math.round(w * 9 / 16);
  h.renderer.setPixelRatio(1); h.renderer.setSize(w, hh, false); c.style.width = w + 'px'; c.style.height = hh + 'px';
}

function show(h) { for (const id of ['cv-webgl', 'cv-webgpu']) $(id).style.display = id === 'cv-' + h.kind ? 'block' : 'none'; fit(h); }

async function measureScene(h, name, build, refreshMs) {
  show(h);
  let sc;
  try {
    sc = build({ T: h.T, tsl: h.tsl, renderer: h.renderer, backend: h.kind });
    sc.camera.aspect = 16 / 9; sc.camera.updateProjectionMatrix();
    h.sc = sc;
    // First draws: the stall is the longest of the first few frames, and the programs/pipelines it takes to get there.
    const progBefore = h.programs();
    const first = [];
    let prev = performance.now();
    for (let i = 0; i < 4; i++) { sc.update(0.1 * i, 0.016); const a = performance.now(); h.renderer.render(sc.scene, sc.camera); await raf(); first.push(performance.now() - a); }
    const info = h.renderer.info;
    const l = await runLoop(h, SEC, WARM, (t, dt) => sc.update(t + 1, dt));
    const s = summarize(l, refreshMs);
    return { ok: true, ...s, firstDrawStallMs: r2(Math.max(...first)), pipelinesCompiled: h.programs() == null ? null : h.programs() - (progBefore ?? 0), drawCalls: info.render.calls, triangles: info.render.triangles, heapMB: heapMB() };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), stack: String(e && e.stack || '').split('\n').slice(0, 6).join(' | ') };
  } finally {
    try { sc?.dispose(); } catch { /* ignore */ }
    h.renderer.renderLists?.dispose?.();
    await sleep(100);
  }
}

async function measureCrossing(h, refreshMs) {
  show(h);
  const shell = scenes.regionShell({ T: h.T });
  shell.camera.aspect = 16 / 9; shell.camera.updateProjectionMatrix();
  h.sc = shell;
  const cycles = [], all = [];
  try {
    for (let c = 0; c < 5; c++) {
      const g = shell.makeGroup(100 + c);
      const t0 = performance.now(); shell.scene.add(g); h.renderer.render(shell.scene, shell.camera);
      const firstDrawMs = performance.now() - t0;
      const per = [];
      let last = await raf();
      for (let i = 0; i < (QUICK ? 20 : 90); i++) { const n = await raf(); per.push(n - last); last = n; h.renderer.render(shell.scene, shell.camera); }
      shell.scene.remove(g); g.userData.dispose(); g.children.forEach(() => {});
      await raf();
      all.push(...per);
      cycles.push({ cycle: c + 1, firstDrawMs: r2(firstDrawMs), avgFrameMs: r2(mean(per)), worstFrameMs: r2(Math.max(...per)), heapMB: heapMB(), geometries: h.renderer.info.memory?.geometries ?? null, textures: h.renderer.info.memory?.textures ?? null });
    }
    const s = summarize({ frames: all, cpu: [], gpu: [] }, refreshMs);
    return { ok: true, ...s, cycles, heapGrowthMB: cycles[0].heapMB != null ? r2(cycles[4].heapMB - cycles[0].heapMB) : null };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  finally { shell.dispose(); }
}

async function measureRefresh() {
  const d = []; let last = await raf();
  for (let i = 0; i < 45; i++) { const n = await raf(); d.push(n - last); last = n; }
  d.sort((a, b) => a - b); return d[Math.floor(d.length / 2)];
}

function plan(webgpu) {
  const list = [];
  for (const n of [400, 800, 1600]) list.push({ id: `meshes-${n}`, group: 'meshes', gl: (c) => scenes.meshes(c, n), gpu: (c) => scenes.meshes(c, n) });
  for (const n of [2000, 5000, 10000]) {
    list.push({ id: `sea-fish-${n}-cpu`, group: 'sea', gl: (c) => scenes.seaFish(c, n, 'cpu'), gpu: (c) => scenes.seaFish(c, n, 'cpu') });
    if (webgpu) list.push({ id: `sea-fish-${n}-compute`, group: 'sea', glSkip: true, gpu: (c) => scenes.seaFish(c, n, 'compute') });
  }
  list.push({ id: 'region-crossing', group: 'crossing', crossing: true });
  const only = q.get('scenes');
  return only ? list.filter((s) => only.split(',').some((k) => s.id.startsWith(k) || s.group === k)) : list;
}

function verdict(results, refreshMs, hasGPU) {
  if (!hasGPU) return { status: 'NO WEBGPU', text: 'WebGPU is not available in this browser, so there is nothing to compare. The WebGL numbers were recorded.' };
  const rows = results.filter((r) => !r.crossing && r.webgl?.ok);
  if (!rows.length) return { status: 'NO DATA', text: 'No scene produced a WebGL result.' };
  const heavy = rows.reduce((a, b) => (b.webgl.avgFrameMs > a.webgl.avgFrameMs ? b : a));
  const group = rows.filter((r) => r.group === heavy.group && r.webgl.avgFrameMs === heavy.webgl.avgFrameMs || r.id === heavy.id);
  // Best WebGPU variant of the heaviest scene (for fish, the cheaper of CPU and compute steering).
  const prefix = heavy.id.replace(/-(cpu|compute)$/, '');
  const cands = results.filter((r) => r.id.startsWith(prefix) && r.webgpu?.ok);
  if (!cands.length) return { status: 'NO DATA', text: `WebGPU produced no result for ${heavy.id}.` };
  const best = cands.reduce((a, b) => (b.webgpu.avgFrameMs < a.webgpu.avgFrameMs ? b : a));
  const w = heavy.webgl, g = best.webgpu, ratio = g.avgFrameMs / w.avgFrameMs;
  const capped = w.cappedAtRefresh && g.cappedAtRefresh;
  const workRatio = w.gpuAvgMs != null && g.gpuAvgMs != null ? (g.cpuSubmitAvgMs + g.gpuAvgMs) / (w.cpuSubmitAvgMs + w.gpuAvgMs) : null;
  const base = `Heaviest scene ${heavy.id}: WebGL ${w.avgFrameMs} ms, WebGPU (${best.id}) ${g.avgFrameMs} ms, ratio ${r2(ratio)}. The bar is a ratio of ${r2(PASS_FRACTION)} or lower, on the MacBook.`;
  if (capped) return { status: 'INCONCLUSIVE', text: `${base} Both runs sit at the display refresh interval (${r2(refreshMs)} ms), so frame time cannot separate them. Re-run uncapped (see the README); CPU plus GPU work ratio meanwhile: ${workRatio == null ? 'not measurable' : r2(workRatio)}.`, ratio, heavy: heavy.id };
  return { status: ratio <= PASS_FRACTION ? 'PASS' : 'FAIL', text: `${base} ${ratio <= PASS_FRACTION ? 'WebGPU clears the bar on this machine.' : 'WebGPU does not clear the bar on this machine.'} Only the MacBook run counts for the decision.`, ratio, heavy: heavy.id };
}

function render(report) {
  const v = report.verdict;
  const el = $('verdict'); el.className = 'verdict ' + v.status.toLowerCase().replace(/\s+/g, '-'); el.textContent = v.status;
  $('verdict-text').textContent = v.text;
  const rows = report.results.map((r) => {
    const cell = (x) => (!x ? '<td colspan="5" class="dim">not run</td>' : !x.ok ? `<td colspan="5" class="err">${String(x.error).replace(/</g, '&lt;')}</td>` :
      `<td>${x.avgFrameMs}</td><td>${x.onePctLowMs}</td><td>${x.cpuSubmitAvgMs ?? ''}</td><td>${x.gpuAvgMs ?? 'n/a'}</td><td>${x.firstDrawStallMs ?? ''}</td>`);
    return `<tr><th>${r.id}</th>${cell(r.webgl)}${cell(r.webgpu)}</tr>`;
  }).join('');
  $('table').innerHTML = `<thead><tr><th></th><th colspan="5">WebGL (r160)</th><th colspan="5">WebGPU</th></tr><tr><th>scene</th>${'<th>avg ms</th><th>1% low ms</th><th>cpu ms</th><th>gpu ms</th><th>1st draw ms</th>'.repeat(2)}</tr></thead><tbody>${rows}</tbody>`;
  $('json').value = JSON.stringify(report, null, 2);
}

async function main() {
  $('run').disabled = true; $('log').textContent = '';
  const report = { tool: 'tidewright webgpu spike', when: new Date().toISOString(), quick: QUICK, userAgent: navigator.userAgent, machineLabel: $('label').value || null, page: { devicePixelRatio: devicePixelRatio, screen: `${screen.width}x${screen.height}` }, webgl: {}, webgpu: {}, results: [] };
  const hasGPU = !!navigator.gpu;
  let gpuAdapter = null;
  if (hasGPU) { try { gpuAdapter = await navigator.gpu.requestAdapter(); } catch (e) { log('requestAdapter failed: ' + e.message); } }
  const webgpuOk = !!gpuAdapter;
  report.webgpu.available = webgpuOk;
  if (!webgpuOk) log(hasGPU ? 'navigator.gpu exists but no adapter was returned. WebGPU is off here.' : 'navigator.gpu is missing. This browser has no WebGPU. Running the WebGL side only.');
  setStatus('Starting WebGL');
  const hGL = await makeBackend('webgl'); report.webgl.adapter = hGL.adapter; report.webgl.gpuTimerQuery = !!hGL.timer; log('WebGL: ' + hGL.adapter);
  let hGPU = null;
  if (webgpuOk) {
    try { hGPU = await makeBackend('webgpu'); report.webgpu.adapter = hGPU.adapter; report.webgpu.threeBuild = CDN; log('WebGPU: ' + hGPU.adapter); }
    catch (e) { report.webgpu.error = String(e.message || e); report.webgpu.available = false; log('WebGPU start failed: ' + report.webgpu.error); }
  }
  const refreshMs = await measureRefresh(); report.refreshIntervalMs = r2(refreshMs);
  for (const s of plan(!!hGPU)) {
    const r = { id: s.id, group: s.group, crossing: !!s.crossing };
    setStatus(`${s.id}: WebGL`);
    if (!s.glSkip) r.webgl = s.crossing ? await measureCrossing(hGL, refreshMs) : await measureScene(hGL, s.id, s.gl, refreshMs);
    if (hGPU) { setStatus(`${s.id}: WebGPU`); r.webgpu = s.crossing ? await measureCrossing(hGPU, refreshMs) : await measureScene(hGPU, s.id, s.gpu, refreshMs); }
    report.results.push(r); log(`${s.id}: done`);
    report.verdict = verdict(report.results, refreshMs, !!hGPU); render(report);
  }
  report.verdict = verdict(report.results, refreshMs, !!hGPU);
  report.done = true; window.__spikeReport = report; render(report);
  setStatus('Finished');
  $('run').disabled = false;
}

$('run').addEventListener('click', () => main().catch((e) => { setStatus('Failed: ' + e.message); log(String(e.stack || e)); $('run').disabled = false; }));
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('json').value); $('copy').textContent = 'Copied'; } catch { $('json').select(); document.execCommand('copy'); $('copy').textContent = 'Copied'; } setTimeout(() => ($('copy').textContent = 'Copy JSON'), 1500); });
$('save').addEventListener('click', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([$('json').value], { type: 'application/json' })); a.download = 'webgpu-' + ($('label').value || 'run').replace(/\W+/g, '-') + '.json'; a.click(); });
$('support').textContent = navigator.gpu ? 'navigator.gpu is present.' : 'navigator.gpu is missing: no WebGPU in this browser.';
if (q.has('auto')) main().catch((e) => { setStatus('Failed: ' + e.message); log(String(e.stack || e)); });
