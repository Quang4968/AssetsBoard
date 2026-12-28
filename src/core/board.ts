/** Every change a person can make to a board, as a step that can be undone. What a step does is in change.ts. */
import { FORMAT } from '../shared/types.ts';
import type { Board, BoardFull, Id, Item, Spot, StyleSet, TableRow, Variant, VariantState } from '../shared/types.ts';
import { apply, differing, itemOf, pictureOf, type Change, type ItemPatch, type Place, type Placed } from './change.ts';
import { DEFAULT_EXPORT, DEFAULT_TEMPLATE, DEFAULT_VARIANTS, LIMITS, within } from './defaults.ts';
import { newId } from './ids.ts';
import { ranksAfter, ranksBetween } from './rank.ts';
import { settleSlots } from './slots.ts';
import { picks } from './status.ts';

export { addVariants, apply, invert, type Change, type ItemPatch } from './change.ts';
export { called, counts, isDone, isDoubtful, isShown, picks, statusOf, visible, type ItemStatus } from './status.ts';

export function newBoard(name: string, styleId: Id | null): Board {
  return {
    format: FORMAT, id: newId(), name: name.trim() || 'Board chưa đặt tên', styleId, variants: DEFAULT_VARIANTS, mode: 'sheet', order: 'item',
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

// Builders: null when nothing would change.
export function edit(full: BoardFull, id: Id, patch: ItemPatch): Change | null {
  const item = itemOf(full, id);
  if (!item) return null;
  const next = tidy(patch);
  const keys = differing(item, next);
  const only = (from: ItemPatch) => Object.fromEntries(keys.map((key) => [key, from[key]])) as ItemPatch;
  return keys.length ? { type: 'edit', id, before: only(item), after: only(next) } : null;
}

/** What each of these items looks like, all as one step. */
export function describe(full: BoardFull, notes: { id: Id; note: string }[]): Change | null {
  const steps = notes.flatMap(({ id, note }) => edit(full, id, { note }) ?? []);
  return steps.length ? { type: 'all', steps } : null;
}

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

/**
 * A version that a person made out of a picture goes to the same item. `instead`: where that picture is settled, the new one is settled in its
 * place, under its number.
 */
export function bringVersion(full: BoardFull, from: Id, variant: Variant, instead: boolean): Change | null {
  const [item, old] = find(full, from) ?? [];
  const step = item && bring(full, item.id, [variant]);
  if (!step || !instead || old?.state !== 'picked') return step ?? null;
  const [was, will] = [placeOf(item, old), { itemId: item.id, at: item.variants.length, state: 'new', slot: null } as const];
  const pictures: Placed[] = [
    { id: old.id, before: was, after: { ...was, state: 'new', slot: null }, numbers: [] },
    { id: variant.id, before: will, after: { ...will, state: 'picked', slot: old.slot }, numbers: [] },
  ];
  return { type: 'all', steps: [step, { type: 'place', pictures }] };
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
  const left = picks(item).filter((one) => one !== variant);
  const moves = variant.state === 'picked' && left.length <= item.wanted;
  const settled = settleSlots(left.map((one) => (moves && one.slot! > item.wanted ? { ...one, slot: null } : one)));
  const numbers = left.flatMap(({ id, slot }, i) => (settled[i]!.slot === slot ? [] : [{ id, before: slot, after: settled[i]!.slot }]));
  return { type: 'place', pictures: [{ id: variant.id, before: placeOf(item, variant), after, numbers }] };
}
