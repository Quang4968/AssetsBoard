/** The cards at one side: which of them is on screen, and the keyboard. It goes into a card that opens, and back to where it was when the card closes. */
import type { AppState } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { Panel } from './kit.ts';

export function cardsAt(desk: Desk, side: 'left' | 'right', cards: Record<string, Panel>): Panel {
  const all = Object.values(cards);
  let shown: Panel | null = null;
  /** What had the keyboard before a card took it. */
  let before: Element | null = null;

  const giveBack = () => {
    const to = before;
    before = null;
    if (to instanceof HTMLElement && to !== document.body) to.focus({ preventScroll: true });
    if (to === document.body || document.activeElement !== to) desk.canvas.focus();
  };

  return {
    el: h('div', { class: side }, all.map(({ el }) => el)),
    update(state: AppState) {
      const next = cards[state.view[side] ?? ''] ?? null;
      const held = document.activeElement;
      const had = shown !== null && shown.el.contains(held);
      for (const card of all) card.el.hidden = card !== next;
      next?.update(state);
      if (next === shown) return;
      shown = next;
      if (!next) { if (had) giveBack(); return; }
      if (!had) before = held;
      // A card may have put it into a field of its own already.
      if (!next.el.contains(document.activeElement)) next.el.focus({ preventScroll: true });
    },
  };
}
