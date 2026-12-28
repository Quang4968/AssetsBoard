/** One line below the text of the box, for what a person may not have noticed: nobody can open a path, a batch says the same of every item, or the words ask for something new. */
import { hasName, itemText } from '../../core/prompt.ts';
import { beginsChange, beginsNew, placeIn, type Place } from '../../core/reading.ts';
import { filled, fillings, unfilled } from '../../core/words.ts';
import type { Item } from '../../shared/types.ts';
import { h, icon, setText } from '../app/dom.ts';
import { SINGLE, type Goal } from './promptwords.ts';

/**
 * What stands in the box. `given`: the sentence of a batch as nobody has changed it. `first`: the first ticked item. `found`: so many pictures are chosen. `isPart`: only
 * an outlined part is meant. `isSure`: the person has said themselves what shall come of the words.
 */
export interface Now { words: string; isBatch: boolean; given: string | null; first: Item | null; values: Record<string, string[]>; goal: Goal; found: number; isPart: boolean; isSent: boolean; isSure: boolean }
/** unsent: something that was typed before could not be sent. */
export interface Note { kind: Place['kind'] | 'unsent' | 'unnamed' | 'sample' | 'new' | 'change'; text: string; button: string | null }

const OPEN = 'Mở bộ phong cách';
const PLACES: Record<Place['kind'], (text: string) => string> = {
  path: () => 'AI không mở được thư mục hay file trên máy bạn. Thả cả thư mục, hoặc ảnh cần theo, vào bộ phong cách thì dùng được.',
  link: () => 'AI không mở được link. Tải ảnh về rồi thả vào bộ phong cách.',
  file: (text) => `AI không mở được “${text}”. Ảnh đã trên canvas thì gõ @ để nhắc, ảnh trên máy thì thả vào bộ phong cách.`,
};

/** The first that applies, or null. A picture that the sample names stands in it as `@[its id]`. */
export function noteFor({ words, isBatch, given, first, values, goal, found, isPart, isSent, isSure }: Now): Note | null {
  if (!words.trim()) return null;
  const place = placeIn(words);
  if (place) return { kind: place.kind, text: PLACES[place.kind](place.text), button: OPEN };
  if (isBatch) {
    const [open] = unfilled(words, values);
    if (open !== undefined && !hasName(words)) return { kind: 'unnamed', text: `<${open}> không phải tên món trong bảng, nên món nào cũng nhận đúng chữ đó. Chỉ cần một món thì bấm “${SINGLE}” ở trên.`, button: 'Trả lại câu chung' };
    // With a value still to come nothing can be sent yet, and the last row says so.
    const text = first && open === undefined && words !== given ? itemText(filled(words, fillings(words, values)[0]!), first) : '';
    const name = first?.name.trim();
    return text ? { kind: 'sample', text: `${name ? `“${name}”` : 'Món đánh dấu đầu tiên'} sẽ được vẽ theo câu: ${text}`, button: null } : null;
  }
  if (!found || isSure) return null;
  if (goal === 'new') return beginsChange(words) ? { kind: 'change', text: 'Câu này giống như muốn sửa ảnh đang chọn.', button: 'Vẽ bản mới' } : null;
  return !isPart && !isSent && beginsNew(words) ? { kind: 'new', text: 'Câu này giống như tả một món mới, không phải sửa ảnh đang chọn.', button: 'Vẽ thành món mới' } : null;
}

export interface NoteRow { el: HTMLElement; /** `writer`: this window may change something. */ update(note: Note | null, writer: boolean): void }
/** `press`: its button was pressed. */
export function noteRow(press: (kind: Note['kind']) => void): NoteRow {
  let now: Note | null = null;
  const words = h('span');
  const says = h('p', { class: 'small' }, icon('alert'), words);
  const button = h('button', { type: 'button', class: 'btn small', onclick: () => { if (now) press(now.kind); } });
  const el = h('div', { class: 'prompt-note', hidden: true }, h('div', null, says, button));
  return {
    el,
    update(note, writer) {
      now = note;
      el.hidden = !note;
      if (!note) return;
      el.dataset.kind = note.kind;
      // The sample is another one with every letter. Nobody wants to hear all of them.
      says.setAttribute('aria-live', note.kind === 'sample' ? 'off' : 'polite');
      const warns = !['sample', 'change'].includes(note.kind);
      says.classList.toggle('warn-text', warns);
      says.classList.toggle('muted', !warns);
      setText(words, note.text);
      says.title = note.text;
      button.hidden = note.button === null;
      setText(button, note.button ?? '');
      button.disabled = !writer;
    },
  };
}
