/** Every change a person can make to a board and undo. Pure functions, nothing is changed in place. */
import { FORMAT } from '../shared/types.ts';
import type { Board, BoardFull, Id, Item, Request, Spot, StyleSet, TableRow, Variant, VariantState } from '../shared/types.ts';
import { DEFAULT_EXPORT, DEFAULT_TEMPLATE, DEFAULT_VARIANTS, LIMITS, within } from './defaults.ts';
import { newId } from './ids.ts';
import { byRank, ranksAfter, ranksBetween } from './rank.ts';
import { cancel, reopen } from './request.ts';
import { settleSlots } from './slots.ts';
import { picks } from './status.ts';

export { called, counts, isDone, isShown, picks, statusOf, visible, type ItemStatus } from './status.ts';

export function newBoard(name: string, styleId: Id | null): Board {
  return {
    format: FORMAT, id: newId(), name: name.trim() || 'Board chưa đặt tên', styleId, variants: DEFAULT_VARIANTS, mode: 'sheet',
    template: DEFAULT_TEMPLATE, export: { ...DEFAULT_EXPORT },
  };
}

/** `rank`: its place on the board, see rank.ts. */
export function newItem(row: TableRow, rank: string): Item {
  const { code = '', name = '', note = '', wanted = 1, size = null, start = 1 } = tidy(row);
  return { format: FORMAT, id: newId(), rank, code: code.trim(), name: name.trim(), note: note.trim(), wanted, size, start, variants: [] };
}

export function newStyle(id: Id, name: string): StyleSet {
  return { format: FORMAT, id, name: name.trim() || 'Bộ phong cách chưa đặt tên', rules: '', refs: [] };
}

export type ItemPatch = Partial<Pick<Item, 'code' | 'name' | 'note' | 'wanted' | 'size' | 'start'>>;
/** Where a picture is, and as what. `at`: how many pictures of the item come before it. */
interface Place { itemId: Id; at: number; state: VariantState; slot: number | null }
interface Placed { id: Id; before: Place; after: Place }

/** One step a person can undo, plain data. It only names what the person touched, so pictures that arrive later survive an undo. */
export type Change =
  | { type: 'edit'; id: Id; before: ItemPatch; after: ItemPatch }
  | { type: 'add' | 'remove'; items: Item[] }
  /** Every rank it sets: of the row that moves, and of its new neighbours when there was no room between them. */
  | { type: 'move'; ranks: { id: Id; before: string; after: string }[] }
  /** Pictures that are settled, freed, turned down or given to another item, each followed by those whose number changes with it. */
  | { type: 'place'; pictures: Placed[] }
  /** Pictures that lie elsewhere on the canvas. */
  | { type: 'shift'; places: { id: Id; before: Spot; after: Spot }[] }
  /** Pictures a person adds to an item, and the way back. */
  | { type: 'bring' | 'take'; itemId: Id; variants: Variant[] }
  /** Pictures that were asked for, and giving up on those that have not come. */
  | { type: 'ask' | 'giveUp'; request: Id };

const itemOf = (full: BoardFull, id: Id): Item | undefined => full.items.find((item) => item.id === id);
const pictureOf = (item: Item | undefined, id: Id): Variant | undefined => item?.variants.find((variant) => variant.id === id);

// Builders: null when nothing would change.
export function edit(full: BoardFull, id: Id, patch: ItemPatch): Change | null {
  const item = itemOf(full, id);
  if (!item) return null;
  const next = tidy(patch);
  const keys = differing(item, next);
  const only = (from: ItemPatch) => Object.fromEntries(keys.map((key) => [key, from[key]])) as ItemPatch;
  return keys.length ? { type: 'edit', id, before: only(item), after: only(next) } : null;
}

const differing = (item: Item, patch: ItemPatch) => (Object.keys(patch) as (keyof ItemPatch)[]).filter((key) => patch[key] !== item[key]);

/** Numbers inside the limits of the files; what is no value at all is left out. */
function tidy(patch: ItemPatch): ItemPatch {
  const next: ItemPatch = {};
  for (const key of ['code', 'name', 'note'] as const) if (typeof patch[key] === 'string') next[key] = patch[key];
  for (const key of ['wanted', 'size', 'start'] as const) if (Number.isFinite(patch[key])) next[key] = within(patch[key]!, LIMITS[key]);
  if (patch.size === null) next.size = null;
  return next;
}

export function add(full: BoardFull, rows: TableRow[]): Change | null {
  const ranks = ranksAfter(full.items.at(-1)?.rank ?? null, rows.length);
  return rows.length ? { type: 'add', items: rows.map((row, i) => newItem(row, ranks[i]!)) } : null;
}

