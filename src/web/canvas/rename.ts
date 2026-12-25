/** Another name for an item, typed where the name stands. */
import { h } from '../app/dom.ts';

/** These belong to the field: the canvas would move, choose or judge pictures. */
const OWN = ['keydown', 'keyup', 'pointerdown', 'mousedown', 'dblclick', 'contextmenu'] as const;

/** Enter or leaving the field saves, Escape gives it up. `stayed`: the person did not go elsewhere. */
export function renameHere(place: HTMLElement, value: string, save: (name: string) => void, stayed: () => void): void {
  if (place.querySelector('.tile-field')) return;
  const field = h('input', { class: 'tile-field', type: 'text', value, 'aria-label': 'Tên món', autocomplete: 'off', spellcheck: 'false' });
  let isOpen = true;
  const close = (keep: boolean, stays: boolean) => {
    if (!isOpen) return;
    isOpen = false;
    const next = field.value.trim();
    field.remove();
    place.classList.remove('editing');
    if (keep && next && next !== value.trim()) save(next);
    if (stays) stayed();
  };
  // With the key for commands the page sees for itself what is the field's, see keys.ts.
  const isCommand = (event: Event) => event instanceof KeyboardEvent && (event.metaKey || event.ctrlKey);
  for (const name of OWN) field.addEventListener(name, (event) => { if (!isCommand(event)) event.stopPropagation(); });
  field.addEventListener('blur', () => close(true, false));
  field.addEventListener('keydown', (event) => {
    // The first Enter of a Vietnamese keyboard ends the word, not the name.
    if (event.isComposing) return;
    if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); close(event.key === 'Enter', true); }
  });
  place.classList.add('editing');
  place.append(field);
  field.focus({ preventScroll: true });
  field.select();
}
