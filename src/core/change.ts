/** What a step does to a board, and the way back. Pure functions, nothing is changed in place. */
import type { BoardFull, Id, Item, Request, Spot, Variant, VariantState } from '../shared/types.ts';
import { meets } from './box.ts';
import { tilesOf } from './places.ts';
import { byRank } from './rank.ts';
import { cancel, reopen } from './request.ts';
import { settleSlots } from './slots.ts';
import { isShown } from './status.ts';

export type ItemPatch = Partial<Pick<Item, 'code' | 'name' | 'note' | 'wanted' | 'size' | 'start'>>;
/** Where a picture is, and as what. `at`: how many pictures of the item come before it. */
export interface Place { itemId: Id; at: number; state: VariantState; slot: number | null }
/** `numbers`: of other settled pictures of the item, that change with it. */
export interface Placed { id: Id; before: Place; after: Place; numbers: { id: Id; before: number | null; after: number | null }[] }

/** A picture that lies elsewhere on the canvas. */
export interface Shifted { id: Id; before: Spot; after: Spot }

/** One step a person can undo, plain data. It only names what the person touched, so pictures that arrive later survive an undo. */
export type Change =
  | { type: 'edit'; id: Id; before: ItemPatch; after: ItemPatch }
  | { type: 'add' | 'remove'; items: Item[] }
  /** Every rank it sets: of the row that moves, and of its new neighbours when there was no room between them. */
  | { type: 'move'; ranks: { id: Id; before: string; after: string }[] }
  /** Pictures that are settled, freed, turned down or given to another item. */
  | { type: 'place'; pictures: Placed[] }
  /** Pictures that lie elsewhere on the canvas. */
  | { type: 'shift'; places: Shifted[] }
  /** Pictures a person adds to an item, and the way back. */
  | { type: 'bring' | 'take'; itemId: Id; variants: Variant[] }
  /** Pictures that were asked for, and giving up on those that have not come. `places`: what was put elsewhere around them. */
  | { type: 'ask' | 'giveUp'; request: Id; places?: Shifted[] }
  /** Several that are one step for the person. */
  | { type: 'all'; steps: Change[] };

export const itemOf = (full: BoardFull, id: Id): Item | undefined => full.items.find((item) => item.id === id);
export const pictureOf = (item: Item | undefined, id: Id): Variant | undefined => item?.variants.find((variant) => variant.id === id);

/** The fields that are not as in the patch. */
export const differing = (item: Item, patch: ItemPatch) => (Object.keys(patch) as (keyof ItemPatch)[]).filter((key) => patch[key] !== item[key]);

const turned = <T extends { before: unknown; after: unknown }>(one: T): T => ({ ...one, before: one.after, after: one.before });

export function invert(change: Change): Change {
  switch (change.type) {
    case 'edit': return turned(change);
    case 'add': return { ...change, type: 'remove' };
    case 'remove': return { ...change, type: 'add' };
    case 'move': return { ...change, ranks: change.ranks.map(turned) };
    // Backwards: a number is given again after it was given back.
    case 'place': return { ...change, pictures: change.pictures.map((one) => ({ ...turned(one), numbers: one.numbers.map(turned) })).reverse() };
    case 'shift': return { ...change, places: change.places.map(turned) };
    case 'bring': return { ...change, type: 'take' };
    case 'take': return { ...change, type: 'bring' };
    case 'ask': case 'giveUp': return { ...change, type: change.type === 'ask' ? 'giveUp' : 'ask', ...(change.places && { places: change.places.map(turned) }) };
    case 'all': return { ...change, steps: change.steps.map(invert).reverse() };
  }
}

/** Applies a change to the board as it is now. Items or variants that no longer exist are skipped. */
export function apply(full: BoardFull, change: Change): BoardFull {
  switch (change.type) {
    // What somebody has written there since then stays.
    case 'edit': return withItem(full, change.id, (item) => {
      const keys = differing(item, change.after).filter((key) => item[key] === change.before[key]);
      return keys.length ? { ...item, ...Object.fromEntries(keys.map((key) => [key, change.after[key]])) } : item;
    });
    case 'place': return change.pictures.reduce(put, full);
    case 'shift': return shifted(full, change.places);
    case 'move': {
      const ranks = new Map(change.ranks.map(({ id, after }) => [id, after]));
      return arrange(full, full.items.map((item) => ((ranks.get(item.id) ?? item.rank) === item.rank ? item : { ...item, rank: ranks.get(item.id)! })));
    }
    case 'add': return arrange(full, [...full.items, ...change.items.filter(({ id }) => !itemOf(full, id))]);
    case 'remove': {
      // An item that got pictures since then stays: undoing "add" must not lose them.
      const known = new Map(change.items.map((item) => [item.id, new Set(item.variants.map(({ id }) => id))]));
      return arrange(full, full.items.filter(({ id, variants }) => !known.has(id) || variants.some((variant) => !known.get(id)!.has(variant.id))));
    }
    case 'bring': return addVariants(full, change.variants.map((variant) => ({ itemId: change.itemId, variant })));
    // Wherever they are by now: this step put them on the board.
    case 'take': return arrange(full, full.items.map((item) => without(item, change.variants)));
    case 'ask': return putAround(withRequest(full, change.request, reopen), change.places);
    case 'giveUp': return putAround(withRequest(full, change.request, cancel), change.places);
    case 'all': return change.steps.reduce(apply, full);
  }
}

