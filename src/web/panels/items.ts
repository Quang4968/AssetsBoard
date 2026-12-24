/** The card on the left with the items of the board: their list, or the form of one of them in its place. */
import type { Id } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { itemForm } from './itemform.ts';
import { itemList } from './itemlist.ts';
import type { Panel } from './kit.ts';
import { leftCard } from './leftcard.ts';

export function itemsCard(desk: Desk): Panel {
  const list = itemList(desk);
  const form = itemForm(desk);
  const card = leftCard(desk, 'items', 'Món', list.el, form.el);
  /** The item whose form is shown, null for the list. */
  let edited: Id | null = null;
  return {
    el: card.el,
    update(state) {
      const item = state.open?.items.find(({ id }) => id === state.view.item) ?? null;
      const isOther = (item?.id ?? null) !== edited;
      const held = form.el.contains(document.activeElement);
      edited = item?.id ?? null;
      card.update(state);
      form.update(state, item);
      card.tabs.hidden = list.el.hidden = item !== null;
      form.el.hidden = item === null;
      list.update(state);
      if (isOther && item) form.focus(); else if (isOther && held) list.focus();
    },
  };
}
