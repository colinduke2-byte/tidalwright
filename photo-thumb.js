// Tidewright: the small picture an album keeps of what is on the screen (wildlife.js, birding.js).
//   thumbOf(canvas, w, h, quality) -> a JPEG data URL, the middle of the canvas cut to w : h
// The screen is first drawn down to a middle size and only that is read back. A canvas as small as the album's picture is kept in main memory by
// the browser, and drawing the game's canvas straight onto it fetches the whole screen from the graphics card first (33 MB at 3840 x 2160) for
// every picture. The middle one is big enough to stay on the card. Both canvases are made once and used again.
export const THUMB = { midW: 480 };
const own = new Map();   // 'w x h' -> { mid, small }
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; return { c, x }; };
export function thumbOf(src, w, h, quality) {
  const key = w + 'x' + h; let o = own.get(key); if (!o) own.set(key, o = { mid: canvasOf(THUMB.midW, Math.round(THUMB.midW * h / w)), small: canvasOf(w, h) });
  const a = src.width / src.height, b = w / h; let sw = src.width, sh = src.height, sx = 0, sy = 0;
  if (a > b) { sw = src.height * b; sx = (src.width - sw) / 2; } else { sh = src.width / b; sy = (src.height - sh) / 2; }
  const M = o.mid.c;
  o.mid.x.drawImage(src, sx, sy, sw, sh, 0, 0, M.width, M.height);
  o.small.x.drawImage(M, 0, 0, M.width, M.height, 0, 0, w, h);
  return o.small.c.toDataURL('image/jpeg', quality);
}
