/** How far the items of a board are: what is settled, what is still to come, and which of them a list shows. */
import type { BoardFull, Filter, Id, Item, Request, Shot, Variant } from '../shared/types.ts';
import { fold } from './text.ts';
import { namedIn } from './words.ts';

/** Settled variants in the order of their slot. */
export function picks(item: Item): Variant[] {
  return item.variants.filter((variant) => variant.state === 'picked').sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
}

/** It has all the settled pictures it needs. */
export const isDone = (item: Item): boolean => picks(item).length >= item.wanted;

/** One that was turned down is hidden, unless the canvas shows them as well. A picture that is still to come has a place too. */
export const isShown = (variant: Variant | null, areAll: boolean): boolean => areAll || variant?.state !== 'rejected';

/** The item that holds a picture, and the picture. */
export function pictureOf({ items }: Pick<BoardFull, 'items'>, id: Id): { item: Item; variant: Variant } | null {
  for (const item of items) for (const variant of item.variants) if (variant.id === id) return { item, variant };
  return null;
}

/** The pictures of the board that go along with a call of the tool, the one that a new version starts from first. */
export const sourcesOf = ({ from, also }: Pick<Shot, 'from' | 'also'>): Id[] => (from === null ? [] : [from, ...also]);
/** Those, and behind them the ones that only its words name. */
export const sentWith = (shot: Pick<Shot, 'from' | 'also' | 'named'>): Id[] => [...sourcesOf(shot), ...shot.named];
/** The pictures a new item was to be like: they went along, and its words do not name them. The words of a call never change, so this holds for good. */
export const likeOf = ({ from, wish, named }: Pick<Shot, 'from' | 'wish' | 'named'>): Id[] => {
  if (from !== null || !wish) return [];
  const said = namedIn(wish);
  return named.filter((id) => !said.includes(id));
};

/**
 * Whether one of its items still needs the picture: one on the board without all the settled pictures it needs, and that got no picture
 * from elsewhere after this one failed. New versions of a picture, and more pictures of an item that had enough, are asked for whatever
 * is settled by then: they are needed until one that came since is settled, or one of the pictures they start from is gone.
 */
export function isNeeded({ items, unreadable }: Pick<BoardFull, 'items' | 'unreadable'>, request: Request, shot: Shot): boolean {
  const { from, extra } = shot;
  const cameSince = ({ requestId, createdAt }: Variant) => requestId === request.id || createdAt > request.createdAt;
  // An example that has left the board holds nothing back: it goes on without that one, see resume.
  const like = likeOf(shot);
  // While some file cannot be read, a picture may be in there.
  const canStart = unreadable.length > 0 || sentWith(shot).every((id) => like.includes(id) || pictureOf({ items }, id));
  return shot.items.some((id) => {
    const item = items.find((one) => one.id === id);
    // While its file cannot be read, the item has not left the board.
    if (!item) return unreadable.includes(id);
    const settled = picks(item);
    const gotAnother = shot.state === 'failed' && from === null && item.variants.some((one) => one.requestId !== request.id && cameSince(one));
    return canStart && !gotAnother && (settled.length < item.wanted || ((from !== null || extra) && !settled.some(cameSince)));
  });
}

export interface ItemStatus {
  picked: number;
  wanted: number;
  /** Shots that will still bring a picture of this item. */
  waiting: number;
  /** Reason of the last failed shot with this item that nothing came after, or null. Also null when the item needs that picture no more. */
  failed: string | null;
  /** picked >= wanted */
  done: boolean;
}

export function statusOf(full: BoardFull, item: Item): ItemStatus {
  const picked = picks(item).length;
  let waiting = 0;
  let failed: string | null = null;
  for (const request of full.requests) {
    const shots = request.shots.filter((shot) => shot.items.includes(item.id));
    // Asking again makes an older failure history. Within one request it stays: the agent stops when the quota ends.
    if (shots.some((shot) => shot.state === 'waiting')) failed = null;
    for (const shot of shots) {
      if (shot.state === 'waiting') waiting++;
      if (shot.state === 'done') failed = null;
      if (isLost(full, request, shot, item.id)) failed = shot.reason?.trim() || 'Không tạo được ảnh, không rõ lý do.';
    }
  }
  return { picked, wanted: item.wanted, waiting, failed, done: picked >= item.wanted };
}

/** The tool could not make this picture of an item that still needs it. */
export const isLost = (full: Pick<BoardFull, 'items' | 'unreadable'>, request: Request, shot: Shot, id: Id): boolean =>
  shot.state === 'failed' && isNeeded(full, request, { ...shot, items: [id] });

/** Items with pictures on their way, or with some that failed and are still needed: those for which the canvas has an empty place. */
const awaited = (full: BoardFull): Set<Id> => new Set(full.requests.flatMap((request) =>
  request.shots.flatMap((shot) => shot.items.filter((id) => shot.state === 'waiting' || isLost(full, request, shot, id)))));
/**
 * It may be cut wrong, and nobody has decided about it yet: whoever settles on it or turns it down has had a look. An item that has all it
 * needs does not ask for a look at what came before that, e.g. at the picture that was touched up.
 */
export const isDoubtful = (item: Item, { check, state, createdAt }: Variant): boolean =>
  check && state === 'new' && !(isDone(item) && picks(item).some((one) => one.createdAt > createdAt));
const hasDoubt = (item: Item): boolean => item.variants.some((variant) => isDoubtful(item, variant));

/** Items in board order that pass the filter and the search text (accents and case ignored, looks in code, name and note). */
export function visible(full: BoardFull, filter: Filter, search: string): Item[] {
  const words = fold(search).split(/\s+/).filter(Boolean);
  const open = filter === 'waiting' ? awaited(full) : null;
  return full.items.filter((item) => {
    if (filter === 'todo' && isDone(item)) return false;
    if (open && !open.has(item.id)) return false;
    if (filter === 'check' && !hasDoubt(item)) return false;
    const text = words.length ? fold(`${item.code}\n${item.name}\n${item.note}`) : '';
    return words.every((word) => text.includes(word));
  });
}

export function counts(full: BoardFull): Record<Filter, number> {
  const { items } = full;
  const open = awaited(full);
  const count = (fits: (item: Item) => boolean) => items.filter(fits).length;
  return { all: items.length, todo: count((item) => !isDone(item)), waiting: count(({ id }) => open.has(id)), check: count(hasDoubt) };
}

/** How a sentence calls an item: its name, or its place on the board while it has none. */
export function called(full: BoardFull, item: Item): string {
  return item.name.trim() ? `“${item.name.trim()}”` : `món thứ ${full.items.findIndex((one) => one.id === item.id) + 1}`;
}
