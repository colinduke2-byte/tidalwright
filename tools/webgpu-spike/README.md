# WebGPU spike

A test page, not the game (PHASE11 section 8, TECH section 13 item 8). It draws the same scenes with `WebGLRenderer`
and with `WebGPURenderer` and says whether WebGPU clears the bar fixed before the run: **the heaviest scene's frame time
must fall by a third or more on the MacBook** (WebGPU frame time at most 2/3 of WebGL). Otherwise stay on WebGL and move
fish steering to a Web Worker.

## What it measures
Scenes, each on WebGL then WebGPU: 400, 800 and 1,600 toon meshes with shadows; the open sea (Gerstner waves, in GLSL
for WebGL and TSL for WebGPU) with one island and 2,000, 5,000 and 10,000 instanced fish, steered on the CPU, and on
WebGPU also in a compute shader; a region crossing (a 300-mesh group added and removed five times).
Per scene: average frame, 1% low (mean of the slowest 1% of frames), CPU time around `render`, GPU time (timer queries),
first-draw stall (slowest of the first four frames), pipelines compiled (WebGL only), draw calls, triangles and JS heap
(Chrome only). The crossing records heap growth over the five cycles.

Fish steering is one simple rule (pull toward a wandering point near the school centre, damped), identical on CPU and
GPU, with no neighbour search. It measures per-fish cost, not flocking quality. The WebGL side uses the game's vendored
three.js r160. r160's `WebGPURenderer` is an early example build with no TSL, so the WebGPU side loads a pinned newer
build (0.171.0) from jsDelivr. That means the comparison also includes the three.js version gap; it is what a port would
get, but it is not a like-for-like renderer test. Override the build with `?cdn=<url of a build/ folder>` (for example a
local copy, to run offline).

## How to run
Serve the repository root (a module page will not load from `file://` in Chrome):

    cd <repo root>
    python3 -m http.server 8123        # or: npx http-server -p 8123

1. Chrome (desktop and MacBook): open `http://127.0.0.1:8123/tools/webgpu-spike/`, type a machine label such as
   `macbook-air-m5`, press Run all scenes. A full run takes about three minutes; leave the window in front.
2. Electron: `npx electron tools/webgpu-spike/electron-main.cjs http://127.0.0.1:8123/tools/webgpu-spike/`
3. Press Copy JSON (or Download JSON) and save it as `tests/perf/out/webgpu-<machine>.json`.

Frame time is capped at the display refresh unless the browser is started uncapped, and a capped run cannot show a
difference. If the page reports INCONCLUSIVE, close the browser and start it again with
`--disable-frame-rate-limit --disable-gpu-vsync`
(macOS: `open -a "Google Chrome" --args --disable-frame-rate-limit --disable-gpu-vsync`; Windows: add them to a Chrome
shortcut). On macOS also check chrome://gpu says WebGPU is hardware accelerated. In the JSON, `cpuSubmitAvgMs` and
`gpuAvgMs` stay meaningful even when capped.

Query options: `?quick=1` (short runs, for a smoke test), `?scenes=meshes,sea-fish-10000,region` (filter by id prefix or
group), `?auto=1` (start without clicking, then read `window.__spikeReport`).

## Reading the result
PASS or FAIL applies only to a MacBook run. NO WEBGPU means the browser has none (the WebGL numbers are still saved).
`webgpu.error` or a red cell means that scene failed on WebGPU; copy the message back, it matters as much as a number.

## Status
Checked here, against the real three 0.171.0 build (unpacked from npm and served in place of the CDN URL):
- headless Chrome with no WebGPU: the page loads, runs the WebGL scenes, reports NO WEBGPU, no console errors;
- headless Chrome with a software WebGPU adapter (SwiftShader, flags `--enable-unsafe-webgpu --enable-unsafe-swiftshader
  --enable-features=Vulkan --use-vulkan=swiftshader --use-angle=vulkan`, on a secure origin such as localhost): the
  WebGPU renderer starts, the toon-mesh scenes, the TSL Gerstner sea, the CPU and compute fish steering, the region
  crossing and the GPU timestamps all run without errors. The only console output is three.js's warning "Multiple
  instances of Three.js being imported", expected because WebGL uses r160 and WebGPU uses 0.171.
- Fixes this found: `three.tsl.js` needs an import map, so the page uses `TSL` from `three.webgpu.js`;
  `instancedArray` takes a count, not data; two-argument `atan` is `atan2`; `renderAsync` is the only call that resolves
  GPU timestamps (the page uses it on every 8th frame and leaves those frames out of the CPU time).

Not checked: any number from a real GPU. The software adapter's timings mean nothing, so the PASS/FAIL it printed there
is not a result. Not checked either: whether the sea looks right (the TSL version has no lighting and no normals), and
timer-query GPU time for the WebGL side (the software renderer has no timer extension, so it reads n/a there).
GPU time on WebGPU is sampled once per 8 frames and may cover only the main render pass, not the shadow pass.
