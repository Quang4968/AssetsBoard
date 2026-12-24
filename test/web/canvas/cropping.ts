/** What the tests of cutting a part out of a picture ask of the page. */
import type { Id, Spot } from '../../../src/shared/types.ts';
import { js, middle, page, rectOf, see, words } from '../page.ts';
import { by, mouse, rest } from './motions.ts';

/** Puts a picture of the test's own on the board, no two pixels of it alike, `clear`: more and less see-through. Resolves to its id. */
export const picture = (width: number, height: number, clear = false) => js<Id>(`await (() => {
  const data = new Uint8ClampedArray(${width * height * 4});
  for (let i = 0; i < ${width * height}; i++) data.set([i % 251, Math.floor(i / 251) % 256, Math.floor(i / 64256) + 40, ${clear ? '5 + (i * 7) % 251' : '255'}], i * 4);
  return store.addTouchedUp('v5x0', { data, width: ${width}, height: ${height} }, false); })()`);

const FRAME = '.crop-frame';
export const IS_ON = `desk.crop.isOn() && !document.querySelector('.crop').hidden && document.querySelector('.crop-bar').checkVisibility()`;
/** Nothing of it is left, and the box is back. */
export const IS_OVER = `!desk.crop.isOn() && document.querySelector('.crop').hidden && !document.querySelector('.crop-bar').checkVisibility() && document.querySelector('.prompt').checkVisibility()`;

/** Waits until the frame lies on the picture and the canvas is still. */
export const isThere = async () => { await see(IS_ON, 'the frame and its bar'); await rest(); };
/** Chooses a picture of 120 x 90 px, on which every px is almost four wide, and begins. */
export const begin = async (): Promise<Id> => {
  const id = await picture(120, 90);
  await js(`desk.act.crop('${id}')`);
  await isThere();
  return id;
};

/** The frame as it is drawn over the picture: left, top, right and bottom in px of the file. */
export const frame = () => js<number[]>(`(() => { const [on, at] = [${rectOf('.crop-paper')}, ${rectOf(FRAME)}]; const one = on.width / document.querySelector('.crop-paper > img').naturalWidth;
  return [at.left - on.left, at.top - on.top, at.right - on.left, at.bottom - on.top].map((px) => Math.round(px / one)); })()`);
/** Px of the window for one of the file. */
export const px = () => js<number>(`${rectOf('.crop-paper')}.width / document.querySelector('.crop-paper > img').naturalWidth`);
/** How far beside the picture on the canvas the one under the frame is drawn. */
export const beside = (id: Id) => js<number>(`(() => { const [on, tile] = [${rectOf('.crop-paper')}, ${rectOf(`.tile[data-id="${id}"]`)}]; const air = 10 * desk.canvas.scale();
  return Math.max(...[on.left - tile.left - air, on.top - tile.top - air, tile.right - on.right - air, tile.bottom - on.bottom - air].map(Math.abs)); })()`);

type Name = 'nw' | 'n' | 'ne' | 'w' | 'all' | 'e' | 'sw' | 's' | 'se';
export const hand = (name: Name) => middle(`[data-grip="${name}"]`);
/** Pulls at a handle, so many px of the file. */
export async function pull(name: Name, x: number, y: number, mod?: 'shift' | 'alt'): Promise<void> {
  const [at, one] = [await hand(name), await px()];
  await mouse('Moved', at);
  await mouse('Pressed', at, mod);
  await mouse('Moved', by(at, (x * one) / 2, (y * one) / 2), mod);
  await mouse('Released', by(at, x * one, y * one), mod);
}
/** What the bar says. */
export const bar = () => words('.crop-bar > *');
/** Chooses a shape in the menu of the bar. */
export async function shape(name: string): Promise<void> {
  await page.click('.crop-bar .dd');
  const at = await js<Spot>(`(() => { const r = [...document.querySelectorAll('.menu button')].find((one) => one.textContent === ${JSON.stringify(name)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await page.click(...at);
}