export function remove(full: BoardFull, ids: Id[]): Change | null {
  const gone = full.items.filter((item) => ids.includes(item.id));
  return gone.length ? { type: 'remove', items: gone } : null;
}

/** `toIndex`: the row the item is on afterwards. */
export function move(full: BoardFull, id: Id, toIndex: number): Change | null {
  const from = full.items.findIndex((item) => item.id === id);
  const others = full.items.filter((item) => item.id !== id);
  const row = Math.min(Math.max(toIndex, 0), others.length);
  if (from < 0 || row === from) return null;
  const above = others[row - 1]?.rank ?? null;
  // Two people may have added rows with one and the same rank. Those that share it with the row above get another, to make room.
  let end = row;
  while (above !== null && others[end]?.rank === above) end++;
  const ranks = ranksBetween(above, others[end]?.rank ?? null, end - row + 1);
  return { type: 'move', ranks: [full.items[from]!, ...others.slice(row, end)].map((item, i) => ({ id: item.id, before: item.rank, after: ranks[i]! })) };
}

/**
 * Settles on these pictures, or frees them when they all are settled. A picture gets the lowest number that is free. An item that needs
 * one picture lets go of the one it had, so the new one takes its number; of several of its pictures the last one named is settled on.
 */
export function pick(full: BoardFull, pictures: Id[]): Change | null { return judge(full, pictures, 'picked'); }
/** Turns these pictures down, or takes them back when they all are. */
export function reject(full: BoardFull, pictures: Id[]): Change | null { return judge(full, pictures, 'rejected'); }

const find = ({ items }: BoardFull, id: Id): [Item, Variant] | null => {
  for (const item of items) { const variant = pictureOf(item, id); if (variant) return [item, variant]; }
  return null;
};

function judge(full: BoardFull, ids: Id[], wish: VariantState): Change | null {
  const known = ids.flatMap((id) => { const found = find(full, id); return found ? [found] : []; });
  const open = known.filter(([, { state }]) => state !== wish);
  const to = open.length ? wish : 'new';
  const isOnlyOne = ({ wanted }: Item) => to === 'picked' && wanted === 1;
  const marked = new Map((open.length ? open : known).map(([item, variant]) => [isOnlyOne(item) ? item : variant, variant.id]));
  const steps = inTurn(full);
  const mark = (id: Id, state: VariantState) => steps.add((now) => {
    const [item, variant] = find(now, id)!;
    return place(item, variant, { ...placeOf(item, variant), state, slot: null });
  });
  for (const id of marked.values()) {
    const [item] = find(steps.now(), id)!;
    if (isOnlyOne(item)) for (const old of picks(item)) mark(old.id, 'new');
    mark(id, to);
  }
  return steps.whole();
}

/** Gives pictures to another item, as ones that nobody has judged yet. */
export function carry(full: BoardFull, ids: Id[], toItemId: Id): Change | null {
  const steps = inTurn(full);
  for (const id of ids) steps.add((now) => {
    const [[from, variant], to] = [find(now, id) ?? [], itemOf(now, toItemId)];
    return !from || !variant || !to || from === to ? null : place(from, variant, { itemId: toItemId, at: to.variants.length, state: 'new', slot: null });
  });
  return steps.whole();
}

/** Several of them as one step: each is worked out on the board as the ones before it leave it. */
function inTurn(full: BoardFull) {
  let now = full;
  const pictures: Placed[] = [];
  return {
    now: () => now,
    add(build: (now: BoardFull) => Extract<Change, { type: 'place' }> | null) {
      const step = build(now);
      if (step) { pictures.push(...step.pictures); now = apply(now, step); }
    },
    whole: (): Change | null => (pictures.length ? { type: 'place', pictures } : null),
  };
}

/** Puts pictures elsewhere on the canvas. */
export function shift({ layout }: BoardFull, to: Record<Id, Spot>): Change | null {
  const places = Object.entries(to).flatMap(([id, [x, y]]) => {
    const before = layout.places[id];
    const after: Spot = [Math.round(x), Math.round(y)];
    return before && String(before) !== String(after) ? [{ id, before, after }] : [];
  });
  return places.length ? { type: 'shift', places } : null;
}

/** Pictures a person adds. Undo takes them off the board again; their files stay, so redo brings them back. */
export function bring(full: BoardFull, itemId: Id, variants: Variant[]): Change | null {
  const fresh = variants.filter(({ id }) => !full.items.some((item) => pictureOf(item, id)));
  return itemOf(full, itemId) && fresh.length ? { type: 'bring', itemId, variants: fresh } : null;
}

