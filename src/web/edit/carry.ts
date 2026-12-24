/** Something that goes along with a hand, or with the arrow keys: letters, or a part of the picture. Always by whole px, so that it stays sharp. */
import type { Point } from './look.ts';
import type { Hold } from './studio.ts';

/** `to` hears how far the hand is from where it was put on, once for all places that come at the same time. With Shift it goes straight. */
export function carry(from: Point, to: (by: Point) => void, cancel: () => void): Hold {
  let last: Point = { x: 0, y: 0 };
  let next: Point | null = null;
  const go = () => {
    const by = next!;
    next = null;
    if (by.x === last.x && by.y === last.y) return;
    last = by;
    to(by);
  };
  return {
    move(at, { shiftKey }) {
      if (!next) queueMicrotask(go);
      const [x, y] = [Math.round(at.x - from.x), Math.round(at.y - from.y)];
      const isLevel = Math.abs(x) >= Math.abs(y);
      next = { x: shiftKey && !isLevel ? 0 : x, y: shiftKey && isLevel ? 0 : y };
    },
    up() {}, cancel,
  };
}

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** So far an arrow key moves things: 1 px, with Shift 10. */
export function arrowOf({ key, shiftKey, altKey, ctrlKey, metaKey }: KeyboardEvent): Point | null {
  const way = altKey || ctrlKey || metaKey ? undefined : ARROWS[key];
  return way ? { x: way[0] * (shiftKey ? 10 : 1), y: way[1] * (shiftKey ? 10 : 1) } : null;
}
