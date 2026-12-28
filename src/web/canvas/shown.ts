/** What lies on the canvas now, as the frames have to know it. */
import { isShown } from '../../core/board.ts';
import { same } from '../../core/merge.ts';
import { TILE, tilesOf, type Tile } from '../../core/places.ts';
import type { BoardFull, Missing, VariantState } from '../../shared/types.ts';

export interface Shown {
  tile: Tile;
  /** It stands at the left of the pictures of its item and carries the name. */
  isFirst: boolean;
  /** Its number among all that are shown, from 1. */
  n: number;
  of: number;
  /** Pictures of its request that asking again would bring: failed, or waited for while nobody draws them. */
  open: number;
  /** Its file is not there, as the server says. */
  lost: Missing | null;
}

export type TileState = VariantState | 'waiting' | 'failed';
export const stateOf = ({ variant, coming }: Tile): TileState => variant?.state ?? (coming?.failed ? 'failed' : 'waiting');

/** Item by item, version by version. `areAll`: also the ones that were turned down. `drawing`: files of the shots that ChatGPT is at work on. */
export function shownOf(full: BoardFull | null, areAll: boolean, drawing: readonly string[] = []): Shown[] {
  const list = full ? tilesOf(full).filter(({ variant }) => isShown(variant, areAll)) : [];
  const heads = new Set([...Map.groupBy(list, ({ item }) => item).values()].map(headOf));
  const awaited = Map.groupBy(list.flatMap(({ coming }) => (coming && (coming.failed || !drawing.includes(coming.shot.file)) ? coming.request.id : [])), (id) => id);
  const missing = new Map(full?.missing.map((one) => [one.file, one]));
  return list.map((tile, n) => ({
    tile, isFirst: heads.has(tile), n: n + 1, of: list.length, open: tile.coming ? awaited.get(tile.coming.request.id)?.length ?? 0 : 0,
    lost: missing.get(tile.variant?.file ?? '') ?? null,
  }));
}

/** The first version, or what stands to the left of it in its line: pictures do not always come in the order of their places. */
function headOf(tiles: Tile[]): Tile {
  const isBefore = (one: Tile, head: Tile) => one.x < head.x && head.x - one.x < 1.5 * TILE && Math.abs(one.y + one.h / 2 - head.y - head.h / 2) < TILE / 2;
  return tiles.toSorted((a, b) => b.x - a.x).reduce((head, one) => (isBefore(one, head) ? one : head), tiles[0]!);
}

/** Whether a frame has nothing new to say. Items and pictures that did not change are the same objects as before. */
export function saysTheSame(a: Shown, b: Shown): boolean {
  const [one, two] = [a.tile, b.tile];
  return one.item === two.item && one.variant === two.variant && one.version === two.version && one.w === two.w && one.h === two.h
    && one.coming?.shot === two.coming?.shot && one.coming?.elsewhere === two.coming?.elsewhere
    && a.isFirst === b.isFirst && a.n === b.n && a.of === b.of && a.open === b.open && same(a.lost, b.lost);
}
