/** What the bars and cards share. */
import type { AppState, Store } from '../../shared/types.ts';
import { h, icon, iconButton, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import type { Way } from '../app/way.ts';

export interface Panel { el: HTMLElement; update(state: AppState): void }

/** A button that hands a request on. The sign for copying is there only where something is copied. */
export function chatButton(look: string, onclick: () => void): { el: HTMLButtonElement; say(text: string, way: Way): void } {
  const mark = icon('copy');
  const label = h('span');
  return {
    el: h('button', { type: 'button', class: `btn ${look}`, onclick }, mark, label),
    say(text, way) { setText(label, text); mark.toggleAttribute('hidden', way !== 'copy'); },
  };
}

/** Top of a card at the side: its title, and the way to put it away. */
export const cardHead = (title: HTMLElement, close: () => void): HTMLElement =>
  h('header', { class: 'card-head' }, title, iconButton('close', 'Đóng (Esc)', close));

/** On a small window the card at the right lies over the pictures. It makes way once it has shown the person to one. */
export const makeWay = ({ store, room }: Desk): void => { if (room() === 'small') store.setView({ right: null }); };

/** Words to take along by hand: one click, or the Tab key, selects them all. */
export function toCopy(text = ''): HTMLElement {
  const el = h('code', { class: 'to-copy', tabindex: 0, onfocus: () => getSelection()?.selectAllChildren(el) }, text);
  return el;
}

/**
 * ms. A window that asks for something comes a while after the press that called for it, and by then the person may be typing again, or clicks a second time. What
 * they press in this time was not meant for it, and it could cost them something. The same goes for other buttons in the place of those that stood there.
 */
export const EARLY = 600;
/** For such a window: a key that is held down says nothing. */
export const ignoreHeld = (event: KeyboardEvent): void => { if (event.repeat && ['Enter', ' '].includes(event.key)) event.preventDefault(); };
/** Such a window is there once in each page: a second press gets the answer to the first one. */
export function onceInEach<A extends unknown[], T>(ask: (desk: Desk, ...about: A) => Promise<T>): (desk: Desk, ...about: A) => Promise<T> {
  const asking = new WeakMap<Desk, Promise<T>>();
  return (desk, ...about) => {
    const known = asking.get(desk);
    if (known) return known;
    const mine = ask(desk, ...about).finally(() => { asking.delete(desk); });
    asking.set(desk, mine);
    return mine;
  };
}

/** ms. A look is that late at most. */
const TICK = 500;
/**
 * What changes in another app nobody tells. So `look` looks at once, again every `pause` ms, and when the person comes back to this window or has a network again; one
 * look at a time. What goes wrong it tells itself. Returns what a button to look again does, and what ends it.
 */
export function keepLooking(look: () => Promise<void>, pause: () => number): [again: () => void, rest: () => void] {
  let last = -Infinity;
  let isLooking = false;
  const now = async () => {
    if (isLooking || performance.now() - last < pause()) return;
    [isLooking, last] = [true, performance.now()];
    await look();
    isLooking = false;
  };
  /** At once, or right after the look that has begun already. */
  const anew = () => { if (document.visibilityState !== 'hidden') { last = -Infinity; void now(); } };
  /** The browser tells of it twice. */
  const seen = () => { if (performance.now() - last > TICK) anew(); };
  /** The click on the button may be what has brought the person back, and then that look is the one they want. */
  const again = () => { if (!isLooking) anew(); };
  const timer = setInterval(() => void now(), TICK);
  addEventListener('focus', seen);
  document.addEventListener('visibilitychange', seen);
  addEventListener('online', anew);
  void now();
  return [again, () => { clearInterval(timer); removeEventListener('focus', seen); document.removeEventListener('visibilitychange', seen); removeEventListener('online', anew); }];
}

/** Runs something that can fail; the person sees why. */
export async function attempt(store: Store, action: () => unknown): Promise<void> {
  try { await action(); } catch (error) { store.notify('error', sentence(error)); }
}
