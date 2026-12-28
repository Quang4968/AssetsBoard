/**
 * Puts a whole board in order. Every picture that others were drawn from has a line of its own, and what was drawn from it follows to its right. The lines of an item
 * are a block, and the blocks stand beside and below each other in columns like the text of a newspaper, in the order of the list. How wide and how high the
 * columns are is tried out: the page that a screen shows largest wins.
 */
import type { Id, Spot } from '../shared/types.ts';
import type { Frame } from './arrange.ts';
import type { Size } from './box.ts';

/** Longest side of a frame, also of the empty one that waits for its picture. */
export const TILE = 168;
/** Beside each other: versions, a picture and its first new version, and what else belongs together. */
const [CLOSE, ARROW, APART] = [12, 58, 40];
/** Between the lines of an item, and between two items on every side: the name of one stands there. */
const [LINE, ITEM] = [44, 66];
/** The part of a usual window that is free for the pictures. Not that of the window it is: whoever shares the board shall see the same. */
const SCREEN: Size = { w: 1516, h: 794 };
/** What is in order stays so while it is shown at least so large, compared with the largest page there is. With 0.8 everything would jump half as often again. */
const KEEP = 0.7;
/** From one try to the next the columns get so much narrower, and so much lower. */
const [NARROWER, LOWER] = [1.1, 1.03];

/** A picture with what was drawn from it. */
interface Tree { frame: Frame; next: Tree[] }
/** The pictures of an item, from its left top corner. */
interface Block extends Size { spots: [id: Id, x: number, y: number][]; hasArrows: boolean }
/** Where each block lies. */
interface Page extends Size { spots: Spot[]; blocks: Block[]; good: number }

/** Item by item. What was drawn from nothing, from what is gone or from another item has a place of its own in it. */
function treesOf(frames: Frame[]): Tree[][] {
  const known = new Map(frames.map((one) => [one.id, one]));
  const drawn = Map.groupBy(frames, ({ id, from, group }) => (from !== null && from !== id && known.get(from)?.group === group ? from : null));
  const seen = new Set<Id>();
  const grow = (frame: Frame): Tree => {
    seen.add(frame.id);
    const next = (drawn.get(frame.id) ?? []).filter(({ id }) => !seen.has(id)).map(grow);
    // Those with new versions of their own come last, and of these the one that got them first stays the first.
    return { frame, next: next.sort((a, b) => (a.next[0]?.frame.version ?? 0) - (b.next[0]?.frame.version ?? 0)) };
  };
  const items = new Map<number, Tree[]>();
  // Two pictures that Git made come from each other have no root: whatever is left over is one.
  for (const one of [...(drawn.get(null) ?? []), ...frames]) if (!seen.has(one.id)) items.set(one.group, [...items.get(one.group) ?? [], grow(one)]);
  return [...items].sort(([a], [b]) => a - b).map(([, trees]) => trees);
}

/**
 * The pictures of an item on lines not wider than `wide`. Each has a place of one size, whatever its shape: so versions stand exactly below each other, and nothing
 * moves when a picture comes. A line is filled from left to right and never gone back to, so none covers another.
 */
function blockOf(trees: Tree[], wide: number): Block {
  const spots: Block['spots'] = [];
  let [y, end, w] = [0, 0, 0];
  /** A picture with new versions stands on this line. */
  let isTaken = false;
  const put = ({ frame, next }: Tree, x: number) => {
    spots.push([frame.id, x, y]);
    end = x + TILE;
    w = Math.max(w, end);
    const beside = end + ARROW;
    let at = beside;
    next.forEach((one, n) => {
      // With versions of its own it would seem to belong to those before it.
      if (n && one.next.length) at += APART - CLOSE;
      // To the right of the one before stands what was drawn from it.
      if (next[n - 1]?.next.length || at + TILE > wide) { y += TILE + LINE; at = beside + TILE <= wide ? beside : TILE + ARROW; }
      put(one, at);
      at += TILE + CLOSE;
    });
  };
  trees.forEach((tree, n) => {
    const isFamily = tree.next.length > 0;
    const at = n ? end + (isFamily || trees[n - 1]!.next.length ? APART : CLOSE) : 0;
    const isBelow = n > 0 && ((isFamily && isTaken) || at + TILE + (isFamily ? ARROW + TILE : 0) > wide);
    if (isBelow) y += TILE + LINE;
    isTaken = isFamily || (isTaken && !isBelow);
    put(tree, isBelow ? 0 : at);
  });
  return { spots, w, h: y + TILE, hasArrows: trees.some(({ next }) => next.length > 0) };
}

