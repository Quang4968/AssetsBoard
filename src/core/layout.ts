/** How the items of a request are spread over pictures. */
import { SHEET_ITEMS } from '../shared/types.ts';

export interface Layout { columns: number; rows: number; width: number; height: number }

/** About the longest side in px an item gets on a sheet (measured 428 to 483). One that must be larger is drawn on a picture of its own. */
export const CELL_SIDE = 440;

/** For 1, 2, 3... items. Five leave the last cell empty. */
const LAYOUTS: Layout[] = [
  { columns: 1, rows: 1, width: 1024, height: 1024 },
  { columns: 2, rows: 1, width: 1536, height: 1024 },
  { columns: 3, rows: 1, width: 1536, height: 1024 },
  { columns: 2, rows: 2, width: 1024, height: 1024 },
  { columns: 3, rows: 2, width: 1536, height: 1024 },
  { columns: 3, rows: 2, width: 1536, height: 1024 },
];

export function layoutOf(items: number): Layout { return LAYOUTS[Math.min(Math.max(items, 1), LAYOUTS.length) - 1]; }

/** Neighbours stay together and the sheets are as even as possible: 7 items make 4 and 3. */
export function sheets<T>(items: T[]): T[][] {
  const count = Math.ceil(items.length / SHEET_ITEMS);
  return Array.from({ length: count }, (_, n) => items.slice(Math.ceil((n * items.length) / count), Math.ceil(((n + 1) * items.length) / count)));
}
