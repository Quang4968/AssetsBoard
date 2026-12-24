/** One item in the list on the left: a small picture, what it is, and how far it is in one word. */
import { isShown, picks, statusOf, type ItemStatus } from '../../core/board.ts';
import type { Item, Request, Store } from '../../shared/types.ts';
import { nameOf } from '../app/choose.ts';
import { h, iconButton, setText, type Part } from '../app/dom.ts';

/** What the pencil is called. */
export const EDIT = 'Sửa món (E)';

/** `go`: takes the keyboard, and is what a click on the row means. */
export interface Row extends Part<Item> { el: HTMLElement; go: HTMLButtonElement }

/** How far an item is, and the colour of that. */
export function wordOf({ variants }: Pick<Item, 'variants'>, { picked, wanted, waiting, failed, done }: ItemStatus): [word: string, look: string] {
  if (done) return ['Đã chốt', 'ok-text'];
  if (picked) return [`Đã chốt ${picked}/${wanted}`, 'warn-text'];
  if (waiting) return ['Chờ ảnh', 'muted'];
  if (failed) return ['Lỗi', 'bad-text'];
  return variants.some((variant) => isShown(variant, false)) ? ['Chưa chốt', 'warn-text'] : ['Chưa có ảnh', 'muted'];
}

/** The picture that stands for an item: the one it is settled on, else the first that was not turned down. */
export const faceOf = (item: Item) => picks(item)[0] ?? item.variants.find((variant) => isShown(variant, false));

export function itemRow({ get, api }: Store, { id }: Item): Row {
  const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', hidden: true, onerror: () => { img.hidden = true; } });
  const [name, about, word] = [h('span', { class: 'cut' }), h('span', { class: 'cut muted' }), h('span', { class: 'item-word' })];
  const go = h('button', { type: 'button', class: 'item-go', tabindex: -1, 'aria-keyshortcuts': 'F2 Delete Alt+ArrowUp Alt+ArrowDown' },
    h('span', { class: 'item-face' }, img), h('span', { class: 'item-text' }, name, about), word);
  const pencil = iconButton('pencil', EDIT, () => {}, { class: 'icon-btn item-pencil', tabindex: -1 });
  const el = h('li', { class: 'item-row', dataset: { id } }, go, h('span', { class: 'item-grip', 'aria-hidden': 'true' }), pencil);
  /** What the row shows. How far the item is asks every request, so that is worked out anew only when one of the two has changed. */
  let last: { item: Item; requests: Request[] } | null = null;
  let shown = '';
  return {
    el, go,
    update(item) {
      const { open } = get();
      if (!open || (item === last?.item && open.requests === last.requests)) return;
      last = { item, requests: open.requests };
      const status = statusOf(open, item);
      const [text, look] = wordOf(item, status);
      // Without a name the code stands for it.
      const more = [item.name.trim() && item.code, item.note].filter(Boolean).join(' · ');
      setText(name, nameOf(item));
      setText(about, more);
      setText(word, text);
      word.className = `item-word ${look}`;
      go.title = look === 'bad-text' ? `Lỗi: ${status.failed}` : [nameOf(item), more].filter(Boolean).join('\n');
      pencil.setAttribute('aria-label', `Sửa ${nameOf(item)}`);
      const face = faceOf(item);
      const src = face ? api.pictureUrl(open.slug, 'thumbs', face.file) : '';
      if (src === shown) return;
      shown = src;
      img.hidden = !src;
      if (src) img.src = src;
    },
  };
}
