/** A table of the test's own, 800 x 600 px in the corner of the page, with a tool on it that writes down what it hears. */
import type { Spot } from '../../../src/shared/types.ts';
import { js, open, page } from '../page.ts';

export { act, js, page, see } from '../page.ts';

/** `heard`: every press and what follows it, with points of the picture. `drawn`: how often the edge of the area was drawn. `told`: the news of the table. */
export async function lay({ width = 400, height = 300, area = false, ratio = 1 } = {}): Promise<void> {
  await open();
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: ratio, mobile: false });
  await js(`{
    const { createTable } = await import('/web/edit/table.js'); const { createWork } = await import('/web/edit/work.js');
    const [width, height] = [${width}, ${height}];
    // Red on the left, green on the right, in squares of one px that are darker by turns.
    window.paint = (red = 200) => { const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) { const dark = (x + y) % 2 ? 0 : 50; data[i + (x < width / 2 ? 0 : 1)] = red - dark; data[i + 3] = 255; }
      return { data, width, height }; };
    // The middle third.
    window.third = () => { const data = new Uint8ClampedArray(width * height); for (let y = 0; y < height; y++) data.fill(255, y * width + Math.round(width / 3), y * width + Math.round(width * 2 / 3));
      return { mask: { data, width, height }, seeds: [], before: null }; };
    Object.assign(window, { heard: [], told: [], drawn: 0, ring: 40, holds: true });
    const real = OffscreenCanvasRenderingContext2D.prototype.fillRect;
    OffscreenCanvasRenderingContext2D.prototype.fillRect = function (...all) { if (this.canvas.width > 800) drawn++; return real.apply(this, all); };
    const note = (what, at) => { heard.push(at ? what + ' ' + Math.round(at.x) + ',' + Math.round(at.y) : what); };
    const tool = { pointer: () => (ring ? { ring } : { cursor: 'crosshair' }), update() {}, hover: (at) => note('hover', at),
      press(at) { note('press', at); return holds ? { move: (to) => note('move', to), up: () => note('up'), cancel: () => note('cancel') } : null; } };
    window.first = paint();
    window.work = createWork({ picture: first, area: ${area} ? third() : null, words: [], sources: [], piece: null, adjust: null, tilt: null }, () => table.update());
    window.table = createTable({ work, tool: () => tool, tell: (what) => told.push(what) });
    const dialog = document.createElement('dialog');
    dialog.className = 'edit';
    dialog.style.cssText = 'display: block; margin: 0; width: 800px; height: 600px; border: 0; border-radius: 0';
    table.el.style.height = '100%';
    dialog.append(table.el);
    document.body.append(dialog);
    dialog.showModal();
  }`);
  await frame();
  await js('told.length = drawn = 0; heard.length = 0');
}
/** What was asked for is drawn. */
export const frame = () => js('await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); })');
export const heard = () => js<string[]>('heard.splice(0)');
/** Where the picture lies: left, top, width and height on the screen. */
export const lies = () => js<[number, number, number, number]>(`(() => { const r = document.querySelector('.edit-sheet').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((one) => Math.round(one * 100) / 100); })()`);
/** The point of the picture under a point of the window, as shares of its width and height. */
export const under = async ([x, y]: Spot): Promise<Spot> => { const [left, top, width, height] = await lies(); return [(x - left) / width, (y - top) / height]; };
/** The colours of the screen in one row of its own px, from a point of the window on. */
export async function row(x: number, y: number, length: number): Promise<[red: number, green: number, blue: number][]> {
  const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: length, height: 1, scale: 1 } });
  return js(`await (async () => { const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob()); const g = new OffscreenCanvas(bitmap.width, 1).getContext('2d');
    g.drawImage(bitmap, 0, 0); const { data } = g.getImageData(0, 0, bitmap.width, 1); return Array.from({ length: bitmap.width }, (_, n) => [...data.slice(n * 4, n * 4 + 3)]); })()`);
}
