/** The bar for the letters in hand: their colour and words, how large they are and how they lean, and the white line around them. */
import { h, setValue } from '../app/dom.ts';
import { button, colourField, slider, tick } from './controls.ts';
import type { Studio } from './studio.ts';
import { LEAST, MOST, type WordHand } from './wordhand.ts';

/** `write`: the keyboard goes into the field, with all of its letters chosen. Without letters in hand only the colour is there. */
export function wordBar({ paint, colour, table }: Studio, hand: WordHand): { el: HTMLElement; update(): void; write(): void } {
  /** Each time the mouse takes a slider is one step. */
  let slides = 0;
  let isByMouse = false;
  const toTable = () => table.el.focus({ preventScroll: true });
  const field = h('input', {
    class: 'field letters-field', type: 'text', 'aria-label': 'Nội dung chữ', placeholder: 'Gõ chữ', maxlength: 80, autocomplete: 'off', spellcheck: 'false',
    oninput: () => hand.type(field.value), onblur: hand.rest,
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter' && !event.isComposing) { hand.letGo(); toTable(); } },
  });
  const own = colourField(paint);
  const letGo = () => { if (isByMouse) toTable(); isByMouse = false; };
  const size = slider({ label: 'Cỡ', min: LEAST, max: MOST }, (value) => hand.change({ size: value }, `size ${slides}`), letGo);
  const turn = slider({ label: 'Xoay', min: -180, max: 180, unit: '°' }, (value) => hand.change({ turn: value }, `turn ${slides}`), letGo);
  for (const { input } of [size, turn]) input.addEventListener('pointerdown', () => { slides++; isByMouse = true; });
  const outline = tick('Viền', (isOn) => hand.change({ outline: isOn }));
  const rest = h('div', { class: 'tool-set' }, field, size.el, turn.el, outline.el, button('Xoá chữ', () => { hand.remove(); toTable(); }, 'Phím Delete'));

  const update = () => {
    const line = hand.line();
    own.set(colour());
    rest.hidden = !line;
    if (!line) return;
    setValue(field, line.text);
    size.set(line.size);
    turn.set(line.turn);
    outline.set(line.outline);
  };
  return { el: h('div', { class: 'tool-set' }, own.el, rest), update, write() { update(); field.focus({ preventScroll: true }); field.select(); } };
}
