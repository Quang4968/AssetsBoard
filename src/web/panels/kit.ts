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

/** Runs something that can fail; the person sees why. */
export async function attempt(store: Store, action: () => unknown): Promise<void> {
  try { await action(); } catch (error) { store.notify('error', sentence(error)); }
}
