/** The canvas moves along while something is held close to an edge of the page. */

/** Px from an edge where that begins, and how fast it is at the edge itself, in px of the page per second. */
const NEAR = 40;
const FAST = 500;
/** So far a hand goes at least from the slowest to the fastest. */
const LEAST = 10;

/**
 * How fast the canvas moves one way, more than 0 to the right or down. `at`: where the pointer is between 0 and `size`. `began`: where it
 * was pressed. Whoever begins close to an edge does not want to go there yet: only what is closer still counts.
 */
export function pull(at: number, began: number, size: number): number {
  const toward = (left: number, before: number) => {
    const near = Math.max(0, Math.min(NEAR, before));
    return Math.max(0, Math.min(1, (near - left) / Math.max(LEAST, near)));
  };
  return FAST * (toward(at, began) - toward(size - at, size - began));
}
