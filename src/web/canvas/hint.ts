/** What the canvas says while no picture lies on it. */
import type { AppState, BoardFull } from '../../shared/types.ts';
import { h, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';

interface Words { title: string; text: string; button?: string; act?(): void }

export function createHint(desk: Desk): { el: HTMLElement; update(state: AppState, isEmpty: boolean): void } {
  const { store } = desk;
  const title = h('h2');
  const text = h('p');
  let act: Words['act'];
  // The press is for the button, not for the canvas under it.
  const button = h('button', { type: 'button', class: 'btn big main', onclick: () => act?.(), onpointerdown: (event: Event) => event.stopPropagation() });
  const el = h('div', { class: 'canvas-hint', role: 'status', hidden: true }, title, text, button);

  const wordsFor = ({ board, items, unreadable }: BoardFull): Words => {
    const hidden = items.reduce((sum, { variants }) => sum + variants.length, 0);
    if (hidden) return {
      title: `${hidden} ảnh đã bỏ đang được ẩn`, text: 'Hiện lại để xem, hoặc lấy lại ảnh nào còn dùng được.',
      button: 'Hiện ảnh đã bỏ', act: () => store.setView({ rejected: true }),
    };
    if (items.length) return {
      title: `${items.length} món chưa có ảnh nào`, text: 'Tạo ảnh cho cả loạt, hoặc thả ảnh có sẵn vào đây.',
      button: 'Tạo cả loạt', act: () => desk.prompt.many(),
    };
    // A list pasted now would make the items that are only unreadable a second time.
    if (unreadable.length) return {
      title: `Chưa đọc được ${unreadable.length} món`, text: 'File của các món này tạm thời không đọc được. Lý do nằm ở thông báo phía trên.',
    };
    return {
      title: `Board ${board.name} chưa có gì`,
      text: 'Dán danh sách món từ Google Sheets hay Excel, thả ảnh có sẵn vào đây, hoặc gõ mô tả ở khung dưới.',
      button: 'Dán danh sách món', act: () => store.setView({ pasting: '' }),
    };
  };

  return {
    el,
    update({ open, project }, isEmpty) {
      el.hidden = !open || !isEmpty;
      if (!open || !isEmpty) return;
      const words = wordsFor(open);
      act = words.act;
      setText(title, words.title);
      setText(text, words.text);
      setText(button, words.button ?? '');
      button.hidden = !words.button;
      button.disabled = !project?.writer && !open.items.some(({ variants }) => variants.length);
    },
  };
}
