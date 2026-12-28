/**
 * Joins what the files hold now with what this page shows. It goes one step of this page after the other: what it sent without
 * getting an answer may be in the files by now, and is then no change by somebody else.
 */
import { mergeBoard, same } from '../../core/merge.ts';
import type { Board, BoardFull, Id, Item, Layout, Request, Spot } from '../../shared/types.ts';
import { keepBoard } from './same.ts';

/** An item, a request, a style, the library of one, the board itself or its layout. */
export interface Thing { id: Id }

/** The files of one kind as this page last read or wrote them. Objects are compared with ===: a changed item is another object. */
export interface Held<T> {
  files: Map<Id, T>;
  /**
   * What was sent and not confirmed, the oldest first, null for what was removed. The call failed, maybe only for another thing
   * in it or on its way back, so the file may be like this all the same.
   */
  sent: Map<Id, (T | null)[]>;
}
/** `board` and `layout`: a single one each, so that all are written and joined the same way. */
export interface Files { board: Held<Board>; layout: Held<Layout>; items: Held<Item>; requests: Held<Request> }
export const filesOf = ({ board, layout, items, requests }: BoardFull): Files =>
  ({ board: hold([board]), layout: hold([layout]), items: hold(items), requests: hold(requests) });

export const byId = <T extends Thing>(list: readonly T[] = []) => new Map(list.map((one) => [one.id, one]));
export const hold = <T extends Thing>(list: readonly T[] = []): Held<T> => ({ files: byId(list), sent: new Map() });

/** The files as they were known, and then as each thing that was sent would have left them. */
function steps<T extends Thing>({ files, sent }: Held<T>, count: number): T[][] {
  const now = new Map(files);
  const list = [[...now.values()]];
  for (let n = 0; n < count; n++) {
    for (const [id, versions] of sent) { const one = versions[n]; if (one) now.set(id, one); }
    list.push([...now.values()]);
  }
  return list;
}
const countOf = <T>({ sent }: Held<T>) => Math.max(0, ...[...sent.values()].map((versions) => versions.length));

/** A file that this page made and that is there by now can only have begun as it was sent. */
function begun<T extends Thing>(from: readonly T[], to: readonly T[], read: readonly T[]): T[] {
  const [had, there] = [byId(from), byId(read)];
  return [...from, ...to.filter(({ id }) => !had.has(id) && there.has(id))];
}

const NOWHERE: Spot = [NaN, NaN];
/** What a person put down here counts as moved, also when no file knew its place before. */
function lifted(from: Layout, to: Layout, placed: ReadonlySet<Id>): Layout {
  const fresh = [...placed].filter((id) => to.places[id] && !from.places[id]);
  return fresh.length ? { ...from, places: { ...from.places, ...Object.fromEntries(fresh.map((id) => [id, NOWHERE])) } } : from;
}

/**
 * What the files hold after they were read, with the shown object wherever it says the same. A file that is only `unreadable`
 * stays as it was known. Without that list nobody says why a file is missing, and it could be any.
 */
export function knownNow<T extends Thing>(shown: readonly T[], read: readonly T[], { files, sent }: Held<T>, unreadable?: readonly Id[]): Held<T> {
  const held = hold(read);
  for (const one of shown) {
    const torn = !held.files.has(one.id) && (unreadable?.includes(one.id) ?? true);
    if (torn && sent.has(one.id)) held.sent.set(one.id, sent.get(one.id)!);
    const file = torn ? files.get(one.id) : held.files.get(one.id);
    if (file) held.files.set(one.id, same(one, file) ? one : file);
  }
  return held;
}

/** `placed`: pictures that a person put somewhere on this page. */
export function joinBoard(mine: BoardFull, { board, layout, items, requests }: Files, theirs: BoardFull, placed: ReadonlySet<Id>): { open: BoardFull; files: Files } {
  const [had, there] = [byId(mine.items), byId(theirs.items)];
  // A removal without an answer did arrive when the file is not there any more.
  for (const [id, versions] of items.sent) if (versions.includes(null) && !there.has(id) && !theirs.unreadable.includes(id)) items.files.delete(id);
  const count = Math.max(countOf(board), countOf(layout), countOf(items), countOf(requests));
  const [boards, layouts, rows, asked] = [steps(board, count), steps(layout, count), steps(items, count), steps(requests, count)];
  let open = theirs;
  let from: BoardFull = { ...mine, board: boards[0]![0]!, layout: layouts[0]![0]!, items: rows[0]!, requests: asked[0]! };
  for (let n = 1; n <= count + 1; n++) {
    const to = n > count ? mine : { ...mine, board: boards[n]![0]!, layout: layouts[n]![0]!, items: rows[n]!, requests: asked[n]! };
    const base = {
      ...from, layout: lifted(from.layout, to.layout, placed),
      items: begun(from.items, to.items, theirs.items), requests: begun(from.requests, to.requests, theirs.requests),
    };
    open = mergeBoard(base, to, open);
    from = to;
  }
  open = keepBoard(mine, open);
  const files: Files = {
    board: knownNow([open.board], [theirs.board], board),
    layout: knownNow([open.layout], theirs.unreadable.includes(theirs.layout.id) ? [] : [theirs.layout], layout, theirs.unreadable),
    items: knownNow(open.items, theirs.items, items, theirs.unreadable),
    requests: knownNow(open.requests, theirs.requests, requests),
  };
  // A row that was removed here while its file cannot be read is still to be removed.
  for (const id of theirs.unreadable) if (items.files.has(id) && !had.has(id)) files.items.files.set(id, items.files.get(id)!);
  return { open, files };
}

/**
 * Styles, or their libraries. `isOfBoth`: two windows can make the same one. The id of a style is chance, so one that is there by now can only have begun as this page sent
 * it. The library of a style is called like that, and what somebody else has put into it was never in what this page sent. `unread`: they are there, and stay as this page
 * knows them until somebody can read them again.
 */
export function joinSets<T extends Thing>(mine: readonly T[], { files, sent }: Held<T>, theirs: readonly T[], merge: (base: T | null, mine: T, theirs: T) => T, isOfBoth = false, unread: readonly Id[] = []): T[] {
  const [shown, there] = [byId(mine), byId(theirs)];
  const joined = theirs.map((set) => {
    const known = [files.get(set.id), ...sent.get(set.id) ?? [], shown.get(set.id)].flatMap((one) => one ?? []);
    const steps = isOfBoth && !files.has(set.id) ? [null, ...known] : known;
    return steps.slice(1).reduce<T>((next, to, n) => merge(steps[n]!, to!, next), set);
  });
  // One that only this page has is new, or something in it is not saved and its file cannot be read.
  return [...joined, ...mine.filter((set) => !there.has(set.id) && (files.get(set.id) !== set || unread.includes(set.id)))];
}
