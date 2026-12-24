/** The picture on the table as it is now, and the way back to how it was. */
import type { Look } from './look.ts';

/** So many bytes of pictures are kept to go back to. One of 1024 px takes 4 MB. */
const MOST = 256 * 1024 * 1024;
/** But so many steps in any case. */
const LEAST = 6;

export interface Work {
  now(): Look;
  /**
   * Another look, as one step that can be taken back. `joins`: when the step before was made with the same word, both are one. What `next`
   * does not name stays, but for piece, adjust and tilt: they end.
   */
  step(next: Partial<Look>, joins?: string): void;
  /** Takes the last step back for good when it was made with this word. */
  drop(joins: string): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** There is something to save. */
  isChanged(): boolean;
  /** What is on the table was made out of this look, and nobody has gone back behind it. */
  comesFrom(look: Look): boolean;
}

export function createWork(first: Look, changed: () => void): Work {
  let now = first;
  let undo: Look[] = [];
  let redo: Look[] = [];
  let last: string | null = null;

  /** Everything large in a look. */
  const large = ({ picture, area, piece, adjust, sources }: Look) =>
    [picture, area?.mask, piece?.picture, piece?.mask, piece?.ground, adjust?.from, ...sources.map(({ made }) => made)];

  /** The oldest looks go when there are too many bytes. One and the same picture counts once. */
  function lighten(): void {
    const seen = new Set<unknown>();
    let bytes = 0;
    let from = undo.length;
    while (from > 0) {
      for (const one of large(undo[from - 1]!)) if (one && !seen.has(one.data)) { seen.add(one.data); bytes += one.data.byteLength; }
      if (bytes > MOST && undo.length - from >= LEAST) break;
      from--;
    }
    undo = undo.slice(from);
  }
  function go(from: Look[], to: Look[]): void {
    const next = from.pop();
    if (!next) return;
    to.push(now);
    now = next;
    last = null;
    changed();
  }

  return {
    now: () => now,
    step(next, joins) {
      if (!joins || joins !== last) { undo.push(now); lighten(); }
      redo = [];
      now = { ...now, piece: null, adjust: null, tilt: null, ...next };
      last = joins ?? null;
      changed();
    },
    drop(joins) {
      const before = joins === last ? undo.pop() : undefined;
      if (!before) return;
      now = before;
      last = null;
      changed();
    },
    undo: () => go(undo, redo), redo: () => go(redo, undo),
    canUndo: () => undo.length > 0, canRedo: () => redo.length > 0,
    isChanged: () => now.picture !== first.picture || now.words !== first.words,
    comesFrom: (look) => look === now || undo.includes(look),
  };
}
