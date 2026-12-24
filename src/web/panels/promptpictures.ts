/** The chosen pictures in the box at the bottom: small, the first ones only, and how many more there are. */
import type { pictureOf } from '../../core/request.ts';
import type { AppState, Store } from '../../shared/types.ts';
import { h, keyed, setText, type Part } from '../app/dom.ts';

export type Found = NonNullable<ReturnType<typeof pictureOf>>;

/** The chosen pictures that are there, in the order they were chosen. One that is still to come is nothing to draw from. */
export function foundIn({ open, view: { chosen } }: AppState): Found[] {
  if (!open || !chosen.length) return [];
  const ids = new Set(chosen);
  const found = new Map<string, Found>();
  for (const item of open.items) for (const variant of item.variants) if (ids.has(variant.id)) found.set(variant.id, { item, variant });
  return chosen.flatMap((id) => found.get(id) ?? []);
}

export interface Few { el: HTMLElement; update(found: Found[]): void }

export function fewPictures({ api, get }: Store, most: number): Few {
  const list = h('span', { class: 'few-list' });
  const more = h('span', { class: 'few-more' });
  const picture = (): Part<Found> => {
    const el = h('img', { draggable: 'false', onload: () => el.classList.remove('gone'), onerror: () => el.classList.add('gone') });
    return {
      el,
      update({ item, variant }) {
        const src = api.pictureUrl(get().open!.slug, 'thumbs', variant.file);
        if (el.getAttribute('src') !== src) el.src = src;
        el.title = el.alt = item.name;
      },
    };
  };
  const el = h('span', { class: 'few' }, list, more);
  return {
    el,
    update(found) {
      el.hidden = !found.length;
      keyed(list, found.slice(0, most), ({ variant }) => variant.id, picture);
      more.hidden = found.length <= most;
      setText(more, `+${found.length - most}`);
    },
  };
}
