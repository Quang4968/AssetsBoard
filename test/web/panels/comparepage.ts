/** What the tests of the window that compares two pictures ask of the page. */
import { js, page, see } from './page.ts';

export { act, isShown, js, open, page, press, see } from './page.ts';

/** Chooses these pictures and presses V. */
export async function compare(...ids: string[]): Promise<void> {
  await js(`document.querySelector('.compare')?.close(); store.setView({ chosen: ${JSON.stringify(ids)} }); desk.canvas.focus()`);
  await page.key('v');
  await see(`[...document.querySelectorAll('.compare img')].length === 2`, 'the window');
}
/** Its title, and above each picture what it is and what its button says. A button that is off in brackets. */
export const says = () => js<string[]>(`[document.querySelector('.compare h2').textContent, ...[...document.querySelectorAll('.compare-side')].map((one) => {
  const button = one.querySelector('button'); return one.querySelector('p').textContent + ' | ' + (button.disabled ? '(' + button.textContent + ')' : button.textContent); })]`);
/** Other files for these pictures of the board: plain ones of the size they have there, small ones a tenth of that. */
export const plain = (colours: Record<string, string>) => js(`{ const { pictures } = disk.boards.get('do-choi');
  const all = store.get().open.items.flatMap(({ variants }) => variants);
  for (const [id, colour] of Object.entries(${JSON.stringify(colours)})) for (const [folder, by] of [['images', 1], ['thumbs', 0.1]]) {
    const { width, height, file } = all.find((one) => one.id === id);
    const g = new OffscreenCanvas(width * by, height * by).getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, width, height);
    pictures.set(folder + '/' + file, await g.canvas.convertToBlob()); } }`);
export type Rect = Record<'x' | 'y' | 'width' | 'height' | 'right' | 'bottom', number>;
export const rect = (at: string) => js<Rect>(`document.querySelector('${at}').getBoundingClientRect().toJSON()`);
/** What is on the screen at these parts of the frame, from 0 to 1, as `red`, `blue` or another colour in numbers. */
export async function seen(...points: [x: number, y: number][]): Promise<string[]> {
  const { x, y, width, height } = await rect('.compare-table');
  await js('await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); })');
  const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width, height, scale: 1 } });
  return js(`await (async () => { const picture = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob());
    const g = new OffscreenCanvas(picture.width, picture.height).getContext('2d'); g.drawImage(picture, 0, 0);
    return ${JSON.stringify(points)}.map(([x, y]) => { const [r, green, b] = g.getImageData(Math.floor(x * (picture.width - 1)), Math.floor(y * (picture.height - 1)), 1, 1).data;
      return r > 240 && green < 15 && b < 15 ? 'red' : b > 240 && r < 15 && green < 15 ? 'blue' : [r, green, b].join(); }); })()`);
}
/** The space bar goes down and stays there, until `letGo`. */
export const holdSpace = () => page.key(' ', { hold: true });
export const letGo = () => page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space' });
