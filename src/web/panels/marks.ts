/**
 * A text field that shows parts of its text on a coloured ground: marks like `<tên>`, and names of pictures. The field itself holds plain
 * text, so typing, undo and Vietnamese input behave as anywhere else; a copy of the text lies behind it and carries the colours.
 */
import { h, setValue } from '../app/dom.ts';

/** A part of the text that means something. `gone`: what it names is not there any more. */
export interface Mark { from: number; to: number; gone?: boolean }

export interface MarkField {
  el: HTMLElement;
  input: HTMLTextAreaElement;
  /** Shows this text, unless the person is typing. */
  set(text: string): void;
  /** Takes the place of whatever stands there, also under the person's hands. */
  put(text: string): void;
  /** Puts words in the place of a part of the text, as if a hand had typed them: the field's own undo takes them back. */
  write(from: number, to: number, words: string): void;
  /** Colours the text anew. The same words may mean something else by now. */
  paint(): void;
  /** Where a letter of the text is on the screen. */
  placeOf(letter: number): DOMRect;
}

export interface MarkOptions {
  id: string;
  /** The parts that mean something, from the first to the last. */
  marks(text: string): Mark[];
  /** `adds`: something was written, not only taken away or brought back. */
  oninput(adds: boolean): void;
}

export function markField({ id, marks, oninput }: MarkOptions): MarkField {
  const back = h('div', { class: 'marks-back', 'aria-hidden': 'true' });
  const paint = () => {
    const text = input.value;
    let at = 0;
    const parts = marks(text).flatMap(({ from, to, gone }) => {
      const before = text.slice(at, from);
      at = to;
      return [before, h('mark', { class: gone ? 'gone' : undefined }, text.slice(from, to))];
    });
    // The last sign has no width. It keeps the height of a line in an empty field, and of an empty last line.
    back.replaceChildren(...parts, `${text.slice(at)}\u200b`);
  };
  const input = h('textarea', {
    id, rows: 1, spellcheck: 'false', autocomplete: 'off',
    oninput: ({ inputType }: InputEvent) => {
      paint();
      // The field has just grown. The browser looked for the caret before that.
      if (input.selectionEnd === input.value.length) el.scrollTop = el.scrollHeight;
      oninput(inputType?.startsWith('insert') === true);
    },
  });
  const el = h('div', { class: 'field marks' }, back, input);
  return {
    el, input, paint,
    set(text) { if (input.value === text && back.hasChildNodes()) return; setValue(input, text); paint(); },
    put(text) { input.value = text; paint(); },
    write(from, to, words) {
      const before = input.value;
      input.focus({ preventScroll: true });
      input.setSelectionRange(from, to);
      // The only way that stays in the field's own undo history.
      document.execCommand(words ? 'insertText' : 'delete', false, words);
      if (input.value !== before) return;
      input.setRangeText(words, from, to, 'end');
      input.dispatchEvent(new Event('input'));
    },
    placeOf(letter) {
      const texts = document.createTreeWalker(back, NodeFilter.SHOW_TEXT);
      let node = texts.nextNode() as Text;
      let left = letter;
      while (left >= node.length) { left -= node.length; node = texts.nextNode() as Text; }
      const range = document.createRange();
      range.setStart(node, left);
      range.setEnd(node, left + 1);
      return range.getBoundingClientRect();
    },
  };
}
