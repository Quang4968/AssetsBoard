/** Choosing a part of the picture: what lasso, wand, buttons and keys have in common. Every change of the area is a step. */
import { h } from '../app/dom.ts';
import { both, OPTION } from '../app/shortcuts.ts';
import { button, hint } from './controls.ts';
import type { Area, Mask, Way } from './look.ts';
import { changed, grown, inverse, isEmpty, maskOf, shrunk, softened } from './mask.ts';
import type { Studio } from './studio.ts';

/** What the keys do that are held while an area is chosen. */
export const KEYS = `Shift thêm vùng, ${OPTION} bớt vùng.`;
/** So many times "Mềm viền" makes an edge softer by one px. Once can hardly be seen. */
const SOFT = 4;

/** Shift adds, Option takes away, both together keep what lies in both. As long as nothing is chosen a new area begins in any case. */
export function wayOf({ shiftKey, altKey }: MouseEvent, area: Area | null): Way {
  if (!area || !(shiftKey || altKey)) return 'new';
  return shiftKey && altKey ? 'both' : shiftKey ? 'more' : 'less';
}

/** An empty area is no area. `joins`: see Work.step. */
export function choose({ work, say }: Studio, area: Area | null, joins?: string): void {
  const next = area && !isEmpty(area.mask) ? area : null;
  if (!next && !work.now().area) return;
  work.step({ area: next }, joins);
  if (area && !next) say('Trong vùng không còn gì nên đã bỏ chọn.');
}
/** An area behind which no place of the wand stands. */
export const byHand = (mask: Mask): Area => ({ mask, seeds: [], before: null });

export const letGo = (studio: Studio): void => choose(studio, null);
export const chooseAll = (studio: Studio): void => choose(studio, byHand(maskOf(studio.work.now().picture, 255)));
export const turnOver = (studio: Studio): void => reshape(studio, inverse);
function reshape(studio: Studio, change: (mask: Mask) => Mask): void {
  const { area } = studio.work.now();
  if (area) choose(studio, byHand(changed(area.mask, change)));
}

/** What cannot be used any more gives the keyboard back to the table. Otherwise no key would be heard until the next press there. */
export function giveKeysBack(studio: Studio, from: HTMLElement): void {
  if (from.contains(document.activeElement)) studio.table.el.focus({ preventScroll: true });
}
export function toggle(studio: Studio, el: HTMLElement, isShown: boolean): void {
  if (!isShown) giveKeysBack(studio, el);
  el.hidden = !isShown;
}

/** `tell`: something else to do for now, until it is told null. */
export interface AreaBar { el: HTMLElement; update(): void; tell(text: string | null): void }
/** The bar of lasso and wand behind their own settings: what to do as long as there is no area, then the ways to change it. */
export function areaBar(studio: Studio, text: string, own: HTMLElement[] = []): AreaBar {
  const words = hint(text);
  const ways = h('div', { class: 'area-bar' },
    button('Co vùng', () => reshape(studio, shrunk), 'Thu vùng chọn vào 1 px'),
    button('Nở vùng', () => reshape(studio, grown), 'Nới vùng chọn ra 1 px'),
    button('Mềm viền', () => reshape(studio, (mask) => softened(mask, SOFT)), 'Làm viền vùng chọn nhoè hơn'),
    button('Đảo vùng', () => turnOver(studio), `Chọn phần còn lại thay cho phần đang chọn (${both('I')})`));
  let told: string | null = null;
  const update = () => {
    const isShown = Boolean(studio.work.now().area) && !told;
    toggle(studio, ways, isShown);
    words.el.hidden = isShown;
    words.set(told ?? text);
  };
  return { el: h('div', { class: 'area-bar' }, own, ways, words.el), update, tell(next) { told = next; update(); } };
}
