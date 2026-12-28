/** What a mouse, fingers and keys do on the canvas, and where things are after it. */
import type { Id, Spot } from '../../../src/shared/types.ts';
import { js, middle, open, page, rectOf, see, tile } from '../page.ts';

/** Every time the store is told of new places is noted. */
export const start = async (query?: string) => {
  await open(query);
  await js(`{ window.placed = []; const real = store.place; store.place = (...all) => { placed.push(all); real(...all); }; }`);
};
const MODS = { none: 0, alt: 1, ctrl: 2, meta: 4, shift: 8 };
type Mod = keyof typeof MODS;
/** One thing the mouse, or a pen, does at a point of the window. */
export const mouse = (type: 'Pressed' | 'Moved' | 'Released', [x, y]: Spot, mod: Mod = 'none', pointerType: 'mouse' | 'pen' = 'mouse') =>
  page.send('Input.dispatchMouseEvent',
    { type: `mouse${type}`, x, y, button: 'left', buttons: type === 'Released' ? 0 : 1, clickCount: type === 'Moved' ? 0 : 1, modifiers: MODS[mod], pointerType });
/** What the fingers on the glass do. */
export const touch = (type: 'Start' | 'Move' | 'End' | 'Cancel', ...points: Spot[]) =>
  page.send('Input.dispatchTouchEvent', { type: `touch${type}`, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
export const alt = (type: 'rawKeyDown' | 'keyUp') =>
  page.send('Input.dispatchKeyEvent', { type, key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: type === 'keyUp' ? 0 : MODS.alt });

export const chosen = () => js<Id[]>('store.get().view.chosen');
export const places = (...ids: Id[]) => js<Spot[]>(`${JSON.stringify(ids)}.map((id) => store.get().open.layout.places[id])`);
export const scale = () => js<number>('desk.canvas.scale()');
/** The point of the canvas in the corner of the window. */
export const corner = () => js<Spot>('desk.canvas.spotAt({ clientX: 0, clientY: 0 })');
export const by = ([x, y]: Spot, dx: number, dy: number): Spot => [x + dx, y + dy];
export const press = async (id: Id, mods?: 'shift' | 'meta' | 'ctrl') => page.click(...await middle(tile(id)), { mods });
/** Waits until a picture is drawn with its middle under this point of the window. It lies on whole px of the canvas, and that on whole px of the page. */
export const isUnder = (id: Id, [x, y]: Spot, what: string) => see(`(() => { const r = ${rectOf(tile(id))}; const near = 1.5 * Math.max(1, desk.canvas.scale());
  return Math.abs(r.x + r.width / 2 - ${x}) <= near && Math.abs(r.y + r.height / 2 - ${y}) <= near; })()`, what);
/** How far beside the hand a picture is drawn at most, in any of the next frames. */
export const beside = (id: Id, [x, y]: Spot, frames = 15) => js<number>(`await (async () => { let most = 0; for (let n = 0; n < ${frames}; n++) {
  await new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); });
  const r = ${rectOf(tile(id))}; most = Math.max(most, Math.hypot(r.x + r.width / 2 - ${x}, r.y + r.height / 2 - ${y})); } return most; })()`);
export const count = (at: string) => js<number>(`document.querySelectorAll('${at}').length`);
export interface Rect { x: number; y: number; width: number; height: number; right: number; bottom: number }
export const rects = (...all: string[]) => js<Rect[]>(`[${all.map((at) => `${rectOf(at)}.toJSON()`).join()}]`);
/** Waits until the canvas lies still: it glides to where it is sent. A busy machine may not have drawn a single frame of that yet. */
export const rest = () => js(`{ const lies = () => desk.canvas.spotAt({ clientX: 0, clientY: 0 }).join();
  for (let was = ''; was !== lies();) { was = lies(); await new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 60)); }); } }`);
/** Shows these pictures at this zoom. */
export const look = async (ids: Id[], zoom: number) => { await js(`desk.canvas.look(${JSON.stringify(ids)}, ${zoom})`); await rest(); };
/** A point of the window where the ground shows, with some room to the right and below. */
export const ground = () => js<Spot>(`(() => {
  const isBare = (x, y) => { const at = document.elementFromPoint(x, y); return at?.closest('.canvas') && !at.closest('.tile, .canvas-hint'); };
  const hasRoom = (x, y) => [0, 15, 30].every((far) => isBare(x + far, y) && isBare(x, y + far) && isBare(x + far, y + far));
  for (let y = 80; y < 800; y += 10) for (let x = 20; x < 1400; x += 10) if (hasRoom(x, y)) return [x, y];
})()`);
/**
 * Puts three pictures in the middle of the page at their own size, with nothing else around: two side by side, one below the first.
 * Returns a point of the ground, left above them.
 */
export const three = async (ids: [Id, Id, Id] = ['v7x0', 'v8x0', 'v9x0']): Promise<Spot> => {
  const [a, b, c] = ids;
  await js(`store.place(${JSON.stringify({ [a]: [0, 2000], [b]: [300, 2000], [c]: [0, 2300] })}); placed.length = 0`);
  await look(ids, 1);
  const [first] = await rects(tile(a));
  return [first!.x - 30, first!.y - 40];
};
