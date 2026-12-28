/** Made-up boards for the tests. */
import { DEFAULT_EXPORT, DEFAULT_TEMPLATE } from '../../src/core/defaults.ts';
import { between } from '../../src/core/rank.ts';
import { FORMAT } from '../../src/shared/types.ts';
import type { Board, BoardFull, Id, Item, Layout, Request, Shot, ShotState, StyleSet, Variant } from '../../src/shared/types.ts';

export const NOW = '2026-12-23T09:00:00.000Z';
export const LATER = '2026-12-23T10:00:00.000Z';

export function variant(id: Id, patch: Partial<Variant> = {}): Variant {
  const made: Pick<Variant, 'requestId' | 'model' | 'parent' | 'check'> = { requestId: null, model: null, parent: null, check: false };
  return { id, file: `${id}.png`, width: 400, height: 300, state: 'new', slot: null, ...made, createdAt: NOW, ...patch };
}
export const picked = (id: Id, slot = 1, patch: Partial<Variant> = {}): Variant => variant(id, { state: 'picked', slot, ...patch });

/** Without a rank of its own: `board` gives it one. */
export function item(id: Id, patch: Partial<Item> = {}): Item {
  return { format: FORMAT, id, rank: '', code: '', name: id, note: '', wanted: 1, size: null, start: 1, variants: [], ...patch };
}

/** The items from top to bottom. `places`: where pictures lie on the canvas; the others have no place yet. */
export function board(items: Item[], patch: Partial<Board> = {}, requests: Request[] = [], places: Layout['places'] = {}): BoardFull {
  const own: Board = {
    format: FORMAT, id: 'b1', name: 'Đồ chơi', styleId: null, variants: 3, mode: 'sheet', order: 'item', template: DEFAULT_TEMPLATE, export: { ...DEFAULT_EXPORT }, ...patch,
  };
  let last: string | null = null;
  const rows = items.map((one) => { last = one.rank || between(last, null); return { ...one, rank: last }; });
  const layout: Layout = { format: FORMAT, id: own.id, places };
  return { slug: 'do-choi', board: own, items: rows, requests, layout, problems: [], unreadable: [], elsewhere: [], missing: [] };
}

export function shot(file: string, items: Id[], state: ShotState, patch: Partial<Shot> = {}): Shot {
  const plain: Pick<Shot, 'prompt' | 'from' | 'also' | 'named' | 'wish' | 'fill' | 'area' | 'extra' | 'reason'> =
    { prompt: 'p', from: null, also: [], named: [], wish: '', fill: {}, area: null, extra: false, reason: null };
  return { file: `${file}.png`, items, columns: items.length, rows: 1, width: 1024, height: 1024, ...plain, state, ...patch };
}

export function request(id: Id, shots: Shot[]): Request { return { format: FORMAT, id, mode: 'sheet', styleId: null, createdAt: NOW, shots }; }

export function style(patch: Partial<StyleSet> = {}): StyleSet {
  return { format: FORMAT, id: 'mem', name: 'Mềm', rules: 'Soft painting, light from the left.', refs: ['a.png', 'b.png'], ...patch };
}

export const names = (full: BoardFull): string[] => full.items.map(({ name }) => name);

/** A small generator with a fixed start, so a failure comes again. `random(n)`: 0 to n - 1. */
export function chance(seed: number): (below: number) => number {
  let last = seed;
  return (below) => { last = (last * 48271) % 2147483647; return last % below; };
}
