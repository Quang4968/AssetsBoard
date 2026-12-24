/** What is carried, beside the pointer while it is over a card: the pictures themselves are hidden behind that. */
import { pictureOf } from '../../core/request.ts';
import type { Desk } from '../app/desk.ts';
import { h, setText } from '../app/dom.ts';
import type { Point } from './drags.ts';

/** Shows the last one of the chosen pictures, and how many there are. Null: nothing. */
export function createHand({ root, store }: Desk): (at: Point | null) => void {
  const picture = h('img', { alt: '', draggable: 'false' });
  const count = h('span');
  const el = h('div', { class: 'hand', hidden: true }, picture, count);
  root.append(el);
  return (at) => {
    const { open, view: { chosen } } = store.get();
    const found = at && open && pictureOf(open, chosen.at(-1) ?? '');
    el.hidden = !found;
    if (!found || !at || !open) return;
    const src = store.api.pictureUrl(open.slug, 'thumbs', found.variant.file);
    if (picture.getAttribute('src') !== src) picture.src = src;
    count.hidden = chosen.length < 2;
    setText(count, String(chosen.length));
    el.style.transform = `translate(${at.clientX + 12}px, ${at.clientY + 10}px)`;
  };
}
