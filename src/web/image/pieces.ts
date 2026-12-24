/** Finds what hangs together in a picture and remembers which pixel belongs to which piece. */
import type { Box, Pixels } from './pixels.ts';
import { HAZE } from './pixels.ts';

/** Alpha from here on holds two parts of an item together. Anything fainter (soft edge, shadow, glow) joins the piece it reaches first. */
const SOLID = 32;

export interface Piece extends Box {
  /** Its number in PieceMap.labels. */
  label: number;
  /** Its area in pixels, a see-through pixel counts less. */
  mass: number;
  /** Centre of mass. */
  x: number;
  y: number;
  /** It stands on the border of the picture. */
  atBorder: boolean;
}

export interface PieceMap {
  picture: Pixels;
  /** One number per pixel: the piece it belongs to, 0 for none. */
  labels: Int32Array;
  pieces: Piece[];
}

/** `speck`: pieces with less mass than this are dirt and left out. */
export function findPieces(picture: Pixels, speck: number): PieceMap {
  const { data, width, height } = picture;
  const solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) solid[i] = data[i * 4 + 3]! >= SOLID ? 1 : 0;
  const { labels, count } = connect(solid, width, height);
  const mass = new Float64Array(count + 1);
  for (let i = 0; i < labels.length; i++) mass[labels[i]!]! += data[i * 4 + 3]! / 255;
  let kept = 0;
  const names = mass.map((m, n) => (n && m >= speck ? ++kept : 0));
  for (let i = 0; i < labels.length; i++) labels[i] = names[labels[i]!]!;
  addFaint(picture, labels);
  return { picture, labels, pieces: measure(picture, labels) };
}

/** Numbers what hangs together in `mask`, corners included, from 1 in reading order. */
function connect(mask: Uint8Array, width: number, height: number): { labels: Int32Array; count: number } {
  const labels = new Int32Array(mask.length);
  const parent = [0];
  const root = (n: number) => { while (parent[n] !== n) n = parent[n] = parent[parent[n]!]!; return n; };
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (!mask[i]) continue;
      const above = y ? labels[i - width]! : 0;
      if (above) { labels[i] = above; continue; }
      const left = (x ? labels[i - 1]! : 0) || (x && y ? labels[i - width - 1]! : 0);
      const right = y && x < width - 1 ? labels[i - width + 1]! : 0;
      labels[i] = left || right || parent.push(parent.length) - 1;
      if (left && right) { const [a, b] = [root(left), root(right)]; parent[Math.max(a, b)] = Math.min(a, b); }
    }
  }
  let count = 0;
  const names = new Int32Array(parent.length);
  for (let n = 1; n < parent.length; n++) names[n] = parent[n] === n ? ++count : names[root(n)]!;
  for (let i = 0; i < labels.length; i++) labels[i] = names[labels[i]!]!;
  return { labels, count };
}

/** Gives faint pixels to the pieces they are connected to, ring by ring, so that two neighbours share the space between them. */
function addFaint({ data, width }: Pixels, labels: Int32Array): void {
  const queue: number[] = [];
  const spread = (i: number, x: number) => {
    for (let row = i - width; row <= i + width; row += width) {
      for (let dx = x ? -1 : 0; dx <= (x < width - 1 ? 1 : 0); dx++) {
        const next = row + dx;
        if (labels[next] !== 0 || data[next * 4 + 3]! <= HAZE) continue;
        labels[next] = labels[i]!;
        queue.push(next);
      }
    }
  };
  for (let i = 0, x = 0; i < labels.length; i++, x = x === width - 1 ? 0 : x + 1) if (labels[i] && data[i * 4 + 3]! >= SOLID) spread(i, x);
  for (let n = 0; n < queue.length; n++) spread(queue[n]!, queue[n]! % width);
}

/** Size, place and centre of every piece that `labels` names. */
export function measure({ data, width, height }: Pixels, labels: Int32Array): Piece[] {
  const pieces: Piece[] = [];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const label = labels[i]!;
      if (!label) continue;
      const alpha = data[i * 4 + 3]! / 255;
      const piece = (pieces[label] ??= { label, mass: 0, x: 0, y: 0, left: x, top: y, right: x, bottom: y, atBorder: false });
      piece.mass += alpha;
      piece.x += x * alpha;
      piece.y += y * alpha;
      if (x < piece.left) piece.left = x;
      if (x >= piece.right) piece.right = x + 1;
      piece.bottom = y + 1;
      if (alpha * 255 >= SOLID && (x === 0 || y === 0 || x === width - 1 || y === height - 1)) piece.atBorder = true;
    }
  }
  const found = pieces.filter(Boolean);
  for (const piece of found) { piece.x /= piece.mass; piece.y /= piece.mass; }
  return found;
}
