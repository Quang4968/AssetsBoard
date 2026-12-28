/** What the tests of keys, menus and files ask of the page. */
import assert from 'node:assert/strict';
import { js, open as openPage, page, tile } from '../page.ts';

export { act, click, js, middle, page, root, said, see } from '../page.ts';

export async function open(query = '', size?: [number, number]): Promise<void> { await openPage(query, size); await page.sleep(100); }

/** Shift, or the key for commands on this machine. */
export const SHIFT = { mods: 'shift' };
export const COMMAND = { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' };
export const chosen = () => js<string[]>('store.get().view.chosen');
/** The canvas has come to where it goes, and stays there for a few frames. On a busy machine it begins only a moment after what sends it there. */
export const atRest = () => js<void>(`await new Promise((done) => {
  let [last, still] = ['', 0];
  const began = performance.now();
  const look = () => { const now = String(desk.canvas.spotAt({ clientX: 0, clientY: 0 })); still = now === last ? still + 1 : 0; last = now; if (still < 6 || performance.now() < began + 250) requestAnimationFrame(look); else done(); };
  look();
})`);
export const choose = (...ids: string[]) => js<void>(`store.setView({ chosen: ${JSON.stringify(ids)} }); document.activeElement.blur()`);
export const stateOf = (id: string) => js<string>(`store.get().open.items.flatMap((item) => item.variants).find((one) => one.id === '${id}').state`);
export const view = <T>(name: string) => js<T>(`store.get().view.${name}`);
export const picture = tile;
export const button = (name: string) => `.top [aria-label^="${name}"]`;
/** The lines of the open menu, a line that can not be used in brackets. */
export const menu = () => js<string[]>(`[...document.querySelectorAll('.menu:not([hidden]) button')].map((one) => {
  const text = one.querySelector('.grow').textContent; return one.disabled ? '(' + text + ')' : text; })`);
export const pick = async (line: string) => {
  const at = (await menu()).indexOf(line);
  assert.ok(at >= 0, `no line “${line}” in the menu`);
  await page.click(...await js<[number, number]>(`(() => { const r = document.querySelectorAll('.menu button')[${at}].getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
};
