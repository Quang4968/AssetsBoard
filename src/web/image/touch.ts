/** Takes items apart that touch: cuts along the emptiest way near the lines of a cell. */
import type { Grid } from './grid.ts';
import type { Piece, PieceMap } from './pieces.ts';
import { measure } from './pieces.ts';
import type { Box } from './pixels.ts';

/** How far a cut may stray from the line, in cells. */
const STRAY = 0.3;
/** A part is an item of its own when it covers this share of the cell and reaches this far into it. Less is one item that leans over. */
const LEAST_MASS = 0.03;
const LEAST_REACH = 0.35;
/** Two pixels whose colours differ by OUTLINE or more have an outline between them. Cutting there costs EASY of what it costs elsewhere. */
const OUTLINE = 36;
const EASY = 0.1;
/** Price of one step sideways, and of every pixel away from the line: small, so a cut bends for a reason only. A solid pixel costs 255. */
const SIDEWAYS = 1;
const AWAY = 0.3;

/** Gives every cell that should hold an item but has none its part of the piece that spreads over it. Changes `map`. True when something was cut. */
export function separate(map: PieceMap, grid: Grid, used: number): boolean {
  let done = false;
  const hopeless = new Set<number>();
  for (;;) {
    const filled = new Set(map.pieces.map(grid.cellOf));
    const empty = grid.cells.findIndex((_, n) => n < used && !filled.has(n) && !hopeless.has(n));
    if (empty < 0) return done;
    if (carve(map, grid.cells[empty]!)) { done = true; hopeless.clear(); } else hopeless.add(empty);
  }
}

function carve(map: PieceMap, cell: Box): boolean {
  const { picture: { data, width, height }, labels } = map;
  const [cellWidth, cellHeight] = [cell.right - cell.left, cell.bottom - cell.top];
  const piece = widest(map, cell);
  if (!piece) return false;
  /** How strongly a pixel hangs on the one `back` before it: 1 to the left, `width` above. */
  const bond = (x: number, y: number, back: number) => {
    const i = y * width + x;
    if (x < 0 || x >= width || (x === 0 && back === 1) || labels[i] !== piece.label || labels[i - back] !== piece.label) return 0;
    const [a, b] = [i * 4, (i - back) * 4];
    const step = Math.max(Math.abs(data[a]! - data[b]!), Math.abs(data[a + 1]! - data[b + 1]!), Math.abs(data[a + 2]! - data[b + 2]!));
    return Math.min(data[a + 3]!, data[b + 3]!) * Math.max(EASY, 1 - ((1 - EASY) * step) / OUTLINE);
  };

  // One cut for every side the piece reaches over. It tells for a row (or a column) where the far side begins.
  const [strayX, strayY] = [Math.round(STRAY * cellWidth), Math.round(STRAY * cellHeight)];
  const [top, bottom] = [Math.max(0, cell.top - strayY), Math.min(height, cell.bottom + strayY)];
  const [left, right] = [Math.max(0, cell.left - strayX), Math.min(width, cell.right + strayX)];
  const upright = (line: number) => {
    const from = line - strayX;
    const way = emptiestWay((n, b) => bond(from + b, top + n, 1), (n, b) => bond(from + b, top + n, width), bottom - top, 2 * strayX);
    return (y: number) => from + way[Math.min(Math.max(y - top, 0), way.length - 1)]!;
  };
  const level = (line: number) => {
    const from = line - strayY;
    const way = emptiestWay((n, b) => bond(left + n, from + b, width), (n, b) => bond(left + n, from + b, 1), right - left, 2 * strayY);
    return (x: number) => from + way[Math.min(Math.max(x - left, 0), way.length - 1)]!;
  };
  const over = { left: piece.left < cell.left, right: piece.right > cell.right, top: piece.top < cell.top, bottom: piece.bottom > cell.bottom };
  const [firstX, endX] = [over.left ? upright(cell.left) : () => 0, over.right ? upright(cell.right) : () => width];
  const [firstY, endY] = [over.top ? level(cell.top) : () => 0, over.bottom ? level(cell.bottom) : () => height];

  const mine: number[] = [];
  const part = { mass: 0, left: width, top: height, right: 0, bottom: 0 };
  for (let y = piece.top; y < piece.bottom; y++) {
    for (let x = piece.left; x < piece.right; x++) {
      const i = y * width + x;
      if (labels[i] !== piece.label || x < firstX(y) || x >= endX(y) || y < firstY(x) || y >= endY(x)) continue;
      mine.push(i);
      part.mass += data[i * 4 + 3]! / 255;
      part.left = Math.min(part.left, x); part.right = Math.max(part.right, x + 1); part.top = Math.min(part.top, y); part.bottom = y + 1;
    }
  }
  const least = Math.max(1, LEAST_MASS * cellWidth * cellHeight);
  if (part.mass < least || piece.mass - part.mass < least) return false;
  const reach = Math.min(
    over.left ? (part.right - cell.left) / cellWidth : 1, over.right ? (cell.right - part.left) / cellWidth : 1,
    over.top ? (part.bottom - cell.top) / cellHeight : 1, over.bottom ? (cell.bottom - part.top) / cellHeight : 1,
  );
  if (reach < LEAST_REACH) return false;

  const next = map.pieces.reduce((most, { label }) => Math.max(most, label), 0) + 1;
  for (const i of mine) labels[i] = next;
  map.pieces = measure(map.picture, labels);
  return true;
}

/** The piece that covers most of a cell. */
function widest({ picture: { width }, labels, pieces }: PieceMap, cell: Box): Piece | undefined {
  const area = new Map<number, number>();
  for (let y = cell.top; y < cell.bottom; y++) {
    for (let i = y * width + cell.left; i < y * width + cell.right; i++) if (labels[i]) area.set(labels[i]!, (area.get(labels[i]!) ?? 0) + 1);
  }
  let most: Piece | undefined;
  for (const piece of pieces) if ((area.get(piece.label) ?? 0) > (most ? area.get(most.label)! : 0)) most = piece;
  return most;
}

type Price = (n: number, b: number) => number;

/**
 * The cheapest way along a line. Step n of the way runs at place b, between pixel b - 1 and pixel b across the line.
 * `ahead(n, b)`: price of cutting there. `beside(n, b)`: price of cutting pixel b off from step n - 1 when the way moves sideways over it.
 * Returns the place for every step.
 */
function emptiestWay(ahead: Price, beside: Price, length: number, breadth: number): Int32Array {
  const places = breadth + 1;
  const came = new Int32Array(length * places);
  let cost = new Float64Array(places);
  for (let n = 0; n < length; n++) {
    const next = cost.slice();
    const from = came.subarray(n * places, (n + 1) * places);
    const move = (b: number, other: number, price: number) => { if (next[other]! + price < next[b]!) { next[b] = next[other]! + price; from[b] = from[other]!; } };
    for (let b = 0; b < places; b++) from[b] = b;
    for (let b = 1; b < places; b++) move(b, b - 1, SIDEWAYS + (n ? beside(n, b - 1) : 0));
    for (let b = places - 2; b >= 0; b--) move(b, b + 1, SIDEWAYS + (n ? beside(n, b) : 0));
    for (let b = 0; b < places; b++) next[b]! += ahead(n, b) + AWAY * Math.abs(b - breadth / 2);
    cost = next;
  }
  const way = new Int32Array(length);
  let b = cost.indexOf(Math.min(...cost));
  for (let n = length - 1; n >= 0; n--) { way[n] = b; b = came[n * places + b]!; }
  return way;
}
