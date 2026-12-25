/** The one menu of the page: under a button, or where the pointer is. A click elsewhere, Escape or Tab closes it. */
import { h, icon, type IconName } from './dom.ts';

export type MenuLine = '-' | {
  text: string;
  icon?: IconName;
  /** Of several lines the one that holds, or a switch that is on. Leave it out for a line that only does something. */
  on?: boolean;
  /** The shortcut, as a person reads it. */
  key?: string;
  /** A quiet word at the end. */
  note?: string;
  off?: boolean;
  act(): void;
};
export interface MenuPlace {
  /** Above its button or point. It also goes there by itself when there is no room below. */
  up?: boolean;
  /** What a screen reader calls it. */
  label?: string;
}

export interface Menus {
  /** `at`: a point of the window, or the button it belongs to; a second press on that button closes it. */
  open(at: { x: number; y: number } | HTMLElement, lines: MenuLine[], place?: MenuPlace): void;
  /** True when there was one. `back`: the keyboard returns to where it was. */
  close(back?: boolean): boolean;
  isOpen(): boolean;
}

/** From the edge of the page, and from the button. A bar ends a little below its buttons. */
const EDGE = 8;
const DROP = 6;
const BAR_DROP = 10;

export function createMenus(root: HTMLElement): Menus {
  const el = h('div', { class: 'menu', role: 'menu', tabindex: -1, hidden: true });
  root.append(el);
  let owner: HTMLElement | null = null;
  let before: Element | null = null;

  const lines = () => [...el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  const close = (back = false): boolean => {
    if (el.hidden) return false;
    el.hidden = true;
    owner?.setAttribute('aria-expanded', 'false');
    owner = null;
    if (back && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    return true;
  };

  const make = (line: MenuLine): HTMLElement => {
    if (line === '-') return h('hr');
    const { text, icon: mark, on, key, note, off, act } = line;
    const role = on === undefined ? 'menuitem' : 'menuitemradio';
    return h('button', { type: 'button', role, tabindex: -1, disabled: off, 'aria-checked': on, onclick: () => { close(true); act(); } },
      h('span', { class: 'menu-mark' }, on ? icon('check') : mark && icon(mark)), h('span', { class: 'cut grow' }, text),
      note && h('span', { class: 'menu-note' }, note), key && h('kbd', null, key));
  };

  el.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') { event.preventDefault(); close(true); return; }
    const all = lines();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[event.key];
    event.stopPropagation();
    if (to === undefined || !all.length) return;
    event.preventDefault();
    all.at(to % all.length)!.focus();
  });
  // The keyboard goes where the pointer is: only one line looks as if it were meant.
  el.addEventListener('pointermove', ({ target }) => {
    const line = target instanceof Element ? target.closest<HTMLButtonElement>('button:not(:disabled)') : null;
    if (line && line !== document.activeElement) line.focus({ preventScroll: true });
  });
  // The wheel takes that line away from under the pointer: the keyboard is with none of them until it moves again.
  el.addEventListener('wheel', () => el.focus({ preventScroll: true }), { passive: true });
  el.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('pointerdown', ({ target }) => {
    if (target instanceof Node && !el.contains(target) && !owner?.contains(target)) close();
  }, { capture: true });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && close(true)) { event.preventDefault(); event.stopPropagation(); }
  }, { capture: true });
  window.addEventListener('blur', () => close());

  return {
    close, isOpen: () => !el.hidden,
    open(at, list, { up = false, label } = {}) {
      const again = at instanceof HTMLElement && at === owner;
      close(again);
      if (again) return;
      before = document.activeElement;
      el.replaceChildren(...list.map(make));
      el.setAttribute('aria-label', label ?? (at instanceof HTMLElement ? at.getAttribute('aria-label') ?? at.textContent ?? '' : 'Menu'));
      el.style.maxHeight = '';
      el.hidden = false;
      const room = root.getBoundingClientRect();
      const box = at instanceof HTMLElement ? at.getBoundingClientRect() : new DOMRect(at.x, at.y, 0, 0);
      const gap = !(at instanceof HTMLElement) ? 0 : at.closest('.bar') ? BAR_DROP : DROP;
      const [above, below] = [box.top - room.top - gap - EDGE, room.bottom - box.bottom - gap - EDGE];
      const { offsetWidth: width, offsetHeight: height } = el;
      // A point is no edge to stay clear of: there the menu only has to fit on the page. On a very low one it scrolls.
      const point = !(at instanceof HTMLElement);
      const goesUp = !point && (up ? above >= height || above > below : height > below && above > below);
      el.style.maxHeight = `${Math.floor(point ? room.height - 2 * EDGE : goesUp ? above : below)}px`;
      const tall = el.offsetHeight;
      const top = point ? Math.min(box.top - (up ? tall : 0), room.bottom - tall - EDGE) : goesUp ? box.top - gap - tall : box.bottom + gap;
      el.style.left = `${Math.round(Math.max(EDGE, Math.min(box.left - room.left, room.width - width - EDGE)))}px`;
      el.style.top = `${Math.round(Math.max(EDGE, top - room.top))}px`;
      if (at instanceof HTMLElement) { owner = at; at.setAttribute('aria-expanded', 'true'); }
      // Only who came with the keyboard begins at the first line.
      const first = at instanceof HTMLElement && at.matches(':focus-visible') ? lines()[0] : null;
      (el.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled)') ?? first ?? el).focus({ preventScroll: true });
    },
  };
}
