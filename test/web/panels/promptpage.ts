/** What the tests of the box at the bottom ask of the page. */
import { act as test, js, open, page, see, visible } from '../page.ts';

export { js, page, see, words } from '../page.ts';

/** Each test begins on a fresh page. `query`: see dev/web/screens.ts. */
export const act = (name: string, run: () => Promise<void>, query = '', [width, height] = [1440, 900]) => test(name, async () => {
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  // The same address again would open the board of the test before.
  await js(`history.replaceState(null, '')`);
  await open(query, [width!, height!]);
  // look.mjs answers for the clipboard. What is typed by a command has to reach the field all the same.
  await js('delete document.execCommand');
  await run();
});

const FIELD = `document.querySelector('#prompt-text')`;
export const text = () => js<string>(`${FIELD}.value`);
export const caret = () => js<[number, number]>(`[${FIELD}.selectionStart, ${FIELD}.selectionEnd]`);
export const isWriting = () => js<boolean>(`document.activeElement === ${FIELD}`);
export const isOpen = () => js<boolean>(`document.querySelector('.prompt').hasAttribute('data-open') && desk.prompt.isOpen()`);
export const choose = (...ids: string[]) => js(`store.setView({ chosen: ${JSON.stringify(ids)} })`);
/** Clicks the button with these words, or whatever else holds just them. */
export async function press(label: string, at = '.prompt button, .menu button, dialog button'): Promise<void> {
  const found = `${visible(at)}.find((one) => !one.disabled && one.innerText.trim() === ${JSON.stringify(label)})`;
  await see(`Boolean(${found})`, `a button “${label}”`);
  await page.click(...await js<[number, number]>(`(() => { const r = ${found}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
}
/** Ids of the listed items, and of the ticked ones. */
export const rows = () => js<string[]>(`[...document.querySelectorAll('.many tr[data-id]')].map((row) => row.dataset.id)`);
export const ticked = () => js<string[]>(`[...document.querySelectorAll('.many tr[data-id]:has(input:checked)')].map((row) => row.dataset.id)`);
/** The pictures the last request asks for. */
export const asked = () => js<{ items: string[]; from: string | null; also: string[]; wish: string; state: string }[]>(
  `store.get().open.requests.at(-1).shots.map(({ items, from, also, wish, state }) => ({ items, from, also, wish, state }))`);
export const requests = () => js<number>('store.get().open.requests.length');
/** Pastes text where the keyboard is, the way a browser hands it over. */
export const paste = (cells: string) => js<boolean>(`(() => { const clip = new DataTransfer(); clip.setData('text/plain', ${JSON.stringify(cells)});
  return document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip })); })()`);
/** What the last row says, and its button. */
export const last = () => js<[string, string]>(`['.prompt-sum', '.prompt-go'].map((at) => document.querySelector(at).textContent)`);
export const ASKED: [string, string] = ['Đã yêu cầu rồi, ảnh sẽ về trên canvas', 'Tạo thêm lần nữa'];
/** Types letter by letter, as hands do. */
export async function type(letters: string): Promise<void> { for (const letter of letters) await page.key(letter); }
/** A word of an input method: underlined, step by step, until it is whole. */
export async function compose(...steps: string[]): Promise<void> {
  for (const text of steps) await page.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await page.type(steps.at(-1)!);
}
/** Opens the box with a click on its line. */
export const begin = () => page.click('.prompt-line');
/** The disk takes its time over the next request, until `letGo`. */
export const hold = () => js(`disk.before = (call) => (call.startsWith('saveRequest') ? new Promise((done) => { window.release = done; }) : undefined)`);
export const letGo = () => js('disk.before = () => undefined; release()');
/** Somebody else changes the files of an item. `change`: code that gets `items`, the item files by id. */
export const elsewhere = async (change: string, isSeen: string) => {
  await js(`{ const { items } = disk.boards.get('do-choi'); ${change}; disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
  await see(isSeen, 'the other window');
};
export const removedElsewhere = (id: string) => elsewhere(`items.delete('${id}')`, `!store.get().open.items.some((item) => item.id === '${id}')`);
export const goTo = async (slug: string) => {
  await js(`store.openBoard('${slug}')`);
  await see(`store.get().open.slug === '${slug}'`, slug);
  await page.sleep(50);
};
