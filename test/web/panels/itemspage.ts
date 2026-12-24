/** What the tests of the left card ask of the page. */
import { act as test, js, open, page, press as pressIn, rectOf, see } from '../page.ts';

export { js, middle, page, see, words } from '../page.ts';

/** One test on a fresh page, with this card open. */
export const act = (name: string, run: () => Promise<void>, { query = '', left = 'items', size = [1440, 900] } = {}) => test(name, async () => {
  await open(query.replace(/^\?/, ''), size as [number, number]);
  await js(`store.setView({ left: '${left}' })`);
  await see(`!document.querySelector('.${left}-card').hidden`, 'the card');
  await run();
});

export const row = (id: string) => `.item-row[data-id="${id}"]`;
/** Runs this on the rectangle `r` of the first element a selector finds. */
export const rect = <T>(at: string, code: string) => js<T>(`((r) => ${code})(${rectOf(at)})`);
/** The rows that are not sorted out, by their ids. */
export const ids = (at = '.item-row:not([hidden])') => js<string[]>(`[...document.querySelectorAll(${JSON.stringify(at)})].map((one) => one.dataset.id)`);
export const press = (label: string, within = '.left') => pressIn(label, within);
/** What has the keyboard: the id of a row, else the class or id of an element. */
export const held = () => js<string>(`(({ activeElement: e }) => e.closest('.item-row')?.dataset.id ?? (e.id || e.className || e.tagName))(document)`);
/** The items as the board has them, by one of their fields. */
export const items = (field: string) => js<unknown[]>(`store.get().open.items.map((one) => one.${field})`);
export const item = (id: string, field: string) => js<unknown>(`store.get().open.items.find((one) => one.id === '${id}').${field}`);
/** Empties a field that has the keyboard and types something else. */
export const retype = async (text: string) => { await js('document.activeElement.select()'); await page.key('Backspace'); if (text) await page.type(text); };
