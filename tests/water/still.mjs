// Pictures for browser tests without the page's own endless redrawing. On a machine without a graphics card one frame takes seconds and the page asks
// for the next at once, so a test that waits for frames and then for page.screenshot() spends nearly all its time on frames nobody looks at.
//   import { hold, picture } from '../water/still.mjs';
//   await hold(h);                          the page's loop goes on (screens, sound), but draws nothing any more (index.html: __tw.noRender)
//   const p = await picture(h, { path });   the game's own frame (fx.prepass, post.render) drawn twice, now: { rgba, width, height }, and a PNG at path
// The same draw calls as the loop's; the picture is the canvas alone, as in a screenshot with everything else hidden.
import { writeFileSync } from 'fs';
export const hold = (h) => h.ev(() => { window.__tw.noRender = true; });
export const draw = (h, times = 2) => h.ev((times) => { const tw = window.__tw; for (let i = 0; i < times; i++) { tw.fx.prepass(); tw.post.render(tw.scene, tw.camera, true); } }, times);
export async function picture(h, { path = null, times = 2 } = {}) {
  const o = await h.ev(async ([times, png]) => {
    const tw = window.__tw, cv = tw.renderer.domElement, c = document.createElement('canvas'), w = c.width = window.innerWidth, ht = c.height = window.innerHeight, g = c.getContext('2d');
    for (let i = 0; i < times; i++) { tw.fx.prepass(); tw.post.render(tw.scene, tw.camera, true); }
    g.drawImage(cv, 0, 0, w, ht);   // in the same go as the drawing: the canvas is cleared once the browser has shown it
    const d = g.getImageData(0, 0, w, ht).data, b64 = (blob) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(blob); });
    return { width: w, height: ht, raw: await b64(new Blob([d])), png: png ? c.toDataURL('image/png').split(',')[1] : null };
  }, [times, !!path]);
  if (path) writeFileSync(path, Buffer.from(o.png, 'base64'));
  return { rgba: new Uint8Array(Buffer.from(o.raw, 'base64')), width: o.width, height: o.height };
}