/** Gives up on every picture of a request that has not come, failed or not. */
export function giveUp(full: BoardFull, request: Id): Change | null {
  const step: Change = { type: 'giveUp', request };
  return apply(full, step) === full ? null : step;
}

const placeOf = (item: Item, variant: Variant): Place =>
  ({ itemId: item.id, at: item.variants.indexOf(variant), state: variant.state, slot: variant.slot });

/**
 * The better picture is often settled first and the other one freed after it. So when a settled picture goes and no more are left
 * than the item needs, those with a number above that take the ones that are free: the file in the game is replaced either way.
 */
function place(item: Item, variant: Variant, after: Place): Extract<Change, { type: 'place' }> {
  const pictures: Placed[] = [{ id: variant.id, before: placeOf(item, variant), after }];
  const left = picks(item).filter((one) => one !== variant);
  if (variant.state === 'picked' && left.length <= item.wanted) {
    const settled = settleSlots(left.map((one) => (one.slot! > item.wanted ? { ...one, slot: null } : one)));
    for (const [i, one] of left.entries()) {
      const before = placeOf(item, one);
      if (settled[i]!.slot !== one.slot) pictures.push({ id: one.id, before, after: { ...before, slot: settled[i]!.slot } });
    }
  }
  return { type: 'place', pictures };
}

export function invert(change: Change): Change {
  switch (change.type) {
    case 'edit': return { ...change, before: change.after, after: change.before };
    case 'add': return { ...change, type: 'remove' };
    case 'remove': return { ...change, type: 'add' };
    case 'move': return { ...change, ranks: change.ranks.map(({ id, before, after }) => ({ id, before: after, after: before })) };
    // Backwards: a number is given again after it was given back.
    case 'place': return { ...change, pictures: change.pictures.map(({ id, before, after }) => ({ id, before: after, after: before })).reverse() };
    case 'shift': return { ...change, places: change.places.map(({ id, before, after }) => ({ id, before: after, after: before })) };
    case 'bring': return { ...change, type: 'take' };
    case 'take': return { ...change, type: 'bring' };
    case 'ask': return { ...change, type: 'giveUp' };
    case 'giveUp': return { ...change, type: 'ask' };
  }
}

/** Applies a change to the board as it is now. Items or variants that no longer exist are skipped. */
export function apply(full: BoardFull, change: Change): BoardFull {
  switch (change.type) {
    case 'edit': return withItem(full, change.id, (item) => (differing(item, change.after).length ? { ...item, ...change.after } : item));
    case 'place': return change.pictures.reduce(put, full);
    case 'shift': {
      const { places } = full.layout;
      // One that somebody has put elsewhere since then stays there.
      const moved = change.places.filter(({ id, before, after }) => String(places[id]) === String(before) && String(before) !== String(after));
      return moved.length ? { ...full, layout: { ...full.layout, places: { ...places, ...Object.fromEntries(moved.map(({ id, after }) => [id, after])) } } } : full;
    }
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
    case 'ask': return withRequest(full, change.request, reopen);
    case 'giveUp': return withRequest(full, change.request, cancel);
  }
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

/** With either item gone a picture stays where it is, and one that somebody judged anew since then stays as that person left it. */
function put(full: BoardFull, { id, before, after }: Placed): BoardFull {
  const variant = pictureOf(itemOf(full, before.itemId), id);
  const stays = before.itemId === after.itemId;
  if (!variant || !itemOf(full, after.itemId) || (stays && variant.state !== before.state)) return full;
  if (stays) return withItem(full, after.itemId, (item) => marked(item, id, after));
  const rest = withItem(full, before.itemId, (item) => without(item, [variant]));
  // After a conflict in Git a picture may stand in both rows. The one it is given to keeps its own.
  if (pictureOf(itemOf(rest, after.itemId), id)) return rest;
  const freed: Variant = { ...variant, state: 'new', slot: null };
  return withItem(rest, after.itemId, (item) => marked({ ...item, variants: item.variants.toSpliced(after.at, 0, freed) }, id, after));
}

/** `slot` is a wish: when another picture has this number by now, the lowest free one takes its place. */
function marked(item: Item, variantId: Id, { state, slot }: Pick<Place, 'state' | 'slot'>): Item {
  const variant = pictureOf(item, variantId)!;
  if (variant.state === state && (slot === null || slot === variant.slot)) return item;
  const free = !item.variants.some((one) => one !== variant && one.slot === slot);
  return { ...item, variants: settleSlots(item.variants.map((one) => (one === variant ? { ...one, state, slot: free ? slot : null } : one))) };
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