/** One that somebody has put elsewhere since then stays there. */
function shifted(full: BoardFull, all: Shifted[]): BoardFull {
  const { places } = full.layout;
  const moved = all.filter(({ id, before, after }) => String(places[id]) === String(before) && String(before) !== String(after));
  return moved.length ? { ...full, layout: { ...full.layout, places: { ...places, ...Object.fromEntries(moved.map(({ id, after }) => [id, after])) } } } : full;
}

/** Another window may have put all of it in order anew since then. When what goes back would come to lie on what does not, all of it stays as it is. */
function putAround(full: BoardFull, all: Shifted[] = []): BoardFull {
  const next = shifted(full, all);
  const goes = ({ id }: { id: Id }) => next.layout.places[id] !== full.layout.places[id];
  if (next === full || all.every(goes)) return next;
  const tiles = tilesOf(next).filter(({ variant }) => isShown(variant, false));
  const left = tiles.filter((one) => !goes(one));
  return tiles.some((one) => goes(one) && left.some((other) => meets(one, other))) ? full : next;
}

/** The very same board when none of its pictures gets another state. */
function withRequest(full: BoardFull, id: Id, turn: (request: Request) => Request): BoardFull {
  const request = full.requests.find((one) => one.id === id);
  const next = request && turn(request);
  if (!next || next.shots.every(({ state }, n) => state === request.shots[n]!.state)) return full;
  return { ...full, requests: full.requests.map((one) => (one === request ? next : one)) };
}

function withItem(full: BoardFull, id: Id, fix: (item: Item) => Item): BoardFull {
  const item = itemOf(full, id);
  const next = item && fix(item);
  return next === item ? full : { ...full, items: full.items.map((one) => (one === item ? next! : one)) };
}

function without(item: Item, gone: Variant[]): Item {
  const left = item.variants.filter(({ id }) => !gone.some((one) => one.id === id));
  return left.length === item.variants.length ? item : { ...item, variants: left };
}

/** With either item gone a picture stays where it is. One that somebody judged anew since then stays as that person left it, in the item where it is. */
function put(full: BoardFull, { id, before, after, numbers }: Placed): BoardFull {
  const [from, to] = [itemOf(full, before.itemId), itemOf(full, after.itemId)];
  const variant = pictureOf(from, id);
  if (!variant || !to || variant.state !== before.state) return full;
  const isSettled = (other: Id) => [from, to].some((item) => pictureOf(item, other)?.state === 'picked');
  const others = numbers.flatMap((one): [Id, Mark][] => (isSettled(one.id) ? [[one.id, { state: 'picked', slot: one.after }]] : []));
  const marks = new Map<Id, Mark>([[id, after], ...others]);
  if (from === to) return withItem(full, to.id, (item) => marked(item, marks));
  const rest = withItem(full, before.itemId, (item) => marked(without(item, [variant]), marks));
  // After a conflict in Git a picture may stand in both rows. The one it is given to keeps its own.
  if (pictureOf(to, id)) return rest;
  const freed: Variant = { ...variant, state: 'new', slot: null };
  return withItem(rest, to.id, (item) => marked({ ...item, variants: item.variants.toSpliced(after.at, 0, freed) }, marks));
}

/** `slot` is a wish: when a picture without a mark has this number by now, the lowest free one takes its place. */
type Mark = Pick<Variant, 'state' | 'slot'>;
function marked(item: Item, marks: Map<Id, Mark>): Item {
  const taken = new Set(item.variants.flatMap(({ id, slot }) => (marks.has(id) ? [] : slot ?? [])));
  const variants = settleSlots(item.variants.map((one) => {
    const { state, slot } = marks.get(one.id) ?? one;
    if (state === one.state && (slot === null || slot === one.slot)) return one;
    return { ...one, state, slot: slot !== null && taken.has(slot) ? null : slot };
  }));
  return variants.every((one, i) => one === item.variants[i]) ? item : { ...item, variants };
}

/** The same items in the order of their ranks. */
function arrange(full: BoardFull, items: Item[]): BoardFull {
  const rows = items.toSorted(byRank);
  return rows.length === full.items.length && rows.every((item, i) => item === full.items[i]) ? full : { ...full, items: rows };
}

/** Adds finished pictures to items (not undoable). Unknown items are skipped, and pictures that are on the board already, wherever they were put since. */
export function addVariants(full: BoardFull, added: { itemId: Id; variant: Variant }[]): BoardFull {
  let next = full;
  for (const { itemId, variant } of added) {
    if (!next.items.some((item) => pictureOf(item, variant.id))) next = withItem(next, itemId, (item) => ({ ...item, variants: [...item.variants, variant] }));
  }
  return next;
}
