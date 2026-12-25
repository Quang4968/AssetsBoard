/** Asks for an item of the board: a small window with a search field and the items. */
import { visible } from '../../core/board.ts';
import type { Id, Item, Store } from '../../shared/types.ts';
import { h, keyed, setText, type Part } from './dom.ts';

export interface Choice {
  title: string;
  /** An item that is no answer, e.g. the one the pictures lie with now. */
  except?: Id;
  /** Another way out, above the list. */
  other?: { text: string; act(): void };
}

export const nameOf = (item: Pick<Item, 'name' | 'code'>): string => item.name.trim() || item.code.trim() || 'Món chưa có tên';

export function chooseItem(root: HTMLElement, store: Store, { title, except, other }: Choice, chosen: (id: Id) => void): void {
  let items: Item[] = [];
  /** The line that Enter takes. None before the person typed or went to one, so that a second Enter does nothing. */
  let at = -1;

  const take = (item: Item | undefined) => { if (item) { dialog.close(); chosen(item.id); } };
  const line = ({ id }: Item): Part<Item> => {
    const name = h('span', { class: 'cut' });
    const about = h('span', { class: 'cut muted small' });
    return {
      el: h('li', { role: 'option', id: `choose-${id}`, onclick: () => take(items.find((item) => item.id === id)) }, name, about),
      update(item) { setText(name, nameOf(item)); setText(about, [item.code, item.note].filter(Boolean).join(' · ')); },
    };
  };
  const draw = () => {
    const { open } = store.get();
    items = open ? visible(open, 'all', field.value).filter(({ id }) => id !== except) : [];
    at = Math.min(at, items.length - 1);
    keyed(list, items, ({ id }) => id, line);
    for (const [n, el] of [...list.children].entries()) el.setAttribute('aria-selected', String(n === at));
    list.children[at]?.scrollIntoView({ block: 'nearest' });
    field.setAttribute('aria-activedescendant', list.children[at]?.id ?? '');
    none.hidden = items.length > 0;
  };
  const go = (event: KeyboardEvent) => {
    if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Enter') { if (!event.repeat) take(items[at]); return; }
    at = Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1));
    draw();
  };

  const field = h('input', {
    class: 'field', type: 'text', role: 'combobox', 'aria-label': 'Tìm món', 'aria-expanded': 'true', 'aria-controls': 'choose-list',
    placeholder: 'Tìm mã, tên, mô tả', autocomplete: 'off', spellcheck: 'false',
    oninput: () => { at = field.value.trim() ? 0 : -1; draw(); }, onkeydown: go,
  });
  const list = h('ul', { class: 'choose-list', id: 'choose-list', role: 'listbox', 'aria-label': 'Các món' });
  const none = h('p', { class: 'muted', hidden: true }, 'Không có món nào khớp.');
  const found = h('div', { class: 'choose-found' }, list, none);
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); dialog.close(); } };
  const elsewhere = other && h('button', { type: 'button', class: 'btn', onclick: () => { dialog.close(); other.act(); } }, other.text);
  const dialog = h('dialog', { class: 'choose', 'aria-labelledby': 'choose-title', onclose: () => dialog.remove(), onpointerdown: outside },
    h('div', { class: 'choose-body' }, h('h2', { class: 'title', id: 'choose-title' }, title), elsewhere, field, found));
  root.append(dialog);
  draw();
  dialog.showModal();
  // As high as with all items, or the window would move under the hand while somebody types.
  found.style.flexBasis = `${found.offsetHeight}px`;
  field.focus();
}
