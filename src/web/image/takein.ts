/** Takes a finished picture apart: one trimmed picture per cell of the sheet. */
import { removePlain } from './background.ts';
import type { Grid } from './grid.ts';
import { findGrid } from './grid.ts';
import type { Piece, PieceMap } from './pieces.ts';
import { findPieces } from './pieces.ts';
import type { Box, Pixels } from './pixels.ts';
import { crop, hasTransparency, join, withAir } from './pixels.ts';
import { separate } from './touch.ts';

/** Why someone should look at the result. */
export type Doubt = 'not transparent' | 'other count' | 'unused cell' | 'touching' | 'at border';

export interface Apart {
  /** One entry per cell, null where nothing was found. */
  cuts: (Pixels | null)[];
  transparent: boolean;
  doubts: Doubt[];
}

/** `used`: how many cells, from the first on, should hold an item. */
export function takeApart(picture: Pixels, columns: number, rows: number, used: number): Apart {
  const count = columns * rows;
  const doubts = new Set<Doubt>();
  const transparent = hasTransparency(picture);
  if (!transparent) doubts.add('not transparent');
  const clear = transparent ? picture : removePlain(picture);
  // Nothing tells the items from the background: hand the picture over as it is.
  if (!clear) return { cuts: Array.from({ length: count }, (_, n) => (n ? null : picture)), transparent, doubts: [...doubts] };

  // Dirt is a few pixels, whatever the size of the picture; on a small sheet a few pixels can be part of an item.
  const speck = Math.max(4, Math.min(48, (picture.width * picture.height * 0.0005) / count));
  const map = findPieces(clear, speck);
  const grid = findGrid(map, columns, rows, used);
  if (separate(map, grid, used)) doubts.add('touching');
  const cuts = grid.cells.map((_, n) => gather(map, grid, n));

  if (cuts.filter(Boolean).length !== used) doubts.add('other count');
  if (cuts.some((cut, n) => cut && n >= used)) doubts.add('unused cell');
  if (map.pieces.some((piece) => reachesFar(piece, grid, picture.width / columns, picture.height / rows))) doubts.add('touching');
  if (map.pieces.some((piece) => piece.atBorder)) doubts.add('at border');
  return { cuts, transparent, doubts: [...doubts] };
}

/** All pieces of one cell on a picture of their own. A neighbour that leans into the same box stays out. */
function gather({ picture, labels, pieces }: PieceMap, grid: Grid, cell: number): Pixels | null {
  const mine = pieces.filter((piece) => grid.cellOf(piece) === cell);
  if (!mine.length) return null;
  const names = new Set(mine.map((piece) => piece.label));
  return crop(picture, withAir(mine.reduce<Box>(join, mine[0]!)), (pixel) => names.has(labels[pixel]!));
}

/** Deeper than a third into the next cell: more likely two items grown together than one that leans over. */
function reachesFar(piece: Piece, grid: Grid, cellWidth: number, cellHeight: number): boolean {
  const cell = grid.cells[grid.cellOf(piece)]!;
  const sideways = Math.max(cell.left - piece.left, piece.right - cell.right);
  const upwards = Math.max(cell.top - piece.top, piece.bottom - cell.bottom);
  return sideways > cellWidth / 3 || upwards > cellHeight / 3;
}
