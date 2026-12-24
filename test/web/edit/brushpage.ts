/** The window for touching up in a real browser, and a hand with a brush in it. The picture is a thing of 310 x 400 px, solid around its middle. */
import { js, open as openPage, page, see } from '../page.ts';

export { act, js, page, see } from '../page.ts';

type Spot = [x: number, y: number];
const MODS = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
export type Mod = keyof typeof MODS;
export const COMMAND = { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' } as const;

const sheet = `document.querySelector('.edit-sheet canvas')`;
const pressed = `document.querySelector('.edit-rail [aria-pressed="true"]')`;
export async function edit(id = 'v0x0'): Promise<void> {
  await js(`desk.act.edit('${id}')`);
  await see(`${sheet}?.width > 1 && ${pressed}`, 'the picture lies on the table');
}
export async function open(): Promise<void> { await openPage(); await edit(); }
/** Two frames later everything is drawn. */
export const drawn = () => js('await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); })');
export const inHand = () => js<string>(`${pressed}.dataset.tool`);
/** Takes a tool in hand by its letter. */
export async function take(key: string): Promise<void> { await page.key(key); await drawn(); }

/** A point of the picture as a point of the window. */
export const spot = ([x, y]: Spot) => js<Spot>(`(() => {
  const [{ width, height }, r] = [${sheet}, ${sheet}.getBoundingClientRect()];
  return [r.x + (${x} * r.width) / width, r.y + (${y} * r.height) / height];
})()`);
interface How { mod?: Mod; /** Drawn with a pen that is pressed so much, 0 to 1. */ pen?: number }
/** One thing a mouse or a pen does at a point of the picture. Over: it moves without a button. */
export async function hand(type: 'Pressed' | 'Moved' | 'Released' | 'Over', at: Spot, { mod, pen }: How = {}): Promise<void> {
  const [x, y] = await spot(at);
  const isOver = type === 'Over';
  await page.send('Input.dispatchMouseEvent', {
    type: isOver ? 'mouseMoved' : `mouse${type}`, x, y, button: isOver ? 'none' : 'left', buttons: type === 'Pressed' || type === 'Moved' ? 1 : 0,
    clickCount: type === 'Pressed' || type === 'Released' ? 1 : 0, modifiers: mod ? MODS[mod] : 0, ...(pen !== undefined && { pointerType: 'pen', force: pen }),
  });
}
/** Down at the first point, over the others, and up at the last one. */
export async function paint(points: Spot[], how: How = {}): Promise<void> {
  await hand('Over', points[0]!, { mod: how.mod });
  await hand('Pressed', points[0]!, how);
  for (const point of points.slice(1)) await hand('Moved', point, how);
  await hand('Released', points.at(-1)!, how);
  await drawn();
}

/** The colour that lies on the table at a point of the picture. */
export const colourAt = (x: number, y: number) => js<number[]>(`[...${sheet}.getContext('2d').getImageData(${x}, ${y}, 1, 1).data]`);
/** Everything on the table in one number, to see whether it is the same. */
export const sum = () => js<number>(`(() => {
  const { width, height } = ${sheet};
  return ${sheet}.getContext('2d').getImageData(0, 0, width, height).data.reduce((all, one, i) => (all * 31 + one + i) % 2147483647, 7);
})()`);
export const canUndo = () => js<boolean>(`!document.querySelector('.edit-head [title^="Hoàn tác"]').disabled`);

const own = (tool: string) => `document.querySelector('.edit-own[data-tool="${tool}"]')`;
/** What the sliders of a tool say: size, hardness, strength. */
export const settings = (tool: string) => js<number[]>(`[...${own(tool)}.querySelectorAll('[type="range"]')].map((one) => one.valueAsNumber)`);
const write = (field: string, value: unknown) => js(`{ const field = ${field}; field.value = '${value}'; field.dispatchEvent(new Event('input')); }`);
/** As if a hand had moved the slider there. */
export const set = (tool: string, label: string, value: number) => write(`${own(tool)}.querySelector('[aria-label="${label}"]')`, value);
const field = `${own('brush')}.querySelector('[type="color"]')`;
export const setColour = (colour: string) => write(field, colour);
export const colour = () => js<string>(`${field}.value`);
/** Clicks the tick with these words. */
export const tick = (tool: string, label: string) =>
  js(`[...${own(tool)}.querySelectorAll('.edit-tick')].find((one) => one.textContent === '${label}').querySelector('input').click()`);
/** What the window told last, and what stands in the bar. */
export const told = () => js<string>(`document.querySelector('.edit-told:not([hidden])')?.textContent ?? ''`);
export const bar = async () => js<string>(`${own(await inHand())}.innerText.replace(/\\s+/g, ' ')`);
