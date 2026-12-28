// The whole game page in node: index.html's own module script, run against a stand-in document and a WebGL2 context that draws
// nothing (tests/perf/mock-gl.mjs). Three's real renderer runs, so building, sorting, matrix work and the copies made for an upload are
// real; the graphics driver's own share (compiling, copying to the card) is not here. performance.now() counts this thread's own
// processor time (clock.mjs), so the numbers hold on a busy machine.
//   const page = await openPage({ query: 'play=1&hour=11', draw: true });   page.tw, page.frame(dt), page.gl (counts)
// Run with: node --expose-gc --import ./tests/zone/on-index.mjs tests/hitch/<test>.mjs
import { readFileSync, writeFileSync, rmSync } from 'fs';
import './clock.mjs';
import { mockGL } from '../perf/mock-gl.mjs';
const ROOT = new URL('../../', import.meta.url).pathname;

const noop = () => {};
function ctx2d(canvas) {
  const store = { canvas, font: '10px sans-serif' };
  const img = (w, h) => ({ width: w | 0, height: h | 0, data: new Uint8ClampedArray((w | 0) * (h | 0) * 4) });
  const M = { getImageData: (x, y, w, h) => img(w, h), createImageData: (w, h) => (typeof w === 'object' ? img(w.width, w.height) : img(w, h)),
    measureText: (t) => ({ width: String(t).length * 6, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }), createConicGradient: () => ({ addColorStop: noop }), createPattern: () => ({ setTransform: noop }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), isPointInPath: () => false };
  return new Proxy(store, { get: (t, k) => (k in M ? M[k] : k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
}
let glShared = null;
class Node_ { }
class El extends Node_ {
  constructor(tag = 'div') { super(); this.tagName = String(tag).toUpperCase(); this.nodeName = this.tagName; this.nodeType = 1; this.children = []; this.parentNode = null; this.dataset = {}; this.attrs = {}; this._q = new Map(); this.L = {};
    this.style = new Proxy({}, { get: (t, k) => (k === 'setProperty' ? (a, b) => { t[a] = b; } : k === 'removeProperty' ? (a) => { delete t[a]; } : k === 'getPropertyValue' ? (a) => t[a] ?? '' : t[k] ?? ''), set: (t, k, v) => { t[k] = v; return true; } });
    const c = this._c = new Set(); this.classList = { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), contains: (x) => c.has(x), toggle: (x, f = !c.has(x)) => { f ? c.add(x) : c.delete(x); return f; } };
    this.width = 300; this.height = 150; this.value = ''; this.checked = false; this.textContent = ''; this.scrollTop = 0; this.innerText = ''; this._h = ''; }
  get innerHTML() { return this._h; } set innerHTML(v) { this._h = String(v); this._q.clear(); this.children.length = 0; }
  get className() { return [...this._c].join(' '); } set className(v) { this._c.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => this._c.add(x)); }
  get clientWidth() { return innerWidth; } get clientHeight() { return innerHeight; } get offsetWidth() { return 100; } get offsetHeight() { return 20; } get scrollHeight() { return 20; }
  get parentElement() { return this.parentNode ?? (this._p ??= new El()); } get firstChild() { return this.firstElementChild; } get lastChild() { return this.children.at(-1) ?? null; } get childNodes() { return this.children; }
  get firstElementChild() { return this.children[0] ?? (this._h ? this.querySelector(':first') : null); } get lastElementChild() { return this.children.at(-1) ?? null; } get nextSibling() { return null; } get nextElementSibling() { return null; } get isConnected() { return true; } get childElementCount() { return this.children.length; }
  appendChild(e) { if (e.parentNode) e.remove?.(); this.children.push(e); e.parentNode = this; return e; } append(...a) { a.forEach((e) => typeof e === 'object' && e && this.appendChild(e)); } prepend(...a) { this.append(...a); } insertBefore(e) { return this.appendChild(e); } after() {} before() {}
  removeChild(e) { const i = this.children.indexOf(e); if (i >= 0) this.children.splice(i, 1); e.parentNode = null; return e; } remove() { this.parentNode?.removeChild(this); } replaceChildren(...a) { this.children.length = 0; this.append(...a); } replaceWith() {}
  insertAdjacentHTML() {} insertAdjacentElement(_, e) { this.appendChild(e); }
  querySelector(s) { let e = this._q.get(s); if (!e) this._q.set(s, e = new El(/^[a-z]+/.exec(s)?.[0] ?? 'div')); return e; } querySelectorAll(s) { let a = this._q.get('*' + s); if (!a) this._q.set('*' + s, a = this._tags().filter((e) => e._is(s))); return a; }
  // (the tags in the html it was given, for lookups by data attribute, class or tag: enough for the page's own set-up loops)
  _tags() { if (this._t?.h !== this._h) { const l = []; for (const m of this._h.matchAll(/<([a-z][a-z0-9]*)([^>]*)>/gi)) { const e = new El(m[1]); for (const q of m[2].matchAll(/([a-z][\w-]*)(?:="([^"]*)")?/gi)) { e.setAttribute(q[1], q[2] ?? ''); if (q[1].startsWith('data-')) e.dataset[q[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = q[2] ?? ''; } e.parentNode = this; l.push(e); } this._t = { h: this._h, l }; } return this._t.l; }
  _is(s) { return s.split(',').some((q) => { q = q.trim().split(/\s+/).at(-1); const d = /\[([\w-]+)(?:="?([^"\]]*)"?)?\]/.exec(q), c = /\.([\w-]+)/.exec(q), t = /^[a-z]\w*/i.exec(q); return (!d || (d[1] in this.attrs && (d[2] === undefined || this.attrs[d[1]] === d[2]))) && (!c || this._c.has(c[1])) && (!t || this.tagName === t[0].toUpperCase()); }); }
 getElementsByTagName() { return []; } closest() { return null; } matches() { return false; } contains(e) { return e === this; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = v; } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; } hasAttribute(k) { return k in this.attrs; } toggleAttribute() {}
  addEventListener(k, f) { (this.L[k] ??= []).push(f); } removeEventListener(k, f) { const a = this.L[k]; if (a) { const i = a.indexOf(f); if (i >= 0) a.splice(i, 1); } } dispatchEvent() { return true; }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }; } focus() {} blur() {} click() {} scrollIntoView() {} scrollTo() {} animate() { return { cancel: noop, finished: Promise.resolve() }; } requestPointerLock() {} setPointerCapture() {} releasePointerCapture() {}
  cloneNode() { return new El(this.tagName); } play() { return Promise.resolve(); } pause() {} load() {}
  getContext(kind) { if (/webgl/.test(kind)) return glShared; if (kind === '2d') return this._2d ??= ctx2d(this); return null; } toDataURL() { return 'data:image/png;base64,'; } toBlob(cb) { cb(null); } transferToImageBitmap() { return {}; }
}
export async function openPage({ query = 'play=1&hour=11', draw = true, width = 1280, height = 720, storage = {}, before = null } = {}) {
  const byId = new Map(), G = globalThis;
  G.innerWidth = width; G.innerHeight = height; G.devicePixelRatio = 1;
  const mem = new Map(Object.entries(storage)), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, clear: () => mem.clear(), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
  const def = (k, v) => Object.defineProperty(G, k, { value: v, writable: true, configurable: true });
  def('localStorage', store); def('sessionStorage', store);
  const L = {}; def('window', G); def('self', G); def('top', G);
  G.addEventListener = (k, f) => (L[k] ??= []).push(f); G.removeEventListener = noop; G.dispatchEvent = () => true;
  const body = new El('body'), head = new El('head'), html = new El('html');
  def('document', Object.assign(new El('#document'), { body, head, documentElement: html, hidden: false, visibilityState: 'visible', activeElement: body, pointerLockElement: null, fullscreenElement: null, hasFocus: () => true, title: '', fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]) }, currentScript: null,
    createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => Object.assign(new El('#text'), { textContent: t }), createDocumentFragment: () => new El('frag'), exitPointerLock: noop, exitFullscreen: noop,
    getElementById: (id) => { let e = byId.get(id); if (!e) byId.set(id, e = new El()); return e; } }));
  def('location', { search: '?' + query, href: 'http://tw.test/index.html?' + query, hostname: 'tw.test', origin: 'http://tw.test', pathname: '/index.html', protocol: 'http:', hash: '', reload: noop });
  def('navigator', { userAgent: 'node', webdriver: true, language: 'en', languages: ['en'], getGamepads: () => [], platform: 'Linux', hardwareConcurrency: 4, maxTouchPoints: 0 });
  def('screen', { width, height }); def('matchMedia', () => ({ matches: false, addEventListener: noop, addListener: noop, removeEventListener: noop })); def('getComputedStyle', () => ({ getPropertyValue: () => '', fontSize: '14px' }));
  def('history', { replaceState: noop, pushState: noop }); def('HTMLElement', El); def('Element', El); def('Node', Node_); def('HTMLCanvasElement', El); def('HTMLInputElement', El); def('Image', class extends El { set src(v) { } });
  def('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} }); def('MutationObserver', class { observe() {} disconnect() {} }); def('IntersectionObserver', class { observe() {} disconnect() {} });
  def('OffscreenCanvas', class extends El { constructor(w, h) { super('canvas'); this.width = w; this.height = h; } }); def('ImageData', class { constructor(a, b, c) { if (typeof a === 'number') { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); } else { this.data = a; this.width = b; this.height = c ?? a.length / 4 / b; } } });
  def('KeyboardEvent', class { }); def('CustomEvent', class { }); def('PointerEvent', class { }); def('alert', noop); def('confirm', () => true); def('AudioContext', undefined);
  def('Path2D', class { moveTo() {} lineTo() {} closePath() {} arc() {} addPath() {} rect() {} ellipse() {} quadraticCurveTo() {} bezierCurveTo() {} });
  const raf = []; def('requestAnimationFrame', (f) => raf.push(f)); def('cancelAnimationFrame', noop); def('requestIdleCallback', (f) => setTimeout(() => f({ timeRemaining: () => 5, didTimeout: false }), 0));
  def('fetch', async (u) => { const p = ROOT + String(u?.href ?? u).replace(/^https?:\/\/[^/]+\//, '').replace(/^\.?\//, '').replace(/^file:\/\//, ''); try { const b = readFileSync(p.replace(ROOT + ROOT.slice(1), ROOT)); return { ok: true, status: 200, json: async () => JSON.parse(b), text: async () => String(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; } catch { return { ok: false, status: 404, json: async () => ({}), text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) }; } });
  let sd = 12345; Math.random = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };   // a fixed random stream: two runs build the same things
  // the drawing context: every buffer and program is counted, nothing is kept
  const { gl } = mockGL(width, height), n = { bytes: 0, uploads: 0, programs: 0, big: 0, bigs: [] };
  const ov = {}; glShared = new Proxy(gl, { set: (t, k, v) => { ov[k] = v; return true; }, deleteProperty: (t, k) => { delete ov[k]; return true; }, get: (t, k) => (k === 'constructor' ? globalThis.WebGL2RenderingContext : ov[k] ? ov[k] : k === 'bufferData' || k === 'bufferSubData' ? (a, b, c, d, e) => { const z = (k === 'bufferSubData' && e ? e * (c.BYTES_PER_ELEMENT || 1) : (k === 'bufferData' ? b : c)?.byteLength) ?? 0; n.bytes += z; n.uploads++; if (z > 4e5) n.bigs.push({ a: k === 'bufferData' ? b : c, z, st: process.env.UPSTACK && z > 1e6 ? new Error().stack.split('\n').slice(2).map((l) => l.trim().split('/').pop()).filter((l) => !/three.module/.test(l)).slice(0, 5).join(' < ') : '' }); } : k === 'linkProgram' ? () => { n.programs++; } : t[k]) });
  if (before) await before();
  const src = readFileSync(ROOT + 'index.html', 'utf8').match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  const f = `${ROOT}.page-${process.pid}.mjs`; writeFileSync(f, src);
  try { await import(f); } finally { rmSync(f, { force: true }); }
  const tw = G.__tw; if (!tw) throw new Error('the page did not start');
  tw.noRender = !draw;
  let wall = performance.now();
  return { tw, gl: n, L, raf, el: byId, mem,
    /** One real frame of `ms` (index.html frame()); returns its processor ms. */
    frame(ms = 1000 / 120) { const list = raf.splice(0); wall += ms; const t0 = performance.now(); for (const g of list) g(wall); return performance.now() - t0; },
    /** Let promises and timers (package fetches) finish. */
    settle: (ms = 0) => new Promise((r) => setTimeout(r, ms)) };
}
