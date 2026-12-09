// A canvas that draws nothing, for node tests that need the meshes a texture comes with (the name on the transom: ship.js
// builds the name plate only when it can make its texture). Only document.createElement('canvas') is provided.
if (typeof globalThis.document === 'undefined') {
  const ctx = new Proxy({}, { get(o, k) {
    if (k in o) return o[k];
    if (k === 'measureText') return (s) => ({ width: String(s).length * 12 });
    if (k === 'getImageData' || k === 'createImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, (w ?? x) * (h ?? y) * 4)) });
    if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop() {} });
    return () => {};
  }, set(o, k, v) { o[k] = v; return true; } });
  globalThis.document = { createElement: (tag) => ({ tagName: String(tag).toUpperCase(), width: 300, height: 150, style: {}, getContext: () => ctx }) };
}
