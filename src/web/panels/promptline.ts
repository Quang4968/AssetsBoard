/** The folded box: one line that invites to type, or shows what was typed and not sent. And the way to a whole batch. */
import { h, icon, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { fewPictures, type Found } from './promptpictures.ts';
import { invitation, LOT } from './promptwords.ts';

export interface PromptLine {
  el: HTMLElement;
  /** `found`: the pictures the words are about. `isBatch`: they are the sentence of many items. */
  update(text: string, found: Found[], isBatch: boolean): void;
}

export function promptLine({ store }: Desk, open: () => void, many: () => void): PromptLine {
  const pictures = fewPictures(store, 4);
  const words = h('span', { class: 'cut' });
  const line = h('button', { type: 'button', class: 'prompt-line', 'aria-expanded': 'false', onclick: open }, pictures.el, words);
  const title = 'Tạo cả loạt từ danh sách món';
  const lots = h('button', { type: 'button', class: 'icon-btn prompt-lots', title, 'aria-label': title, onclick: many },
    icon('table'), h('span', null, 'Tạo cả loạt'));
  return {
    el: h('div', { class: 'prompt-shut' }, line, lots),
    update(text, found, isBatch) {
      const typed = `${isBatch ? LOT : ''}${text.trim()}`;
      pictures.update(found);
      const says = typed || invitation(found.length);
      setText(words, says);
      // Beside several pictures its end is cut off.
      line.title = says;
      line.classList.toggle('typed', Boolean(typed));
    },
  };
}
