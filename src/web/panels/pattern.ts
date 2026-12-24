/** How exported files are named: the pattern, and buttons that put its marks into it. */
import { fold } from '../../core/text.ts';
import type { ExportPreset } from '../../shared/types.ts';
import { h, setValue } from '../app/dom.ts';

const MARKS = [
  { mark: '{mã}', help: 'Mã của món' },
  { mark: '{tên}', help: 'Tên của món, không dấu' },
  { mark: '{số}', help: 'Số thứ tự ảnh của món: 1, 2, 3' },
  { mark: '{số2}', help: 'Số thứ tự viết hai chữ số: 01, 02, 03' },
  { mark: '{bộ}', help: 'Tên của board này, không dấu' },
];

export interface PatternField { el: HTMLElement; update(pattern: string, writer: boolean): void }

/** Marks as people read them, with their accents. {ma} is as good as {mã}, see core/export.ts. */
export const spelled = (text: string): string => text.replace(/\{[^{}]*\}/g, (part) => MARKS.find(({ mark }) => plain(mark) === plain(part))?.mark ?? part);
const plain = (mark: string): string => fold(mark).replace(/[\s_]/g, '');

export function patternField(set: (patch: Partial<ExportPreset>) => void): PatternField {
  const input = h('input', {
    class: 'field', type: 'text', id: 'export-pattern', placeholder: '{mã}-{số}', spellcheck: 'false', autocomplete: 'off',
    oninput: () => set({ pattern: input.value }),
  });
  const insert = (mark: string) => {
    const at = input.selectionStart ?? input.value.length;
    // Two parts of a name side by side need something between them.
    const text = /[\p{L}\p{N}}]$/u.test(input.value.slice(0, at)) ? `-${mark}` : mark;
    input.focus();
    // The only way that stays in the field's own undo history.
    if (document.execCommand('insertText', false, text)) return;
    input.setRangeText(text, at, input.selectionEnd ?? at, 'end');
    input.dispatchEvent(new Event('input'));
  };
  const chips = MARKS.map(({ mark, help }) => h('button', { type: 'button', class: 'chip', title: help, onclick: () => insert(mark) }, mark));
  return {
    el: h('div', null, h('label', { class: 'label', for: 'export-pattern' }, 'Mẫu tên file'), input,
      h('div', { class: 'chips pattern-marks', role: 'group', 'aria-label': 'Chèn vào tên file' }, chips)),
    update(pattern, writer) {
      setValue(input, spelled(pattern));
      input.readOnly = !writer;
      for (const chip of chips) chip.disabled = !writer;
    },
  };
}
