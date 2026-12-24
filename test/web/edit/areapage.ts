/** What the tests of choosing a part ask of the window for touching up. A place is given in parts of the picture: [0.5, 0.5] is its middle. */
import { js, open as openPage, page, see, words } from '../page.ts';

export { act, js, page, press, see } from '../page.ts';

type Place = [x: number, y: number];
/** A blue cloth with a gold button and a lighter hem on the left, a red one beside it, nothing around them. */
const PICTURE = `[['#3246c8', 40, 40, 160, 160], ['#7890dc', 40, 200, 160, 60], ['#d2a028', 100, 100, 40, 40], ['#c82828', 200, 40, 160, 220]]`;
export const [BLUE, HEM, BUTTON, RED, NOTHING]: Place[] = [[0.2, 0.3], [0.3, 0.77], [0.3, 0.4], [0.7, 0.5], [0.05, 0.5]];
export const COMMAND = process.platform === 'darwin' ? 'meta' : 'ctrl';
const MODS = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
type Mod = 'alt' | 'shift';

/** `ready`: as somebody opens it who wants a part drawn anew. */
export async function open(ready?: 'area', size?: [number, number]): Promise<void> {
  await openPage('', size);
  await js(`{ const g = new OffscreenCanvas(400, 300).getContext('2d'); for (const [colour, ...box] of ${PICTURE}) { g.fillStyle = colour; g.fillRect(...box); }
    const picture = g.getImageData(0, 0, 400, 300); store.openPicture = async () => ({ data: picture.data.slice(), width: 400, height: 300 });
    desk.act.edit('v0x0'${ready ? `, '${ready}'` : ''}); }`);
  await see(`document.querySelector('.edit-sheet canvas')?.width === 400`, 'the picture is on the table');
  await frames();
}
/** Two frames later everything has heard of the last step. */
export const frames = () => js('await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done(1))); })');
const SHEET = `document.querySelector('.edit-sheet')`;

export const at = ([x, y]: Place) => js<Place>(`(() => { const r = ${SHEET}.getBoundingClientRect(); return [r.x + r.width * ${x}, r.y + r.height * ${y}]; })()`);
/** One thing the mouse does at a point of the window. */
export function mouse(type: 'Pressed' | 'Moved' | 'Released', [x, y]: Place, mods: Mod[] = [], count = 1): Promise<unknown> {
  const [buttons, clickCount] = [type === 'Released' ? 0 : 1, type === 'Moved' ? 0 : count];
  return page.send('Input.dispatchMouseEvent', { type: `mouse${type}`, x, y, button: 'left', buttons, clickCount, modifiers: mods.reduce((sum, mod) => sum + MODS[mod], 0) });
}
export async function click(place: Place, ...mods: Mod[]): Promise<void> { await page.click(...await at(place), { mods }); await frames(); }
/** Draws a line around a place, so many parts of the picture away from it. */
export async function around([x, y]: Place, far: number, ...mods: Mod[]): Promise<void> {
  const points = await Promise.all(Array.from({ length: 24 }, (_, n) => at([x + far * Math.cos(n / 3.7), y + (far * 4 / 3) * Math.sin(n / 3.7)])));
  await mouse('Pressed', points[0]!, mods);
  for (const point of points) await mouse('Moved', point, mods);
  await mouse('Released', points.at(-1)!, mods);
  await frames();
}

/** The colour of the picture at a place, and how much of it can be seen there: red, green, blue, alpha. */
export const pixel = ([x, y]: Place) => js<number[]>(`(() => { const c = ${SHEET}.firstElementChild;
  return [...c.getContext('2d').getImageData(Math.floor(c.width * ${x}), Math.floor(c.height * ${y}), 1, 1).data]; })()`);
/** Which of these places lie in the area: it is cleared, and that is taken back at once. */
export async function chosen(...places: Place[]): Promise<boolean[]> {
  if (!await hasArea()) return places.map(() => false);
  const before = await Promise.all(places.map(pixel));
  await page.key('Delete');
  await frames();
  const after = await Promise.all(places.map(pixel));
  await page.key('z', { mods: COMMAND });
  await frames();
  return places.map((_, n) => after[n]![3]! < before[n]![3]!);
}
export const hasArea = () => js<boolean>(`!document.querySelector('.area-row').hidden`);
export const isOpen = () => js<boolean>(`document.querySelector('dialog.edit') !== null`);
/** What the bar over the table says, and what the window told last. */
export const bar = async () => (await words('.edit-own'))[0]!;
export const told = () => js<string | null>(`(() => { const el = document.querySelector('.edit-told'); return el.hidden ? null : el.textContent; })()`);
/** How many steps can be taken back. All of them are. */
export async function steps(): Promise<number> {
  for (let n = 0; ; n++) {
    if (await js(`document.querySelector('.edit-head [aria-label^="Hoàn tác"]').disabled`)) return n;
    await page.key('z', { mods: COMMAND });
    await frames();
  }
}
