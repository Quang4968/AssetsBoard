/** One skill or one text of notes, word for word as it goes along. */
import type { Lore } from '../../shared/types.ts';
import { h, icon, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import { toCopy } from './kit.ts';
import { detailsOf } from './lorewords.ts';

export interface LoreReader {
  el: HTMLElement;
  /** Null: nothing is being read. The text comes anew when it is another one. */
  update(one: Lore | null, isOn: boolean): void;
  /** Takes the keyboard. */
  focus(): void;
}
export interface ReaderHands { back(): void; tick(one: Lore, isOn: boolean): void; drop(one: Lore): void }

export function loreReader({ store }: Desk, { back, tick, drop }: ReaderHands): LoreReader {
  let shown: Lore | null = null;
  const load = async () => {
    const { id } = shown!;
    const isStill = () => shown?.id === id;
    setText(text, '');
    text.scrollTop = 0;
    problem.hidden = true;
    spin.hidden = false;
    try {
      const words = await store.readLore(id);
      if (isStill()) setText(text, words);
    } catch (error) {
      if (isStill()) { setText(why, sentence(error)); problem.hidden = false; }
    } finally { if (isStill()) { spin.hidden = true; text.hidden = !problem.hidden; } }
  };

  const title = h('h3', { class: 'title', id: 'lore-reader-title' });
  const details = h('p', { class: 'muted small' });
  const place = toCopy();
  const cut = h('p', { class: 'small lore-cut' }, icon('alert'), h('span', null, 'File này dài nên chỉ phần dưới đây được gửi, phần còn lại ở lại máy này.'));
  const spin = h('span', { class: 'spin', role: 'status', 'aria-label': 'Đang đọc' });
  const why = h('p', { class: 'bad-text' });
  const problem = h('div', { class: 'lore-problem', role: 'alert', hidden: true }, why, h('button', { type: 'button', class: 'btn', onclick: () => void load() }, 'Đọc lại'));
  const text = h('pre', { class: 'lore-text', tabindex: 0, role: 'document', 'aria-labelledby': 'lore-reader-title' });
  const box = h('input', { type: 'checkbox', onchange: () => { if (shown) tick(shown, box.checked); } });
  const remove = h('button', { type: 'button', class: 'btn small', onclick: () => { if (shown) drop(shown); } }, icon('trash'), 'Bỏ khỏi Asset Board…');
  const full = h('div', { class: 'lore-full' },
    h('header', null, title, details, h('p', { class: 'small lore-place' }, h('span', { class: 'muted' }, 'File: '), place), cut), spin, problem, text,
    h('footer', null, h('label', { class: 'check' }, box, 'Đi kèm khi AI viết'), remove));
  const none = h('p', { class: 'muted lore-none', id: 'lore-read-hint' }, 'Bấm vào một mục để đọc nguyên văn những gì sẽ đi kèm.');
  const first = h('button', { type: 'button', class: 'btn small lore-back', onclick: back }, icon('left'), 'Về danh sách');

  return {
    el: h('section', { class: 'lore-reader', 'aria-label': 'Nội dung' }, first, none, full),
    update(one, isOn) {
      const before = shown;
      shown = one;
      none.hidden = one !== null;
      full.hidden = !one;
      if (!one) return;
      setText(title, one.name);
      setText(details, detailsOf(one, true));
      setText(place, one.place);
      cut.hidden = !one.isCut;
      box.checked = isOn;
      remove.hidden = one.from !== 'own';
      if (before?.id !== one.id) { text.hidden = false; void load(); }
    },
    focus() { first.focus(); },
  };
}
