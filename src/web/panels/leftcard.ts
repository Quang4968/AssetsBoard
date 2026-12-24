/**
 * The card on the left shows the items or the boards. Each of the two is a card of its own; what makes them look like one is here:
 * the tabs on top, and the ways to put it away.
 */
import type { AppState, LeftCard } from '../../shared/types.ts';
import { h, iconButton, setText, type Child } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';

/** After a way led to pictures. `byHand`: with the pointer, so the keyboard goes to them as well. On a small window the card lies over them and goes. */
export function giveWay({ store, canvas, room }: Desk, byHand: boolean): void {
  const covers = room() === 'small';
  if (covers) store.setView({ left: null });
  if (covers || byHand) canvas.focus();
}

export interface LeftFrame { el: HTMLElement; tabs: HTMLElement; update(state: AppState): void }

/** `mine`: which of the two stands behind these tabs. */
export function leftCard(desk: Desk, mine: LeftCard, label: string, ...inside: Child[]): LeftFrame {
  const { store, root } = desk;
  const close = () => { store.setView({ left: null }); desk.canvas.focus(); };
  const turn = (to: LeftCard) => {
    store.setView({ left: to, item: null });
    // The keyboard goes on in the tabs of the other card, which is on screen after the news of this change.
    queueMicrotask(() => root.querySelector<HTMLElement>(`.${to}-card [role="tab"][aria-selected="true"]`)?.focus());
  };
  const tab = (name: LeftCard, text: string) =>
    h('button', { type: 'button', role: 'tab', 'aria-selected': name === mine, tabindex: name === mine ? 0 : -1, onclick: () => turn(name) }, text);
  const [items, boards] = [tab('items', 'Món'), tab('boards', 'Board')];
  const walk = (event: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    turn(mine === 'items' ? 'boards' : 'items');
  };
  const tabs = h('header', { class: 'left-tabs' },
    h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Món hay board', onkeydown: walk }, items, boards), iconButton('close', 'Đóng (Esc)', close));
  const el = h('section', { class: `card ${mine}-card`, tabindex: -1, 'aria-label': label }, tabs, ...inside);
  // What has a use of its own for the key keeps it to itself.
  el.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  return { el, tabs, update({ open }) { setText(items, `Món ${open?.items.length ?? 0}`); } };
}
