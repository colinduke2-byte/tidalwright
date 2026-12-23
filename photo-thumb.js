// Tidewright: the small picture an album keeps of what is on the screen (wildlife.js, birding.js).
//   thumbOf(canvas, w, h, quality) -> a JPEG data URL, the middle of the canvas cut to w : h
// One small canvas for each size, made once and used again (tests/photo/memory.mjs).
const own = new Map();   // 'w x h' -> its 2D context
export function thumbOf(src, w, h, quality) {
  const key = w + 'x' + h; let x = own.get(key);
  if (!x) { const c = document.createElement('canvas'); c.width = w; c.height = h; own.set(key, x = c.getContext('2d')); }
  const a = src.width / src.height, b = w / h; let sw = src.width, sh = src.height, sx = 0, sy = 0;
  if (a > b) { sw = src.height * b; sx = (src.width - sw) / 2; } else { sh = src.width / b; sy = (src.height - sh) / 2; }
  x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  return x.canvas.toDataURL('image/jpeg', quality);
}
