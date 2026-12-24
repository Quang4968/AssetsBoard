/** The steps a person can take back and make again, and which of the small ones are one step together. */
import type { Change, ItemPatch } from '../../core/board.ts';

const MOST = 100;
/** Letters that follow each other within this time, in ms, are one step. */
const TYPING = 3000;
/** Small moves on the canvas likewise. */
const NUDGING = 700;

/** `typing`: the field the last step belongs to, or the pictures it moved a little, and when: the next letter or move joins it. */
export interface Steps { undo: Change[]; redo: Change[]; typing: { field: string; at: number } | null }

/**
 * Adds a step. Letters typed one after the other into one field of one item are one step, and so are small moves of the same pictures
 * (`joins`).
 */
export function keep(steps: Steps, step: Change, joins = false): void {
  const { typing } = steps;
  const last = steps.undo.at(-1);
  const at = performance.now();
  const field = joins ? fieldOf(step) : null;
  const follows = field !== null && field === typing?.field && at - typing.at < (step.type === 'edit' ? TYPING : NUDGING);
  steps.redo = [];
  steps.typing = field ? { field, at } : null;
  if (follows && step.type === 'edit' && last?.type === 'edit') {
    steps.undo.pop();
    const [name] = Object.keys(step.after) as (keyof ItemPatch)[];
    if (last.before[name!] !== step.after[name!]) steps.undo.push({ ...step, before: last.before });
    // Typed back to what it was: nothing is left to undo.
    else steps.typing = null;
    return;
  }
  if (follows && step.type === 'shift' && last?.type === 'shift') {
    steps.undo.pop();
    const began = new Map(last.places.map(({ id, before }) => [id, before]));
    const places = step.places.map((one) => ({ ...one, before: began.get(one.id) ?? one.before }));
    if (places.some(({ before, after }) => String(before) !== String(after))) steps.undo.push({ ...step, places }); else steps.typing = null;
    return;
  }
  steps.undo.push(step);
  if (steps.undo.length > MOST) steps.undo.shift();
}

/** What a small step touches: one field of an item, or some pictures. Null for a step that stands alone. */
function fieldOf(step: Change): string | null {
  if (step.type === 'shift') return step.places.map(({ id }) => id).join();
  const names = step.type === 'edit' ? Object.keys(step.after) : [];
  return step.type === 'edit' && names.length === 1 ? `${step.id} ${names[0]}` : null;
}
