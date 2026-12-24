/** What the tests of the window itself ask of it: opening it from the canvas, a stroke to have something to save, its lines, and the ways out. */
import { js, open as openPage, page, press, see } from '../page.ts';
import { drawn, paint, setColour, sum } from './brushpage.ts';

export { act, click, js, page, press, said, see, words } from '../page.ts';
export { canUndo, colourAt, COMMAND, drawn, inHand, paint, sum, take, told } from './brushpage.ts';

export type Place = [x: number, y: number];
/** Where the strokes of `stroke` lie: always on the picture, also on a glass bottle. */
export const STROKE: Place[] = [[120, 260], [180, 260]];

/** A picture is chosen on the canvas and E is pressed. `hold`: the key stays down. */
export async function openOn(id: string, hold = false): Promise<void> {
  await js(`store.setView({ chosen: ['${id}'] }); desk.canvas.focus()`);
  await page.key('e', { hold });
}
export const isLaid = `document.querySelector('.edit-sheet canvas')?.width > 1 && document.querySelector('.edit-rail [aria-pressed="true"]')`;
export async function edit(id = 'v0x0'): Promise<void> { await openOn(id); await see(isLaid, 'the picture lies on the table'); await drawn(); }
export async function start(id?: string, query?: string, size?: [number, number]): Promise<void> { await openPage(query, size); await edit(id); }

export const isOpen = () => js<boolean>(`document.querySelector('dialog.edit[open]') !== null`);
export const isAsking = () => js<boolean>(`document.querySelector('dialog.edit-ask[open]') !== null`);
export const closed = () => see(`!document.querySelector('dialog.edit')`, 'the window is closed');
/** Paints something blue. Returns the picture before and after it, each as one number. */
export async function stroke(): Promise<[before: number, after: number]> {
  const before = await sum();
  await setColour('#2f6fb0');
  await paint(STROKE);
  return [before, await sum()];
}
/** All pixels that are not see-through, in one number: an empty rim may be cut off when a picture is saved. */
const SOLID = `((data) => { let all = 7; for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) all = (all * 31 + data[i] + 3 * data[i + 1] + 7 * data[i + 2]) % 2147483647; return all; })`;
export const solid = () => js<number>(`(() => { const c = document.querySelector('.edit-sheet canvas'); return ${SOLID}(c.getContext('2d').getImageData(0, 0, c.width, c.height).data); })()`);
/** The same of a picture on the board. */
export const solidOf = (id: string) => js<number>(`${SOLID}((await store.openPicture('${id}')).data)`);
/** Closes the window by its cross and says so, whatever was done. */
export async function dropAll(): Promise<void> { await press('Đóng (Esc)', '.edit'); if (await isAsking()) await press('Không lưu', '.edit-ask'); await closed(); }

/** A line over the table that stays, and its button. Null: it is not there. */
const line = (kind: 'wrong' | 'offer') => js<[text: string, button: string | null] | null>(`(() => { const el = document.querySelector('.edit-line.${kind}');
  if (!el || el.hidden) return null; const button = el.querySelector('.btn'); return [el.querySelector('span').textContent, button.hidden ? null : button.textContent]; })()`);
export const wrong = () => line('wrong');
export const offer = () => line('offer');
/** The versions of an item, each with its state, its place among the settled ones and what it was made from. */
export const versions = (n: number) => js<[id: string, state: string, slot: number | null, parent: string | null][]>(
  `store.get().open.items[${n}].variants.map(({ id, state, slot, parent }) => [id, state, slot, parent])`);
export const chosen = () => js<string[]>('store.get().view.chosen');
/** What has the keyboard: the canvas, the table, or the name of a control. Empty: nothing on the page. */
export const keyboard = () => js<string>(`(() => { const e = document.activeElement; const own = { canvas: '.canvas', table: '.edit-table', '': 'body' };
  return Object.keys(own).find((name) => e.matches(own[name])) ?? e.getAttribute('aria-label') ?? e.textContent.trim(); })()`);

const VIRTUAL: Record<string, number> = { '\\': 220, Alt: 18, Backspace: 8, Escape: 27, Process: 229 };
interface How { mods?: number; code?: string; repeat?: boolean; text?: boolean }
/** One half of a key press, or one more of a key that is held. */
export const key = (type: 'down' | 'up', name: string, { mods = 0, code, repeat = false }: How = {}) => page.send('Input.dispatchKeyEvent', {
  type: type === 'up' ? 'keyUp' : 'rawKeyDown', key: name, modifiers: mods, autoRepeat: repeat,
  code: code ?? (name === '\\' ? 'Backslash' : name === 'Alt' ? 'AltLeft' : /^[a-z]$/i.test(name) ? `Key${name.toUpperCase()}` : name),
  windowsVirtualKeyCode: VIRTUAL[name] ?? name.toUpperCase().charCodeAt(0),
});
