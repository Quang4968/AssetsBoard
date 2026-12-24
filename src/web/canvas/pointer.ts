/** Which picture the pointer is over. Browsers say so when the pointer moves, not when the canvas moves under it. */
import type { Id } from '../../shared/types.ts';

/** `changed`: hears of another picture, or of none. Returns what looks again without a move of the pointer. */
export function watchPointer(layer: HTMLElement, changed: (id: Id | null) => void): () => void {
  let at: { x: number; y: number } | null = null;
  let over: Id | null = null;
  const find = (target: EventTarget | null) => {
    const id = target instanceof Element && layer.contains(target) ? target.closest<HTMLElement>('.tile')?.dataset.id ?? null : null;
    if (id !== over) changed(over = id);
  };
  layer.addEventListener('pointerover', ({ target }) => find(target));
  layer.addEventListener('pointerout', ({ relatedTarget }) => find(relatedTarget));
  // A finger is nowhere while it does not touch.
  window.addEventListener('pointermove', ({ clientX: x, clientY: y, pointerType }) => { at = pointerType === 'touch' ? null : { x, y }; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { at = null; });
  return () => { if (at) find(document.elementFromPoint(at.x, at.y)); };
}
