/**
 * A text field that shows its marks (`<tên>`, `{ma}`) on a coloured ground. The field itself holds plain text, so typing,
 * undo and Vietnamese input behave as anywhere else; a copy of the text lies behind it and carries the colours.
 */
import { h, setValue } from '../app/dom.ts';

export interface MarkField {
  el: HTMLElement;
  input: HTMLTextAreaElement;
  /** Shows this text, unless the person is typing. */
  set(text: string): void;
  /** Takes the place of whatever stands there, also under the person's hands. */
  put(text: string): void;
}

export interface MarkOptions {
  id: string;
  /** One group around everything that looks like a mark. */
  marks: RegExp;
  /** Whether such a part means something. */
  known(part: string): boolean;
  oninput(text: string): void;
}

export function markField({ id, marks, known, oninput }: MarkOptions): MarkField {
  const back = h('div', { class: 'marks-back', 'aria-hidden': 'true' });
  const colour = (part: string, n: number) => (n % 2 && known(part) ? h('mark', null, part) : part);
  // The last sign has no width. It keeps the height of a line in an empty field, and of an empty last line.
  const paint = () => back.replaceChildren(...input.value.split(marks).map(colour), '\u200b');
  const input = h('textarea', {
    id, rows: 1, spellcheck: 'false', autocomplete: 'off',
    oninput: () => {
      paint();
      // The field has just grown. The browser looked for the caret before that.
      if (input.selectionEnd === input.value.length) el.scrollTop = el.scrollHeight;
      oninput(input.value);
    },
  });
  const el = h('div', { class: 'field marks' }, back, input);
  return {
    el, input,
    set(text) { if (input.value === text && back.hasChildNodes()) return; setValue(input, text); paint(); },
    put(text) { input.value = text; paint(); },
  };
}
