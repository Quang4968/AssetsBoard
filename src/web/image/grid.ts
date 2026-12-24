/** Finds the cells of a sheet: the lines between them go where the picture is emptiest near the even split. */
import type { Piece, PieceMap } from './pieces.ts';
import type { Box } from './pixels.ts';

/** How far a line may move away from the even split, in cells. */
const REACH = 0.35;
/** What a place that far away costs: as much as an item covering this share of the line. */
const FAR = 0.5;
/** A gap this wide, in cells, is one between items. A narrower one may be inside an item, a pair of shoes: it costs up to TIGHT. */
const ROOMY = 0.12;
const TIGHT = 0.2;

export interface Grid {
  /** Left to right, then top to bottom. */
  cells: Box[];
  /** Index of the cell a piece belongs to: the one its centre of mass is in. */
  cellOf(piece: Piece): number;
}

interface Line { at: number; cost: number }

/** `crossing[n]`: pixels that hang together from n - 1 to n. `side`: length of a cell along the line. */
function emptiest(crossing: Int32Array, even: number, cell: number, side: number): Line {
  const gaps = gapWidths(crossing);
  let best = { at: Math.round(even), cost: Infinity };
  for (let at = Math.ceil(even - REACH * cell); at <= even + REACH * cell; at++) {
    const tight = 1 - Math.min(1, gaps[at]! / (ROOMY * cell));
    const cost = crossing[at]! / side + TIGHT * tight + FAR * ((at - even) / (REACH * cell)) ** 2;
    if (cost < best.cost) best = { at, cost };
  }
  return best;
}

/** For every place the width of the empty gap around it, 0 where something crosses. */
function gapWidths(crossing: Int32Array): Int32Array {
  const widths = new Int32Array(crossing.length);
  for (let start = 0, at = 0; at <= crossing.length; at++) {
    if (at < crossing.length && !crossing[at]) continue;
    widths.fill(at - start, start, at);
    start = at + 1;
  }
  return widths;
}

export function findGrid({ picture: { width, height }, labels, pieces }: PieceMap, columns: number, rows: number, used: number): Grid {
  const [cellWidth, cellHeight] = [width / columns, height / rows];
  const down = new Int32Array(height + 1);
  for (let i = width; i < labels.length; i++) if (labels[i] && labels[i] === labels[i - width]) down[Math.floor(i / width)]!++;
  const tops = [0];
  for (let r = 1; r < rows; r++) tops.push(emptiest(down, r * cellHeight, cellHeight, cellWidth).at);
  const rowOf = ({ y }: Piece) => tops.findLastIndex((top) => top <= y);

  // Each row has its own lines between the columns, drawn through its own items only.
  const across = tops.map(() => new Int32Array(width + 1));
  const lineOf: Int32Array[] = [];
  for (const piece of pieces) lineOf[piece.label] = across[rowOf(piece)]!;
  for (let i = 1; i < labels.length; i++) if (labels[i] && labels[i] === labels[i - 1] && i % width) lineOf[labels[i]!]![i % width]!++;

  const edges = across.map((crossing, r) => {
    const line = (n: number) => emptiest(crossing, n * cellWidth, cellWidth, cellHeight);
    const lines = (count: number, first: number) => Array.from({ length: count }, (_, n) => line(first + n));
    const cost = (list: Line[]) => list.reduce((sum, line) => sum + line.cost, 0) / list.length;
    const between = lines(columns - 1, 1);
    // A last row with fewer items is often drawn in the middle: its items then stand on the lines instead of between them.
    const items = used - r * columns;
    const middle = items > 0 && items < columns && (columns - items) % 2 ? lines(items + 1, (columns - items) / 2) : null;
    return middle && cost(middle) < cost(between) ? middle.map((line) => line.at) : [0, ...between.map((line) => line.at), width];
  });
  const cells = edges.flatMap((list, r) => Array.from({ length: columns }, (_, c): Box => (
    { left: list[c] ?? list.at(-1)!, right: list[c + 1] ?? width, top: tops[r]!, bottom: tops[r + 1] ?? height })));
  return {
    cells,
    cellOf(piece) {
      const r = rowOf(piece);
      const c = edges[r]!.findLastIndex((edge) => edge <= piece.x);
      return r * columns + (c < 0 || c === edges[r]!.length - 1 ? columns - 1 : c);
    },
  };
}
