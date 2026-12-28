/** What the browser tests of the library share: a style with a library of drawn pictures in the project in memory. */
import type { Id } from '../../../src/shared/types.ts';
import { js, open, page, see } from '../page.ts';

export { act, js, page, press, said, see, words } from '../page.ts';

export const STYLE = 'mem-abcd';
/** The file of the picture at this place. */
export const file = (n: number): string => `kho-${n.toString(16).padStart(20, '0')}.png`;
interface Setup {
  /** Names, with words behind a colon: 'ao_dai: nữ, đỏ'. */
  names: string[];
  /** So many of the three references of the style stay. */
  refs?: number;
  /** Places of those that were a base once, and of the one that is it now. */
  bases?: number[];
  base?: number;
  lost?: number[];
}
export const many = (count: number): string[] => Array.from({ length: count }, (_, n) => `Đồ/mon_${n}`);

export async function begin(query: string, { names, refs = 1, bases = [], base, lost = [] }: Setup, size?: [number, number]): Promise<void> {
  await open(query, size);
  await js(`{
    const files = ${JSON.stringify(names.map((_, n) => file(n)))};
    const names = ${JSON.stringify(names)};
    for (const [n, one] of files.entries()) {
      const g = new OffscreenCanvas(60, 60).getContext('2d');
      g.fillStyle = 'hsl(' + n * 47 + ' 55% 55%)'; g.fillRect(6, 6, 48, 48);
      disk.refs.set('${STYLE}/' + one, await g.canvas.convertToBlob());
    }
    const pictures = names.map((one, n) => { const [name, words = ''] = one.split(': '); return { file: files[n], name, words, ...(${JSON.stringify(bases)}.includes(n) && { isBase: true }) }; });
    disk.libraries.set('${STYLE}', { format: 1, id: '${STYLE}', base: ${base === undefined ? '{}' : `{ [store.get().open.board.id]: files[${base}] }`}, pictures });
    const style = disk.styles.get('${STYLE}');
    disk.styles.set('${STYLE}', { ...style, refs: style.refs.slice(0, ${refs}) });
    disk.lost = { '${STYLE}': ${JSON.stringify(lost)}.map((n) => files[n]) };
    disk.emit({ type: 'changed', slug: 'do-choi' });
  }`);
  await see(`store.get().project.libraries.length === 1`, 'the page has read the library');
}
export const library = () => js<{ base: Record<Id, string>; pictures: { file: string; name: string; words: string; isBase?: true }[] }>(`store.get().project.libraries.find(({ id }) => id === '${STYLE}')`);
export const card = () => js(`store.setView({ right: 'style' })`);
export async function openWindow(): Promise<void> {
  await card();
  await see(`document.querySelector('.library-some')?.checkVisibility()`, 'the button in the card');
  await page.click('.library-some .btn');
  await see(`document.querySelector('dialog.library')?.open`, 'the window');
}
export const tile = (n: number): string => `.library-tile[data-file="${file(n)}"]`;
export const selected = () => js<string[]>(`[...document.querySelectorAll('.library-tile[aria-selected="true"]')].map((one) => one.innerText.split('\\n').at(-1).trim())`);
/** Lines of the menu that is open, with a tick before the one that holds and the word at the end in brackets. */
export const menu = () => js<string[]>(`[...document.querySelectorAll('.menu:not([hidden]) button')].map((one) => (one.ariaChecked === 'true' ? '✓ ' : '') + one.querySelector('.cut').textContent + (one.querySelector('.menu-note') ? ' (' + one.querySelector('.menu-note').textContent + ')' : ''))`);