/**
 * `heads`: where the first picture of each item lies now. Such an item stays beside, below or to the right of the others as it is. Every other one goes where there
 * is room in columns so wide and so high.
 */
function pageOf(blocks: Block[], wide: number, tall: number, heads: (Spot | null)[]): Page {
  const spots: Spot[] = [];
  const last = new Map<number, number>();
  const top = heads.reduce((least, head) => Math.min(least, head?.[1] ?? Infinity), Infinity);
  let [first, w, h, isLower] = [0, 0, 0, false];
  blocks.forEach((block, n) => {
    const head = heads[n] ?? null;
    let spot: Spot = [0, 0];
    if (n) {
      const before = blocks[n - 1]!;
      const gap = block.hasArrows || before.hasArrows ? ITEM : APART;
      const beside: Spot = [spots[n - 1]![0] + before.w + gap, spots[n - 1]![1]];
      const below = (k: number): Spot => { let y = 0; for (let m = k; m < n; m++) y = Math.max(y, spots[m]![1] + blocks[m]!.h); return [spots[k]![0], y + ITEM]; };
      const column: Spot = [w + gap, 0];
      const fits = ([x, y]: Spot) => x + block.w <= spots[first]![0] + wide && y + block.h <= Math.max(tall, h);
      if (head && head[1] === top && isLower) spot = column;
      else if (head && head[1] === heads[n - 1]?.[1]) spot = beside;
      else if (head && last.has(head[0])) spot = below(last.get(head[0])!);
      else spot = fits(beside) ? beside : fits(below(first)) ? below(first) : column;
      if (spot !== beside) first = n;
    }
    if (head) { last.set(head[0], n); isLower ||= head[1] > top; }
    spots.push(spot);
    w = Math.max(w, spot[0] + block.w);
    h = Math.max(h, spot[1] + block.h);
  });
  return { spots, blocks, w, h, good: Math.min(1, SCREEN.w / w, SCREEN.h / h) };
}

/** Where each of these frames goes, from [0, 0] on. `calm`: see `arrange`. Without it the same frames give the same page, wherever they lie. */
export function inColumns(frames: Frame[], calm: boolean): Map<Id, Spot> {
  const items = treesOf(frames);
  const long = items.map((trees) => blockOf(trees, Infinity));
  const heads = items.map(([tree]): Spot | null => (tree!.frame.isNew ? null : [tree!.frame.x, tree!.frame.y]));
  let best: Page | null = null;
  const kept: Page[] = [];
  // No board needs more than three times the room of its frames.
  for (let wide = Math.max(SCREEN.w, Math.sqrt((3 * frames.length * TILE * TILE * SCREEN.w) / SCREEN.h)); wide >= 2 * TILE + ARROW; wide /= NARROWER) {
    const blocks = long.map((block, n) => (block.w <= wide ? block : blockOf(items[n]!, wide)));
    if (calm) kept.push(pageOf(blocks, wide, SCREEN.h, heads));
    // Lower and lower columns, until there are so many that they are too wide.
    for (let tall = SCREEN.h / (best?.good ?? 0); !best || best.good < 1;) {
      const page = pageOf(blocks, wide, tall, []);
      if (!best || page.good > best.good) best = page;
      if (page.h > tall || SCREEN.w / page.w <= best.good) break;
      tall = page.h / LOWER;
    }
  }
  const placed = ({ blocks, spots }: Page) => new Map(spots.flatMap(([x, y], n) => blocks[n]!.spots.map(([id, right, down]): [Id, Spot] => [id, [x + right, y + down]])));
  const staying = (places: Map<Id, Spot>) => frames.filter(({ id, x, y }) => { const at = places.get(id)!; return at[0] === x && at[1] === y; }).length;
  // Of those that are large enough the one that leaves the most pictures where they are.
  const [calmest] = kept.filter(({ good }) => good >= KEEP * best!.good).sort((a, b) => b.good - a.good).map((page) => { const places = placed(page); return { places, count: staying(places) }; })
    .sort((a, b) => b.count - a.count);
  return calmest?.places ?? placed(best!);
}
