/** The card for the marks a person made up, like `<màu>`: a line for each, with a field for every value that shall stand in its place. */
import { readCells } from '../../core/cells.ts';
import { oneLine } from '../../core/text.ts';
import { alike } from '../../core/words.ts';
import { h, iconButton, keyed, setText, type Part } from '../app/dom.ts';
import { isHalfWord } from './prompthands.ts';

export interface ValuesCard {
  el: HTMLElement;
  /** `marks`: those of the text, without their brackets. */
  update(marks: string[], writer: boolean): void;
  /** What stands in the fields of these marks, each value once. */
  of(marks: string[]): Record<string, string[]>;
  /** The keyboard goes to the first of these marks that has no value yet. False: all of them have one. */
  askFor(marks: string[]): boolean;
}

interface Value { text: string }
const TITLE = 'Mỗi giá trị ra một ảnh';

/** Several values out of what was copied: the cells of a table, lines, or a list with commas. A comma between two digits is none. */
export function valuesIn(copied: string): string[] {
  const text = copied.replace(/\r\n?/g, '\n').trim();
  const parts = /[\t\n]/.test(text) ? readCells(text, '\t').flat() : text.split(/;|,(?!\d)|(?<!\d),/);
  return parts.map((part) => oneLine(part, ' ')).filter(Boolean);
}

/** `changed`: a value is another one. `leave`: the person has no more to say here. */
export function valuesCard(changed: () => void, leave: () => void): ValuesCard {
  /** By the word of the mark, for as long as the page is there: one that is typed again finds its values. */
  const lists = new Map<string, Value[]>();
  const inputs = new WeakMap<Value, HTMLInputElement>();
  const keys = new WeakMap<Value, string>();
  let made = 0;
  let shown: string[] = [];
  let writes = false;
  /** The way back from what no field can take back by itself: several values pasted at once, or a field that was taken away. */
  let undo: (() => void) | null = null;

  const value = (text = ''): Value => { const one = { text }; keys.set(one, String(++made)); return one; };
  const listOf = (mark: string): Value[] => {
    const known = lists.get(alike(mark)) ?? [value(), value()];
    lists.set(alike(mark), known);
    return known;
  };
  const focus = (one: Value | undefined) => { const input = one && inputs.get(one); input?.focus(); input?.select(); };
  /** Other fields stand there now. `then`: the one that gets the keyboard. */
  const show = (then: Value | undefined) => { changed(); focus(then); };
  const add = (list: Value[]) => { list.push(value()); undo = null; show(list.at(-1)); };
  /** `count` fields from the one at `at` make way for these values. */
  const trade = (list: Value[], at: number, count: number, next: Value[], then?: Value) => {
    const before = [...list];
    list.splice(at, count, ...next);
    undo = () => { list.splice(0, list.length, ...before); show(before[at]); };
    show(then ?? next.at(-1));
  };
  const drop = (list: Value[], one: Value) => { const at = list.indexOf(one); trade(list, at, 1, [], list[at - 1] ?? list[at + 1]); };

  const field = (list: Value[], one: Value): Part<{ mark: string; n: number }> => {
    const paste = (event: ClipboardEvent) => {
      const found = valuesIn(event.clipboardData?.getData('text/plain') ?? '');
      if (found.length < 2 || input.readOnly) return;
      event.preventDefault();
      // What stands in the field stays, unless all of it is selected. Empty fields behind it are used up first.
      const isFree = !one.text.trim() || (input.selectionStart === 0 && input.selectionEnd === input.value.length);
      const at = list.indexOf(one) + (isFree ? 0 : 1);
      const filled = list.findIndex(({ text }, n) => n >= at && n !== list.indexOf(one) && text.trim());
      trade(list, at, (filled < 0 ? list.length : filled) - at, found.map(value));
    };
    /** On to the next field. Behind the last one there is another, unless that is still empty: then the person is done. */
    const enter = () => {
      const next = list[list.indexOf(one) + 1];
      if (next) focus(next); else if (one.text.trim()) add(list); else leave();
    };
    const press = (event: KeyboardEvent) => {
      const { key, repeat } = event;
      if (isHalfWord(event)) return;
      if (key === 'Enter') { if (!repeat) enter(); }
      else if (key === 'Backspace' && !input.value && !repeat && writes && list.length > 1) drop(list, one);
      else if (key.toLowerCase() === 'z' && (event.metaKey || event.ctrlKey) && !event.shiftKey && undo) { const back = undo; undo = null; back(); }
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const oninput = () => { one.text = input.value; undo = null; changed(); };
    const input = h('input', {
      class: 'field', type: 'text', value: one.text, autocomplete: 'off', spellcheck: 'false', oninput, onkeydown: press, onpaste: paste,
    });
    // Tab goes from one value to the next. With the keyboard an emptied field is no value either.
    const remove = iconButton('close', 'Bỏ giá trị này', () => drop(list, one), { tabindex: -1 });
    inputs.set(one, input);
    return {
      el: h('span', { class: 'values-one' }, input, remove),
      update({ mark, n }) {
        input.placeholder = `giá trị ${n + 1}`;
        input.setAttribute('aria-label', `Giá trị ${n + 1} của <${mark}>`);
        input.readOnly = !writes;
        remove.hidden = !writes || list.length < 2;
      },
    };
  };

  const line = (first: string): Part<string> => {
    const list = listOf(first);
    const [token, fields] = [h('span', { class: 'values-mark' }), h('span', { class: 'values-fields' })];
    const more = h('button', { type: 'button', class: 'btn small', onclick: () => add(list) }, 'Thêm giá trị');
    const el = h('div', { class: 'values-line', role: 'group' }, token, fields, more);
    return {
      el,
      update(mark) {
        setText(token, `<${mark}>`);
        el.setAttribute('aria-label', `Giá trị của <${mark}>`);
        keyed(fields, list.map((one, n) => ({ one, mark, n })), ({ one }) => keys.get(one)!, ({ one }) => field(list, one));
        more.disabled = !writes;
      },
    };
  };

  const lines = h('div', { class: 'values-lines' });
  return {
    el: h('section', { class: 'values', 'aria-label': TITLE }, h('strong', { class: 'values-head' }, TITLE), lines),
    update(marks, writer) {
      writes = writer;
      const [come, gone] = [marks.filter((mark) => !shown.includes(mark)), shown.filter((mark) => !marks.includes(mark))];
      // A letter more or less in the mark: it is the same one spelled otherwise, so its values go along.
      const isRespelled = come.length === 1 && gone.length === 1 && !lists.has(alike(come[0]!)) && alike(come[0]!)[0] === alike(gone[0]!)[0];
      if (isRespelled) lists.set(alike(come[0]!), listOf(gone[0]!).map(({ text }) => value(text)));
      shown = marks;
      keyed(lines, marks, alike, line);
      // In a low window the card shows only some of them.
      if (come.length) lines.children[marks.indexOf(come.at(-1)!)]!.scrollIntoView({ block: 'nearest' });
    },
    of(marks) {
      const values = (mark: string) => listOf(mark).map(({ text }) => text.trim()).filter(Boolean);
      return Object.fromEntries(marks.map((mark) => [mark, [...new Set(values(mark))]]));
    },
    askFor(marks) {
      const empty = marks.find((mark) => !listOf(mark).some(({ text }) => text.trim()));
      if (empty === undefined) return false;
      focus(listOf(empty)[0]);
      return true;
    },
  };
}
